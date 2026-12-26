'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const patch=require('./route-patch.cjs');
const zip=require('./zip-backend.cjs');
const ui=require('./zip-frontend.cjs');
const manifest='data/studio-v6-backup/manifest.json';
const snap='data/studio-v6-backup/route-sync-v1.json';
const state='route-state.cjs';
const targets=['public/app.js','server.mjs','dot_subagent_server.cjs'];
const files=[...targets,state,manifest];
const hash=s=>s===null?null:crypto.createHash('sha256').update(s).digest('hex');
const read=f=>fs.existsSync(f)?fs.readFileSync(f,'utf8'):null;
const copy=(f,s)=>{if(s===null)fs.rmSync(f,{force:true});else fs.writeFileSync(f,s)};
function normalized(s,fn){const eol=s.includes('\r\n')?'\r\n':'\n';return fn(s.replace(/\r\n/g,'\n')).replace(/\n/g,eol)}
function checkSyntax(f,data){cp.execFileSync(process.execPath,['--check','--input-type='+(f.endsWith('.mjs')?'module':'commonjs')],{input:data})}
function main(){
 const mode=process.argv[2]||'--apply';
 if(process.argv.length>3||!['--check','--apply','--undo'].includes(mode))throw Error('Usage: node route-sync.cjs [--check|--undo]');
 const current=Object.fromEntries(files.map(f=>[f,read(f)]));
 if(current[manifest]===null)throw Error('请在已安装 Studio V6 的客户端根目录操作。');
 const m=JSON.parse(current[manifest]);
 for(const f of targets)if(hash(current[f])!==m[f]?.hash)throw Error('Local modifications: '+f+'（未覆盖）');
 let after;
 if(fs.existsSync(snap)){
  const saved=JSON.parse(read(snap));
  for(const f of files)if(!Object.hasOwn(saved.before||{},f)||saved.afterHashes?.[f]!==hash(current[f]))throw Error('接续更新后已有本地修改，停止：'+f);
  if(mode!=='--undo'){console.log('接续修复已安装且校验通过。');return}
  after=saved.before;
  const old=JSON.parse(after[manifest]);
  for(const f of targets)if(hash(after[f])!==old[f]?.hash)throw Error('备份校验失败：'+f);
 }else{
  if(mode==='--undo')throw Error('未找到接续修复备份。');
  if(current[state]!==null)throw Error('已有 route-state.cjs，未覆盖。');
  // Verify the exact preceding ZIP extension. Do not republish or transform the upstream host.
  if(zip.patchBridge(current['dot_subagent_server.cjs'])!==current['dot_subagent_server.cjs']||
     zip.patchServer(current['server.mjs'])!==current['server.mjs']||
     ui.patchApp(current['public/app.js'])!==current['public/app.js'])throw Error('请先运行本仓库 sync.cjs 安装 ZIP 修复，再运行 route-sync.cjs。');
  cp.execFileSync(process.execPath,[path.join(__dirname,'route-test.cjs')],{stdio:'inherit'});
  after={
   'public/app.js':normalized(current['public/app.js'],patch.patchApp),
   'server.mjs':normalized(current['server.mjs'],patch.patchServer),
   'dot_subagent_server.cjs':normalized(current['dot_subagent_server.cjs'],patch.patchBridge),
   [state]:read(path.join(__dirname,state))
  };
  for(const f of [...targets,state]){checkSyntax(f,after[f]);if(f!==state)m[f].hash=hash(after[f])}
  after[manifest]=JSON.stringify(m);
  if(mode==='--check'){console.log('接续修复兼容性、测试及语法检查通过，未修改客户端。');return}
  fs.writeFileSync(snap,JSON.stringify({before:current,afterHashes:Object.fromEntries(files.map(f=>[f,hash(after[f])]))}),{flag:'wx'});
 }
 try{for(const f of files)if(current[f]!==after[f])copy(f,after[f])}
 catch(e){for(const f of files)copy(f,current[f]);if(mode!=='--undo')fs.unlinkSync(snap);throw e}
 if(mode==='--undo')fs.unlinkSync(snap);
 console.log(mode==='--undo'?'已撤销接续修复；ZIP 修复和聊天记录保留。':'已修复代理接续，关闭后重启客户端并刷新。');
}
try{main()}catch(e){console.error(e.message);process.exitCode=1}
