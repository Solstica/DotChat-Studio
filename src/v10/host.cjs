'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const oldPath=path.basename(__dirname)==='studio-v10'?'../studio-v9/':'../v9/';
const {createHost:oldHost}=require(oldPath+'host.cjs'),{openWorkspace}=require('./runtime.cjs');
const q=require('./queue.cjs'),mem=require('./memory.cjs'),projects=require('./projects.cjs'),{resolve}=require('./resolver.cjs');
const iso=()=>new Date().toISOString();
// A closed allowlist, not a model classifier; any other input keeps the normal protocol.
const simpleGreeting=text=>/^(?:你好|您好|嗨|哈喽|早上好|下午好|晚上好|早安|晚安|hi|hello|hey)[!！。.]?$/iu.test(String(text).trim().normalize('NFKC'));
function createHost(root,{background=true}={}){
 const legacy=oldHost(root),wr=path.join(root,'data','studio-v9-workspace'),marker=path.join(wr,'workspace.local.json');
 const contexts=new Map(),workerFile=path.join(__dirname,'worker.cjs');let cached=null,timer=null,children=0,gitReaders=0;
 function db(init=false){if(cached)return cached;if(!init&&!fs.existsSync(marker))return null;
  cached=openWorkspace(wr,{init});cached.db.exec('CREATE TABLE IF NOT EXISTS v10_scope(host TEXT PRIMARY KEY REFERENCES v10_hosts(host),repo TEXT); CREATE TABLE IF NOT EXISTS v10_ref_policy(host TEXT PRIMARY KEY,enabled INTEGER NOT NULL);');
  // Do not resubmit interrupted work. Only change evidence for this installation's V10 bindings.
  cached.tx(()=>{cached.db.prepare("INSERT OR IGNORE INTO v10_outbox(session) SELECT sid FROM v10_hosts WHERE temporary=0 AND sid IS NOT NULL").run();for(const a of cached.db.prepare("SELECT session,task_id FROM tasks WHERE status='submitted' AND session IN (SELECT sid FROM v10_hosts WHERE temporary=0)").all()){
   cached.db.prepare("UPDATE tasks SET status='unknown' WHERE session=? AND task_id=?").run(a.session,a.task_id);cached.event(a.session,'recover-'+a.task_id,'task-recovery')
  }});return cached}
 function config(w){const x=w?.db.prepare('SELECT * FROM v10_host_config WHERE id=1').get();
  if(!x)return {enabled:false,mode:'local',repo:null,project:'default',agentAccessConfirmed:false};
  const c=q.settings(w);return {enabled:true,mode:c.mode==='auto'?'background':c.mode,repo:c.repo,project:x.project,agentAccessConfirmed:!!x.agent_access,...projects.policy(w)}}
 const hostRow=(w,h)=>w?.db.prepare('SELECT * FROM v10_hosts WHERE host=?').get(h);
 function setContext(id,record){if(!contexts.has(id)&&contexts.size>=128)contexts.delete(contexts.keys().next().value);contexts.set(id,record)}
 function wake(ms=100){if(!background||timer)return;timer=setTimeout(()=>{timer=null;try{const w=db();if(!w)return;
    if(q.ready(w)&&children<2){children++;const proc=cp.spawn(process.execPath,[workerFile,wr],{stdio:'ignore',windowsHide:true});let done=false;
     const stop=()=>{if(done)return;done=true;children--;wake(1000)};proc.once('exit',stop);proc.once('error',stop)}
    if(config(w).enabled)wake(2500)
   }catch{wake(10000)}},ms);timer.unref?.()}
 if(fs.existsSync(marker))wake(2500);
 function bind(w,h,c){
  if(w.binding(h.id)||hostRow(w,h.id)||h.messages.length)return null;
  const r=w.create({hostId:h.id,title:h.agentName||'Untitled',project:c.automatic?projects.isolated():c.project});
  w.tx(()=>{w.db.prepare('INSERT INTO v10_hosts VALUES(?,?,0)').run(h.id,r.id);
   w.db.prepare('INSERT INTO v10_scope VALUES(?,?)').run(h.id,c.mode==='local'?null:c.repo);projects.registerSession(w,r.id,c.automatic)});
  q.enqueue(w,r.id);return r
 }
 function created(h){try{const w=db(),c=config(w);if(c.enabled)bind(w,h,c)}catch{console.error('[V10] New local branch could not be provisioned; original chat retained.')} }
 function ensureEnrollment(w,h,sid){
  // Persisted first human input is required: an empty chat may still become temporary.
  // Only a scope captured at creation (or an explicit later sync) can enroll.
  const eligible=w.db.prepare('SELECT repo FROM v10_scope WHERE host=?').get(h)?.repo,c=q.settings(w);
  if(eligible&&c.mode!=='local'&&eligible===c.repo&&!q.queueStatus(w,sid).enrolled&&w.db.prepare("SELECT 1 FROM messages WHERE session=? AND role='user' LIMIT 1").get(sid)){q.enroll(w,sid,{confirm:true});wake();return true}
  return false
 }
 function capture(h){
  try{const w=db(),b=hostRow(w,h.id);if(!b)return legacy.capture(h);if(b.temporary)return;
   const r=w.row(b.sid),records=h.messages,start=r.start_after;
   const last=w.db.prepare('SELECT seq,mid,body,role FROM messages WHERE session=? ORDER BY seq DESC LIMIT 1').get(r.id);
   if(last){const m=records[start+last.seq-1];if(!m||m.id!==last.mid||m.role!==last.role||(m.content||'')!==last.body)throw Error('Local record mismatch')}
   let added=0;
   for(let i=start+(last?.seq||0);i<records.length;i++){const m=records[i];if(!['user','assistant'].includes(m.role))throw Error('Unexpected message role');
    const files=Array.isArray(m.images)?m.images:[];if(w.append(r.id,{id:m.id,role:m.role,content:m.content||'',createdAt:m.createdAt,attachments:files.length}))added++;
    if(files.length){const refs=files.slice(0,100).map(f=>({name:path.basename(String(f.name||'attachment').replaceAll('\\','/')).slice(0,160),type:String(f.mime||'').slice(0,80)}));w.db.prepare('INSERT OR REPLACE INTO v10_attachment_refs VALUES(?,?,?)').run(r.id,m.id,JSON.stringify(refs))}
   }
   ensureEnrollment(w,h.id,r.id);
   if(added){q.enqueue(w,r.id);wake()}
  }catch{console.error('[V10] Local capture incomplete; original host record retained.');setContext(h.id,{mode:'D',source:'capture-error',error:'local_record_mismatch',confirmed_agent_read:false})}
 }
 function task(h,id,text,status){try{const w=db(),b=hostRow(w,h);if(!b)return legacy.task(h,id,text,status);if(b.temporary)return;
  if(status==='prepared')w.task(b.sid,id,text);
  else if(status==='failed'){const x=w.db.prepare('SELECT status FROM tasks WHERE session=? AND task_id=?').get(b.sid,id);if(x?.status==='submitted')w.transition(b.sid,id,'unknown');else if(x?.status==='prepared')w.transition(b.sid,id,'blocked')}
  else w.transition(b.sid,id,status);q.enqueue(w,b.sid);wake()
 }catch{console.error('[V10] Task journal unavailable; routing remains authoritative.')}}
 function planInternal(h,text,id,packet,{attachments=0}={}){
  const w=db(),b=hostRow(w,h.id);if(!b||b.temporary)return null;projects.finalize(w,b.sid,text);const c=config(w),s=w.row(b.sid),st=q.queueStatus(w,s.id);
  const stored=w.db.prepare('SELECT seq,mid,role,body FROM messages WHERE session=? ORDER BY seq DESC LIMIT 1').get(s.id);
  const right=h.messages.length-s.start_after===(stored?.seq||0)&&(!stored||(h.messages.at(-1)?.id===stored.mid&&h.messages.at(-1)?.role===stored.role&&(h.messages.at(-1)?.content||'')===stored.body));
  const manual=packet&&packet.v10Auto!==true&&!packet.delta;
  if(manual||!right||packet?.probe&&!packet.delta){const mode=manual?'manual':'D';const obj={mode,source:manual?'user-selected-context':'bounded-host-fallback',reason:manual?'explicit client context':'continuity or local capture mismatch',body:manual||packet?.probe?packet.history:'',provided_reference:false,confirmed_agent_read:false,stats:{history_chars:manual||packet?.probe?packet.history.length:0}};setContext(h.id,obj);return {...obj,protocol:mem.protocolPrompt(id)}}
  // Empty chat, strictly recognized greeting, no user-controlled context or attachment.
  // This does not skip capture, routing, background checkpoint, or authorized sync.
  if(!h.messages.length&&!stored&&!attachments&&!packet?.probe&&!packet?.delta&&simpleGreeting(text)){
   const obj={mode:'D',source:'first-greeting',reason:'empty session greeting; no history or structured memory needed',body:'',provided_reference:false,confirmed_agent_read:false,stats:{history_chars:0,memory_chars:0,work_chars:0,reference_chars:0,delta_chars:0,context_chars:0,history_total:0,user_chars:text.length},project:s.project,branch:s.branch};
   setContext(h.id,obj);return {...obj,protocol:'',expectFooter:false,noLegacyHandoff:true}
  }
  // Repair a crash between first message append and authorized enrollment, without adopting old history.
  if(right&&stored)ensureEnrollment(w,h.id,s.id);
  const okAccess=c.agentAccessConfirmed&&c.mode!=='local'&&c.repo===s.remote_repo&&st.enrolled&&!st.paused&&!st.error;
  const result=resolve(w,s.id,{text,turnId:id,userMessageId:id,packet,continuity:packet?.delta&&h.messages.at(-1)?.meta?.continuity?.status==='verified'?'verified':'unknown',allowAgentReplacement:!packet?.delta,agentAccessConfirmed:okAccess,remoteVerifiedAt:st.last_success,remoteVerifiedRevision:st.revision,allowVerifiedAutoPointer:okAccess&&w.db.prepare('SELECT enabled FROM v10_ref_policy WHERE host=?').get(h.id)?.enabled!==0,forceLocal:!okAccess});
  // Verified lightweight packets can contain explicit pins; v10Auto alone authorizes replacement of direct history.
  if(packet?.delta&&packet.v10Auto!==true){result.body=packet.history;result.provided_reference=false;result.revision=null;result.mode='A';result.reason='verified explicit delta (no replacement)'}
  const diag={...result,body:undefined,source:result.source||result.mode,confirmed_agent_read:false,project:s.project,branch:s.branch,t2:Date.now()};setContext(h.id,diag);return {...result,noLegacyHandoff:!packet?.probe&&!packet?.delta,protocol:result.provided_reference&&result.protocolReady?mem.shortProtocolPrompt(id):mem.protocolPrompt(id)}
 }
 function plan(h,text,id,packet,options){
  try{return planInternal(h,text,id,packet,options)}catch{
   // Do not block ordinary chat on an unavailable local index; retain same-session
   // original host routing, never switch to another project or retry a task.
   setContext(h.id,{mode:'D',source:'local-workspace-unavailable',reason:'workspace plan failed; original same-session context retained',confirmed_agent_read:false});
   return null
  }
 }
 function split(id,answer,turn,options){const w=db(),b=hostRow(w,id);if(!b||b.temporary)return {text:answer};try{return mem.splitReply(answer,turn,options)}catch{return {text:answer,error:'parser_failed'}}}
 function record(h,turn,x,raw,metrics){try{const w=db(),b=hostRow(w,h);if(!b||b.temporary)return;
  let issue=x.error;
  if(x.delta&&!issue){try{const v=mem.applyDelta(w,b.sid,turn,x.delta);if(v?.error)issue=v.error}catch{issue='invalid_delta'}}
  if(issue&&typeof mem.recordTurnIssue==='function')mem.recordTurnIssue(w,b.sid,turn,String(issue).slice(0,100),raw);
  const d=contexts.get(h)||{};setContext(h,{...d,...metrics,stats:{...d.stats,...metrics},memory_result:issue?'needs_review':x.delta?'processed':'none',t10:Date.now()});
  q.enqueue(w,b.sid);wake()
 }catch{console.error('[V10] Memory update deferred; visible answer retained.')}}
 function notePrompt(h,n,ref,detail){if(!detail?.v10)return legacy.notePrompt(h,n,ref);const d=contexts.get(h)||{};
  // Do not retain history/body or prompt text in diagnostics.
  setContext(h,{...d,body:undefined,direct_chars:n,...detail,t2:Date.now(),measurement:'UTF-16 characters; bridge length only when returned by bridge',confirmed_agent_read:false})}
 function viewGit(w,r,body){
  if(gitReaders>=2)throw Error('工作区 Git 查询正忙，请刷新');
  const worktree=w.worktree(r.id),script=path.join(root,'v7-git.cjs');
  if(!fs.existsSync(script))throw Error('当前 Git 工作区接口尚未升级');
  const allowed=new Set(['PATH','PATHEXT','WINDIR','SYSTEMROOT','SYSTEMDRIVE','COMSPEC','TEMP','TMP','TMPDIR','LANG','LC_ALL','USERPROFILE','HOME']);
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>allowed.has(k.toUpperCase())));gitReaders++;
  return new Promise((resolve,reject)=>{
   let child;try{
    child=cp.execFile(process.execPath,[script,'workspace-view'],{env,windowsHide:true,timeout:30000,maxBuffer:4*1024*1024,encoding:'utf8'},(err,stdout)=>{
     gitReaders--;if(err)return reject(Error('工作区 Git 查询未完成，请刷新'));
     try{const r=JSON.parse(stdout);if(r.ok!==true)throw Error(r.error||'工作区 Git 查询失败');resolve(r.result)}catch(e){reject(e)}
    });
    child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({root:worktree,branch:r.branch,sid:r.id,project:r.project,body}));
   }catch(e){gitReaders--;child?.kill();reject(Error('无法启动工作区 Git 查询'))}
  })
 }
 const respond=(res,status,x)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(x));return true};
 async function handle(req,res,url,load){
  if(url.pathname!=='/api/v9/workspace')return false;
  const hostname=String(req.headers.host||'');if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(hostname)||req.headers.origin&&req.headers.origin!=='http://'+hostname||req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site'])||req.headers['x-dot-studio']!=='v9'||req.method!=='POST'||!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return respond(res,403,{error:'仅允许本机 Studio 请求。'});
  try{let n=0;const chunks=[];for await(const c of req){if((n+=c.length)>32768)throw Error('请求过大');chunks.push(c)}
   const body=JSON.parse(Buffer.concat(chunks).toString('utf8')),id=body?.hostId;if(typeof id!=='string'||!/^[a-f0-9-]{8,64}$/i.test(id))throw Error('无效会话');const h=load(id);if(!h)throw Error('会话不存在');
   let w=db(),b=hostRow(w,id),r=w?.binding(id),cfg=config(w);
   const list=()=>!b?.sid||b.temporary?[]:mem.list(w,b.sid,{all:true,scope:body.scope,search:body.search});
   if(body.op==='status'){if(!b&&!cfg.enabled&&!contexts.has(id)){// V9 pointer audit is recorded in its original host.
      if(r){const d=legacyDiagnostics.get(id)||{};return respond(res,200,{initialized:!!w,session:{...w.status(r.id),count:w.db.prepare('SELECT count(*) n FROM messages WHERE session=?').get(r.id).n},settings:cfg,context:d,memories:[]})}}
    return respond(res,200,{initialized:!!w,session:r?{...w.status(r.id),count:w.db.prepare('SELECT count(*) n FROM messages WHERE session=?').get(r.id).n}:null,temporary:!!b?.temporary,context:contexts.get(id)||legacyDiagnostics.get(id)||{source:'not-yet-dispatched',confirmed_agent_read:false},settings:cfg,projectBinding:b?.sid&&!b.temporary?projects.binding(w,b.sid):null,sharedMemories:b?.sid&&!b.temporary?projects.shared(w,b.sid):[],queue:b?.sid&&!b.temporary?q.queueStatus(w,b.sid):null,memories:list().slice(0,100)})}
   if(body.op==='git-view'){
    if(!r||b?.temporary||r.state!=='active')throw Error(b?.temporary?'临时对话没有长期工作区分支':'当前对话未绑定工作区；不会回落到其他仓库');
    return respond(res,200,await viewGit(w,r,body.gitOp))
   }
   if(body.op==='memories')return respond(res,200,{items:list().slice(0,200)});
   if(body.confirm!==true)throw Error('需要明确确认');
   if(body.op==='configure'){if(!['local','manual','background'].includes(body.mode)||!/^([a-z0-9][a-z0-9_-]{0,63})$/.test(body.project||'default'))throw Error('无效配置');
    w=db(true);const registry=projects.validate(body.projects||[]);q.configure(w,{mode:body.mode,repo:body.repo||null,confirm:true});projects.configure(w,{automatic:body.automatic===true,projects:registry});
    w.db.prepare('INSERT OR REPLACE INTO v10_host_config VALUES(1,?,?)').run(body.project||'default',body.agentAccessConfirmed===true?1:0);
    cfg=config(w);if(!h.messages.length&&!b&&!r)bind(w,h,cfg);wake();return respond(res,200,{settings:cfg,legacy_history_imported:false})}
   if(body.op==='temporary'){w=db(true);if(h.messages.length||r&&(!b||r.remote_revision))throw Error('请在新空对话中选择临时模式');
    if(r){q.pause(w,r.id,true);w.archive(r.id)}
    w.db.prepare('INSERT INTO v10_hosts(host,sid,temporary) VALUES(?,NULL,1) ON CONFLICT(host) DO UPDATE SET temporary=1').run(id);return respond(res,200,{temporary:true})}
   if(body.op==='bind'||body.op==='adopt-v9'){
    w=db(true);if(b?.temporary)throw Error('临时对话不允许重绑');
    if(body.op==='adopt-v9'&&!r)throw Error('没有原 V9 绑定');
    r=r||w.create({title:h.agentName,project:body.project||'default',hostId:id,startAfter:h.messages.length});
    if(config(w).enabled&&!b){
      w.tx(()=>{w.db.prepare('INSERT INTO v10_hosts VALUES(?,?,0)').run(id,r.id);w.db.prepare('INSERT INTO v10_scope VALUES(?,NULL)').run(id);projects.registerSession(w,r.id,false)});
      q.enqueue(w,r.id);wake();
    }
    return respond(res,body.op==='bind'?201:200,{session:r,local_only:true})
   }
   if(!w||!r||b?.temporary)throw Error('尚未绑定或为临时对话');
   if(body.op==='select-project'&&b){if(projects.binding(w,r.id).state!=='pending')throw Error('项目已固定；请新建对话避免混合历史');const target=projects.finalize(w,r.id,'',body.project);q.enqueue(w,r.id);wake();return respond(res,200,{projectBinding:target})}
   if(body.op==='pointer'){w.enablePointer(r.id,body.enabled===true,{confirmed:body.agentAccessConfirmed===true});if(b)w.db.prepare('INSERT OR REPLACE INTO v10_ref_policy VALUES(?,?)').run(id,body.enabled===true?1:0);return respond(res,200,{session:w.status(r.id)})}
   if(body.op==='checkpoint'){capture(h);if(!b){w.checkpoint(r.id);return respond(res,200,{session:w.status(r.id)})}q.enqueue(w,r.id,{immediate:true})}
   else if(body.op==='sync'){if(!b)throw Error('旧会话不在自动上传授权范围内');if(!q.queueStatus(w,r.id).enrolled){q.enroll(w,r.id,{confirm:true});w.db.prepare('UPDATE v10_scope SET repo=? WHERE host=?').run(q.settings(w).repo,id)}q.retry(w,r.id,{sync:true})}
   else if(['pause','resume'].includes(body.op)&&b)q.pause(w,r.id,body.op==='pause');
   else if(body.op==='share'&&b){mem.shareProject(w,r.id,body.id);q.enqueue(w,r.id)}
   else if(body.op==='review'&&b){const review=mem.review||mem.reviewMemory;review(w,r.id,body.id,body.action);q.enqueue(w,r.id)}
   else throw Error('未知操作或未授权范围');
   wake();return respond(res,200,{session:w.status(r.id),queue:q.queueStatus(w,r.id)})
  }catch(e){return respond(res,400,{error:String(e?.message||'Workspace error').slice(0,200)})}
 }
 const legacyDiagnostics=new Map();
 function context(h,t,k){const r=legacy.context(h,t,k);if(legacyDiagnostics.size>=128)legacyDiagnostics.delete(legacyDiagnostics.keys().next().value);
  legacyDiagnostics.set(h.id,{source:r?'workspace-reference':'legacy-local-history',provided_reference:!!r,confirmed_agent_read:false,revision:r?.revision||null});return r}
 return {created,capture,task,plan,split,record,context,notePrompt,handle,close(){if(timer)clearTimeout(timer);cached?.close();cached=null}};
}
module.exports={createHost};
