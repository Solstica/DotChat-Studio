'use strict'
// Offline regression: copies only known host source files. Loopback serves both real routes;
// the VM replaces the bridge's outbound fetch. Does not load an account or extract any ZIP.
const {test}=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),vm=require('node:vm')
const {spawn}=require('node:child_process'),{once}=require('node:events'),{setTimeout:delay}=require('node:timers/promises')
const host=path.resolve(process.argv[2]||'.')
require('./zip-ui-test.cjs')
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
 for(const f of files){fs.mkdirSync(path.dirname(path.join(dir,f)),{recursive:true});fs.copyFileSync(path.join(host,f),path.join(dir,f))}
 let mode='ok',clock=0,last=null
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
   return json({items:[{id:'sent'},{account_user_id:'calpico-member-test',content:{text:['SUBAGENT_START_'+seed,'ROUTE_'+key+' 1 spawn','OK','MEM_'+key,'ok','DONE_'+key,'SUBAGENT_END_'+seed].join('\n')}}]})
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
  ...(process.env.SystemRoot?{SystemRoot:process.env.SystemRoot}:{}),HOME:dir,USERPROFILE:dir,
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
 const create=async()=>(await api('sessions',{agentName:'ZIP regression'},201)).session.id
 const send=(id,images,clientId='fixture0001',text='',status=202)=>api('sessions/'+id+'/messages',{text,background:true,baseCount:0,clientId,images},status)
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
})
