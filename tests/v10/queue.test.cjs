'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Workspace}=require('../../src/v9/workspace.cjs'),{git}=require('../../src/v9/git.cjs');
const q=require('../../src/v10/queue.cjs');
const NAME='fictional/private-workspace';
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v10-queue-'));let w=Workspace.init(root);
 t.after(()=>{try{w.close()}catch{}fs.rmSync(root,{recursive:true,force:true})});
 return {root,get w(){return w},restart(){w.close();w=new Workspace(root);return w}}
}
function mock(){
 let heads=new Map(),visibility='PRIVATE',pushes=0,verifyCalls=0,fail=null;
 return {verify(name){verifyCalls++;return {name,visibility}},head(_n,b){return heads.get(b)??null},push(_n,b,r){pushes++;if(fail)throw fail;heads.set(b,r)},
  setVisibility(v){visibility=v},setFailure(e){fail=e},setHead(b,r){heads.set(b,r)},get pushes(){return pushes},get verifyCalls(){return verifyCalls}};
}
function msg(w,s,id='u1',content='Synthetic 47 um'){w.append(s.id,{id,role:'user',content})}
function configure(w,mode='auto'){q.configure(w,{repo:NAME,mode,confirm:true})}
const future=()=>Date.now()+1000000;
test('local batching: no remote calls, crash after append recovered from event journal',t=>{
 const f=fixture(t),w=f.w,s=w.create(),a=mock();q.enqueue(w,s.id,{now:0});msg(w,s);
 assert.equal(q.ready(w,1),false);assert.equal(q.ready(w,3000),true);
 assert.equal(q.drain(w,{adapter:a,now:3000}).state,'CHECKPOINTED');assert.equal(a.verifyCalls,0);
 msg(w,s,'u2');const r=f.restart();assert(q.ready(r));q.drain(r,{adapter:a});assert.equal(r.status(s.id).pending,0);
 assert.equal(q.queueStatus(r,s.id).state,'CHECKPOINTED');assert.equal(a.pushes,0)
});
test('explicit scoped auto sync; existing and local-only sessions are not enrolled',t=>{
 const {w}=fixture(t),old=w.create(),s=w.create(),a=mock();q.enqueue(w,old.id,{immediate:true});
 assert.throws(()=>q.configure(w,{mode:'auto',repo:NAME}));configure(w);
 q.enroll(w,s.id,{confirm:true});msg(w,s);q.enqueue(w,s.id,{immediate:true});
 for(let i=0;i<2;i++)q.drain(w,{adapter:a,now:future()});
 assert.equal(a.pushes,1);assert.equal(q.queueStatus(w,old.id).enrolled,false);assert.equal(q.queueStatus(w,s.id).revision,w.row(s.id).checkpoint);
 assert(q.queueStatus(w,s.id).last_success);assert.equal(q.ready(w,future()),false)
});
test('manual and pause require explicit sync; checkpoint does not send remote',t=>{
 const {w}=fixture(t),s=w.create(),a=mock();configure(w,'manual');q.enroll(w,s.id,{confirm:true});
 q.drain(w,{adapter:a});assert.equal(a.verifyCalls,0);q.retry(w,s.id,{sync:true});assert.equal(q.drain(w,{adapter:a,now:future()}).state,'SYNCED');
 q.pause(w,s.id,true);msg(w,s);q.enqueue(w,s.id,{immediate:true});q.drain(w,{adapter:a});assert.equal(a.pushes,1);
 assert.throws(()=>q.retry(w,s.id,{sync:true}));q.pause(w,s.id,false);q.retry(w,s.id,{sync:true});q.drain(w,{adapter:a,now:future()});assert.equal(a.pushes,2);
});
test('429 cooldown shared; Retry-After beats capped backoff; restart retains it',t=>{
 const f=fixture(t),w=f.w,a=mock(),s=w.create(),s2=w.create();configure(w);q.enroll(w,s.id,{confirm:true});q.drain(w,{adapter:a,now:future()});
 q.enroll(w,s2.id,{confirm:true});msg(w,s,'u1');q.enqueue(w,s.id,{immediate:true});a.setFailure(Object.assign(Error('synthetic unavailable'),{status:429,retryAfter:'600'}));
 // Deterministically prioritize first session by due time.
 w.db.prepare('UPDATE v10_outbox SET due_ms=0 WHERE session=?').run(s.id);
 const now=Date.now()+1000;let r=q.drain(w,{adapter:a,now});assert.equal(r.session,s.id);assert.equal(r.state,'OFFLINE');assert.equal(r.due_ms,now+600000);
 r=q.drain(w,{adapter:a,now});assert.equal(r.session,s2.id);assert.equal(r.state,'SYNC_PENDING');assert.equal(r.due_ms,now+600000);
 const reopened=f.restart();assert(!q.ready(reopened,now+599999));a.setFailure(null);
 assert(q.ready(reopened,now+600000));q.drain(reopened,{adapter:a,now:now+600000});q.drain(reopened,{adapter:a,now:now+600000});
 assert.equal(q.queueStatus(reopened,s.id).state,'SYNCED');assert.equal(q.queueStatus(reopened,s2.id).state,'SYNCED')
});
test('private visibility failure stops and retains local future messages; no automatic upload',t=>{
 const {w}=fixture(t),s=w.create(),a=mock();configure(w);q.enroll(w,s.id,{confirm:true});a.setVisibility('PUBLIC');msg(w,s);q.enqueue(w,s.id,{immediate:true});
 assert.equal(q.drain(w,{adapter:a,now:future()}).state,'FAILED');assert.equal(a.pushes,0);
 const v=a.verifyCalls;msg(w,s,'u2');q.enqueue(w,s.id,{immediate:true});q.drain(w,{adapter:a,now:future()});assert.equal(w.status(s.id).pending,0);assert.equal(a.verifyCalls,v);
 a.setVisibility('PRIVATE');q.retry(w,s.id,{sync:true});assert.equal(q.drain(w,{adapter:a,now:future()}).state,'SYNCED')
});
test('conflict blocks push, manual retry cannot override divergence',t=>{
 const {w}=fixture(t),s=w.create(),a=mock();configure(w);q.enroll(w,s.id,{confirm:true});a.setHead(s.branch,'a'.repeat(40));
 assert.equal(q.drain(w,{adapter:a,now:future()}).state,'CONFLICT');assert.equal(a.pushes,0);
 q.retry(w,s.id,{sync:true});assert.equal(q.drain(w,{adapter:a,now:future()}).state,'CONFLICT');assert.equal(a.pushes,0)
});
test('all reachable ancestors scanned, even if a later revision removes test credential',t=>{
 const {w}=fixture(t),s=w.create(),a=mock();configure(w);q.enroll(w,s.id,{confirm:true});
 // Synthetically generate pattern; no actual token or real private data.
 msg(w,s,'u1','fictional example '+'ghp_'+'x'.repeat(36));q.enqueue(w,s.id,{immediate:true});
 assert.equal(q.drain(w,{adapter:a,now:future()}).error,'history_audit_failed');assert.equal(a.pushes,0);
 const tree=w.worktree(s.id);const f=path.join(tree,'sessions',s.id,'conversations','chunks','000001.json');
 fs.writeFileSync(f,'[]\n');git(['-C',tree,'add','--',f]);git(['-C',tree,'-c','user.name=Test','-c','user.email=test@local.invalid','commit','-m','Synthetic clean tip']);
 const head=git(['-C',tree,'rev-parse','HEAD']);w.db.prepare('UPDATE sessions SET checkpoint=? WHERE id=?').run(head,s.id);
 // w.checkpoint would restore raw message, so simulate an explicit erased local row to test ancestors.
 w.db.prepare('DELETE FROM messages WHERE session=?').run(s.id);q.retry(w,s.id,{sync:true});
 assert.equal(q.drain(w,{adapter:a,now:future()}).error,'history_audit_failed');assert.equal(a.pushes,0)
});
test('dead worker claim recovered, acknowledged remote HEAD does not duplicate push',t=>{
 const f=fixture(t),w=f.w,s=w.create(),a=mock();configure(w);q.enroll(w,s.id,{confirm:true});
 w.db.prepare("UPDATE v10_outbox SET owner=2147483647,state='SYNCING',due_ms=NULL WHERE session=?").run(s.id);
 a.setHead(s.branch,w.row(s.id).checkpoint);const r=f.restart();assert(q.ready(r));assert.equal(q.drain(r,{adapter:a,now:future()}).state,'SYNCED');assert.equal(a.pushes,0)
});
test('bounded retry budget and bound repository cannot change',t=>{
 const {w}=fixture(t),s=w.create(),a=mock();configure(w);q.enroll(w,s.id,{confirm:true});assert.throws(()=>q.configure(w,{mode:'auto',repo:'fictional/other',confirm:true}));
 a.setFailure(Object.assign(Error('offline'),{retryable:true}));let now=future();for(let i=0;i<5;i++){const r=q.drain(w,{adapter:a,now});assert(r);now=(r.due_ms??now)+1}
 assert.equal(q.queueStatus(w,s.id).state,'FAILED');assert.equal(q.queueStatus(w,s.id).error,'retry_limit');assert(!q.ready(w,now))
});
test('changed remote or local Git URL rewrite stops sync before network adapter',t=>{
 const {w}=fixture(t),s=w.create(),a=mock();configure(w);q.enroll(w,s.id,{confirm:true});
 git(['--git-dir='+w.bare,'config','url.https://example.invalid/.insteadOf','https://github.com/']);
 assert.equal(q.drain(w,{adapter:a,now:future()}).state,'FAILED');
 assert.equal(a.verifyCalls,0);assert.equal(a.pushes,0)
});
test('dirty worktree checkpoint conflict does not spin across repeated ready, drain or restart and other branch proceeds',t=>{
 const f=fixture(t),w=f.w,s=w.create(),other=w.create(),a=mock();
 msg(w,s);q.enqueue(w,s.id,{immediate:true});fs.writeFileSync(path.join(w.worktree(s.id),'synthetic-untracked.txt'),'preserve');
 assert.equal(q.drain(w,{adapter:a,now:future()}).state,'CONFLICT');assert(q.queueStatus(w,s.id).pending>0);
 for(let i=0;i<5;i++){assert.equal(q.ready(w,future()),false);assert.equal(q.drain(w,{adapter:a,now:future()}),null)}
 msg(w,s,'u2');q.enqueue(w,s.id,{immediate:true});assert.equal(q.ready(w,future()),false);
 msg(w,other,'u1');q.enqueue(w,other.id,{immediate:true});
 const r=f.restart();assert(q.ready(r,future()));assert.equal(q.drain(r,{adapter:a,now:future()}).session,other.id);
 assert.equal(q.ready(r,future()),false);assert(q.queueStatus(r,s.id).pending>0);assert.equal(a.pushes,0);
 // Only explicit retry after repair should resume the conflicted checkpoint.
 fs.unlinkSync(path.join(r.worktree(s.id),'synthetic-untracked.txt'));q.retry(r,s.id);
 assert.equal(q.drain(r,{adapter:a,now:future()}).state,'CHECKPOINTED');assert.equal(q.queueStatus(r,s.id).pending,0)
});
