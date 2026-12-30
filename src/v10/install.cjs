'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const v9=require('../v9/install.cjs');
const base=require('../host/baselines.json');
const journal='data/studio-v6-backup/v10-memory-layer.json';
const v9Journal='data/studio-v6-backup/v9-workspace-layer.json';
const migrationDb='data/studio-v9-workspace/workspace.sqlite';
const core=['server.mjs','public/studio-v9.js','dot_subagent_server.cjs','public/app.js','v7-git.cjs','public/v7-git.js'];
const runtime=['runtime','host','queue','worker','resolver','memory','projects'].map(f=>'studio-v10/'+f+'.cjs');
const fullNames=[...core,...runtime];
const hash=s=>s===null?null:crypto.createHash('sha256').update(s).digest('hex');
const normal=s=>s===null?null:hash(s.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trimEnd());
const guard=(ok,msg)=>{if(!ok)throw Error(msg)};
function install(root,mode){
 let names=[...fullNames];
 guard(['check','apply','undo'].includes(mode),'Unknown V10 install mode');
 root=path.resolve(root);const real=fs.realpathSync(root);
 guard((process.platform==='win32'?real.toLowerCase():real)===(process.platform==='win32'?root.toLowerCase():root),'Use physical host directory');
 const at=f=>path.join(root,...f.split('/'));
 function safe(f){let p=root;for(const part of f.split('/')){p=path.join(p,part);const st=fs.lstatSync(p,{throwIfNoEntry:false});guard(!st?.isSymbolicLink()&&!(st?.isFile()&&st.nlink!==1),'Unsafe path '+f)}}
 function read(f){safe(f);return fs.existsSync(at(f))?fs.readFileSync(at(f),'utf8'):null}
 function replace(f,s){safe(f);if(s===null){if(fs.existsSync(at(f)))fs.unlinkSync(at(f));return}const tmp=at(f)+'.v10-'+crypto.randomUUID()+'.tmp';fs.writeFileSync(tmp,s,{flag:'wx',mode:0o600});try{fs.renameSync(tmp,at(f))}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}}
 function verifyV9(before){
  const j=JSON.parse(read(v9Journal)||'null');
  guard(j?.format===1,'Verified V9 manifest required');
  const overrides=new Set(core);
  for(const [f,h] of Object.entries(base.v71)){
   if(Object.hasOwn(j.before,f)){
    guard(normal(j.before[f])===h,'V9 original source drift: '+f);
   }else guard(normal(overrides.has(f)&&Object.hasOwn(before,f)?before[f]:read(f))===h,'Stable source drift: '+f)
  }
  const v9Files=['server.mjs','public/index.html','public/app.js','public/v7-desk.js','studio-v9/git.cjs','studio-v9/workspace.cjs','studio-v9/host.cjs','public/studio-v9.js'];
  for(const f of v9Files)guard(Object.hasOwn(j.after,f)&&hash(overrides.has(f)&&Object.hasOwn(before,f)?before[f]:read(f))===j.after[f],'V9 source drift: '+f);
 }
 function payload(before){
  const patch=require('./patch.cjs');
  const original=before['server.mjs'];
  guard(typeof original==='string'&&typeof before['public/studio-v9.js']==='string','Missing V9 assets');
  let server=patch.server(original.replace(/\r\n/g,'\n'));
  if(original.includes('\r\n'))server=server.replace(/\n/g,'\r\n');
  let bridge=patch.bridge(before['dot_subagent_server.cjs'].replace(/\r\n/g,'\n'));
  if(before['dot_subagent_server.cjs'].includes('\r\n'))bridge=bridge.replace(/\n/g,'\r\n');
  let app=patch.app(before['public/app.js'].replace(/\r\n/g,'\n'));
  if(before['public/app.js'].includes('\r\n'))app=app.replace(/\n/g,'\r\n');
  const gp=require('./git-patch.cjs');
  const adapt=(f,fn)=>{const raw=before[f],out=fn(raw.replace(/\r\n/g,'\n'));return raw.includes('\r\n')?out.replace(/\n/g,'\r\n'):out};
  const out={'v7-git.cjs':adapt('v7-git.cjs',gp.backend),'public/v7-git.js':adapt('public/v7-git.js',gp.frontend),'server.mjs':server,'dot_subagent_server.cjs':bridge,'public/app.js':app,'public/studio-v9.js':fs.readFileSync(path.join(__dirname,'ui.js'),'utf8')};
  for(const f of runtime)out[f]=fs.readFileSync(path.join(__dirname,path.basename(f)),'utf8');
  for(const f of fullNames)cp.execFileSync(process.execPath,['--check','--input-type='+(f.endsWith('.mjs')?'module':'commonjs')],{input:out[f],stdio:['pipe','ignore','pipe']});
  return out;
 }
 function backupDatabase(){
  for(const f of [migrationDb,migrationDb+'-wal',migrationDb+'-shm'])safe(f);
  if(!fs.existsSync(at(migrationDb)))return null;
  guard(fs.statSync(at(migrationDb)).isFile(),'Invalid workspace database');
  const backupDir='data/studio-v6-backup/v10-private-backups';safe(backupDir);
  fs.mkdirSync(at(backupDir),{recursive:true,mode:0o700});
  if(process.platform!=='win32')guard((fs.statSync(at(backupDir)).mode&0o077)===0,'Private backup directory permissions must be owner-only');
  const f=backupDir+'/preupgrade-'+crypto.randomUUID()+'.sqlite';
  safe(f);const {DatabaseSync}=require('node:sqlite');
  // VACUUM INTO obtains a coherent SQLite snapshot (including committed WAL data).
  // Never read message rows or expose their contents. Backup is locally retained; rollback never overwrites current data.
  const db=new DatabaseSync(at(migrationDb),{readOnly:true});
  try{db.prepare('VACUUM INTO ?').run(at(f));if(process.platform!=='win32')fs.chmodSync(at(f),0o600)}
  finally{db.close()}
  return f;
 }
 for(const f of [...names,journal,v9Journal,migrationDb])safe(f);
 const old=read(journal);
 let before,after,backup=null,createdV9=false;
 if(old!==null){
  const j=JSON.parse(old);
  const previous=fullNames.filter(f=>!['v7-git.cjs','public/v7-git.js'].includes(f));
  const legacyNames=[previous,previous.filter(f=>f!=='studio-v10/projects.cjs')].find(list=>j?.format===1&&Object.keys(j.before||{}).length===list.length&&Object.keys(j.after||{}).length===list.length&&list.every(f=>Object.hasOwn(j.before,f)&&Object.hasOwn(j.after,f)));
  const legacy=!!legacyNames;if(legacy){if(!legacyNames.includes('studio-v10/projects.cjs'))guard(read('studio-v10/projects.cjs')===null,'Unexpected new runtime in previous package');names=legacyNames}
  guard(j?.format===1&&Object.keys(j.before||{}).length===names.length&&Object.keys(j.after||{}).length===names.length,'Unknown V10 manifest');
  for(const f of names){
   guard(Object.hasOwn(j.before,f)&&/^[a-f0-9]{64}$/.test(j.after[f]),'Incomplete V10 manifest: '+f);
   if(runtime.includes(f))guard(j.before[f]===null,'Invalid V10 runtime backup: '+f);
  }
  verifyV9(j.before);
  const current=Object.fromEntries(names.map(f=>[f,read(f)]));
  for(const f of names)guard(hash(current[f])===hash(j.before[f])||hash(current[f])===j.after[f],'V10 source drift: '+f);
  const complete=names.every(f=>hash(current[f])===j.after[f]);
  if(mode!=='undo'){
   guard(complete,'Interrupted upgrade/rollback; run rollback before retrying');
   const preflight=legacy?Object.fromEntries(fullNames.map(f=>[f,Object.hasOwn(j.before,f)?j.before[f]:read(f)])):j.before;
   const expected=payload(preflight);
   const same=!legacy&&names.every(f=>hash(expected[f])===j.after[f]);
   if(!same){
    if(mode==='check')return {state:'v10-upgrade-required',backup:j.databaseBackup||null,data_preserved:true};
    // Only exact validated old/new assets are reversible; never overwrite a drifted host.
    install(root,'undo');return install(root,'apply')
   }
   return {state:'v10-installed',backup:j.databaseBackup||null,data_preserved:true};
  }
  before=current;after=j.before;backup=j.databaseBackup||null;
 }else{
  guard(mode!=='undo','No V10 install snapshot; nothing changed');
  const result=v9.install(root,'check');
  if(result.state!=='v9-installed'){
   if(mode==='check')return {state:'ready',requires:['stable','v9','v10']};
   v9.install(root,'apply');createdV9=true;
  }
  try{
   before=Object.fromEntries(names.map(f=>[f,read(f)]));
   for(const f of runtime)guard(before[f]===null,'Existing V10 asset: '+f);
   verifyV9(before);after=payload(before);
   if(mode==='check')return {state:'ready',baseline:'v9-installed',database_backup_required:fs.existsSync(at(migrationDb))};
   backup=backupDatabase();
   safe('studio-v10');fs.mkdirSync(at('studio-v10'),{recursive:true});
   fs.writeFileSync(at(journal),JSON.stringify({format:1,before,after:Object.fromEntries(names.map(f=>[f,hash(after[f])])),databaseBackup:backup}),{flag:'wx',mode:0o600});
  }catch(e){if(createdV9){try{v9.install(root,'undo')}catch{}}throw e}
 }
 const done=[];
 try{
  for(const f of names){guard(hash(read(f))===hash(before[f]),'Concurrent source change: '+f);replace(f,after[f]);done.push(f)}
  if(mode==='undo')fs.unlinkSync(at(journal));
 }catch(e){
  let ok=true;
  for(const f of done.reverse())try{guard(hash(read(f))===hash(after[f]),'Concurrent source change');replace(f,before[f])}catch{ok=false}
  if(ok&&mode!=='undo'){fs.unlinkSync(at(journal));if(createdV9)v9.install(root,'undo')}
  throw e;
 }
 return {state:mode==='undo'?'v10-restored-to-v9':'v10-installed',backup,data_preserved:true};
}
module.exports={install};
