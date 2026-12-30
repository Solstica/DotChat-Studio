'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {openWorkspace}=require('../../src/v10/runtime.cjs');
const {applyDelta,listMemory}=require('../../src/v10/memory.cjs');
const {git}=require('../../src/v9/git.cjs');
const {resolve,retrieve,terms}=require('../../src/v10/resolver.cjs');
let root,w,a,b;
function seed(s,id,content,role='user'){w.append(s,{id,role,content,createdAt:'2000-01-01T00:00:00Z'})}
test.before(()=>{root=fs.mkdtempSync(path.join(os.tmpdir(),'resolver-test-'));w=openWorkspace(path.join(root,'workspace'),{init:true});a=w.create({title:'Fictional A',project:'a'}).id;b=w.create({title:'Fictional B',project:'b'}).id;
 seed(a,'first-a','虚构样品界面厚度最初是2.7 μm。');seed(a,'correction-a','更正虚构样品界面厚度为3.6 μm，其余不变。');seed(a,'ack-a','已记录更正，后续按3.6 μm。','assistant');
 for(let i=0;i<25;i++)seed(a,'other-a-'+i,'Unrelated synthetic item '+i,i%2?'assistant':'user');
 seed(b,'private-b','虚构样品界面厚度为7.2 μm。专属乙项目记录。');
 w.memory(a,{kind:'parameter',content:'界面厚度 = 3.6 μm',status:'confirmed',sourceType:'user',sourceTurn:2});
});
test.after(()=>{w?.close();if(root)fs.rmSync(root,{recursive:true,force:true})});
test('Chinese substring and numeric unit exact history include original IDs and neighboring rows',()=>{
 const r=resolve(w,a,{text:'找原话：“界面厚度”及之前的更正来源'});assert.equal(r.mode,'E');assert.match(r.body,/correction-a/);assert.match(r.body,/first-a/);assert.match(r.body,/ack-a/);assert.match(r.body,/3\.6/);assert.doesNotMatch(r.body,/7\.2|private-b|专属乙/);assert.equal(r.confirmed_agent_read,false);
});
test('same term across projects is isolated; current session memory included',()=>{
 const r=resolve(w,a,{text:'虚构项目样品的界面厚度参数是什么？'});assert.equal(r.mode,'C');assert.match(r.body,/3\.6/);assert.doesNotMatch(r.body,/7\.2|private-b/);assert.equal(r.stats.selected_memory,1);const h=retrieve(w,b,'界面厚度',{});assert.equal(h.length,1);assert.equal(h[0].mid,'private-b');
});
test('unverified ordinary turn degrades locally; A only verified same-instance and no substitution',()=>{
 assert.equal(resolve(w,a,{text:'继续'}).mode,'D');assert.equal(resolve(w,a,{text:'继续',continuity:'verified'}).mode,'D');assert.equal(resolve(w,a,{text:'继续',continuity:'verified',allowAgentReplacement:false}).mode,'A');
});
test('pinned private revision verified in current cache, only raw message increment, no full history',()=>{
 const revision=w.checkpoint(a);w.db.prepare("UPDATE sessions SET pointer_enabled=1,remote_repo='fictional/test',remote_revision=?,sync_state='synced' WHERE id=?").run(revision,a);
 const now=1000000,opts={text:'继续实验参数',agentAccessConfirmed:true,remoteVerifiedRevision:revision,remoteVerifiedAt:now,nowMs:now};
 const r=resolve(w,a,opts);assert.equal(r.mode,'B',r.reason);assert.equal(r.revision,revision);assert.equal(r.provided_reference,true);assert.equal(r.confirmed_agent_read,false);assert.doesNotMatch(r.body,/Unrelated synthetic item|first-a/);
 seed(a,'local-delta','新消息：不要读取其他会话。');const d=resolve(w,a,opts);assert.equal(d.mode,'B',d.reason);assert.match(d.body,/local-delta/);assert.doesNotMatch(d.body,/private-b/);
 const later=w.checkpoint(a);assert.notEqual(later,revision);const overlay=resolve(w,a,opts);assert.equal(overlay.mode,'B',overlay.reason);assert.equal(overlay.revision,revision);assert.match(overlay.body,/local-delta/);
 assert.notEqual(resolve(w,a,{...opts,agentAccessConfirmed:false}).mode,'B');assert.notEqual(resolve(w,a,{...opts,remoteVerifiedAt:0}).mode,'B');assert.notEqual(resolve(w,a,{...opts,forceLocal:true}).mode,'B');assert.notEqual(resolve(w,a,{...opts,remoteVerifiedRevision:'f'.repeat(40)}).mode,'B');
 w.db.prepare('UPDATE sessions SET pointer_enabled=0 WHERE id=?').run(a);assert.notEqual(resolve(w,a,opts).mode,'B');assert.equal(resolve(w,a,{...opts,allowVerifiedAutoPointer:true}).mode,'B');
 w.memory(a,{kind:'parameter',content:'界面厚度新状态待确认',sourceType:'user'});assert.notEqual(resolve(w,a,opts).mode,'B');
});
test('current user message excluded from historical direct payload and budget bounded for 1000 messages',()=>{
 for(let i=0;i<1000;i++)seed(b,'long-'+i,`Fictional long history ${i} ${'abc '.repeat(100)}`,i%2?'assistant':'user');seed(b,'current-unique','只在当前输入存在的字符串UNIQUE_NOW');
 const r=resolve(w,b,{text:'只在当前输入存在的字符串UNIQUE_NOW',userMessageId:'current-unique',limits:{chars:1500,historyChars:1000}});assert.ok(r.body.length<=1500);assert.equal(r.stats.history_total,1001);assert.doesNotMatch(r.body,/current-unique|UNIQUE_NOW/);assert.equal(r.stats.bridge_wrapper_chars,null);assert.equal(r.stats.actual_total_chars,null)
});
test('path and query text cannot alter SQL filters',()=>{
 assert.ok(terms('x OR 1=1 中文术语').length);const r=retrieve(w,a,'\" OR 1=1; DROP TABLE messages; --',{results:4});for(const x of r)assert.notEqual(x.mid,'private-b');assert.equal(w.row(a).project,'a');
});

