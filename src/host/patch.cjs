'use strict';
const v71=require('./v71-patch.cjs');
const assets=['v7-desk.css','v7-git.css','v7-progress.css','v7-git.js','v7-progress.js','v7-desk.js'];
function once(s,a,b){if(!s.includes(a)||s.indexOf(a)!==s.lastIndexOf(a))throw Error('Source anchor not unique: '+a.slice(0,70));return s.replace(a,()=>b)}
function v7(f,s){
 if(f==='server.mjs'){
  const i="import studioRepo from './studio-repo.cjs';",a="    if(req.method==='POST' && pathname==='/api/studio'){";
  s=once(s,i,i+"\nimport v7Routes from './v7-routes.cjs';");
  return once(s,a,"    if (pathname.startsWith('/api/v7/') && await v7Routes.handle(req,res,url)) return;\n    if (req.method==='GET' && "+JSON.stringify(assets.map(x=>'/'+x))+".includes(pathname)) return serveStatic(req,res,pathname);\n"+a);
 }
 if(f==='public/index.html'){
  const sheet='  <link rel="stylesheet" href="/styles.css">',app='  <script src="/app.js" defer></script>';
  s=once(s,sheet,[sheet,...assets.filter(x=>x.endsWith('.css')).map(x=>'  <link rel="stylesheet" href="/'+x+'">')].join('\n'));
  return once(s,app,[...assets.filter(x=>x.endsWith('.js')&&!x.includes('desk')).map(x=>'  <script src="/'+x+'" defer></script>'),app,'  <script src="/v7-desk.js" defer></script>'].join('\n'));
 }
 const a=' function tick(){';return once(s,a,a+"\n  window.DotStudioProgress?.update({current:state.current,jobs:state.jobs,pending:state.pending,health:state.health,sessions:state.sessions,submitting:state.submitting,preparing:state.preparing});");
}
function patch(f,s,base){
 const crlf=s.includes('\r\n');s=s.replace(/\r\n/g,'\n');
 if(base==='pr2')s=v7(f,s);
 s=({'server.mjs':v71.server,'public/index.html':v71.html,'public/app.js':v71.app}[f])(s);
 return crlf?s.replace(/\n/g,'\r\n'):s;
}
module.exports={patch};
