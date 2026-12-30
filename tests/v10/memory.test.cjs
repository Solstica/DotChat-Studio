'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Workspace}=require('../../src/v9/workspace.cjs'),M=require('../../src/v10/memory.cjs');
const fixture=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-v10-memory-'));const w=Workspace.init(path.join(dir,'workspace'));t.after(()=>{w.close();fs.rmSync(dir,{recursive:true,force:true})});return w};
const user=(w,s,id,content)=>w.append(s.id,{id,role:'user',content,createdAt:'2026-01-01T00:00:00Z'});
const env=(id,m=[],extra={})=>({schema_version:1,turn_id:id,memory_delta:m,task_delta:[],decisions:[],open_questions:[],artifacts:[],...extra});
const fact=(id,value,evidence,extra={})=>({operation:'add',scope:'session',type:'parameter',key:'interface_thickness',value,unit:'um',source_role:'user',source_message:id,confidence:'explicit',evidence,...extra});
const footer=(id,data)=>'[[DOTCHAT_MEMORY_V1:'+id+']]\n'+(typeof data==='string'?data:JSON.stringify(data))+'\n[[/DOTCHAT_MEMORY_V1:'+id+']]';
test('footer strips metadata but preserves markdown, math, fenced JSON and code',()=>{
 const id='turn-1',d=env(id);
 const body='**正常**\n$E=mc^2$\n\n```json\n'+footer(id,d)+'\n```\n\n结论。';
 const got=M.splitReply(body+'\n\n'+footer(id,d),id);
 assert.equal(got.text,body);assert.deepEqual(got.delta,d);assert.equal(got.error,null);
 assert.equal(M.splitReply(body,id).error,'missing_footer');
 assert.equal(M.splitReply(body,id).text,body);
});
test('missing/invalid/oversized/wrong-turn footer never truncates surrounding visible response',()=>{
 const id='turn-1';
 let r=M.splitReply('答案\n'+footer(id,'{bad}')+'\n补充',id);assert.equal(r.error,'invalid_delta');assert.equal(r.text,'答案\n补充');assert.equal(r.raw,'{bad}');
 r=M.splitReply('答案\n'+footer(id,'a'.repeat(33000)),id);assert.equal(r.text,'答案');assert.equal(r.error,'delta_too_large');
 const incomplete='答案\n[[DOTCHAT_MEMORY_V1:'+id+']]\nunfinished visible?';r=M.splitReply(incomplete,id);assert.equal(r.text,incomplete);assert.equal(r.error,'incomplete_footer');
 r=M.splitReply('文本\n'+footer('other',env('other')),id);assert.equal(r.error,'missing_footer');
 r=M.splitReply('答案\n'+footer(id,{...env(id),turn_id:'wrong'}),id);assert.equal(r.error,'invalid_delta');assert.equal(r.text,'答案');
});
test('strict fields, types, arrays, source identity and command fields',()=>{
 const id='turn-1';
 for(const item of [fact(id,1,'1 um',{source_message:'other'}),fact(id,1,'1 um',{command:'echo'}),fact(id,1,'1 um',{key:12}),fact(id,{},'1 um'),fact(id,1,'1 um',{evidence:'x'.repeat(601)})]){
  const r=M.splitReply('a\n'+footer(id,env(id,[item])),id);assert.equal(r.error,'invalid_delta')
 }
 assert.equal(M.splitReply('a\n'+footer(id,env(id,Array.from({length:25},()=>fact(id,1,'1 um')))),id).error,'invalid_delta')
});
test('user correction stores old and active facts, stable source seq and projection excludes old',t=>{
 const w=fixture(t),s=w.create({project:'toy-a'});
 user(w,s,'u1','样品厚度为47 μm，界面厚度为2.7 μm');
 const initial=env('u1',[fact('u1',47,'样品厚度为47 μm',{key:'sample_thickness'}),fact('u1',2.7,'界面厚度为2.7 μm')]);
 assert.equal(M.applyDelta(w,s.id,'u1',initial).active,2);
 assert.equal(M.applyDelta(w,s.id,'u1',initial).duplicate,true);
 const old=M.listMemory(w,s.id).find(x=>x.key==='interface_thickness');
 assert.equal(old.value,2.7);assert.equal(old.source.seq,1);assert.equal(old.source.role,'user');
 user(w,s,'u2','界面厚度由2.7 μm 修正为3.6 μm，其他不变。');
 assert.equal(M.applyDelta(w,s.id,'u2',env('u2',[fact('u2',3.6,'界面厚度由2.7 μm 修正为3.6 μm',{operation:'supersede',supersedes:old.id})])).active,1);
 const curr=M.listMemory(w,s.id).find(x=>x.key==='interface_thickness');assert.equal(curr.value,3.6);assert.equal(curr.supersedes,old.id);assert.equal(curr.source.message_id,'u2');assert.equal(curr.source.seq,2);
 assert.equal(M.listMemory(w,s.id,{activeOnly:false}).find(x=>x.id===old.id).status,'superseded');
 const p=M.projection(w,s.id);assert.match(p.current,/"value":3.6/);assert.match(p.context,/"value":3.6/);assert.doesNotMatch(p.current,/"value":2.7/);assert.doesNotMatch(p.context,/"value":2.7/);assert.equal(p.confirmed.length,2);assert.equal(p.history.length,3);
 const source=w.search(s.id,'3.6');assert.ok(source.some(x=>x.mid==='u2'));
});
test('hypotheses, project/profile scope, unverified source and ambiguous contrary values require review',t=>{
 const w=fixture(t),a=w.create({project:'a'}),b=w.create({project:'b'});
 user(w,a,'a1','界面厚度3.6 μm');user(w,b,'b1','界面厚度7.2 μm');
 M.applyDelta(w,a.id,'a1',env('a1',[fact('a1',3.6,'界面厚度3.6 μm')]));
 M.applyDelta(w,b.id,'b1',env('b1',[fact('b1',7.2,'界面厚度7.2 μm')]));
 user(w,a,'a2','假设界面厚度8.4 μm');
 assert.equal(M.applyDelta(w,a.id,'a2',env('a2',[fact('a2',8.4,'假设界面厚度8.4 μm')])).candidates,1);
 user(w,a,'a3','界面厚度11 μm');
 assert.equal(M.applyDelta(w,a.id,'a3',env('a3',[fact('a3',11,'界面厚度11 μm'),fact('a3',11,'界面厚度11 μm',{scope:'project'}),fact('a3',11,'界面厚度11 μm',{scope:'profile'}),fact('a3',10,'fake',{key:'unverified',source_role:'model',confidence:'reported'})])).candidates,4);
 assert.equal(M.listMemory(w,a.id).length,1);assert.equal(M.listMemory(w,a.id)[0].value,3.6);assert.equal(M.listMemory(w,b.id)[0].value,7.2);
 assert.doesNotMatch(M.projection(w,b.id).context,/"value":3.6/);
 assert.equal(M.listMemory(w,a.id,{search:'7.2'}).length,0);
 assert.deepEqual(M.applyDelta(w,a.id,'b1',env('b1',[fact('b1',7.2,'界面厚度7.2 μm')])).error,'invalid_source');
});
test('wrong replacement or wrong target, negation and numeric substring cannot activate',t=>{
 const w=fixture(t),s=w.create({});
 user(w,s,'u1','界面厚度2.7 μm');M.applyDelta(w,s.id,'u1',env('u1',[fact('u1',2.7,'界面厚度2.7 μm')]));
 const id=M.listMemory(w,s.id)[0].id;
 user(w,s,'u2','界面厚度从2.7 μm 修正为3.6 μm');
 M.applyDelta(w,s.id,'u2',env('u2',[fact('u2',2.7,'界面厚度从2.7 μm 修正为3.6 μm',{operation:'update',supersedes:id})]));
 user(w,s,'u3','样品厚度不是47 μm，厚度为147 μm');
 M.applyDelta(w,s.id,'u3',env('u3',[fact('u3',47,'厚度为147 μm',{key:'sample'}),fact('u3',47,'样品厚度不是47 μm',{key:'other'})]));
 assert.equal(M.listMemory(w,s.id).length,1);assert.equal(M.listMemory(w,s.id)[0].value,2.7);
});
test('parallel agent duplicate and disagreement, no mutation on conflicting replay',t=>{
 const w=fixture(t),s=w.create({});user(w,s,'u1','界面厚度3.6 μm 或 7.2 μm');
 const f=fact('u1',3.6,'界面厚度3.6 μm'),alternative=fact('u1',7.2,'7.2 μm');
 let r=M.splitReply('代理1结论\n'+footer('u1',env('u1',[f]))+'\n代理2结论\n'+footer('u1',env('u1',[f,alternative])),'u1');
 assert.equal(r.text,'代理1结论\n代理2结论');assert.equal(r.delta.memory_delta.length,2);
 assert.equal(M.applyDelta(w,s.id,'u1',r.delta).candidates,2);assert.equal(M.listMemory(w,s.id).length,0);
 assert.equal(M.applyDelta(w,s.id,'u1',env('u1',[f])).error,'conflicting_turn_replay');assert.equal(M.listMemory(w,s.id).length,0);
});
test('source-bound local review permits only same-session records and conflict checks',t=>{
 const w=fixture(t),a=w.create({project:'a'}),b=w.create({project:'b'});
 user(w,a,'u1','界面厚度3.6 μm');M.applyDelta(w,a.id,'u1',env('u1',[fact('u1',3.6,'界面厚度3.6 μm')]));
 user(w,a,'u2','界面厚度7.2 μm');M.applyDelta(w,a.id,'u2',env('u2',[fact('u2',7.2,'界面厚度7.2 μm')]));
 const rows=M.listMemory(w,a.id,{activeOnly:false}),candidate=rows.find(m=>m.status==='candidate'),active=rows.find(m=>m.status==='active');
 assert.throws(()=>M.review(w,b.id,candidate.id,'accept'),/not found/);
 assert.throws(()=>M.review(w,a.id,candidate.id,'accept'),/conflict/);
 M.review(w,a.id,active.id,'archive');assert.equal(M.review(w,a.id,candidate.id,'accept').status,'active');
 assert.equal(M.listMemory(w,a.id)[0].value,7.2);
 assert.throws(()=>M.review(w,a.id,active.id,'restore'),/conflict/);
});
test('task reports remain separate from verified execution; invalid metadata journal local only',t=>{
 const w=fixture(t),s=w.create({});user(w,s,'u1','do test');w.task(s.id,'u1','do test');w.transition(s.id,'u1','submitted');
 const report={id:'test-it',title:'claimed test',status:'done',source_message:'u1'};
 assert.equal(M.applyDelta(w,s.id,'u1',env('u1',[],{task_delta:[report]})).status,'applied');
 const p=M.projection(w,s.id);assert.match(p.tasks,/Agent reported/);assert.match(p.tasks,/submitted/);assert.equal(w.db.prepare('SELECT status FROM tasks WHERE session=? AND task_id=?').get(s.id,'u1').status,'submitted');
 user(w,s,'u2','another');assert.equal(M.recordTurnIssue(w,s.id,'u2','invalid_delta','junk metadata').status,'needs_review');
 assert.doesNotMatch(M.projection(w,s.id).tasks,/junk metadata/);
});
test('empty delta no memory or extra events and durable restart',t=>{
 const w=fixture(t),s=w.create({});user(w,s,'u1','你好');const before=w.status(s.id).pending;
 assert.equal(M.applyDelta(w,s.id,'u1',env('u1')).added,0);assert.equal(w.status(s.id).pending,before);
 const other=new Workspace(w.root);try{assert.equal(M.applyDelta(other,s.id,'u1',env('u1')).duplicate,true);assert.equal(M.listMemory(other,s.id).length,0)}finally{other.close()}
});
test('ambiguous double numbers, alternatives and unscoped sample-specific facts remain candidates',t=>{
 const w=fixture(t),s=w.create({});
 user(w,s,'a','界面厚度3.6 μm、样品厚度47 μm');
 assert.equal(M.applyDelta(w,s.id,'a',env('a',[fact('a',47,'界面厚度3.6 μm、样品厚度47 μm')])).candidates,1);
 user(w,s,'b','界面厚度3.6 μm 或 7.2 μm');
 assert.equal(M.applyDelta(w,s.id,'b',env('b',[fact('b',3.6,'界面厚度3.6 μm')])).candidates,1);
 user(w,s,'c','第二样品界面厚度7.2 μm');
 assert.equal(M.applyDelta(w,s.id,'c',env('c',[fact('c',7.2,'第二样品界面厚度7.2 μm')])).candidates,1);
 assert.equal(M.listMemory(w,s.id).length,0);
});
