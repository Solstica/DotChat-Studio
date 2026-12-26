'use strict';
// A guarded extension of the host's existing image attachment transport.
// ZIP bytes stay opaque; the browser never extracts or renders archive contents.
function patchApp(input) {
  let src = input.replace(/\r\n/g, '\n');
  const eol = input.includes('\r\n') ? '\r\n' : '\n';
  if (src.includes('function prepareZipAttachment(')) return input;
  const once = (from, to) => {
    const first = src.indexOf(from);
    if (first < 0 || src.indexOf(from, first + from.length) >= 0) throw Error('ZIP UI: unexpected host anchor: ' + from.slice(0, 80));
    src = src.slice(0, first) + to + src.slice(first + from.length);
  };
  const before = '  async function prepareImage(file) {';
  once(before, String.raw`  function isZipFile(file) {
    return !!file && typeof file.name === 'string' && /\.zip$/i.test(file.name);
  }

  async function prepareZipAttachment(file) {
    if (!isZipFile(file) || file.name.length > 120 || /[\\/\x00-\x1f\x7f]/.test(file.name)) throw new Error('ZIP 文件名无效');
    if (file.size > 8 * 1024 * 1024) throw new Error('ZIP 文件过大（每个最多 8 MiB）');
    const sig = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (sig.length !== 4 || sig[0] !== 0x50 || sig[1] !== 0x4b || !((sig[2] === 3 && sig[3] === 4) || (sig[2] === 5 && sig[3] === 6))) throw new Error('ZIP 文件签名无效');
    const mime = 'application/zip';
    const dataUrl = await readAsDataUrl(new Blob([file], {type:mime}));
    if (!dataUrl.startsWith('data:application/zip;base64,')) throw new Error('ZIP 文件读取失败');
    return {id:uid(), kind:'zip', name:file.name, mime, dataUrl};
  }

` + before);
  once("const docs=[...fileList].filter(f=>!f.type.startsWith('image/'));", "const docs=[...(fileList || [])].filter(f=>f && !isZipFile(f) && !f.type.startsWith('image/'));");
  once(".filter((f) => f && f.type && f.type.startsWith('image/'));", ".filter((f) => isZipFile(f) || (f && f.type && f.type.startsWith('image/')));");
  once('added.push(await prepareImage(file))', 'added.push(await (isZipFile(file) ? prepareZipAttachment(file) : prepareImage(file)))');
  once("  function imageButtonHtml(img) {", ["  function imageButtonHtml(img) {", '    if (img.kind === \'zip\') return `<span title="${esc(img.name || \'ZIP\')}" style="display:inline-block;max-width:100%;padding:8px 12px;border:1px solid var(--line-strong);border-radius:8px;overflow-wrap:anywhere">ZIP · ${esc(img.name || \'压缩包\')}</span>`;'].join('\n'));
  once('        <img src="${esc(img.dataUrl)}" alt="${esc(img.name || \'图片\')}">', '        ${img.kind === \'zip\' ? `<div style="height:100%;padding:10px 24px 10px 8px;display:flex;flex-direction:column;justify-content:center;gap:5px;overflow-wrap:anywhere;overflow:hidden"><b>ZIP</b><small>${esc(img.name || \'压缩包\')}</small></div>` : `<img src="${esc(img.dataUrl)}" alt="${esc(img.name || \'图片\')}">`}');
  once('aria-label="移除图片 ${esc(img.name || \'\')}"', 'aria-label="移除附件 ${esc(img.name || \'\')}"');
  once('({ id: i.id, name: i.name, mime: i.mime, dataUrl: i.dataUrl, width: i.width, height: i.height })', '({ id: i.id, ...(i.kind === \'zip\' ? {kind:\'zip\'} : {}), name: i.name, mime: i.mime, dataUrl: i.dataUrl, width: i.width, height: i.height })');
  once('({ name: i.name, dataUrl: i.dataUrl, mime: i.mime, width: i.width, height: i.height })', '({ name: i.name, ...(i.kind === \'zip\' ? {kind:\'zip\'} : {}), dataUrl: i.dataUrl, mime: i.mime, width: i.width, height: i.height })');
  once("    if (!img) return;\n    lastImageFocus", "    if (!img || img.kind === 'zip') return;\n    lastImageFocus");
  const attach = "    els.attachBtn.addEventListener('click', () => els.fileInput.click());";
  once(attach, "    els.fileInput.accept += ',.zip,application/zip,application/x-zip-compressed';\n    els.attachBtn.title = '添加附件（图片 / ZIP）';\n    els.attachBtn.setAttribute('aria-label', '添加附件');\n" + attach);
  once("items.filter((it) => it.type && it.type.startsWith('image/')).map((it) => it.getAsFile()).filter(Boolean)", "items.filter((it) => it.kind === 'file').map((it) => it.getAsFile()).filter((f) => isZipFile(f) || (f && f.type && f.type.startsWith('image/')))");
  once('拖入此处，展开预览后选段加入草稿。图片直接进入附件栏。','文档预览后可选段加入草稿；图片和 ZIP 压缩包直接进入附件栏。');
  once("note.textContent='待发图片 '","note.textContent='待发附件 '");
  once('  const failures = {',"  const failures = {\n    zip_upload:'ZIP 附件上传失败，远端是否支持 ZIP 尚未确认。请检查原生 Dot 后手动决定是否重试。',");
  // Preserve the original count and request-size limits; change the user-facing wording.
  src = src.replaceAll('本次最多 8 张图片，总大小请控制在 39 MB 内。','本次最多 8 个附件，总大小请控制在 39 MB 内。').replaceAll('最多添加 ${MAX_IMAGES} 张图片。','最多添加 ${MAX_IMAGES} 个附件。').replaceAll('图片对话','附件对话').replaceAll('图片消息','附件消息').replaceAll('这张图片无法添加。','此附件无法添加。').replaceAll('图片读取失败','附件读取失败').replaceAll('图片处理中','附件处理中').replaceAll('正在处理图片…','正在处理附件…');
  return eol === '\r\n' ? src.replace(/\n/g, '\r\n') : src;
}
module.exports = {patchApp};
