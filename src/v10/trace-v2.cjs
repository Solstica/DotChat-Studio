'use strict';
// Recognize only the exact two overlays produced by dot-bridge-check-v2.cjs.
// We never execute this diagnostic, trust marker strings alone, bypass a
// baseline hash, or upload logs. The original installer must pass on an
// isolated source-only copy before either live host file can change.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const base=require('../host/baselines.json');
const NAMES=['server.mjs','dot_subagent_server.cjs'],DIR='data/bridge-check-v2-backup';
// Both literal variants were calculated by running the original patch
// function with LF and Windows CRLF script source. No generic whitespace
// normalization or acceptance of arbitrary edited diagnostic code.
const FINGERPRINTS=[
 [[2519,'a4c1d7325ce022c360b449ddb93161a45620a6a7fc88aea8c457c743314aacc9'],[2552,'0699a52186eead9706ed3f5b0e4cc34a906cf685240bb455c9da93179ede4e59']],
 [[2523,'131cd9ef2f89dbc236078cd5278c9fa82e84e2feef93c6a0f13ecc76e87bfb04'],[2556,'9cbe11391b1a29111160ac543c610cbb6d228110f66564317e03a93cb9da0b8f']]
],MARK='/*dot-trace-v2*/';
const JOURNALS=['data/studio-v6-backup/consolidated-v71.json','data/studio-v6-backup/v9-workspace-layer.json','data/studio-v6-backup/v10-memory-layer.json'];
const SOURCE_FILES=[...new Set([...Object.keys(base.pr2),...Object.keys(base.v7),...Object.keys(base.v71),...JOURNALS,
 'studio-v9/git.cjs','studio-v9/workspace.cjs','studio-v9/host.cjs','public/studio-v9.js',
 ...['runtime','host','queue','worker','resolver','memory','projects'].map(f=>'studio-v10/'+f+'.cjs')])];
