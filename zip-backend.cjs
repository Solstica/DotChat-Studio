// Guarded local extension transformations for Dot-super Studio V6.
// Existing image traffic, file endpoint, and polling are retained; ZIP is opaque.
'use strict';
const crypto=require('node:crypto');

function zipSignature(buf) {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b &&
    ((buf[2] === 3 && buf[3] === 4) || (buf[2] === 5 && buf[3] === 6));
}
function checkedZip(im) {
  const dataUrl = typeof im === 'string' ? im : im && im.dataUrl;
  if (!im || typeof im !== 'object' || im.kind !== 'zip') {
    if ((im && im.mime === 'application/zip') || (typeof dataUrl === 'string' && /^data:application\/(?:zip|x-zip-compressed)/i.test(dataUrl))) {
      throw Object.assign(new Error('ZIP附件标识无效'), {status:400});
    }
    if (typeof dataUrl === 'string' && /^data:image\//i.test(dataUrl)) {
      const start = dataUrl.indexOf(',');
      if (start > 0 && zipSignature(Buffer.from(dataUrl.slice(start+1).replace(/\s/g,'').slice(0,8),'base64'))) {
        throw Object.assign(new Error('ZIP不能伪装成图片附件'), {status:400});
      }
    }
    return null;
  }
  const fail = () => { throw Object.assign(new Error('ZIP附件无效：需为不超过8 MiB的ZIP文件、合法文件名和正确的MIME'),{status:400}); };
  if (typeof im.name !== 'string' || im.name.length > 120 || im.name.trim() !== im.name ||
      !/\.zip$/i.test(im.name) || im.name.length <= 4 ||
      /[\\/\x00-\x1f\x7f]/.test(im.name) || im.mime !== 'application/zip' ||
      typeof dataUrl !== 'string' || !dataUrl.startsWith('data:application/zip;base64,')) fail();
  const b64 = dataUrl.slice('data:application/zip;base64,'.length);
  if (b64.length === 0 || b64.length > Math.ceil(8 * 1024 * 1024 / 3) * 4 || b64.length % 4 !== 0) fail();
  const bytes = Buffer.from(b64, 'base64');
  if (bytes.length > 8 * 1024 * 1024 || bytes.toString('base64') !== b64 || !zipSignature(bytes)) fail();
  return {bytes, name:im.name, mime:im.mime, kind:'zip', dataUrl};
}

