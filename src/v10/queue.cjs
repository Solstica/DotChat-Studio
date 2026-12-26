'use strict';
// Durable SQLite checkpoint/sync outbox. Never persists credentials or arbitrary network errors.
const v9= require('node:fs').existsSync(require('node:path').join(__dirname,'../studio-v9/git.cjs'))?'../studio-v9/git.cjs':'../v9/git.cjs';
const {repoName,githubRemote,git}=require(v9);
const fs=require('node:fs'),path=require('node:path');
const BATCH_MS=3000, MAX_BATCH_MS=15000, MAX_ATTEMPTS=5;
function ensureQueue(w){
 w.db.exec(`CREATE TABLE IF NOT EXISTS v10_sync_config(id INTEGER PRIMARY KEY CHECK(id=1),mode TEXT NOT NULL,repo TEXT, cooldown_until INTEGER NOT NULL DEFAULT 0);
 INSERT OR IGNORE INTO v10_sync_config(id,mode) VALUES(1,'local');
 CREATE TABLE IF NOT EXISTS v10_outbox(session TEXT PRIMARY KEY REFERENCES sessions(id), generation INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL DEFAULT 'LOCAL_SAVED', due_ms INTEGER, batch_start INTEGER, attempted_generation INTEGER NOT NULL DEFAULT -1,
 enrolled INTEGER NOT NULL DEFAULT 0, paused INTEGER NOT NULL DEFAULT 0, requested INTEGER NOT NULL DEFAULT 0,
 attempts INTEGER NOT NULL DEFAULT 0, owner INTEGER, last_success INTEGER, revision TEXT, error TEXT);`);
 // Additive migration for early V10 alpha databases, including concurrent worker opens.
 if(!w.db.prepare('PRAGMA table_info(v10_outbox)').all().some(c=>c.name==='attempted_generation')){
  try{w.db.exec('ALTER TABLE v10_outbox ADD COLUMN attempted_generation INTEGER NOT NULL DEFAULT -1')}
  catch(e){if(!w.db.prepare('PRAGMA table_info(v10_outbox)').all().some(c=>c.name==='attempted_generation'))throw e}
 }
}
function settings(w){
 ensureQueue(w);return w.db.prepare('SELECT mode,repo,cooldown_until FROM v10_sync_config WHERE id=1').get();
}
function configure(w,{mode,repo,confirm=false}={}){
 ensureQueue(w);if(mode==='background')mode='auto';
 if(!['local','manual','auto'].includes(mode))throw Error('Invalid sync mode');
 return w.tx(()=>{
  const old=settings(w),name=repo??old.repo??w.config.private_repo??null;
  if(mode!=='local'&&(!repoName(name)||confirm!==true))throw Error('Explicit private repository and sync authorization required');
  if(name!==null&&!repoName(name))throw Error('Invalid private repository');
  for(const bound of [old.repo,w.config.private_repo])if(bound&&bound.toLowerCase()!==name?.toLowerCase())throw Error('Existing private repository binding differs');
  w.db.prepare('UPDATE v10_sync_config SET mode=?,repo=? WHERE id=1').run(mode,name);
  // Old sessions are never enrolled by mode changes; stop future automatic work when local.
  if(mode==='local'){
   w.db.prepare('UPDATE v10_outbox SET requested=0').run();
   w.db.prepare("UPDATE v10_outbox SET state='CHECKPOINTED',due_ms=NULL,batch_start=NULL WHERE owner IS NULL AND state='SYNC_PENDING' AND NOT EXISTS(SELECT 1 FROM events WHERE session=v10_outbox.session AND state='pending')").run();
  }
  if(mode==='auto'){
   const now=Date.now();
   w.db.prepare("UPDATE v10_outbox SET state='SYNC_PENDING',due_ms=?,batch_start=? WHERE enrolled=1 AND paused=0 AND owner IS NULL AND state IN ('CHECKPOINTED','LOCAL_SAVED','SYNCED') AND EXISTS(SELECT 1 FROM sessions s WHERE s.id=v10_outbox.session AND (s.remote_revision IS NULL OR s.remote_revision<>s.checkpoint))").run(now,now);
  }
  return settings(w)
 })
}
function ensureRow(w,sid){w.row(sid);w.db.prepare('INSERT OR IGNORE INTO v10_outbox(session) VALUES(?)').run(sid)}
function enroll(w,sid,{confirm=false}={}){
 ensureQueue(w);const s=w.row(sid),c=settings(w);
 if(confirm!==true||c.mode==='local'||!repoName(c.repo))throw Error('Explicit private session scope authorization required');
 if(s.remote_repo&&s.remote_repo.toLowerCase()!==c.repo.toLowerCase())throw Error('Existing session binding differs');
 w.tx(()=>{ensureRow(w,sid);w.db.prepare('UPDATE v10_outbox SET enrolled=1 WHERE session=?').run(sid)});
 return enqueue(w,sid,{immediate:true})
}
function enqueue(w,sid,{immediate=false,now=Date.now()}={}){
 ensureQueue(w);
 return w.tx(()=>{
  ensureRow(w,sid);const r=w.db.prepare('SELECT * FROM v10_outbox WHERE session=?').get(sid);
  const first=r.batch_start??now, due=immediate?now:Math.min(first+MAX_BATCH_MS,now+BATCH_MS);
  // Retain blockers and retry/backoff when more messages arrive; local checkpoints remain possible.
  const blocked=['CONFLICT','FAILED'].includes(r.state);
  const active=r.owner!==null;
  const state=active?r.state:blocked?r.state:r.state==='OFFLINE'?'OFFLINE':'CHECKPOINT_PENDING';
  const when=blocked?null:r.state==='OFFLINE'?Math.max(due,r.due_ms??0):due;
  w.db.prepare('UPDATE v10_outbox SET generation=generation+1,state=?,due_ms=?,batch_start=? WHERE session=?').run(state,when,first,sid);
  return queueStatus(w,sid)
 })
}
function queueStatus(w,sid){
 ensureQueue(w);const s=w.status(sid),r=w.db.prepare('SELECT * FROM v10_outbox WHERE session=?').get(sid);
 return {state:r?.state??'LOCAL_SAVED',enrolled:!!r?.enrolled,paused:!!r?.paused,due_ms:r?.due_ms??null,attempts:r?.attempts??0,
  last_success:r?.last_success??null,revision:r?.revision??null,error:r?.error??null,
  pending:s.pending,checkpoint:s.checkpoint,remote_revision:s.remote_revision,remote_repo:s.remote_repo,mode:settings(w).mode}
}
function pause(w,sid,paused=true){
 ensureQueue(w);w.tx(()=>{ensureRow(w,sid);w.db.prepare('UPDATE v10_outbox SET paused=?,requested=CASE WHEN ? THEN 0 ELSE requested END WHERE session=?').run(paused?1:0,paused?1:0,sid)});
 if(!paused)enqueue(w,sid,{immediate:true});return queueStatus(w,sid)
}
function retry(w,sid,{sync=false,now=Date.now()}={}){
 ensureQueue(w);
 return w.tx(()=>{ensureRow(w,sid);const r=w.db.prepare('SELECT * FROM v10_outbox WHERE session=?').get(sid),c=settings(w);
  if(sync&&(!r.enrolled||r.paused||c.mode==='local'||!repoName(c.repo)))throw Error('Private sync not authorized for this session');
  if(r.owner!==null&&alive(r.owner))throw Error('Worker currently active; retry waits for completion');
  w.db.prepare("UPDATE v10_outbox SET generation=generation+1,state='CHECKPOINT_PENDING',owner=NULL,requested=?,attempts=0,error=NULL,due_ms=?,batch_start=? WHERE session=?").run(sync?1:0,now,now,sid);
  return queueStatus(w,sid)
 })
}
function alive(pid){if(!Number.isSafeInteger(pid)||pid<=0)return false;try{process.kill(pid,0);return true}catch(e){return e.code==='EPERM'}}
function candidates(w,now){
 const c=settings(w);
 return w.db.prepare(`SELECT q.*,s.checkpoint,s.remote_revision,s.state session_state,
 EXISTS(SELECT 1 FROM events WHERE session=q.session AND state='pending') pending
 FROM v10_outbox q JOIN sessions s ON s.id=q.session WHERE s.state IN ('active','archived')
 AND (q.owner IS NOT NULL OR (q.due_ms IS NOT NULL AND q.due_ms<=?) OR EXISTS(SELECT 1 FROM events WHERE session=q.session AND state='pending'))
 ORDER BY coalesce(q.due_ms,0),q.session`).all(now).filter(r=>{
  if(r.owner!==null&&alive(r.owner))return false;
  // Never spin on a permanently dirty or broken checkpoint. A remote-only
  // blocker may accept exactly one local checkpoint attempt per new generation.
  if(['CONFLICT','FAILED'].includes(r.state)){
   if(['checkpoint_conflict','checkpoint_failed'].includes(r.error))return false;
   return !!(r.pending&&r.generation>r.attempted_generation);
  }
  if(r.owner!==null)return true;
  // On a crash between message save and enqueue, pending events persist.
  if(r.due_ms!==null&&r.due_ms>now)return false;
  if(r.pending)return true;
  return !!(r.due_ms!==null&&(r.enrolled&&!r.paused&&c.mode!=='local'&&(c.mode==='auto'||r.requested)&&c.cooldown_until<=now||r.state==='CHECKPOINT_PENDING'));
 })
}
function ready(w,now=Date.now()){ensureQueue(w);return candidates(w,now).length>0}
function claim(w,now){
 return w.tx(()=>{
  const r=candidates(w,now)[0];if(!r)return null;
  const stale=r.owner!==null;
  w.db.prepare("UPDATE v10_outbox SET owner=?,attempted_generation=generation,state=CASE WHEN state IN ('CONFLICT','FAILED') THEN state ELSE 'CHECKPOINT_PENDING' END,due_ms=NULL WHERE session=?").run(process.pid,r.session);
  return {...r,stale}
 })
}
function retryDelay(err,n,now){
 const value=err?.retryAfter??err?.retry_after;
 let specified=0;
 if(typeof value==='number'&&Number.isFinite(value)&&value>=0)specified=value*1000;
 if(typeof value==='string'&&/^\d+$/.test(value))specified=Math.min(Number(value)*1000,Number.MAX_SAFE_INTEGER-now);
 else if(typeof value==='string')specified=Math.max(0,(Date.parse(value)||now)-now);
 return Math.max(Math.min(120000,15000*2**(n-1)),Math.min(Number.MAX_SAFE_INTEGER-now,specified))
}
function failure(err){
 const msg=String(err?.message??'');
 if(/External branch change|uncommitted edits/i.test(msg))return ['CONFLICT','checkpoint_conflict',false];
 if(/Remote branch differs/i.test(msg))return ['CONFLICT','revision_conflict',false];
 if(/credential found|Unexpected committed path|Non-regular committed|history exceeds/i.test(msg))return ['FAILED','history_audit_failed',false];
 if(/Private visibility|private repository|remote binding|not authorized|session binding|sync not authorized|Visibility changed/i.test(msg)||[401,403].includes(err?.status))return ['FAILED','authorization_or_visibility',false];
 if([408,429,503].includes(err?.status)||err?.retryable===true||/Git operation failed|Remote revision unconfirmed|network|offline/i.test(msg))return ['OFFLINE','remote_unavailable',true];
 return ['FAILED','checkpoint_or_sync_failed',false]
}
function auditTransport(w){
 // V9 deliberately uses explicit HTTPS URLs and sterile Git env. Reject local rewrites,
 // tag/mirror pushes, includes, alternate object sources and replacement ancestry.
 const allowed=new Set(['core.repositoryformatversion','core.filemode','core.bare','core.logallrefupdates','core.ignorecase','core.precomposeunicode','core.symlinks']);
 const keys=git(['--git-dir='+w.bare,'config','--local','--name-only','--list']).split('\n').filter(Boolean);
 if(keys.some(k=>!allowed.has(k.toLowerCase()))||['objects/info/alternates','info/grafts','shallow'].some(f=>fs.existsSync(path.join(w.bare,f)))||
  git(['--git-dir='+w.bare,'for-each-ref','--format=%(refname)','refs/replace']).length)
  throw Error('Unsafe transport configuration or ancestry; remote binding not authorized');
}
function guardedAdapter(w,sid,repo,adapter){
 function valid(){
  const c=settings(w),q=w.db.prepare('SELECT * FROM v10_outbox WHERE session=?').get(sid);
  if(c.mode==='local'||c.repo?.toLowerCase()!==repo.toLowerCase()||!q.enrolled||q.paused||(c.mode!=='auto'&&!q.requested)){const e=Error('Private sync not authorized');e.queuePaused=true;throw e}
 }
 return {verify(...a){valid();auditTransport(w);return adapter.verify(...a)},head(...a){valid();return adapter.head(...a)},push(...a){valid();auditTransport(w);return adapter.push(...a)}}
}
function drain(w,{adapter=githubRemote(),now=Date.now()}={}){
 ensureQueue(w);const job=claim(w,now);if(!job)return null;const sid=job.session;
 let status='CHECKPOINTED',error=null,attempts=job.attempts,next=null,remote=null,phase='checkpoint';
 try{
  // After crash, w.checkpoint verifies previous parent and checkpoint marker. Nothing is replayed remotely.
  if(w.status(sid).pending||!w.row(sid).checkpoint)w.checkpoint(sid);
  phase='remote';
  const cfg=settings(w),r=w.db.prepare('SELECT * FROM v10_outbox WHERE session=?').get(sid),
   blocked=['CONFLICT','FAILED'].includes(job.state);
  if(blocked){status=job.state;error=job.error}
  else if(r.enrolled&&!r.paused&&cfg.mode!=='local'&&(cfg.mode==='auto'||r.requested)){
   if(cfg.cooldown_until>now){status='SYNC_PENDING';next=cfg.cooldown_until}
   else{
    w.db.prepare("UPDATE v10_outbox SET state='SYNCING' WHERE session=?").run(sid);
    const s=w.sync(sid,cfg.repo,{confirm:true,adapter:guardedAdapter(w,sid,cfg.repo,adapter)});
    if(s.remote_revision!==s.checkpoint)throw Error('Remote revision unconfirmed');
    remote=s.remote_revision;status='SYNCED';attempts=0
   }
  }else{attempts=0}
 }catch(e){
  const [st,code,canRetry]=e.queuePaused?['CHECKPOINTED',null,false]:phase==='checkpoint'?(failure(e)[0]==='CONFLICT'?['CONFLICT','checkpoint_conflict',false]:['FAILED','checkpoint_failed',false]):failure(e);status=st;error=code;attempts=e.queuePaused?0:attempts+1;
  if(canRetry&&attempts<MAX_ATTEMPTS){
   next=Math.min(Number.MAX_SAFE_INTEGER,now+retryDelay(e,attempts,now));
   if(e.status===429||e.status===503||e.retryAfter!==undefined||e.retry_after!==undefined)
    w.db.prepare('UPDATE v10_sync_config SET cooldown_until=max(cooldown_until,?) WHERE id=1').run(next);
  }else if(canRetry){status='FAILED';error='retry_limit'}
 }
 return w.tx(()=>{
  const current=w.db.prepare('SELECT * FROM v10_outbox WHERE session=?').get(sid);
  const changed=current.generation!==job.generation||!!w.status(sid).pending;
  if(changed&&!['CONFLICT','FAILED','OFFLINE'].includes(status)){status='CHECKPOINT_PENDING';next=Math.min(current.due_ms??now+BATCH_MS,now+BATCH_MS)}
  w.db.prepare(`UPDATE v10_outbox SET owner=NULL,state=?,due_ms=?,batch_start=?,attempts=?,error=?,
   requested=CASE WHEN ? AND NOT ? THEN 0 ELSE requested END,
   last_success=coalesce(?,last_success),revision=coalesce(?,revision) WHERE session=?`).run(status,next,next===null?null:now,attempts,error,remote?1:0,changed?1:0,remote?Date.now():null,remote,sid);
  return {session:sid,...queueStatus(w,sid)}
 })
}
module.exports={ensureQueue,settings,configure,enroll,enqueue,queueStatus,pause,retry,ready,drain};