test('mock new-agent restore reads only pinned revision/session files; old correction stays traceable',()=>{
 const sid=w.create({title:'Synthetic recovery',project:'recovery'}).id;
 const source1='sample-a界面厚度是2.7 μm。',source2='更正：sample-a界面厚度修正为3.6 μm。';
 const item=(turn,evidence,value,operation='add',supersedes=null)=>({schema_version:1,turn_id:turn,memory_delta:[{operation,scope:'session',type:'parameter',key:'interface_thickness',value,unit:'μm',source_role:'user',source_message:turn,confidence:'explicit',evidence,entity:'sample-a',supersedes}],task_delta:[],decisions:[],open_questions:[],artifacts:[]});
 seed(sid,'memory-one',source1);const first=applyDelta(w,sid,'memory-one',item('memory-one',source1,2.7));assert.equal(first.active,1,JSON.stringify(first));
 const old=listMemory(w,sid)[0].id;seed(sid,'memory-two',source2);const second=applyDelta(w,sid,'memory-two',item('memory-two',source2,3.6,'supersede',old));assert.equal(second.active,1,JSON.stringify(second));
 const rev=w.checkpoint(sid);w.db.prepare("UPDATE sessions SET remote_repo='fictional/recovery',remote_revision=?,sync_state='synced' WHERE id=?").run(rev,sid);
 const now=Date.now();const r=resolve(w,sid,{text:'当前有效界面厚度参数是什么？',agentAccessConfirmed:true,allowVerifiedAutoPointer:true,remoteVerifiedRevision:rev,remoteVerifiedAt:now,nowMs:now});assert.equal(r.mode,'B',r.reason);assert.doesNotMatch(r.body,/3\.6|2\.7|memory-two/);
 // The mock agent receives only the emitted pointer and current question, then reads the named Git objects.
 const pointer=JSON.parse(r.body.split('\n')[1]);assert.equal(pointer.revision,rev);assert.equal(pointer.session,sid);assert.equal(pointer.repository,'fictional/recovery');
 const read=f=>git(['--git-dir='+w.bare,'show',pointer.revision+':'+f]);const prefix='sessions/'+pointer.session;
 const facts=JSON.parse(read(prefix+'/memory/confirmed.json'));const history=JSON.parse(read(prefix+'/memory/history.json'));
 assert.equal(facts.length,1);assert.match(facts[0].body,/3\.6/);assert.doesNotMatch(facts[0].body,/2\.7/);assert.match(read(prefix+'/CURRENT.md'),/3\.6/);assert.match(read(prefix+'/CONTEXT.md'),/memory-two/);assert.ok(history.some(m=>m.status==='inactive'&&m.body.includes('2.7')));assert.ok(history.some(m=>m.status==='confirmed'&&m.supersedes));
 const index=JSON.parse(read(prefix+'/conversations/index.json'));const raw=index.chunks.flatMap(c=>JSON.parse(read(prefix+'/conversations/chunks/'+c.file)));assert.equal(raw.find(row=>row.mid==='memory-two').body,source2);
});

test('old pinned AGENTS cannot authorize short schema; newer exact pinned AGENTS can',()=>{
 const {Workspace}=require('../../src/v9/workspace.cjs'),mem=require('../../src/v10/memory.cjs'),legacy=Workspace.init(path.join(root,'legacy-guide'));
 const id=legacy.create({project:'legacyguide'}).id;legacy.append(id,{id:'before-schema',role:'user',content:'synthetic prior conversation'});
 const old=legacy.checkpoint(id);legacy.close();
 const live=openWorkspace(path.join(root,'legacy-guide'));
 try{
  const now=Date.now(),opts={text:'继续项目',agentAccessConfirmed:true,allowVerifiedAutoPointer:true,remoteVerifiedRevision:old,remoteVerifiedAt:now,nowMs:now};
  live.db.prepare("UPDATE sessions SET remote_repo='example/private',remote_revision=?,sync_state='synced' WHERE id=?").run(old,id);
  const oldRef=resolve(live,id,opts);assert.equal(oldRef.mode,'B');assert.equal(oldRef.protocolReady,false);
  live.append(id,{id:'after-schema',role:'user',content:'synthetic latest message'});const next=live.checkpoint(id);
  assert.notEqual(next,old);assert.equal(git(['--git-dir='+live.bare,'show',next+':AGENTS.md']),mem.workspaceProtocol().trim());
  live.db.prepare("UPDATE sessions SET remote_revision=?,sync_state='synced' WHERE id=?").run(next,id);
  const nextRef=resolve(live,id,{...opts,remoteVerifiedRevision:next});assert.equal(nextRef.mode,'B');assert.equal(nextRef.protocolReady,true);
  assert.ok(mem.shortProtocolPrompt('next-turn').length<mem.protocolPrompt('next-turn').length);
 }finally{live.close()}
});
