'use strict'
// Offline regression: copies only known host source files. Loopback serves both real routes;
// the VM replaces the bridge's outbound fetch. Does not load an account or extract any ZIP.
const {test}=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),vm=require('node:vm')
const {spawn}=require('node:child_process'),{once}=require('node:events'),{setTimeout:delay}=require('node:timers/promises')
const host=path.resolve(process.argv[2]||'.')
require('../../zip-ui-test.cjs')
const b64='UEsDBBQAAAAAAAAAIQBbgIuIBAAAAAQAAAAIAAAAZGF0YS5iaW4A/wqAUEsBAhQDFAAAAAAAAAAhAFuAi4gEAAAABAAAAAgAAAAAAAAAAAAAAIABAAAAAGRhdGEuYmluUEsFBgAAAAABAAEANgAAACoAAAAAAA=='
const zip={kind:'zip',mime:'application/zip',name:'复习资料.ZIP',dataUrl:'data:application/zip;base64,'+b64}
const png={mime:'image/png',name:'tiny.png',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR42mP8z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'}
const read=f=>fs.readFileSync(path.join(host,f),'utf8')
const json=(v,status=200)=>new Response(JSON.stringify(v),{status})
test('actual patched local session + bridge routes; mock only the upstream transport',{timeout:35000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-zip-offline-'))
 let bridge,child
 t.after(async()=>{
  try{if(child && child.exitCode===null && child.signalCode===null){const done=once(child,'exit');child.kill();await done}}finally{
   if(bridge?.listening)await new Promise(r=>{bridge.close(r);bridge.closeAllConnections()})
   fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})
  }
 })
 const files=['server.mjs','memory.mjs','catalog.mjs','updates.mjs','studio-repo.cjs','package.json','public/context.js']
 if(fs.existsSync(path.join(host,'route-state.cjs')))files.push('route-state.cjs')
 if(fs.existsSync(path.join(host,'v7-routes.cjs')))files.push('v7-routes.cjs','v7-git.cjs','v7-files.cjs','v7-worker.cjs')
 if(fs.existsSync(path.join(host,'v71-shell.cjs')))files.push('v71-shell.cjs')
 const hasV9=fs.existsSync(path.join(host,'studio-v9/host.cjs'));if(hasV9)files.push('studio-v9/git.cjs','studio-v9/workspace.cjs','studio-v9/host.cjs')
 const hasV10=fs.existsSync(path.join(host,'studio-v10/host.cjs'));if(hasV10)files.push(...['host','runtime','resolver','queue','worker','memory','projects'].map(n=>'studio-v10/'+n+'.cjs'));
 for(const f of files){fs.mkdirSync(path.dirname(path.join(dir,f)),{recursive:true});fs.copyFileSync(path.join(host,f),path.join(dir,f))}
 let mode='ok',routeMode='spawn',clock=0,last=null,memoryFixture=null
 const routingActive=fs.existsSync(path.join(host,'route-state.cjs'))
 const calls=[],uploads=[],messages=[]
 const fake=async(input,init)=>{
  const pathname=new URL(input).pathname
  if(pathname.endsWith('/files')&&init.method==='POST'){
   calls.push('upload')
   const file=init.body.get('file')
   uploads.push({name:file.name,type:file.type,bytes:Buffer.from(await file.arrayBuffer())})
   if(mode==='reject')return json({},415)
   if(mode==='missingId')return json({})
   return json({file_id:'f'+uploads.length})
  }
  if(pathname.endsWith('/prepare')&&init.method==='POST'){calls.push('prepare');return json({})}
  if(pathname.endsWith('/messages')&&init.method==='POST'){
   calls.push('send');last=JSON.parse(init.body);messages.push(last.content);return json({id:'sent'})
  }
  if(pathname.endsWith('/messages')&&init.method==='GET'){
   calls.push('read')
   const seed=/SUBAGENT_START_([a-f0-9]+)/.exec(last.content.text)[1],key=/ROUTE_([a-f0-9]{16})/.exec(last.content.text)[1]
   const names=[...last.content.text.matchAll(/代理 ([1-4])：首选 (s_[a-z0-9_]+)；备用 (s_[a-z0-9_]+)/g)];
   let lines;
   const turn=/\[\[DOTCHAT_MEMORY_V1:([a-zA-Z0-9_-]+)\]\]/.exec(last.content.text)?.[1];
   const footer=turn&&memoryFixture?['[[DOTCHAT_MEMORY_V1:'+turn+']]',
     JSON.stringify({schema_version:1,turn_id:turn,memory_delta:memoryFixture(turn),task_delta:[],decisions:[],open_questions:[],artifacts:[]}),
     '[[/DOTCHAT_MEMORY_V1:'+turn+']]']:[];
   if(names.length){
    lines=names.flatMap((m,n)=>{
     const action=routeMode==='partial'?(n===0?'recovered':'blocked'):routeMode;
     const name=action==='recovered'?m[3]:action==='spawn'||action==='reuse'?m[2]:'-';
     return ['ROUTE_'+key+' '+m[1]+' '+action+' '+name,...(['recovered','spawn','reuse'].includes(action)?['OK',...footer,'MEM_'+key,'ok','DONE_'+key]:['routing failed'])];
    });
   }else lines=['ROUTE_'+key+' 1 spawn','OK',...footer,'MEM_'+key,'ok','DONE_'+key];
   return json({items:[{id:'sent'},{account_user_id:'calpico-member-test',content:{text:['SUBAGENT_START_'+seed,...lines,'SUBAGENT_END_'+seed].join('\n')}}]})
  }
  throw Error('unplanned mock request')
 }
 const policyContext={module:{exports:{}}}
 vm.runInNewContext(read('poll-policy.cjs'),policyContext)
 const requireFake=k=>{
  switch(k){
   case 'http':return {createServer:f=>(bridge=http.createServer(f))}
   case 'crypto':return crypto
   case './package.json':return {version:'test'}
   case './poll-policy.cjs':return policyContext.module.exports
   case './route-state.cjs':return require(path.join(host,'route-state.cjs'))
   default:throw Error('unexpected bridge dependency: '+k)
  }
 }
 vm.runInNewContext(read('dot_subagent_server.cjs'),{
  require:requireFake,console:{log(){},error(){}},URL,Buffer,Blob,FormData,AbortSignal,fetch:fake,
  performance:{now:()=>clock},setTimeout:(f,n)=>{clock+=n;queueMicrotask(f)},
  process:{pid:1,env:{DOT_ROOM_ID:'fake-room',CHATGPT_ACCESS_TOKEN:'test-only',CHATGPT_ACCOUNT_ID:'test-only',PORT:'0'}}
 })
 await once(bridge,'listening')
 const stop=s=>new Promise(r=>{s.close(r);s.closeAllConnections()})
 const temp=http.createServer()
 temp.listen(0,'127.0.0.1');await once(temp,'listening');const port=temp.address().port;await stop(temp)
 child=spawn(process.execPath,['server.mjs'],{cwd:dir,env:{
  PATH:process.env.PATH,...(process.env.SystemRoot?{SystemRoot:process.env.SystemRoot}:{}),HOME:dir,USERPROFILE:dir,
  DOT_PORT:String(bridge.address().port),UI_PORT:String(port),DOT_SERVER_SCRIPT:path.join(dir,'unused'),
  DOT_SUPER_UPDATES:'off',DOT_TIMEOUT_MS:'30000',CODEX_AUTH_PATH:path.join(dir,'never')
 },stdio:'ignore'})
 const base='http://127.0.0.1:'+port+'/api/'
 const api=async(route,body,want=200)=>{
  const r=await fetch(base+route,{method:body?'POST':'GET',body:JSON.stringify(body),headers:{'Content-Type':'application/json'}})
  const value=await r.json();assert.equal(r.status,want,JSON.stringify(value).slice(0,260));return value
 }
 let started=false
 for(let i=0;i<200&&!started;i++){try{started=(await api('health')).ready}catch{}if(!started)await delay(40)}
 assert.equal(started,true,'isolated local host failed to start')
 const create=async(count=1)=>(await api('sessions',{agentName:'ZIP regression',count},201)).session.id
 const send=(id,images,clientId='fixture0001',text='',status=202,baseCount=0)=>api('sessions/'+id+'/messages',{text,background:true,baseCount,clientId,images},status)
 const result=async id=>{for(let i=0;i<160;i++){const s=(await api('sessions/'+id)).session;if(!s.pendingId)return s;await delay(20)}throw Error('local job did not finish')}
 await t.test('ZIP-only: original filename, bytes, MIME, file ID, persisted file and non-image Markdown',async()=>{
  const id=await create();const start=calls.length
  await send(id,[zip]);const s=await result(id)
  assert.deepEqual(calls.slice(start),['upload','prepare','send','read']);assert.equal(s.messages.at(-1).content,'OK')
  assert.equal(uploads[0].name,zip.name);assert.equal(uploads[0].type,zip.mime);assert.deepEqual(uploads[0].bytes,Buffer.from(b64,'base64'))
  assert.deepEqual(messages[0].attachments,[{type:'file',file_id:'f1'}]);assert.doesNotMatch(messages[0].text,/data:application\/zip;base64,/)
  const im=s.messages[0].images[0];assert.equal(im.kind,'zip');assert.match(im.file,/\.zip$/i)
  assert.deepEqual(fs.readFileSync(path.join(dir,'data','records','media',im.file)),uploads[0].bytes)
  const md=await (await fetch(base+'sessions/'+id+'/export')).text();assert.match(md,/\.zip\)/i);assert.doesNotMatch(md,/!\[[^\]]*ZIP[^\]]*\]\(/i)
  const duplicate=await send(id,[zip]);assert.equal(duplicate.duplicate,true);assert.deepEqual(calls.slice(start),['upload','prepare','send','read'])
 })
 await t.test('mixed image + ZIP: two uploads, one message, correct order',async()=>{
  const id=await create(),start=calls.length,n=uploads.length
  await send(id,[png,zip],'fixture0002','compare');const s=await result(id);assert.equal(s.messages.length,2)
  assert.deepEqual(calls.slice(start),['upload','upload','prepare','send','read'])
  assert.equal(uploads[n].type,png.mime);assert.deepEqual(uploads[n+1].bytes,Buffer.from(b64,'base64'))
  assert.deepEqual(messages.at(-1).attachments.map(x=>x.file_id),['f'+(n+1),'f'+(n+2)])
 })
 await t.test('invalid signature, name, oversize and 9 attachments: local rejection, zero upstream calls',async()=>{
  const id=await create(),n=calls.length
  for(const images of [[{...zip,dataUrl:'data:application/zip;base64,d3Jvbmc='}],[{...zip,name:'../wrong.zip'}],[{...zip,dataUrl:'data:application/zip;base64,'+Buffer.alloc(8*1024*1024+1).toString('base64')}],Array(9).fill(zip)])
   await send(id,images,'fixture0003','bad',400)
  assert.equal(calls.length,n);assert.equal((await result(id)).messages.length,0)
 })
 await t.test('415 and absent file_id: no message POST, no auto retry and explicit local failure',async()=>{
  for(const variant of ['reject','missingId']){
   mode=variant;const id=await create(),n=calls.length;await send(id,[zip])
   const s=await result(id);assert.equal(s.failure,'zip_upload');assert.equal(s.messages.length,1);assert.deepEqual(calls.slice(n),['upload'])
  }
 })
 if(routingActive){
  mode='ok';
  await t.test('collision recovery and persistent reuse: original session, one POST, ZIP uploaded once',async()=>{
   const id=await create(),start=calls.length;routeMode='recovered';
   await send(id,[zip],'route0001','recover');let s=await result(id);
   assert.deepEqual(s.messages.at(-1).meta.routes,['recovered']);assert.equal(s.messages.at(-1).content,'OK');
   const saved=s.routing['1'][0];assert.match(saved,/_g[a-f0-9]{16}_1_1$/);
   assert.deepEqual(calls.slice(start),['upload','prepare','send','read']);assert.match(messages.at(-1).text,/already exists/);
   routeMode='reuse';const mark=calls.length;
   await send(id,[],'route0002','continue',202,s.messages.length);s=await result(id);
   assert.equal(s.routing['1'][0],saved);assert.match(messages.at(-1).text,new RegExp('首选 '+saved+'；'));
   assert.deepEqual(s.messages.at(-1).meta.routes,['continued']);assert.deepEqual(calls.slice(mark),['prepare','send','read']);
   const before=s.memory;
   routeMode='blocked';const n=calls.length;
   await send(id,[],'route0003','blocked',202,s.messages.length);s=await result(id);
   assert.equal(s.failure,'route_blocked');assert.equal(s.messages.at(-1).role,'user');assert.deepEqual(s.memory,before);
   assert.equal(s.routing['1'][0],saved);assert.deepEqual(calls.slice(n),['prepare','send','read']);
   routeMode='unknown';const u=calls.length;
   await send(id,[],'route0004','unknown',202,s.messages.length);s=await result(id);
   assert.equal(s.failure,'route_unknown');assert.equal(s.messages.at(-1).role,'user');assert.deepEqual(s.memory,before);assert.deepEqual(calls.slice(u),['prepare','send','read']);
  });
  await t.test('two slots: partial recovery retains only successful agent answer, reports missing slot',async()=>{
   const id=await create(2),n=calls.length;routeMode='partial';
   await send(id,[],'route0005','parallel');const s=await result(id);
   assert.equal(s.messages.at(-1).meta.routePartial,true);
   assert.deepEqual(s.messages.at(-1).meta.routes,['recovered','blocked']);
   assert.match(s.messages.at(-1).content,/代理 2：本轮明确未派发/);
   assert.doesNotMatch(s.messages.at(-1).content,/routing failed/);
   assert.deepEqual(calls.slice(n),['prepare','send','read']);
   assert.notEqual(s.routing['2'][0],s.routing['2'][1]);
  });
 }

 if(hasV9)await t.test('V9 actual host: opt-in capture, independent sessions, confirmed reference vs fallback and no extra Dot calls',async()=>{
  mode='ok';routeMode='spawn';const a=await create(),b=await create();
  await send(a,[],'v9old0001','OLD_PRE_BINDING_DATA');let as=await result(a);
  const ws=async(hostId,body,want=200,headers={'Content-Type':'application/json','X-Dot-Studio':'v9'})=>{
   const r=await fetch(base+'v9/workspace',{method:'POST',headers,body:JSON.stringify({...body,hostId})});const j=await r.json();assert.equal(r.status,want,JSON.stringify(j));return j
  };
  assert.equal((await ws(a,{op:'status'})).initialized,false);
  await ws(a,{op:'bind',project:'alpha'},400);assert.equal((await ws(a,{op:'status'})).initialized,false);
  await ws(a,{op:'bind',project:'alpha',confirm:true},403,{'Content-Type':'application/json'});
  let aa=(await ws(a,{op:'bind',project:'alpha',confirm:true},201)).session;
  const bb=(await ws(b,{op:'bind',project:'beta',confirm:true},201)).session;
  assert.notEqual(aa.branch,bb.branch);assert.equal((await ws(a,{op:'status'})).session.count,0);
  routeMode='reuse';let n=calls.length;await send(a,[],'v9now0001','ALPHA_NEW_CONTEXT',202,as.messages.length);as=await result(a);
  assert.deepEqual(calls.slice(n),['prepare','send','read']);assert.equal((await ws(a,{op:'status'})).session.count,2);
  await send(b,[],'v9now0002','BETA_OTHER_CONTEXT');await result(b);
  assert.equal((await ws(b,{op:'status'})).session.count,2);
  aa=(await ws(a,{op:'checkpoint',confirm:true})).session;assert.equal(aa.pending,0);
  const {Workspace}=require(path.join(dir,'studio-v9/workspace.cjs')),{git}=require(path.join(dir,'studio-v9/git.cjs'));
  const w=new Workspace(path.join(dir,'data','studio-v9-workspace')),remote=path.join(dir,'fake-private.git');git(['init','--bare','--initial-branch=main',remote]);
  try{
   assert.deepEqual(w.messages(aa.id).map(x=>x.body),['ALPHA_NEW_CONTEXT','OK']);
   assert.deepEqual(w.messages(bb.id).map(x=>x.body),['BETA_OTHER_CONTEXT','OK']);
   const task=w.db.prepare('SELECT status FROM tasks WHERE session=?').get(aa.id);assert.equal(task.status,'complete');
   const adapter={verify:name=>({name,visibility:'PRIVATE'}),head:(_name,branch)=>git(['--git-dir='+remote,'rev-parse','refs/heads/'+branch],{allowFailure:true}),push:(_name,branch,rev,bare)=>git(['--git-dir='+bare,'push',remote,rev+':refs/heads/'+branch])};
   w.sync(aa.id,'Example/Private',{confirm:true,adapter});
  }finally{w.close()}
  await ws(a,{op:'pointer',confirm:true,enabled:true},400);
  await ws(a,{op:'pointer',confirm:true,enabled:true,agentAccessConfirmed:true});
  n=calls.length;await send(a,[],'v9pointer1','CONTINUE_ALPHA',202,as.messages.length);as=await result(a);
  const sent=messages.at(-1).text;assert.match(sent,/Git 工作空间引用/);assert.match(sent,new RegExp(aa.branch));assert.match(sent,/CONTINUE_ALPHA/);assert.doesNotMatch(sent,/OLD_PRE_BINDING_DATA|BETA_OTHER_CONTEXT|ALPHA_NEW_CONTEXT/);
  assert.deepEqual(calls.slice(n),['prepare','send','read']);const st=await ws(a,{op:'status'});assert.equal(st.context.source,'workspace-reference');assert.equal(st.context.confirmed_agent_read,false);assert.ok(st.session.pending>0);
  n=calls.length;await send(a,[],'v9fallback1','LOCAL_FALLBACK',202,as.messages.length);as=await result(a);
  assert.match(messages.at(-1).text,/ALPHA_NEW_CONTEXT/);assert.doesNotMatch(messages.at(-1).text,/Git 工作空间引用/);assert.deepEqual(calls.slice(n),['prepare','send','read']);
  assert.equal((await ws(a,{op:'status'})).context.source,'legacy-local-history');
 });

 if(hasV10)await t.test('V10 actual installed host: auto project, same-turn correction, checkpoint, temporary and safe recovery',async()=>{
  mode='ok';routeMode='spawn';
  const a=await create(),ws=async(hostId,body)=>{const r=await fetch(base+'v9/workspace',{method:'POST',headers:{'Content-Type':'application/json','X-Dot-Studio':'v9'},body:JSON.stringify({...body,hostId})});const j=await r.json();assert.ok(r.ok,JSON.stringify(j));return j};
  await ws(a,{op:'configure',confirm:true,mode:'local',project:'default',automatic:true,projects:[{project:'materials',aliases:['BaTiO3']},{project:'course',aliases:['材料制备原理']}]});
  const b=await create();assert.match((await ws(a,{op:'status'})).session.project,/^isolated-/);
  assert.notEqual((await ws(b,{op:'status'})).session.branch,(await ws(a,{op:'status'})).session.branch);
  const fact=(turn,value,evidence,extra={})=>({operation:'add',scope:'session',type:'parameter',key:'interface',value,unit:'μm',source_role:'user',source_message:turn,confidence:'explicit',evidence,...extra});
  memoryFixture=turn=>[fact(turn,2.7,'界面厚度 2.7 μm')];
  let n=calls.length;await send(a,[],'v10turn01','BaTiO3 界面厚度 2.7 μm');let as=await result(a);
  assert.deepEqual(calls.slice(n),['prepare','send','read']);assert.equal(as.messages.at(-1).content,'OK');
  let st=await ws(a,{op:'status'});assert.equal(st.session.project,'materials');assert.equal(st.session.count,2);assert.equal(st.memories[0].value,2.7);assert.equal(st.memories[0].status,'active');
  const old=st.memories[0].id;memoryFixture=turn=>[fact(turn,3.6,'界面厚度修正为 3.6 μm',{operation:'supersede',supersedes:old})];
  routeMode='reuse';n=calls.length;await send(a,[],'v10turn02','界面厚度修正为 3.6 μm',202,as.messages.length);as=await result(a);
  assert.deepEqual(calls.slice(n),['prepare','send','read']);st=await ws(a,{op:'status'});assert.equal(st.memories.find(x=>x.id===old).status,'superseded');assert.equal(st.memories.find(x=>x.status==='active').value,3.6);
  memoryFixture=turn=>[fact(turn,8.4,'暂时假设界面厚度为 8.4 μm')];await send(a,[],'v10turn03','暂时假设界面厚度为 8.4 μm',202,as.messages.length);as=await result(a);
  st=await ws(a,{op:'status'});assert.equal(st.memories.find(x=>x.status==='active').value,3.6);assert.equal(st.memories.find(x=>x.value===8.4).status,'candidate');
  assert.equal(st.context.confirmed_agent_read,false);assert.ok(st.context.stats.actual_total_chars>0);
  await ws(a,{op:'checkpoint',confirm:true});for(let i=0;i<100;i++){st=await ws(a,{op:'status'});if(st.session.pending===0)break;await delay(100)}assert.equal(st.session.pending,0);
  const {git}=require(path.join(dir,'studio-v9/git.cjs'));const tree=path.join(dir,'data','studio-v9-workspace','trees',st.session.id);
  assert.match(git(['-C',tree,'show','HEAD:sessions/'+st.session.id+'/CURRENT.md']),/3\.6/);
  const context=git(['-C',tree,'show','HEAD:sessions/'+st.session.id+'/CONTEXT.md']);assert.match(context,/3\.6/);assert.match(context,new RegExp(old));assert.doesNotMatch(context,/8\.4/);
  routeMode='spawn';memoryFixture=turn=>[fact(turn,7.2,'界面厚度 7.2 μm')];await send(b,[],'v10other1','材料制备原理 界面厚度 7.2 μm');await result(b);assert.equal((await ws(b,{op:'status'})).session.project,'course');assert.doesNotMatch(messages.at(-1).text,/3\.6/);
  // Existing Fork graph is scoped by server-side chat binding, not a browser supplied path/ref.
  const bState=await ws(b,{op:'status'});await ws(b,{op:'checkpoint',confirm:true});
  for(let i=0;i<100;i++){if((await ws(b,{op:'status'})).session.pending===0)break;await delay(100)}
  const ga=await ws(a,{op:'git-view',gitOp:{op:'history'}}),gb=await ws(b,{op:'git-view',gitOp:{op:'history'}});
  assert.equal(ga.branch,st.session.branch);assert.equal(gb.branch,bState.session.branch);assert.notEqual(ga.head,gb.head);assert.ok(!ga.rows.some(x=>x.id===gb.head));
  const files=await ws(a,{op:'git-view',gitOp:{op:'tree',commit:ga.head,dir:'sessions'}});assert.deepEqual(files.entries.map(x=>x.name),[st.session.id]);
  const snap=await ws(a,{op:'git-view',gitOp:{op:'preview',commit:ga.head,file:'sessions/'+st.session.id+'/CONTEXT.md'}});assert.match(snap.text,/3\.6/);
  await assert.rejects(ws(a,{op:'git-view',gitOp:{op:'history',ref:gb.head}}),/不属于当前会话/);
  await assert.rejects(ws(a,{op:'git-view',gitOp:{op:'commit',file:'x'}}),/只读/);
  const temporary=await create();await ws(temporary,{op:'temporary',confirm:true});memoryFixture=()=>[];await send(temporary,[],'v10temp01','临时会话');await result(temporary);assert.equal((await ws(temporary,{op:'status'})).temporary,true);assert.doesNotMatch(messages.at(-1).text,/DOTCHAT_MEMORY_V1/);await assert.rejects(ws(temporary,{op:'git-view',gitOp:{op:'history'}}),/临时对话/);
  // Manual sync policy prevents the production worker calling any network adapter.
  // The test performs the real Git push into an isolated bare Git repository,
  // then injects the exact verified adapter proof for this fixture only.
  await ws(a,{op:'configure',confirm:true,mode:'manual',repo:'Example/Private',project:'default',automatic:true,agentAccessConfirmed:true,projects:[{project:'materials',aliases:['BaTiO3']}]});
  const c=await create();memoryFixture=turn=>[fact(turn,3.6,'界面厚度 3.6 μm')];routeMode='spawn';
  await send(c,[],'v10ref001','BaTiO3 SYNTHETIC_PRIVATE_RAW_PHRASE 界面厚度 3.6 μm');let cs=await result(c);
  let cx;await ws(c,{op:'checkpoint',confirm:true});for(let i=0;i<100;i++){cx=await ws(c,{op:'status'});if(cx.session.pending===0&&cx.queue.state==='CHECKPOINTED')break;await delay(100)}assert.equal(cx.session.pending,0);assert.equal(cx.queue.state,'CHECKPOINTED');
  const {openWorkspace}=require(path.join(dir,'studio-v10/runtime.cjs')),w=openWorkspace(path.join(dir,'data','studio-v9-workspace')),fakeRemote=path.join(dir,'v10-private-fixture.git');
  git(['init','--bare',fakeRemote]);let pinned;
  try{
    const adapter={verify:name=>({name,visibility:'PRIVATE'}),head:(_name,branch)=>git(['--git-dir='+fakeRemote,'rev-parse','refs/heads/'+branch],{allowFailure:true}),push:(_name,branch,rev,bare)=>git(['--git-dir='+bare,'push',fakeRemote,rev+':refs/heads/'+branch])};
    const synced=w.sync(cx.session.id,'Example/Private',{confirm:true,adapter});pinned=synced.remote_revision;
    w.db.prepare("UPDATE v10_outbox SET last_success=?,revision=?,state='SYNCED',due_ms=NULL WHERE session=?").run(Date.now(),pinned,cx.session.id);
    const recovered=JSON.parse(git(['--git-dir='+fakeRemote,'show',pinned+':sessions/'+cx.session.id+'/memory/confirmed.json']));assert.equal(recovered[0].v10.value,3.6);assert.match(git(['--git-dir='+fakeRemote,'show',pinned+':AGENTS.md']),/DOTCHAT_MEMORY_V1 stable schema 1/);
  }finally{w.close()}
  memoryFixture=()=>[];routeMode='recovered';n=calls.length;await send(c,[],'v10ref002','继续该实验',202,cs.messages.length);cs=await result(c);
  assert.deepEqual(calls.slice(n),['prepare','send','read']);assert.match(messages.at(-1).text,/Git 工作区引用/);assert.match(messages.at(-1).text,new RegExp(pinned));assert.doesNotMatch(messages.at(-1).text,/SYNTHETIC_PRIVATE_RAW_PHRASE|更新后的累计交接摘要|schema_version.*memory_delta/);assert.match(messages.at(-1).text,/stable schema 1/);assert.match(messages.at(-1).text,/CURRENT\.md、CONTEXT\.md/);
  const pointerState=await ws(c,{op:'status'});assert.equal(pointerState.context.mode,'B');assert.equal(pointerState.context.protocolReady,true);assert.equal(pointerState.context.confirmed_agent_read,false);
  console.log('V10 mock bridge actual envelope characters:',pointerState.context.stats.actual_total_chars,'; local context characters:',pointerState.context.stats.context_chars);
  memoryFixture=null;routeMode='reuse';
 });

})
