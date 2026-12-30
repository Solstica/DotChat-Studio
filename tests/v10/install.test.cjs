'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {install}=require('../../src/v10/install.cjs');
const v9=require('../../src/v9/install.cjs');
const {Workspace}=require('../../src/v9/workspace.cjs');
const base=require('../../src/host/baselines.json');
const template=process.env.V10_TEST_HOST;
const v9Manifest='data/studio-v6-backup/v9-workspace-layer.json';
const v10Manifest='data/studio-v6-backup/v10-memory-layer.json';
const stableManifests=['consolidated-v71.json','manifest.json','route-sync-v1.json','zip-sync-v1.json'].map(f=>'data/studio-v6-backup/'+f);
const v9Files=['studio-v9/git.cjs','studio-v9/workspace.cjs','studio-v9/host.cjs','public/studio-v9.js'];
test('upgrade/rollback real V9 host source, preserve original SQLite messages, memory, worktree/attachments', {skip:!template?'Set V10_TEST_HOST to installed V9/V10 host (source-only copy)':false},t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'V10 中文 path '));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5}));
 const at=f=>path.join(root,f),copy=(f,s)=>{fs.mkdirSync(path.dirname(at(f)),{recursive:true});if(s!==undefined)fs.writeFileSync(at(f),s);else fs.copyFileSync(path.join(template,f),at(f))};
 // Copy only known extension/host source and source-hash journals; NEVER account data, original workspace or chats.
 const prior=fs.existsSync(path.join(template,v10Manifest))?JSON.parse(fs.readFileSync(path.join(template,v10Manifest),'utf8')):null;
 for(const f of [...Object.keys(base.v71),...v9Files,v9Manifest,...stableManifests]){
  if(prior&&Object.hasOwn(prior.before,f))copy(f,prior.before[f]);
  else if(fs.existsSync(path.join(template,f)))copy(f);
 }
 // Model a Windows V9 installation using byte-exact CRLF source and matching recorded source hashes.
 const vm=JSON.parse(fs.readFileSync(at(v9Manifest),'utf8'));
 for(const f of ['server.mjs','public/app.js']){const b=fs.readFileSync(at(f),'utf8').replace(/\r\n/g,'\n').replace(/\n/g,'\r\n');fs.writeFileSync(at(f),b);vm.after[f]=crypto.createHash('sha256').update(b).digest('hex')}
 fs.writeFileSync(at(v9Manifest),JSON.stringify(vm));
 assert.equal(v9.install(root,'check').state,'v9-installed');
 const wr=at('data/studio-v9-workspace'),w=Workspace.init(wr);
 const sid=w.create({hostId:'fake-host',title:'Fixture',project:'fixture'}).id;
 w.append(sid,{id:'m1',role:'user',content:'Thickness 47 um',attachments:1});
 w.append(sid,{id:'m2',role:'assistant',content:'Recorded.'});
 const mem=w.memory(sid,{kind:'parameter',content:'47 um',sourceType:'user',sourceTurn:1,status:'confirmed'});
 const rev=w.checkpoint(sid);w.close();
 const sentinels={'data/conversations/fixture.json':'Synthetic old chat','data/attachments/sample.txt':'Synthetic attachment','data/index/fixture.txt':'Synthetic index','data/shell-settings.json':'{}'};
 for(const [f,s] of Object.entries(sentinels))copy(f,s);
 const oldApp=fs.readFileSync(at('public/app.js'));
 const oldServer=fs.readFileSync(at('server.mjs')),oldBridge=fs.readFileSync(at('dot_subagent_server.cjs')),oldUI=fs.readFileSync(at('public/studio-v9.js'));
 assert.equal(install(root,'check').state,'ready');
 assert.equal(fs.existsSync(at(v10Manifest)),false);
 const cmd=(...args)=>JSON.parse(cp.execFileSync(process.execPath,[path.resolve(__dirname,'../../studio.cjs'),...args,root],{encoding:'utf8'}));
 const applied=cmd('update');assert.equal(applied.state,'v10-installed');
 assert.ok(applied.backup&&fs.existsSync(at(applied.backup)));
 const snapshot=new DatabaseSync(at(applied.backup),{readOnly:true});
 assert.equal(snapshot.prepare('SELECT count(*) n FROM messages WHERE session=?').get(sid).n,2);
 snapshot.close();
 assert.equal(cmd('verify').state,'v10-installed');
 assert.deepEqual(cmd('update'),cmd('verify'));
 const {openWorkspace}=require(at('studio-v10/runtime.cjs'));
 const reopened=openWorkspace(wr);assert.equal(reopened.messages(sid)[0].body,'Thickness 47 um');assert.equal(reopened.messages(sid)[0].attachments,1);
 assert.equal(reopened.memories(sid)[0].mid,mem);assert.equal(reopened.status(sid).revision,rev);
 // Add data after the upgrade; rollback must not restore the pre-upgrade snapshot over current user data.
 reopened.append(sid,{id:'m3',role:'user',content:'A post-upgrade note'});
 const newRev=reopened.checkpoint(sid);assert.notEqual(newRev,rev);
 assert.ok(reopened.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='v10_outbox'").get());
 reopened.close();
 const current=fs.readFileSync(at('server.mjs'));
 fs.writeFileSync(at('server.mjs'),Buffer.concat([current,Buffer.from('\n// modified outside installer\n')]));
 assert.throws(()=>install(root,'undo'),/source drift/i);
 fs.writeFileSync(at('server.mjs'),current);
 // Simulate crash halfway through apply/rollback: exact old or new file states permit safe explicit rollback.
 fs.writeFileSync(at('dot_subagent_server.cjs'),oldBridge);
 assert.throws(()=>install(root,'check'),/interrupted/i);
 assert.equal(cmd('rollback').state,'v10-restored-to-v9');
 assert.deepEqual(fs.readFileSync(at('server.mjs')),oldServer);
 assert.deepEqual(fs.readFileSync(at('public/app.js')),oldApp);
 assert.deepEqual(fs.readFileSync(at('dot_subagent_server.cjs')),oldBridge);
 assert.deepEqual(fs.readFileSync(at('public/studio-v9.js')),oldUI);
 assert.equal(v9.install(root,'check').state,'v9-installed');
 const again=new Workspace(wr);assert.equal(again.messages(sid).length,3);assert.equal(again.status(sid).revision,newRev);assert.equal(again.memories(sid)[0].mid,mem);again.close();
 assert.equal(cp.execFileSync('git',['--git-dir='+path.join(wr,'repo.git'),'merge-base','--is-ancestor',rev,newRev],{encoding:'utf8'}),'');
 for(const [f,s] of Object.entries(sentinels))assert.equal(fs.readFileSync(at(f),'utf8'),s);
});
