'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {openWorkspace}=require('../../src/v10/runtime.cjs'),P=require('../../src/v10/projects.cjs'),M=require('../../src/v10/memory.cjs'),Q=require('../../src/v10/queue.cjs'),{resolve}=require('../../src/v10/resolver.cjs'),{createHost}=require('../../src/v10/host.cjs'),{git}=require('../../src/v9/git.cjs');
const registry=[{project:'materials',aliases:['铁电储能','BaTiO3']},{project:'course',aliases:['材料制备原理']}];
const make=t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'v10-projects-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root};
const item=(turn,key,value,evidence,opts={})=>({operation:'add',scope:'project',type:'parameter',key,value,unit:'μm',source_role:'user',source_message:turn,confidence:'explicit',evidence,...opts});
const envelope=(id,...items)=>({schema_version:1,turn_id:id,memory_delta:items,task_delta:[],decisions:[],open_questions:[],artifacts:[]});
function apply(w,sid,id,body,key,value,opts={}){w.append(sid,{id,role:'user',content:body});M.applyDelta(w,sid,id,envelope(id,item(id,key,value,body,opts)));return M.listMemory(w,sid,{activeOnly:false}).find(x=>x.source.message_id===id)}
function approve(w,sid,r){M.review(w,sid,r.id,'accept');return M.shareProject(w,sid,r.id)}
test('first human message auto-routes only unique approved alias; ambiguous/unmatched isolated; no later reassignment',t=>{
 const w=openWorkspace(make(t),{init:true});t.after(()=>w.close());
 P.configure(w,{automatic:true,projects:registry});assert.equal(P.select('研究 BaTiO3 材料',P.policy(w).aliases).project,'materials');assert.equal(P.select('BaTiO3x',P.policy(w).aliases).project,null);assert.equal(P.select('BaTiO3 与材料制备原理',P.policy(w).aliases).project,null);
 const a=w.create({project:P.isolated()}),b=w.create({project:P.isolated()}),c=w.create({project:P.isolated()});
 for(const s of [a,b,c])P.registerSession(w,s.id,true);
 assert.equal(P.finalize(w,a.id,'铁电储能的新实验').project,'materials');assert.equal(P.finalize(w,a.id,'材料制备原理').project,'materials');
 assert.match(P.finalize(w,b.id,'未分类').project,/^isolated-/);assert.match(P.finalize(w,c.id,'BaTiO3 与材料制备原理').project,/^isolated-/);assert.notEqual(w.row(b.id).project,w.row(c.id).project);
 const manual=w.create({project:P.isolated()});P.registerSession(w,manual.id,true);assert.equal(P.finalize(w,manual.id,'','course').project,'course');assert.equal(P.finalize(w,manual.id,'铁电储能').project,'course');
});
test('project sharing requires user-source + review + explicit share, never leaks across distinct projects or disclosure scopes',t=>{
 const w=openWorkspace(make(t),{init:true});t.after(()=>w.close());
 const src=w.create({project:'materials'}),dst=w.create({project:'materials'}),other=w.create({project:'course'}),remote=w.create({project:'materials',hostId:'host-remote'});
 w.db.prepare('INSERT INTO v10_hosts VALUES(?,?,0)').run('host-remote',remote.id);w.db.prepare('INSERT INTO v10_scope VALUES(?,?)').run('host-remote','test/private');
 const r=apply(w,src.id,'turn1','界面厚度 3.6 μm','interface',3.6);assert.equal(r.status,'candidate');assert.throws(()=>M.shareProject(w,src.id,r.id),/user-confirmed/);
 M.review(w,src.id,r.id,'accept');assert.deepEqual(P.shared(w,dst.id),[]);
 M.shareProject(w,src.id,r.id);assert.equal(P.shared(w,dst.id)[0].value,3.6);assert.equal(P.shared(w,dst.id)[0].source_session,src.id);
 assert.deepEqual(P.shared(w,other.id),[]);assert.deepEqual(P.shared(w,remote.id),[]);
 assert.match(resolve(w,dst.id,{text:'界面参数'}).body,/3\.6/);assert.doesNotMatch(resolve(w,other.id,{text:'界面参数'}).body,/3\.6/);
 const h=apply(w,src.id,'turn2','暂按假设厚度 8.4 μm','hypothesis',8.4);M.review(w,src.id,h.id,'accept');assert.throws(()=>M.shareProject(w,src.id,h.id),/user-confirmed/);
 assert.doesNotMatch(resolve(w,dst.id,{text:'项目参数'}).body,/8\.4/);
 const b=apply(w,dst.id,'turn3','界面厚度 7.2 μm','interface',7.2);approve(w,dst.id,b);
 const third=w.create({project:'materials'});assert.deepEqual(P.shared(w,third.id),[],'conflicting shared facts must not enter another session');
 M.review(w,dst.id,b.id,'archive');assert.equal(P.shared(w,third.id)[0].value,3.6);
 M.review(w,src.id,r.id,'archive');assert.deepEqual(P.shared(w,third.id),[]);
});
test('actual V10 host HTTP workspace API + lifecycle + mock private bare Git + fresh host recovery',async t=>{
 const root=make(t),wr=path.join(root,'data','studio-v9-workspace'),sessions=new Map(); let host=createHost(root,{background:false});
 const server=http.createServer((req,res)=>host.handle(req,res,new URL(req.url,'http://127.0.0.1'),id=>sessions.get(id)));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{host.close();await new Promise(r=>server.close(r))});
 const request=async(hostId,body)=>{const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/v9/workspace',{method:'POST',headers:{'Content-Type':'application/json','X-Dot-Studio':'v9'},body:JSON.stringify({...body,hostId})});const x=await r.json();assert.ok(r.ok,JSON.stringify(x));return x};
 const create=id=>{const h={id,agentName:'Synthetic',messages:[]};sessions.set(id,h);host.created(h);return h};
 const a=create('aaaaaaaa');await request(a.id,{op:'configure',confirm:true,mode:'background',repo:'test/private',agentAccessConfirmed:true,project:'default',automatic:true,projects:registry});const status=await request(a.id,{op:'status'});assert.match(status.session.project,/^isolated-/);assert.equal(status.projectBinding.state,'pending');
 const b=create('bbbbbbbb');assert.notEqual((await request(b.id,{op:'status'})).session.branch,status.session.branch);
 function run(h,turn,text,answer,delta){const plan=host.plan(h,text,turn,{v10Auto:true,history:'',limit:18000});assert.ok(plan);h.messages.push({id:turn,role:'user',content:text});host.capture(h);host.task(h.id,turn,text,'prepared');host.task(h.id,turn,text,'submitted');const tags=['[[DOTCHAT_MEMORY_V1:'+turn+']]','[[/DOTCHAT_MEMORY_V1:'+turn+']]'];const x=host.split(h.id,answer+'\n'+tags[0]+'\n'+JSON.stringify(delta)+'\n'+tags[1],turn);assert.equal(x.text,answer);h.messages.push({id:'reply-'+turn,role:'assistant',content:x.text});host.capture(h);host.task(h.id,turn,text,'complete');host.record(h.id,turn,x,x.raw,{});return plan}
 const text='BaTiO3 界面厚度 3.6 μm';run(a,'u1',text,'正常回答',envelope('u1',item('u1','interface',3.6,'界面厚度 3.6 μm')));
 const sa=await request(a.id,{op:'status'});assert.equal(sa.session.project,'materials');assert.equal(sa.session.count,2);assert.equal(sa.memories[0].status,'candidate');
 await request(a.id,{op:'review',confirm:true,id:sa.memories[0].id,action:'accept'});await request(a.id,{op:'share',confirm:true,id:sa.memories[0].id});
 const newPlan=run(b,'u2','BaTiO3 项目恢复','恢复回答',envelope('u2'));assert.match(newPlan.body,/3\.6/);
 const remote=path.join(root,'remote.git');git(['init','--bare',remote]);const adapter={verify:()=>({visibility:'PRIVATE',url:'https://github.com/test/private.git',name:'test/private'}),head:(repo,branch)=>git(['--git-dir='+remote,'rev-parse','refs/heads/'+branch],{allowFailure:true})||null,push:(repo,branch,revision,bare)=>git(['--git-dir='+bare,'push',remote,revision+':refs/heads/'+branch])};
 // Actual host durable state + actual checkpoint; mock private adapter matches v9 contract.
 let w=openWorkspace(wr);assert.equal(w.messages(sa.session.id).length,2);
 const future=Date.now()+30000;for(let n=0;n<5&&Q.ready(w,future);n++){const drain=Q.drain(w,{adapter,now:future});assert.equal(drain.state,'SYNCED',JSON.stringify(drain))}
 assert.equal(Q.queueStatus(w,sa.session.id).state,'SYNCED');assert.equal(w.status(sa.session.id).pending,0);
 const pinned=w.row(sa.session.id).remote_revision;assert.equal(git(['--git-dir='+remote,'rev-parse','refs/heads/'+sa.session.branch]),pinned);
 const restored=JSON.parse(git(['--git-dir='+remote,'show',pinned+':sessions/'+sa.session.id+'/memory/confirmed.json']));assert.equal(restored[0].v10.value,3.6);
 assert.equal(restored[0].source_turn,1);const tree=w.worktree(sa.session.id),ctx=fs.readFileSync(path.join(tree,'sessions',sa.session.id,'CONTEXT.md'),'utf8');assert.match(ctx,/3\.6/);w.close();
 host.close();host=createHost(root,{background:false});assert.equal((await request(a.id,{op:'status'})).session.count,2);
 assert.match(host.plan(b,'BaTiO3 项目恢复','u3',{v10Auto:true,history:'',limit:18000}).body,/3\.6/);
});
test('first empty greeting omits context and memory; substantive/attachment/manual turns do not; authorized capture repairs missing enrollment',async t=>{
 const root=make(t),wr=path.join(root,'data','studio-v9-workspace'),sessions=new Map(),host=createHost(root,{background:false});
 const server=http.createServer((req,res)=>host.handle(req,res,new URL(req.url,'http://127.0.0.1'),id=>sessions.get(id)));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{host.close();await new Promise(r=>server.close(r))});
 const request=async(hostId,body)=>{const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/v9/workspace',{method:'POST',headers:{'Content-Type':'application/json','X-Dot-Studio':'v9'},body:JSON.stringify({...body,hostId})});const x=await r.json();assert.ok(r.ok,JSON.stringify(x));return x};
 const create=id=>{const h={id,agentName:'Synthetic',messages:[]};sessions.set(id,h);host.created(h);return h};
 const a=create('aaaa1111');await request(a.id,{op:'configure',confirm:true,mode:'background',repo:'test/private',agentAccessConfirmed:true,project:'default',automatic:true,projects:registry});
 const packet={v10Auto:true,history:'',limit:18000};
 const greet=host.plan(a,'你好','hello-turn',packet,{attachments:0});assert.equal(greet.body,'');assert.equal(greet.protocol,'');assert.equal(greet.expectFooter,false);assert.equal(greet.noLegacyHandoff,true);
 const status=await request(a.id,{op:'status'});assert.equal(status.queue.enrolled,false,'empty session must still permit temporary mode');
 const b=create('bbbb2222');assert.match(host.plan(b,'你好','attachment-turn',packet,{attachments:1}).protocol,/DOTCHAT_MEMORY_V1/);
 const c=create('cccc3333');assert.match(host.plan(c,'你好','manual-turn',{...packet,v10Auto:false,history:'explicit context'}).body,/explicit context/);
 const d=create('dddd4444');const formal=host.plan(d,'正式样品厚度为47 μm','fact-turn',packet);assert.equal(formal.body,'');assert.match(formal.protocol,/DOTCHAT_MEMORY_V1/);assert.equal(formal.noLegacyHandoff,true);
 assert.equal(host.split(a.id,'你好！','hello-turn',{expectFooter:false}).error,null);assert.equal(host.split(d.id,'已记录。','fact-turn').error,'missing_footer');
 a.messages.push({id:'hello-turn',role:'user',content:'你好'});host.capture(a);assert.equal((await request(a.id,{op:'status'})).queue.enrolled,true);
 const w=openWorkspace(wr);try{w.db.prepare('UPDATE v10_outbox SET enrolled=0 WHERE session=?').run(status.session.id);host.capture(a);assert.equal(Q.queueStatus(w,status.session.id).enrolled,true)}finally{w.close()}
 // A later greeting can depend on earlier context, so it does not use the first-turn shortcut.
 const follow=host.plan(a,'你好','later-turn',packet);assert.match(follow.protocol,/DOTCHAT_MEMORY_V1/);assert.match(follow.body,/hello-turn/);
 const e=create('eeee5555');await request(e.id,{op:'temporary',confirm:true});assert.equal(host.plan(e,'你好','temporary-turn',packet),null);assert.equal((await request(e.id,{op:'status'})).temporary,true);
});
