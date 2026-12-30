'use strict';
// Local, explicit project registry. Only the FIRST human input can select a
// project; assistant text, archived history and attachments cannot rebind it.
const crypto=require('node:crypto');
const ID=/^[a-z0-9][a-z0-9_-]{0,63}$/;
const PRIVATE=/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/;
const installed=new WeakSet();
function install(w){
 if(installed.has(w.db))return;
 w.db.exec(`CREATE TABLE IF NOT EXISTS v10_project_policy(id INTEGER PRIMARY KEY CHECK(id=1),automatic INTEGER NOT NULL,aliases TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS v10_project_binding(session TEXT PRIMARY KEY REFERENCES sessions(id),state TEXT NOT NULL,reason TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS v10_project_share(session TEXT NOT NULL, id TEXT NOT NULL, project TEXT NOT NULL, domain TEXT NOT NULL, approved_at TEXT NOT NULL, PRIMARY KEY(session,id));
 CREATE INDEX IF NOT EXISTS v10_shared_project ON v10_project_share(project,domain);
 CREATE TABLE IF NOT EXISTS v10_scope(host TEXT PRIMARY KEY REFERENCES v10_hosts(host),repo TEXT);`);installed.add(w.db)
}
function isolated(){return 'isolated-'+crypto.randomUUID().replaceAll('-','')}
function aliases(input){
 if(!Array.isArray(input)||input.length>64)throw Error('Invalid project registry');
 const seen=new Set(),out=[];
 for(const row of input){
  if(!row||typeof row!=='object'||!ID.test(row.project)||row.project==='default'||row.project.startsWith('isolated-')||seen.has(row.project)||!Array.isArray(row.aliases)||row.aliases.length>16)throw Error('Invalid project or aliases');
  seen.add(row.project);
  const values=[...new Set(row.aliases.map(v=>{
   if(typeof v!=='string'||v.trim().length<3||v.trim().length>80||/[\r\n\0]/.test(v))throw Error('Project aliases must have 3–80 characters');
   return v.trim().normalize('NFKC').toLocaleLowerCase()
  }))];
  out.push({project:row.project,aliases:values})
 }
 return out
}
function policy(w){install(w);const r=w.db.prepare('SELECT * FROM v10_project_policy WHERE id=1').get();return r?{automatic:!!r.automatic,aliases:JSON.parse(r.aliases)}:{automatic:false,aliases:[]}}
function configure(w,{automatic=false,projects=[]}={}){install(w);const rows=aliases(projects);w.db.prepare('INSERT OR REPLACE INTO v10_project_policy VALUES(1,?,?)').run(automatic===true?1:0,JSON.stringify(rows));return policy(w)}
function select(text,registry){
 const body=String(text).slice(0,100000).normalize('NFKC').toLocaleLowerCase();
 const matches=[],explicit=[];
 for(const r of registry){
  const re=new RegExp('(?:^|[^a-z0-9_-])#'+r.project+'(?![a-z0-9_-])','i');
  if(re.test(body))explicit.push(r.project);
  for(const alias of [r.project,...r.aliases]){
   const escaped=alias.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
   const found=/[\p{Script=Han}]/u.test(alias)?body.includes(alias):new RegExp('(?:^|[^a-z0-9_-])'+escaped+'(?![a-z0-9_-])','i').test(body);
   if(found){matches.push(r.project);break}
  }
 }
 const candidates=[...new Set([...matches,...explicit])];
 return candidates.length===1?{project:candidates[0],reason:explicit.length?'explicit registered #project tag':'unique registered alias'}:{project:null,reason:candidates.length?'multiple project matches: isolated':'no registered project match: isolated'}
}
function registerSession(w,sid,automatic){
 install(w);w.row(sid);
 w.db.prepare('INSERT OR IGNORE INTO v10_project_binding VALUES(?,?,?)').run(sid,automatic?'pending':'fixed',automatic?'awaiting first human input':'explicit configured project')
}
function finalize(w,sid,text,chosen=null){
 install(w);return w.tx(()=>{
  const prior=w.db.prepare('SELECT * FROM v10_project_binding WHERE session=?').get(sid);
  if(!prior||prior.state!=='pending')return binding(w,sid);
  if(w.db.prepare('SELECT 1 FROM messages WHERE session=? LIMIT 1').get(sid))throw Error('Project binding already contains messages');
  const registry=policy(w).aliases;
  if(chosen!==null&&!registry.some(r=>r.project===chosen))throw Error('Choose a registered project');
  const match=chosen!==null?{project:chosen,reason:'user selected project before first message'}:select(text,registry);
  if(match.project)w.db.prepare('UPDATE sessions SET project=? WHERE id=?').run(match.project,sid);
  w.db.prepare("UPDATE v10_project_binding SET state='fixed',reason=? WHERE session=?").run(match.reason,sid);
  w.event(sid,crypto.randomUUID(),'project-binding');
  return binding(w,sid)
 })
}
function binding(w,sid){install(w);const s=w.row(sid),b=w.db.prepare('SELECT state,reason FROM v10_project_binding WHERE session=?').get(sid);return {project:s.project,state:b?.state||'fixed',reason:b?.reason||'existing explicit session'}}
function domain(w,sid){
 const s=w.row(sid);
 // Do not promote facts from local-only conversations into a sync-authorized
 // conversation. Explicitly bound destinations must match exactly.
 const d=s.host_id&&w.db.prepare('SELECT repo FROM v10_scope WHERE host=?').get(s.host_id);
 const repo=d?.repo||null;
 return repo&&PRIVATE.test(repo)?'private:'+repo.toLowerCase():'local'
}
function share(w,sid,id,{canShare}){
 install(w);return w.tx(()=>{
  const s=w.row(sid);if(s.project==='default'||s.project.startsWith('isolated-')||binding(w,sid).state!=='fixed')throw Error('Choose a named project before sharing');
  const row=w.db.prepare("SELECT * FROM v10_memory WHERE session=? AND id=?").get(sid,id);
  if(!row||row.scope!=='project'||row.status!=='active'||!canShare(row))throw Error('Only explicitly sourced, user-confirmed project facts may be shared');
  const d=domain(w,sid);
  // Conflicting facts from different sessions must not silently win.
  const r=w.db.prepare('INSERT OR IGNORE INTO v10_project_share VALUES(?,?,?,?,?)').run(sid,id,s.project,d,new Date().toISOString());
  if(r.changes)w.event(sid,crypto.randomUUID(),'project-share');
  return {shared:true,project:s.project}
 })
}
function shared(w,sid,{limit=100}={}){
 install(w);const s=w.row(sid);
 if(s.project==='default'||s.project.startsWith('isolated-')||binding(w,sid).state!=='fixed')return [];
 const d=domain(w,sid),rows=w.db.prepare(`SELECT m.*,p.project,p.domain,p.approved_at FROM v10_project_share p JOIN v10_memory m ON m.session=p.session AND m.id=p.id JOIN sessions s ON s.id=p.session WHERE p.project=? AND p.domain=? AND s.project=p.project AND m.status='active' AND m.scope='project' ORDER BY p.approved_at DESC,m.id LIMIT 1001`).all(s.project,d);
 // Local current session's contradictory active value also blocks inherited fact.
 if(rows.length>1000)return []; // fail closed on an incomplete conflict scan
 const own=w.db.prepare("SELECT identity,value FROM v10_memory WHERE session=? AND scope='project' AND status='active'").all(sid);
 const groups=new Map();for(const r of rows){if(domain(w,r.session)!==d)continue;if(!groups.has(r.identity))groups.set(r.identity,[]);groups.get(r.identity).push(r)}
 const out=[];for(const [identity,group] of groups){
  const values=new Set([...group.map(r=>r.value),...own.filter(r=>r.identity===identity).map(r=>r.value)]);
  if(values.size!==1||own.some(r=>r.identity===identity))continue;
  const r=group[0];if(r.session===sid)continue;
  out.push({id:r.id,key:r.key,type:r.type,value:JSON.parse(r.value),unit:r.unit,scope:'project',entity:r.entity,condition:r.condition,status:'active',shared:true,source_session:r.session,source:{role:r.source_role,message_id:r.source_message,seq:r.source_seq,evidence:r.evidence},approved_at:r.approved_at});
  if(out.length>=limit)break
 }
 return out
}
module.exports={install,validate:aliases,configure,policy,select,registerSession,finalize,binding,isolated,share,shared,domain};