const helpers = zipSignature.toString()+'\n'+checkedZip.toString()+'\n\n';
function once(src,from,to,label) {
  const i = src.indexOf(from);
  if(i<0 || src.indexOf(from,i+from.length)>=0) throw Error('ZIP backend patch: unexpected source for '+label);
  return src.slice(0,i)+to+src.slice(i+from.length);
}
function rewrite(source,kind,fn) {
  const eol=source.includes('\r\n')?'\r\n':'\n';
  const normalized=source.replace(/\r\n/g,'\n');
  const tag='// Dot Studio ZIP backend v1 '+kind+' SHA256: ';
  const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
  const at=normalized.indexOf(tag);
  if(at>=0){
    const remainder=normalized.slice(at+tag.length);
    const body=normalized.slice(0,at-1);
    if(at===0||normalized[at-1]!=='\n'||!(/^[0-9a-f]{64}\n$/.test(remainder))||hash(body)!==remainder.trim()){
      throw Error('ZIP backend patch: version marker or source digest mismatch for '+kind);
    }
    return source;
  }
  const result=fn(normalized);
  return (result+'\n'+tag+hash(result)+'\n').replace(/\n/g,eol);
}
function patchServer(source) {
  return rewrite(source,'server', s => {
    const replace = (a,b,l) => { s=once(s,a,b,l); };
    replace('function cleanImageInputs(images) {',helpers+'function cleanImageInputs(images) {','server input helper');
    replace("  if (!Array.isArray(images)) return [];\n  const out = [];\n  for (const im of images.slice(0, 8)) {",
      "  if (images == null) return [];\n  if (!Array.isArray(images) || images.length > 8) throw Object.assign(new Error('最多8个附件'),{status:400});\n  const out = [];\n  for (const im of images) {\n    const zip=checkedZip(im);\n    if(zip){out.push({id:crypto.randomUUID(),name:zip.name,mime:zip.mime,kind:zip.kind,dataUrl:zip.dataUrl});continue;}",'server validate inputs');
    replace("'image/gif': 'gif' };","'image/gif': 'gif', 'application/zip':'zip' };",'local zip file extension');
    replace("        if (img.file) lines.push(`![${img.name || '图片'}](media/${img.file})`);\n        else lines.push(`[图片${img.name ? '：' + img.name : ''}]`);",
      "        if(img.kind==='zip'){\n          const name=String(img.name||'ZIP').replace(/[\\[\\]\\\\]/g,'\\\\$&');\n          lines.push(img.file ? `[ZIP附件：${name}](media/${img.file})` : `[ZIP附件：${name}]`);\n        }else if (img.file) lines.push(`![${img.name || '图片'}](media/${img.file})`);\n        else lines.push(`[图片${img.name ? '：' + img.name : ''}]`);",'markdown zip link');
    replace('function buildTaskPrompt(session, text, imageCount, packet) {','function buildTaskPrompt(session, text, imageCount, packet, zipCount=0) {','prompt count');
    replace("(text && text.trim() ? text.trim() : '请看图片，并回应图片内容。')",
      "(text && text.trim() ? text.trim() : zipCount ? '请查看附件并回应附件内容。' : '请看图片，并回应图片内容。')",'zip only prompt');
    replace("  if (imageCount > 0) {\n    parts.push(`当前用户附带了 ${imageCount} 张图片。请先查看图片；在交给子代理的任务中，必须用文字完整描述与当前问题相关的图片内容（子代理只能看到文字）。`);\n  }",
      "  if (imageCount > 0) {\n    parts.push(`当前用户附带了 ${imageCount} 张图片。请先查看图片；在交给子代理的任务中，必须用文字完整描述与当前问题相关的图片内容（子代理只能看到文字）。`);\n  }\n  if(zipCount>0)parts.push(`当前用户附带了 ${zipCount} 个原始ZIP文件。请先核实能否访问附件及其内容；不得把上传成功视为已读取，不得臆造内容。实际读取后将与问题有关的内容交给子代理；无法读取则明确说明。`);",'zip prompt guidance');
    replace('buildTaskPrompt(session, text, images.length, packet)',
      "buildTaskPrompt(session, text, images.filter(i=>i.kind!=='zip').length, packet, images.filter(i=>i.kind==='zip').length)",'prompt accurate counts');
    replace('图片无效或超过限制，请重新选择。','附件无效或超过限制，请重新选择。','input error');
    replace('附件总大小超过限制，请减少图片。','附件总大小超过限制，请减少附件。','body error wording');
    replace('images: images.map((i) => i.dataUrl),',"images: images.map(i=>i.kind==='zip'?{kind:i.kind,name:i.name,mime:i.mime,dataUrl:i.dataUrl}:i.dataUrl),",'zip metadata transport');
    replace("      if (!health.ready) throw new Error('Dot backend unavailable');",
      "      if (!health.ready) throw new Error('Dot backend unavailable');\n      if(images.some(i=>i.kind==='zip')&&health.info?.supportsZipAttachments!==true)throw Object.assign(new Error('ZIP bridge unsupported'),{reason:'zip_upload'});",'old local bridge guard');
    replace("/HTTP 40[13]/.test(detail) ? 'login' : 'bridge';",
      "/HTTP 40[13]/.test(detail) ? 'login' : /^ZIP upload:/.test(detail) ? 'zip_upload' : 'bridge';",'zip failure classification');
    replace("(e.message || '消息不能为空') : '子代理暂时没有返回结果，请稍后再试。';",
      "(e.message || '消息不能为空') : e.reason==='zip_upload' ? 'ZIP上传未完成或未获确认。请检查远端支持情况，不要自动重复发送。' : '子代理暂时没有返回结果，请稍后再试。';",'sync failure hint');
    return s;
  });
}
function patchBridge(source) {
  return rewrite(source,'bridge', s => {
    const replace=(a,b,l)=>{s=once(s,a,b,l);};
    replace('async function uploadRoomFile(image) {',helpers+'async function uploadRoomFile(image) {','bridge input helper');
    replace("  const dataUrl = typeof image === 'string' ? image : image && image.dataUrl;\n  const name = (typeof image === 'object' && image && image.name) ? String(image.name).slice(0, 120) : 'image';",
      "  const zip=checkedZip(image);\n  const dataUrl = typeof image === 'string' ? image : image && image.dataUrl;\n  const name = zip?zip.name:(typeof image === 'object' && image && image.name) ? String(image.name).slice(0, 120) : 'image';",'bridge filename');
    replace("  if (typeof dataUrl !== 'string' || !/^data:image\\//i.test(dataUrl)) throw new Error('invalid image data');\n  const m = /^data:(image\\/[a-z0-9.+-]+);base64,([\\s\\S]+)$/i.exec(dataUrl);\n  if (!m) throw new Error('invalid image data URL');\n  const mime = m[1].toLowerCase();",
      "  if (!zip && (typeof dataUrl !== 'string' || !/^data:image\\//i.test(dataUrl))) throw new Error('invalid image data');\n  const m = zip?null:/^data:(image\\/[a-z0-9.+-]+);base64,([\\s\\S]+)$/i.exec(dataUrl);\n  if (!zip && !m) throw new Error('invalid image data URL');\n  const mime = zip?zip.mime:m[1].toLowerCase();",'bridge MIME');
    replace('  const fileName = /\\.(png|jpe?g|webp|gif)$/i.test(name)',
      '  const fileName = zip?zip.name:/\\.(png|jpe?g|webp|gif)$/i.test(name)','bridge zip filename');
    replace("new Blob([Buffer.from(m[2], 'base64')], { type: mime })",
      "new Blob([zip?zip.bytes:Buffer.from(m[2], 'base64')], { type: mime })",'bridge original binary');
    replace('if (r.status >= 400) throw new Error(`dot image upload failed: HTTP ${r.status}`);',
      "if (zip ? (r.status < 200 || r.status >= 300) : r.status >= 400) throw new Error(`dot ${zip?'ZIP':'image'} upload failed: HTTP ${r.status}`);",'upload status');
    replace("  if (!id) throw new Error('dot image upload returned no file id');",
      "  if (zip ? typeof id!=='string'||!id.trim() : !id) throw new Error(`dot ${zip?'ZIP':'image'} upload returned no file id`);",'zip valid file id');
    replace("  return { id, name: fileName, mime };","  return { id, name: fileName, mime, ...(zip?{kind:'zip'}:{}) };",'uploaded kind');
    replace('  const imageInputs = Array.isArray(opts.images) ? opts.images.slice(0, 8) : [];',
      "  if(opts.images!=null&&(!Array.isArray(opts.images)||opts.images.length>8))throw new Error('invalid attachment count');\n  const imageInputs = Array.isArray(opts.images) ? opts.images : [];\n  for(const im of imageInputs)checkedZip(im);",'validate all ZIPs before upload');
    replace("      throw new Error('image upload: ' + String(e && e.message || e));",
      "      if(im?.kind==='zip'){\n        const message=String(e&&e.message||e);\n        const status=/^dot ZIP upload failed: HTTP ([1-5]\\d\\d)$/.exec(message);\n        throw new Error('ZIP upload: '+(status?'HTTP '+status[1]:'failed or unconfirmed'));\n      }\n      throw new Error('image upload: ' + String(e && e.message || e));",'zip failure classification');
    replace("  const imageInstruction = hasImages\n    ? '这条消息带有图片附件。请先查看这些图片（可以使用工具查看附件），把握与任务相关的图片内容，并把完整的文字描述写进交给子代理的任务；子代理只能看到文字。'\n    : '';",
      "  const zipCount=attachments.filter(a=>a.kind==='zip').length;\n  const pictureCount=attachments.length-zipCount;\n  const imageInstruction=[pictureCount?'这条消息带有图片附件。请先查看图片，把握与任务相关的内容并将实际描述写进子代理任务。':'',zipCount?'这条消息带有原始ZIP文件附件。请尝试通过可用的附件工具读取与任务有关的内容，并将已读取内容转述给子代理。若无法访问或读取，明确说明，不得编造，不得把上传成功当作已读取。':''].filter(Boolean).join('\\n');",'bridge zip guidance');
    for(const [a,b,l] of [
      ['以及根代理对图片附件的文字描述','以及根代理实际读取的附件内容','nested attachment text'],
      ['除了查看图片附件、调用 spawn_agent 和等待子代理外','除了查看附件、调用 spawn_agent 和等待子代理外','nested attachment permissions'],
      ['以及图片描述','以及实际读取的附件内容','single/multiple attachment content']
    ]){
      if(l.startsWith('single/')){
        // There are two independent branches with the exact same fragment.
        if(s.split(a).length!==3)throw Error('ZIP backend patch: unexpected source for '+l);
        s=s.replaceAll(a,b);
      }else if(l==='nested attachment permissions'){
        if(s.split(a).length!==3)throw Error('ZIP backend patch: unexpected source for '+l);
        s=s.replaceAll(a,b);
      }else replace(a,b,l);
    }
    replace('supportsImages: true, supportsPerRequestOptions: true,','supportsImages: true, supportsZipAttachments: true, supportsPerRequestOptions: true,','local transport capability');
    return s;
  });
}
module.exports={patchServer,patchBridge,checkedZip};
