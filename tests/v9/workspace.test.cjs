'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Workspace}=require('../../src/v9/workspace.cjs'),{git}=require('../../src/v9/git.cjs');
const mk=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-v9-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir};
function fixture(t){const dir=mk(t),root=path.join(dir,'workspace'),w=Workspace.init(root);t.after(()=>w.close());return {dir,root,w}}
const add=(w,s,id,content,role='user')=>w.append(s.id,{id,role,content,createdAt:'2026-01-01T00:00:00Z'});
test('initialize once, reject unrelated directory and symbolic root',t=>{
 const {dir,root,w}=fixture(t);const reopen=Workspace.init(root);reopen.close();assert.equal(w.list().length,0);
 const other=path.join(dir,'other');fs.mkdirSync(other);fs.writeFileSync(path.join(other,'untouched'),'keep');assert.throws(()=>Workspace.init(other),/nonempty/);assert.equal(fs.readFileSync(path.join(other,'untouched'),'utf8'),'keep');
 if(process.platform!=='win32'){fs.symlinkSync(root,path.join(dir,'link'));assert.throws(()=>Workspace.init(path.join(dir,'link')),/Invalid workspace/)}
});
test('independent branches and stable identity; duplicate titles, rename and archive',t=>{
 const {w}=fixture(t);const a=w.create({title:'Same',project:'alpha',hostId:'host-a'}),b=w.create({title:'Same',project:'beta',hostId:'host-b'});
 assert.notEqual(a.id,b.id);assert.notEqual(a.logical_agent,b.logical_agent);assert.notEqual(w.worktree(a.id),w.worktree(b.id));
 add(w,a,'a1','Aurora only');add(w,b,'b1','Borealis only');const ah=w.checkpoint(a.id),bh=w.checkpoint(b.id);
 assert.match(git(['--git-dir='+w.bare,'show',ah+':sessions/'+a.id+'/conversations/chunks/000001.json']),/Aurora/);
 assert.equal(git(['--git-dir='+w.bare,'show',bh+':sessions/'+a.id+'/SESSION.json'],{allowFailure:true}),null);
 assert.equal(w.rename(a.id,'New').branch,a.branch);assert.equal(w.create({hostId:'host-a'}).id,a.id);
 w.archive(b.id);assert.throws(()=>add(w,b,'b2','not active'),/not active/);w.checkpoint(b.id);
});
test('SQLite event idempotency, offline reopen, checkpoint consistency and isolated search',t=>{
 const {root,w}=fixture(t),a=w.create({project:'alpha'}),b=w.create({project:'beta'});
 assert.equal(add(w,a,'id1','crystal A'),true);assert.equal(add(w,a,'id1','crystal A'),false);assert.throws(()=>add(w,a,'id1','different'),/conflicting/);add(w,b,'id2','crystal B');
 assert.equal(w.status(a.id).pending,1);const other=new Workspace(root);try{assert.equal(other.messages(a.id).length,1);assert.equal(other.search(a.id,'crystal').length,1);assert.equal(other.search(a.id,'B').length,0);const rev=other.checkpoint(a.id);assert.equal(other.checkpoint(a.id),rev);assert.equal(other.status(a.id).pending,0)}finally{other.close()}
});
test('confirmed source correction and user-only supersession',t=>{
 const {w}=fixture(t),s=w.create({});
 const m=w.memory(s.id,{content:'old condition',status:'confirmed',sourceType:'user',sourceTurn:1});
 assert.throws(()=>w.memory(s.id,{content:'guess',status:'confirmed',sourceType:'model'}),/provenance/);
 w.memory(s.id,{content:'candidate',sourceType:'model'});
 w.memory(s.id,{content:'new condition',status:'confirmed',sourceType:'user',sourceTurn:2,supersedes:m});
 assert.deepEqual(w.memories(s.id).map(x=>x.body),['new condition']);assert.equal(w.memories(s.id,{all:true}).length,3);w.checkpoint(s.id)
});
test('historical fork from pinned commit excludes another branch and later messages',t=>{
 const {w}=fixture(t),s=w.create({project:'alpha'});add(w,s,'id1','first');const old=w.checkpoint(s.id);add(w,s,'id2','later');w.checkpoint(s.id);
 const f=w.fork(s.id,old);assert.equal(f.parent,s.id);assert.equal(f.fork_point,old);assert.deepEqual(w.messages(f.id).map(x=>x.body),['first']);
 assert.equal(git(['--git-dir='+w.bare,'show',f.checkpoint+':sessions/'+s.id+'/SESSION.json'],{allowFailure:true}),null)
});
test('task journal prepared/submitted/unknown; duplicate identity cannot resubmit',t=>{
 const {w}=fixture(t),s=w.create({});
 assert.equal(w.task(s.id,'task1','do stuff').submit,true);w.transition(s.id,'task1','submitted');w.transition(s.id,'task1','unknown');
 assert.deepEqual(w.task(s.id,'task1','do stuff'),{submit:false,status:'unknown'});assert.throws(()=>w.transition(s.id,'task1','submitted'),/never auto replay/);assert.throws(()=>w.task(s.id,'task1','changed'),/Conflicting/);
});
function remoteFixture(dir,{visibility='PRIVATE'}={}){
 const remote=path.join(dir,'fake.git');git(['init','--bare','--initial-branch=main',remote]);let pushes=0,checks=0;
 return {get pushes(){return pushes},get checks(){return checks},verify(name){checks++;return {name,visibility}},
  head(_name,b){return git(['--git-dir='+remote,'rev-parse','refs/heads/'+b],{allowFailure:true})},
  push(_name,b,rev,bare){pushes++;git(['--git-dir='+bare,'push',remote,rev+':refs/heads/'+b])},remote};
}
test('explicit private verification + actual temporary bare remote, idempotent sync and pointer',t=>{
 const {dir,w}=fixture(t),s=w.create({project:'alpha'});add(w,s,'m1','A scientific toy example');const r=remoteFixture(dir);
 assert.throws(()=>w.sync(s.id,'Example/Private',{adapter:r}),/confirmation/);assert.equal(r.pushes,0);
 assert.throws(()=>w.sync(s.id,'Example/Public',{confirm:true,adapter:{...r,verify:name=>({name,visibility:'PUBLIC'})}}),/not verified/);
 const status=w.sync(s.id,'Example/Private',{confirm:true,adapter:r});assert.equal(status.sync_state,'synced');assert.equal(r.pushes,1);
 assert.equal(w.sync(s.id,'Example/Private',{confirm:true,adapter:r}).remote_revision,status.remote_revision);assert.equal(r.pushes,1);
 assert.equal(w.pointer(s.id,'turn-1','continue'),null);w.enablePointer(s.id,true,{confirmed:true});const p=w.pointer(s.id,'turn-1','continue');assert.equal(p.branch,s.branch);assert.equal(p.revision,status.remote_revision);assert.equal(p.task,'continue');assert.equal(JSON.stringify(p).includes('toy example'),false);
 add(w,s,'m2','unsynced');assert.equal(w.pointer(s.id,'turn-2','next'),null);
});
test('remote divergence, secret content, unknown push and dirty worktree are conservative',t=>{
 const {dir,w}=fixture(t),s=w.create({});const r=remoteFixture(dir);const st=w.sync(s.id,'Example/Private',{confirm:true,adapter:r});add(w,s,'m1','ordinary');
 assert.throws(()=>w.sync(s.id,'Example/Private',{confirm:true,adapter:{...r,head:()=> 'a'.repeat(40)}}),/Remote branch differs/);
 assert.throws(()=>w.sync(s.id,'Example/Private',{confirm:true,adapter:{...r,push:()=>{throw Error('network')}}}),/network/);assert.equal(w.status(s.id).sync_state,'uncertain');
 assert.equal(w.status(s.id).remote_revision,st.remote_revision);
 add(w,s,'m2','password: example-fake-token-value-123456');assert.throws(()=>w.sync(s.id,'Example/Private',{confirm:true,adapter:r}),/credential/);
 fs.writeFileSync(path.join(w.worktree(s.id),'unknown.txt'),'manual work');assert.throws(()=>w.checkpoint(s.id),/uncommitted/);assert.equal(fs.readFileSync(path.join(w.worktree(s.id),'unknown.txt'),'utf8'),'manual work')
});
test('post-commit SQLite lag recovery preserves one snapshot and no duplicate messages',t=>{
 const {w}=fixture(t),s=w.create({});const initial=w.status(s.id).checkpoint;add(w,s,'m1','fixture');const final=w.checkpoint(s.id);
 w.db.prepare("UPDATE sessions SET checkpoint=? WHERE id=?").run(initial,s.id);
 w.db.prepare("UPDATE events SET state='pending' WHERE session=? AND event_id=?").run(s.id,'message-m1');
 assert.equal(w.checkpoint(s.id),final);assert.equal(w.status(s.id).pending,0);assert.equal(w.messages(s.id).length,1);
});
test('fresh mock agent reads only pinned remote branch, finds corrected memory and saves new result',t=>{
 const {dir,w}=fixture(t),a=w.create({title:'A',project:'experiment-a'}),b=w.create({title:'B',project:'experiment-b'}),r=remoteFixture(dir);
 add(w,a,'a1','toy experiment A: sample red');add(w,b,'b1','toy experiment B: sample blue');
 const old=w.memory(a.id,{content:'initial 12 K',sourceType:'user',status:'confirmed',sourceTurn:1});
 w.memory(a.id,{content:'corrected 18 K',sourceType:'user',status:'confirmed',sourceTurn:2,supersedes:old});
 w.memory(b.id,{content:'unrelated 90 K',sourceType:'user',status:'confirmed'});
 w.sync(a.id,'Example/Private',{confirm:true,adapter:r});w.sync(b.id,'Example/Private',{confirm:true,adapter:r});w.enablePointer(a.id,true,{confirmed:true});
 const p=w.pointer(a.id,'new-agent-task','Which condition is correct?');assert.ok(p);
 function newMockAgent(pointer){
  const read=rel=>JSON.parse(git(['--git-dir='+r.remote,'show',pointer.revision+':sessions/'+pointer.session+'/'+rel]));
  const meta=read('SESSION.json');assert.equal(meta.session_id,pointer.session);
  const memories=read('memory/confirmed.json'),index=read('conversations/index.json');
  const rows=index.chunks.flatMap(c=>read('conversations/chunks/'+c.file));
  assert.equal(git(['--git-dir='+r.remote,'show',pointer.revision+':sessions/'+b.id+'/SESSION.json'],{allowFailure:true}),null);
  return {project:meta.project_id,answer:memories[0].body,record:rows[0].body};
 }
 const answer=newMockAgent(p);assert.deepEqual(answer,{project:'experiment-a',answer:'corrected 18 K',record:'toy experiment A: sample red'});
 add(w,a,'a2',answer.answer,'assistant');w.sync(a.id,'Example/Private',{confirm:true,adapter:r});
 assert.equal(w.messages(a.id).at(-1).body,'corrected 18 K');assert.equal(w.messages(b.id).length,1);
});
test('visibility changed between checks stops before push, no new GitHub data',t=>{
 const {dir,w}=fixture(t),a=w.create({}),r=remoteFixture(dir);let checks=0;
 assert.throws(()=>w.sync(a.id,'Example/Private',{confirm:true,adapter:{...r,verify:name=>({name,visibility:++checks===1?'PRIVATE':'PUBLIC'})}}),/visibility changed/);
 assert.equal(r.pushes,0);assert.equal(r.head('Example/Private',a.branch),null);
});
test('adopt verified remote pristine template before first session; preserve unrelated work',t=>{
 const {dir,w}=fixture(t),r=remoteFixture(dir);
 const local=git(['--git-dir='+w.bare,'rev-parse','main']),tree=git(['--git-dir='+w.bare,'rev-parse','main^{tree}']);
 const remote=git(['--git-dir='+w.bare,'-c','user.name=Fixture','-c','user.email=fixture@invalid.test','commit-tree',tree,'-p',local,'-m','Remote template']);
 git(['--git-dir='+w.bare,'push',r.remote,remote+':refs/heads/main']);
 const adapter={...r,fetchMain:(_name,bare)=>git(['--git-dir='+bare,'fetch','--no-tags',r.remote,'refs/heads/main:refs/remotes/workspace/main'])};
 assert.equal(w.adoptPrivate('Example/Private',{confirm:true,adapter}).revision,remote);
 const s=w.create({});assert.notEqual(git(['--git-dir='+w.bare,'merge-base','--is-ancestor',remote,s.branch],{allowFailure:true}),null);
 assert.throws(()=>w.adoptPrivate('Example/Private',{confirm:true,adapter}),/no local sessions/);
});
