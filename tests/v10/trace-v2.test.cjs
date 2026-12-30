'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),cp=require('node:child_process');
const trace=require('../../src/v10/trace-v2.cjs'),patch=require('./trace-v2-fixture.cjs'),base=require('../../src/host/baselines.json'),{Workspace}=require('../../src/v9/workspace.cjs');
const names=['server.mjs','dot_subagent_server.cjs'],backup='data/bridge-check-v2-backup',hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const tmp=t=>{const r=fs.mkdtempSync(path.join(os.tmpdir(),'studio-trace 中文 '));t.after(()=>fs.rmSync(r,{recursive:true,force:true,maxRetries:3}));return r};
const write=(r,f,s)=>{fs.mkdirSync(path.dirname(path.join(r,f)),{recursive:true});fs.writeFileSync(path.join(r,f),s)};
const read=(r,f)=>fs.readFileSync(path.join(r,f),'utf8');
function inject(r){
 const original=names.map(f=>read(r,f)),after=original.map(patch);
 names.forEach((f,i)=>{write(r,backup+'/'+f,original[i]);write(r,f,after[i])});write(r,backup+'/hash.json',JSON.stringify(after.map(hash)));return {original,after}
}
const call=(root,op)=>cp.execFileSync(process.execPath,[path.join(__dirname,'../../studio.cjs'),op,root],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
test('exact known overlays, including BOM, shebang and mixed CRLF; redacted status never returns source',t=>{
 const r=tmp(t);write(r,names[0],"\uFEFF#!/usr/bin/env node\r\n'use strict';\r\n// SYNTHETIC_SOURCE_NOT_OUTPUT\r\n");write(r,names[1],"'use strict';\r\n// other\r\n");const {original,after}=inject(r);
 assert(trace.detect(r).recognized);assert.equal(trace.exactOverlay(after[0],original[0],0),true);assert.equal(trace.exactOverlay(after[1],original[1],1),true);
 const fixture=fs.readFileSync(path.join(__dirname,'trace-v2-fixture.cjs'),'utf8').replace(/\n/g,'\r\n'),vm=require('node:vm'),box={module:{exports:{}}};vm.runInNewContext(fixture,box);for(let i=0;i<2;i++)assert(trace.exactOverlay(box.module.exports(original[i],i),original[i],i));
 const v=trace.status(r);assert.equal(v.state,'known-trace-v2');assert.equal(v.files.length,2);assert.doesNotMatch(JSON.stringify(v),/SYNTHETIC_SOURCE_NOT_OUTPUT|undici:request/);
});
test('marker and forged diagnostic hashes are insufficient; changed wrapper and changed host body both refuse before writes',t=>{
 const r=tmp(t);names.forEach((f,i)=>write(r,f,'// synthetic '+i+'\n'));const {after}=inject(r);
 for(const bad of [after[0].replace('write(\'started\')','write(\'changed\')'),after[0]+'// UNKNOWN_HOST_CHANGE\n']){
  write(r,names[0],bad);write(r,backup+'/hash.json',JSON.stringify([bad,after[1]].map(hash)));
  assert.throws(()=>trace.detect(r),/exact overlay mismatch/);assert.equal(read(r,names[0]),bad);assert.equal(read(r,names[1]),after[1]);assert.equal(trace.status(r).state,'unverified-trace-or-source-drift')
 }
});
test('partial/unverified diagnostic or backup extras refuse; missing marker is normal original hash check',t=>{
 const r=tmp(t);names.forEach((f,i)=>write(r,f,'// synthetic '+i+'\n'));const {original}=inject(r);
 write(r,backup+'/extra.txt','do not delete');assert.throws(()=>trace.detect(r),/mismatch/);assert.equal(read(r,backup+'/extra.txt'),'do not delete');fs.unlinkSync(path.join(r,backup,'extra.txt'));
 write(r,names[0],original[0]);assert.throws(()=>trace.detect(r),/mismatch/);write(r,names[1],original[1]);assert.equal(trace.detect(r),null)
});
const template=process.env.V10_TEST_HOST;
function cleanV9Source(dest){
 const j='data/studio-v6-backup/v10-memory-layer.json',old=fs.existsSync(path.join(template,j))?JSON.parse(read(template,j)):null;
 for(const f of [...Object.keys(base.v71),'studio-v9/git.cjs','studio-v9/workspace.cjs','studio-v9/host.cjs','public/studio-v9.js','data/studio-v6-backup/v9-workspace-layer.json','data/studio-v6-backup/consolidated-v71.json']){
  if(old&&Object.hasOwn(old.before,f))write(dest,f,old.before[f]);else if(fs.existsSync(path.join(template,f)))write(dest,f,read(template,f))
 }
}
test('actual V9 source: strict preflight, known overlay update, data preservation, archived sources and normal rollback',{skip:!template},t=>{
 const r=tmp(t);cleanV9Source(r);const wr=path.join(r,'data/studio-v9-workspace'),w=Workspace.init(wr),sid=w.create({project:'example'}).id;
 w.append(sid,{id:'fixture-1',role:'user',content:'Synthetic existing note'});w.checkpoint(sid);w.close();write(r,'data/conversations/test.json','synthetic chat');write(r,'data/attachments/sample.txt','synthetic attachment');write(r,'logs/bridge-check-v2.log','synthetic diagnostic');
 const {original,after}=inject(r);const doctor=JSON.parse(call(r,'doctor'));assert.equal(doctor.state,'known-trace-v2-detach-required');assert.equal(read(r,names[0]),after[0]);
 const result=JSON.parse(call(r,'update'));assert.equal(result.state,'v10-installed');const arch=result.trace_detached.archive;assert.ok(arch);
 for(let i=0;i<2;i++){assert.equal(read(r,arch+'/before/'+names[i]),after[i]);assert.equal(read(r,arch+'/diagnostic-backup/'+names[i]),original[i]);}
 assert.equal(read(r,'logs/bridge-check-v2.log'),'synthetic diagnostic');assert.equal(read(r,'data/conversations/test.json'),'synthetic chat');assert.equal(read(r,'data/attachments/sample.txt'),'synthetic attachment');
 assert.equal(JSON.parse(call(r,'verify')).state,'v10-installed');const work=new Workspace(wr);assert.equal(work.messages(sid)[0].body,'Synthetic existing note');work.close();
 assert.equal(JSON.parse(call(r,'rollback')).state,'v10-restored-to-v9');assert.equal(read(r,names[0]),original[0]);assert.equal(read(r,names[1]),original[1]);assert.ok(fs.existsSync(path.join(r,arch,'diagnostic-backup','hash.json')));
});
test('actual V9 source: unknown drift in other file or original backup cannot be hidden by valid diagnostic overlay',{skip:!template},t=>{
 const r=tmp(t);cleanV9Source(r);const app=read(r,'public/app.js');write(r,'public/app.js',app+'\n// UNKNOWN_LOCAL_CHANGE\n');let x=inject(r);
 assert.throws(()=>call(r,'update'),/V9 source drift: public\/app.js/);assert.equal(read(r,names[0]),x.after[0]);assert.equal(read(r,names[1]),x.after[1]);assert.ok(fs.existsSync(path.join(r,backup,'hash.json')));
 write(r,'public/app.js',app);const bad=x.original[0]+'\n// ORIGINAL_ALREADY_DRIFTED\n';write(r,backup+'/'+names[0],bad);write(r,names[0],patch(bad,0));write(r,backup+'/hash.json',JSON.stringify(names.map(f=>hash(read(r,f)))));
 assert.equal(trace.status(r).state,'known-trace-v2');assert.throws(()=>call(r,'update'),/V9 source drift: server.mjs/);assert.equal(read(r,backup+'/'+names[0]),bad);assert.equal(read(r,names[0]),patch(bad,0));
 assert.ok(!fs.readdirSync(path.join(r,'data','studio-v6-backup')).some(f=>f.startsWith('bridge-check-v2-detached-')))
});
