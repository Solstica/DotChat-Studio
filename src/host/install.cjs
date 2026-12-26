'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const {patch}=require('./patch.cjs'),base=require('./baselines.json');
const journal='data/studio-v6-backup/consolidated-v71.json';
const core=['server.mjs','public/index.html','public/app.js'];
const assetDir=path.join(__dirname,'../workspace');
const dest=f=>f.endsWith('.css')||f.endsWith('.js')?'public/'+f:f;
const names=[...core,...fs.readdirSync(assetDir).sort().map(dest)];
const protectedPaths=[...new Set([...names,...Object.keys(base.pr2),...Object.keys(base.v7),journal])];
const rawHash=s=>s===null?null:crypto.createHash('sha256').update(s).digest('hex');
const normHash=s=>s===null?null:rawHash(s.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trimEnd());
function guard(x,msg){if(!x)throw Error(msg)}
function install(root,mode='check'){
 root=path.resolve(root);
 guard(['check','apply','undo'].includes(mode),'unknown install mode');
 guard(Number(process.versions.node.split('.')[0])>=24,'Node 24 required');
 guard(fs.realpathSync(root)===root,'Use physical host directory');
 const at=f=>path.join(root,f),read=f=>fs.existsSync(at(f))?fs.readFileSync(at(f),'utf8'):null;
 function safe(f){
  let p=root;
  for(const x of f.split('/')){p=path.join(p,x);const st=fs.lstatSync(p,{throwIfNoEntry:false});guard(!st?.isSymbolicLink()&&!(st?.isFile()&&st.nlink!==1),'Unsafe link: '+f)}
 }
 for(const f of protectedPaths)safe(f);
 const take=()=>Object.fromEntries(names.map(f=>[f,read(f)]));
 const match=which=>Object.entries(base[which]).every(([f,h])=>normHash(read(f))===h);
 const before=take(),saved=read(journal);
 let after,baseline;
 if(saved!==null){
  const snap=JSON.parse(saved);guard(snap.format===1&&names.every(f=>Object.hasOwn(snap.before,f)&&Object.hasOwn(snap.after,f)),'Invalid installation snapshot');
  for(const f of names)guard(rawHash(before[f])===snap.after[f],'Installed file drift: '+f);
  if(mode!=='undo'){guard(match('v71'),'Final baseline invalid');return {state:'installed',baseline:snap.baseline}}
  baseline=snap.baseline;guard(['pr2','v7'].includes(baseline),'Invalid backup baseline');
  for(const f of names)guard(normHash(snap.before[f])===(base[baseline][f]??null),'Backup mismatch: '+f);
  after=snap.before;
 }else{
  guard(mode!=='undo','No consolidated installation snapshot; use original installer for older V7.1');
  if(match('v71'))return {state:'legacy-v71',baseline:'v71'};
  baseline=match('v7')?'v7':match('pr2')?'pr2':null;
  guard(baseline,'Unknown or locally modified baseline; no files changed. Requires PR #2 or V7.');
  for(const f of names)guard(normHash(before[f])===(base[baseline][f]??null),'Unexpected existing source file: '+f);
  after=Object.fromEntries(names.map(f=>[f,core.includes(f)?patch(f,before[f],baseline):fs.readFileSync(path.join(assetDir,path.basename(f)),'utf8')]));
  for(const f of names){
   guard(normHash(after[f])===base.v71[f],'Target hash mismatch: '+f);
   if(/\.(?:c?js|mjs)$/.test(f))cp.execFileSync(process.execPath,['--check','--input-type='+(f.endsWith('.mjs')?'module':'commonjs')],{input:after[f],stdio:['pipe','ignore','pipe']});
  }
  if(mode==='check')return {state:'ready',baseline};
  fs.writeFileSync(at(journal),JSON.stringify({format:1,baseline,before,after:Object.fromEntries(names.map(f=>[f,rawHash(after[f])]))}),{flag:'wx',mode:0o600});
 }
 const changed=[];
 function replace(f,s){
  safe(f);
  if(s===null){if(fs.existsSync(at(f)))fs.unlinkSync(at(f));return}
  const tmp=at(f)+'.studio-'+crypto.randomUUID()+'.tmp';
  fs.writeFileSync(tmp,s,{flag:'wx'});try{fs.renameSync(tmp,at(f))}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
 }
 try{for(const f of names){guard(rawHash(read(f))===rawHash(before[f]),'Concurrent modification: '+f);replace(f,after[f]);changed.push(f)}
  if(mode==='undo')fs.unlinkSync(at(journal));
 }catch(e){let recovered=true;for(const f of changed.reverse()){try{if(rawHash(read(f))!==rawHash(after[f]))throw Error();replace(f,before[f])}catch{recovered=false}}
  if(recovered&&mode!=='undo')fs.unlinkSync(at(journal));throw e
 }
 return {state:mode==='undo'?'restored':'installed',baseline};
}
module.exports={install};
