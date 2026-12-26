'use strict';
function once(s,a,b){if(!s.includes(a)||s.indexOf(a)!==s.lastIndexOf(a))throw Error('找不到唯一源码锚点：'+a.slice(0,70));return s.replace(a,()=>b)}
function section(s,a,b,replacement){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<i)throw Error('源码范围不匹配：'+a.slice(0,65));return s.slice(0,i)+replacement+s.slice(j)}
function app(s){
 s=once(s,"}root.id='ds';root.setAttribute('aria-label','对话工作区');","}root.id='ds';root.hidden=true;root.setAttribute('aria-label','对话工作区');");
 s=section(s,' root.innerHTML=\x60<style>',' <section><div class="row"><b>任务进度',' root.innerHTML=\x60\n');
 s=section(s," const open=btn('工作区',()=>show(true));"," el('inspect').onclick=",` function show(on){
  if(on){if(window.DotV7Desk?.show)window.DotV7Desk.show('files');else if(window.DotV71Legacy)window.DotV71Legacy.pending='files';}
  else window.DotV7Desk?.close?.();
 }
`);
 s=once(s," const header=root.querySelector('header'),nav=make('nav'),diff=make('section'),guide=make('section','在「仓库」选择项目。复习读取已索引的 Markdown 和 TXT，按标题拆卡。旧索引请先 refresh。'),tree=make('section'),filterPath=make('input'),paths=make('div'),preview=make('div');"," const diff=make('section'),guide=make('section','在本页绑定仓库索引后，按标题拆分已提交的 Markdown 和 TXT 复习卡。旧索引请先 refresh。'),tree=make('section'),filterPath=make('input'),paths=make('div'),preview=make('div');");
 s=section(s," const style=make('style',\x60"," task.append(btn('导出耗时 JSON'",` root.append(tree,guide,diff);
 window.DotV71Legacy={root,files:[filesBox,art],repo:[gitBox,tree],study:[study,guide],chat:[task,branch],diff:[diff],pending:null};
 function tab6(i){
  const tab=['progress','files','study','study','diff'][i]||'files';
  if(window.DotV7Desk?.show)window.DotV7Desk.show(tab);else window.DotV71Legacy.pending=tab;
 }
`);
 // The new progress pane is the sole live-stage view. The legacy timer and
 // route values still update for compatibility and metrics, but no duplicate UI.
 s=once(s,'<section><div class="row"><b>任务进度</b><span data-k="status"></span></div>','<section><div class="row v71-oldstatus"><b>任务进度</b><span data-k="status"></span></div>');
 return s;
}
function html(s){
 s=once(s,'  <link rel="stylesheet" href="/v7-progress.css">','  <link rel="stylesheet" href="/v7-progress.css">\n  <link rel="stylesheet" href="/v71-shell.css">');
 return once(s,'  <script src="/v7-desk.js" defer></script>','  <script src="/v71-shell.js" defer></script>\n  <script src="/v7-desk.js" defer></script>');
}
function server(s){
 s=once(s,"import v7Routes from './v7-routes.cjs';","import v7Routes from './v7-routes.cjs';\nimport localShell from './v71-shell.cjs';");
 s=once(s,"    if (pathname.startsWith('/api/v7/') && await v7Routes.handle(req,res,url)) return;","    if (pathname.startsWith('/api/v71/shell/') && await localShell.handle(req,res,url)) return;\n    if(req.method==='GET' && ['/v71-shell.css','/v71-shell.js'].includes(pathname))return serveStatic(req,res,pathname);\n    if (pathname.startsWith('/api/v7/') && await v7Routes.handle(req,res,url)) return;");
 s=once(s,"process.on('SIGINT', () => { shutdown(); process.exit(0); });\nprocess.on('SIGTERM', () => { shutdown(); process.exit(0); });","let v71Stopping=false;\nasync function v71Shutdown(){if(v71Stopping)return;v71Stopping=true;try{await localShell.shutdown()}finally{shutdown();process.exit(0)}}\nprocess.on('SIGINT',v71Shutdown);\nprocess.on('SIGTERM',v71Shutdown);");
 return once(s,"  server.listen(UI_PORT, HOST, () => {","  server.listen(UI_PORT, HOST, () => {\n    localShell.announce();");
}
function routes(s){
 s=once(s,"const readOps=new Set(['repos','history','files','diff']),writeOps=new Set(['clone','update','commit']);","const readOps=new Set(['repos','history','files','diff','metadata','detail','tree','preview']),writeOps=new Set(['clone','update','commit','deepen']);");
 return s;
}
module.exports={app,html,server,routes};
