'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const patches=require('./patch.cjs'),base=require('../host/baselines.json'),stable=require('../host/install.cjs');
const journal='data/studio-v6-backup/v9-workspace-layer.json';
const core={'server.mjs':patches.server,'public/index.html':patches.html,'public/app.js':patches.app,'public/v7-desk.js':patches.desk};
const runtime={'studio-v9/git.cjs':'git.cjs','studio-v9/workspace.cjs':'workspace.cjs','studio-v9/host.cjs':'host.cjs','public/studio-v9.js':'ui.js'};
const names=[...Object.keys(core),...Object.keys(runtime)];
const hash=s=>s===null?null:crypto.createHash('sha256').update(s).digest('hex');
const normal=s=>s===null?null:hash(s.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trimEnd());
function guard(ok,msg){if(!ok)throw Error(msg)}
function install(root,mode){
 root=path.resolve(root);const real=fs.realpathSync(root);if((process.platform==='win32'?real.toLowerCase():real)!==(process.platform==='win32'?root.toLowerCase():root))throw Error('Use physical host directory');const at=f=>path.join(root,f),read=f=>fs.existsSync(at(f))?fs.readFileSync(at(f),'utf8'):null;
 function safe(f){let p=root;for(const part of f.split('/')){p=path.join(p,part);const st=fs.lstatSync(p,{throwIfNoEntry:false});guard(!st?.isSymbolicLink()&&!(st?.isFile()&&st.nlink!==1),'Unsafe link '+f)}}
 for(const f of [...names,...Object.keys(base.v71),journal])safe(f);
 const snap=read(journal);let before,after;
 if(snap!==null){
  const backup=JSON.parse(snap);guard(backup.format===1,'Unknown V9 manifest');before=Object.fromEntries(names.map(f=>[f,read(f)]));
  for(const f of names)guard(Object.hasOwn(backup.before,f)&&Object.hasOwn(backup.after,f)&&hash(before[f])===backup.after[f],'V9 source drift: '+f);
  for(const f of Object.keys(core))guard(normal(backup.before[f])===base.v71[f],'Backup source drift '+f);
  for(const f of Object.keys(runtime))guard(backup.before[f]===null,'V9 asset backup invalid');
  for(const [f,h] of Object.entries(base.v71))if(!Object.hasOwn(core,f))guard(normal(read(f))===h,'Stable source drift '+f);
  if(mode!=='undo'){for(const [f,src] of Object.entries(runtime))guard(hash(fs.readFileSync(path.join(__dirname,src),'utf8'))===hash(before[f]),'Use original V9 package for rollback before updating');return {state:'v9-installed'}}
  after=backup.before;
 }else{
  guard(mode!=='undo','No V9 install snapshot; nothing changed');
  const previous=stable.install(root,'check');
  if(previous.state==='ready'&&mode==='check')return {state:'ready',stable:previous,requires:['stable','v9']};
  if(previous.state==='ready')stable.install(root,'apply');
  for(const [f,h] of Object.entries(base.v71))guard(normal(read(f))===h,'V7.1 source drift '+f);
  before=Object.fromEntries(names.map(f=>[f,read(f)]));
  for(const f of Object.keys(runtime))guard(before[f]===null,'Existing V9 file '+f);
  after=Object.fromEntries(names.map(f=>{
   if(Object.hasOwn(runtime,f))return [f,fs.readFileSync(path.join(__dirname,runtime[f]),'utf8')];
   const s=before[f],out=core[f](s.replace(/\r\n/g,'\n'));return [f,s.includes('\r\n')?out.replace(/\n/g,'\r\n'):out]
  }));
  for(const f of names)if(/\.(?:c?js|mjs)$/.test(f))cp.execFileSync(process.execPath,['--check','--input-type='+(f.endsWith('.mjs')?'module':'commonjs')],{input:after[f],stdio:['pipe','ignore','pipe']});
  if(mode==='check')return {state:'ready',stable:previous};
  fs.mkdirSync(at('studio-v9'),{recursive:true});fs.writeFileSync(at(journal),JSON.stringify({format:1,before,after:Object.fromEntries(names.map(f=>[f,hash(after[f])]))}),{flag:'wx',mode:0o600});
 }
 const done=[];
 function replace(f,s){safe(f);if(s===null){if(fs.existsSync(at(f)))fs.unlinkSync(at(f));return}const tmp=at(f)+'.v9-'+crypto.randomUUID()+'.tmp';fs.writeFileSync(tmp,s,{flag:'wx'});try{fs.renameSync(tmp,at(f))}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}}
 try{for(const f of names){guard(hash(read(f))===hash(before[f]),'Source changed: '+f);replace(f,after[f]);done.push(f)}if(mode==='undo')fs.unlinkSync(at(journal))}
 catch(e){let ok=true;for(const f of done.reverse()){try{if(hash(read(f))!==hash(after[f]))throw Error();replace(f,before[f])}catch{ok=false}}if(ok&&mode!=='undo')fs.unlinkSync(at(journal));throw e}
 return {state:mode==='undo'?'v9-restored-to-v71':'v9-installed'};
}
module.exports={install};