const hash=s=>s===null?null:crypto.createHash('sha256').update(s).digest('hex');
const guard=(x,m)=>{if(!x)throw Error(m)};
function access(root){
 root=path.resolve(root);const real=fs.realpathSync(root);guard((process.platform==='win32'?real.toLowerCase():real)===(process.platform==='win32'?root.toLowerCase():root),'Use physical host directory');
 function safe(f){let p=root;for(const x of f.split('/')){p=path.join(p,x);const st=fs.lstatSync(p,{throwIfNoEntry:false});guard(!st?.isSymbolicLink()&&!(st?.isFile()&&st.nlink!==1),'Unsafe path '+f)}return p}
 function read(f){const p=safe(f);if(!fs.existsSync(p))return null;guard(fs.statSync(p).isFile(),'Expected regular source file: '+f);return fs.readFileSync(p,'utf8')}
 return {root,safe,read}
}
function exactOverlay(current,original,i){
 if(typeof original!=='string'||typeof current!=='string'||original.includes(MARK)||!FINGERPRINTS[i])return false;
 const size=current.length-original.length,known=FINGERPRINTS[i].find(x=>x[0]===size);if(!known)return false;
 // This prefix expression and overlay byte hashes are pinned to the original
 // diagnostic script, including its LF insertion on CRLF source files.
 const prefix=original.match(/^\uFEFF?(?:#![^\n]*\n)?(?:\s*["']use strict["'];)?/)[0],n=prefix.length;
 const overlay=current.slice(n,n+size);
 return current.slice(0,n)===original.slice(0,n)&&current.slice(n+size)===original.slice(n)&&hash(overlay)===known[1]
}
function inspection(root){
 const io=access(root),curr=NAMES.map(io.read),marked=curr.map(x=>!!x?.includes(MARK));
 const present=fs.existsSync(io.safe(DIR));let original=[null,null],record=null,dirExact=false;
 if(present){
  guard(fs.statSync(io.safe(DIR)).isDirectory(),'Trace V2 backup must be a directory');
  dirExact=JSON.stringify(fs.readdirSync(io.safe(DIR)).sort())===JSON.stringify([...NAMES,'hash.json'].sort());
  original=NAMES.map(f=>io.read(DIR+'/'+f));
  const manifest=io.read(DIR+'/hash.json');try{record=JSON.parse(manifest)}catch{}
 }
 const validRecord=Array.isArray(record)&&record.length===2&&record.every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x));
 const files=NAMES.map((file,i)=>({file,marker:marked[i],backup_present:original[i]!==null,recorded_hash_matches:validRecord&&hash(curr[i])===record[i],exact_overlay:exactOverlay(curr[i],original[i],i)}));
 return {io,curr,original,present,files,marked,dirExact,recognized:present&&dirExact&&validRecord&&files.every(f=>f.marker&&f.backup_present&&f.recorded_hash_matches&&f.exact_overlay)}
}
function status(root){
 const x=inspection(root),read=x.io.read;
 const matches={};
 for(const [label,file] of [['v9',JOURNALS[1]],['v10',JOURNALS[2]]]){
  let j=null;try{j=JSON.parse(read(file))}catch{}
  matches[label]={manifest_present:!!j,current_server_matches:!!j?.after?.['server.mjs']&&hash(x.curr[0])===j.after['server.mjs'],diagnostic_original_server_matches:!!j?.after?.['server.mjs']&&hash(x.original[0])===j.after['server.mjs']};
  // Source-drift diagnostics may be safely pasted into chat. Expose only
  // boolean equality and edit-run sizes, never source fragments or raw logs.
  try{
   const raw=j.before['server.mjs'],patch=require(label==='v9'?'../v9/patch.cjs':'./patch.cjs');
   let expected=patch.server(raw.replace(/\r\n/g,'\n'));if(raw.includes('\r\n'))expected=expected.replace(/\n/g,'\r\n');
   if(hash(expected)===j.after['server.mjs']&&typeof x.curr[0]==='string'){
    const current=x.curr[0],norm=t=>t.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trimEnd();let pre=0,post=0;
    while(pre<Math.min(current.length,expected.length)&&current[pre]===expected[pre])pre++;
    while(post<Math.min(current.length,expected.length)-pre&&current.at(-1-post)===expected.at(-1-post))post++;
    matches[label].server_difference={normalized_matches:norm(current)===norm(expected),expected_chars:expected.length,current_chars:current.length,common_prefix_chars:pre,common_suffix_chars:post};
   }
  }catch{}
 }
 return {state:x.recognized?'known-trace-v2':x.marked.some(Boolean)?'unverified-trace-or-source-drift':x.present?'backup-present-no-marker':'no-trace-v2',backup_present:x.present,backup_exact_files:x.dirExact,files:x.files,installer_manifests:matches};
}
function detect(root){
 const x=inspection(root);
 if(!x.marked.some(Boolean))return null;
 guard(x.recognized,'Trace V2 marker found but original backup/recorded hash/exact overlay mismatch; no files changed. Run trace-status.');
 return x
}
function copyForCheck(x,dest){
 for(const f of SOURCE_FILES){
  const i=NAMES.indexOf(f),s=i>=0?x.original[i]:x.io.read(f);
  if(s===null)continue;
  const out=path.join(dest,...f.split('/'));fs.mkdirSync(path.dirname(out),{recursive:true,mode:0o700});fs.writeFileSync(out,s,{flag:'wx',mode:0o600});
 }
}
function preflight(x){
 const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'studio-trace-preflight-'));
 try{copyForCheck(x,dir);return require('./install.cjs').install(dir,'check')}
 finally{fs.rmSync(dir,{force:true,recursive:true,maxRetries:2})}
}
function detach(x){
 guard(x.recognized,'Unverified trace V2; no files changed');
 // Preflight is repeated immediately for this exact original snapshot and ALL
 // known source-layer files; it calls the unchanged V9/V10 hash validator.
 const underlying=preflight(x),{io}=x;
 const storage=io.safe('data/studio-v6-backup');fs.mkdirSync(storage,{recursive:true,mode:0o700});
 const archive=fs.mkdtempSync(path.join(storage,'bridge-check-v2-detached-'));
 const rel=path.relative(io.root,archive).split(path.sep).join('/');
 const record={format:1,source:'exact dot-bridge-check-v2',state:'prepared',original:NAMES.map((f,i)=>({file:f,sha256:hash(x.original[i]),traced_sha256:hash(x.curr[i])}))};
 function write(f,s){const p=path.join(archive,f);fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o700});fs.writeFileSync(p,s,{flag:'wx',mode:0o600})}
 for(let i=0;i<NAMES.length;i++){write('before/'+NAMES[i],x.curr[i]);write('original/'+NAMES[i],x.original[i])}write('manifest.json',JSON.stringify(record,null,2));
 function replace(f,value,expected){
  guard(hash(io.read(f))===hash(expected),'Concurrent source change: '+f);
  const dest=io.safe(f),tmp=dest+'.trace-detach-'+crypto.randomUUID()+'.tmp';
  fs.writeFileSync(tmp,value,{flag:'wx',mode:0o600});try{fs.renameSync(tmp,dest)}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
 }
 const done=[];
 try{
  // Read-only recheck including the original diagnostic backup directory; it
  // must still be the identical backup used by the preflight.
  const latest=detect(io.root);guard(latest&&latest.curr.every((s,i)=>s===x.curr[i]&&latest.original[i]===x.original[i]),'Diagnostic state changed; source untouched');
  for(let i=0;i<NAMES.length;i++){replace(NAMES[i],x.original[i],x.curr[i]);done.push(i)}
  // Preserve rather than delete the old diagnostic backup. The original
  // --install can be run after the new host is installed; logs remain intact.
  fs.renameSync(io.safe(DIR),path.join(archive,'diagnostic-backup'));
 }catch(e){
  let recovered=true;for(const i of done.reverse())try{replace(NAMES[i],x.curr[i],x.original[i])}catch{recovered=false}
  throw Error((recovered?'Trace detach stopped; exact prior source restored. ':'Trace detach interrupted; preserve both sources, do not overwrite. ')+ 'Local archive: '+rel+'; '+e.message)
 }
 try{write('detached.json',JSON.stringify({state:'detached',original_backup:'diagnostic-backup'},null,2))}catch{}
 return {recognized:true,archive:rel,underlying:underlying.state,logs_preserved:true}
}
module.exports={status,detect,preflight,detach,exactOverlay,copyForCheck};
