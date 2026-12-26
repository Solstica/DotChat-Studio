'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Workspace}=require('./workspace.cjs');
function createHost(root){
 const workspaceRoot=path.join(root,'data','studio-v9-workspace');const marker=path.join(workspaceRoot,'workspace.local.json');
 let recovered=false;const lastContext=new Map();
 function withWorkspace(fn,{init=false}={}){
  if(!init&&!fs.existsSync(marker))return null;
  const w=init?Workspace.init(workspaceRoot):new Workspace(workspaceRoot);
  try{if(!recovered){w.tx(()=>{const interrupted=w.db.prepare("SELECT session FROM tasks WHERE status='submitted'").all();w.db.prepare("UPDATE tasks SET status='unknown' WHERE status='submitted'").run();for(const item of interrupted)w.event(item.session,crypto.randomUUID(),'task-recovery')});recovered=true}return fn(w)}finally{w.close()}
 }
 function capture(session){
  try{withWorkspace(w=>{
   const s=w.binding(session.id);if(!s||s.state!=='active')return;
   for(const message of session.messages.slice(s.start_after)){
    if(['user','assistant'].includes(message.role))w.append(s.id,{id:message.id,role:message.role,content:message.content||'',createdAt:message.createdAt,attachments:Array.isArray(message.images)?message.images.length:0})
   }
  })}catch{console.error('[v9] Local workspace capture failed; original chat retained.')}
 }
 function task(session,id,text,status){
  try{withWorkspace(w=>{
   const s=w.binding(session);if(!s||s.state!=='active')return;
   if(status==='prepared')w.task(s.id,id,text);
   else if(status==='failed'){
    const row=w.db.prepare('SELECT status FROM tasks WHERE session=? AND task_id=?').get(s.id,id);
    if(row?.status==='prepared')w.transition(s.id,id,'blocked');else if(row?.status==='submitted')w.transition(s.id,id,'unknown')
   }else w.transition(s.id,id,status)
  })}catch{console.error('[v9] Task journal unavailable; original routing remains authoritative.')}
 }
 function context(session,text,taskId){
  try{const result=withWorkspace(w=>{const s=w.binding(session.id);if(!s)return null;const expected=session.messages.slice(s.start_after).filter(m=>['user','assistant'].includes(m.role)),stored=w.messages(s.id);if(expected.length!==stored.length||expected.some((m,i)=>m.id!==stored[i].mid||m.role!==stored[i].role||(m.content||'')!==stored[i].body))return null;return w.pointer(s.id,taskId,text)});
   if(lastContext.size>512&&!lastContext.has(session.id))lastContext.delete(lastContext.keys().next().value);
   lastContext.set(session.id,{source:result?'workspace-reference':'legacy-local-history',provided_reference:!!result,confirmed_agent_read:false,revision:result?.revision||null});
   return result
  }catch{lastContext.set(session.id,{source:'legacy-local-history',provided_reference:false,confirmed_agent_read:false,revision:null});return null}
 }
 function notePrompt(session,chars,reference){
  if(!Number.isSafeInteger(chars)||chars<0)return;
  const prior=lastContext.get(session);
  lastContext.set(session,{source:reference?'workspace-reference':'legacy-local-history',provided_reference:!!reference,confirmed_agent_read:false,revision:reference?.revision||null,direct_chars:chars,measurement:'local task prompt; excludes bridge routing wrapper',...prior&&reference?{provided_reference:true}:{}});
 }
 function respond(res,status,body){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body))}
 async function handle(req,res,url,loadSession){
  if(url.pathname!=='/api/v9/workspace')return false;
  try{
   const host=String(req.headers.host||'');
   if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host)||req.headers.origin&&req.headers.origin!=='http://'+host||req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site'])||req.headers['x-dot-studio']!=='v9'||req.method!=='POST'||!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return respond(res,403,{error:'仅允许本机 Studio 请求。'}),true;
   const chunks=[];let n=0;for await(const c of req){n+=c.length;if(n>32768)throw Error('请求过大');chunks.push(c)}
   const b=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   if(typeof b?.hostId!=='string'||!/^[a-f0-9-]{8,64}$/i.test(b.hostId))throw Error('无效的会话');
   const hostSession=loadSession(b.hostId);if(!hostSession)throw Error('会话不存在');
   if(b.op==='status'){
    const s=withWorkspace(w=>{const r=w.binding(b.hostId);if(!r)return null;return {...w.status(r.id),count:w.messages(r.id).length}});
    respond(res,200,{initialized:fs.existsSync(marker),session:s,context:lastContext.get(b.hostId)||{source:'not-yet-dispatched',confirmed_agent_read:false}});return true
   }
   if(b.confirm!==true)throw Error('需要此次操作确认');
   if(b.op==='bind'){
    const s=withWorkspace(w=>w.create({title:hostSession.agentName,project:b.project||'default',hostId:hostSession.id,startAfter:hostSession.messages.length}),{init:true});
    respond(res,201,{session:s,local_only:true});return true
   }
   if(b.op==='checkpoint'){
    capture(hostSession);const s=withWorkspace(w=>{const r=w.binding(b.hostId);if(!r)throw Error('尚未绑定');w.checkpoint(r.id);return w.status(r.id)});
    respond(res,200,{session:s});return true
   }
   if(b.op==='pointer'){
    const s=withWorkspace(w=>{const r=w.binding(b.hostId);if(!r)throw Error('尚未绑定');w.enablePointer(r.id,b.enabled===true,{confirmed:b.agentAccessConfirmed===true});return w.status(r.id)});
    respond(res,200,{session:s});return true
   }
   throw Error('未知操作，请通过工作区命令行进行显式私库同步');
  }catch(e){respond(res,400,{error:String(e.message||'Workspace error').slice(0,250)})}
  return true
 }
 return {capture,task,context,notePrompt,handle};
}
module.exports={createHost};
