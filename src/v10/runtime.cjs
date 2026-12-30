'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const legacy=path.basename(__dirname)==='studio-v10'?'../studio-v9/':'../v9/';
const {Workspace}=require(legacy+'workspace.cjs'),{git,safePath,sha}=require(legacy+'git.cjs');
const memory=require('./memory.cjs'),queue=require('./queue.cjs'),projects=require('./projects.cjs');
const json=x=>JSON.stringify(x,null,2)+'\n',digest=x=>crypto.createHash('sha256').update(x).digest('hex');
function write(tree,file,data){
 const target=safePath(tree,file,{file:true});fs.mkdirSync(path.dirname(target),{recursive:true});safePath(tree,file,{file:true});
 if(fs.existsSync(target)&&fs.readFileSync(target,'utf8')===data)return;
 const tmp=target+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600});
 try{fs.renameSync(tmp,target)}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
}
function exportFact(m){
 const old=m.id||m.mid, id=digest('v10:'+old).slice(0,32);
 const status=m.status==='active'?'confirmed':['candidate','conflict'].includes(m.status)?'candidate':'inactive';
 return {mid:id,kind:m.type||'note',body:[m.key,typeof m.value==='string'?m.value:JSON.stringify(m.value),m.unit].filter(x=>x!=null&&x!=='').join(' '),source_type:(m.source?.role||m.source_role)==='user'?'user':'model',source_turn:m.source?.seq??m.seq??null,source_commit:null,status,supersedes:m.supersedes?digest('v10:'+m.supersedes).slice(0,32):null,created:m.created_at||m.created||'',v10:m};
}
function attach(w){
 w.db.exec(`CREATE TABLE IF NOT EXISTS v10_host_config(id INTEGER PRIMARY KEY CHECK(id=1),project TEXT NOT NULL,agent_access INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS v10_hosts(host TEXT PRIMARY KEY,sid TEXT UNIQUE,temporary INTEGER NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS v10_pending_events ON events(session,state);
 CREATE TABLE IF NOT EXISTS v10_attachment_refs(session TEXT NOT NULL,mid TEXT NOT NULL,refs TEXT NOT NULL,PRIMARY KEY(session,mid));
 CREATE TABLE IF NOT EXISTS v10_saves(session TEXT PRIMARY KEY,seq INTEGER NOT NULL,revision TEXT NOT NULL);`);
 memory.installMemory(w);queue.ensureQueue(w);projects.install(w);
 w.checkpoint=s=>checkpoint(w,s);
 return w;
}
function openWorkspace(root,{init=false}={}){return attach(init?Workspace.init(root):new Workspace(root))}
function checkpoint(w,s){
 let sess=w.row(s);const tree=w.worktree(s),prefix='sessions/'+s;
 if(!['active','archived'].includes(sess.state))throw Error('Workspace not provisioned');
 if(git(['-C',tree,'status','--porcelain']))throw Error('Workspace has uncommitted edits');
 const head=git(['-C',tree,'rev-parse','HEAD']);
 if(sess.checkpoint&&head!==sess.checkpoint){
  if(git(['-C',tree,'log','-1','--format=%s'])!=='Workspace checkpoint '+s||git(['-C',tree,'rev-parse','HEAD^'],{allowFailure:true})!==sess.checkpoint)throw Error('External branch change');
 }
 // Only this branch's worker writes. Read-WAL snapshot: other conversations can continue writing.
 let watermark,count;const changed=[];
 const set=(f,body)=>{write(tree,f,body);changed.push(f)};
 w.db.exec('BEGIN');try{
  sess=w.row(s);const project='projects/'+sess.project;
  watermark=w.db.prepare("SELECT coalesce(max(rowid),0) n FROM events WHERE session=? AND state='pending'").get(s).n;
  if(!watermark&&sess.checkpoint===head){w.db.exec('COMMIT');return head}
  count=w.db.prepare('SELECT coalesce(max(seq),0) n FROM messages WHERE session=?').get(s).n;
  const p=memory.projection(w,s),legacy=w.memories(s,{all:true}).map(({session,...m})=>m);
  // Only replace the original generated template. Preserve any custom
  // AGENTS file; an unrecognized pinned guide will use the inline fallback.
  const guide=safePath(tree,'AGENTS.md',{file:true});
  const existingGuide=fs.existsSync(guide)?fs.readFileSync(guide,'utf8'):null;
  if(existingGuide===memory.ORIGINAL_WORKSPACE_AGENTS||existingGuide===memory.workspaceProtocol())set('AGENTS.md',memory.workspaceProtocol());

  const facts=(p.history||[]).map(exportFact),mem=[...legacy,...facts];
  if(!sess.project.startsWith('isolated-'))set(project+'/PROJECT.md','# Project '+sess.project+'\nSession-specific facts and sources: '+prefix+'/CONTEXT.md.\n');
  set(prefix+'/SESSION.json',json({schema_version:1,workspace_version:10,session_id:s,display_title:sess.title,project_id:sess.project,branch:sess.branch,created_at:sess.created,logical_agent_id:sess.logical_agent,parent_session:sess.parent,fork_point:sess.fork_point,archived:sess.state==='archived',current_turn:count}));
  set(prefix+'/CURRENT.md',p.current);set(prefix+'/CONTEXT.md',p.context);set(prefix+'/TASKS.md',p.tasks);
  set(prefix+'/tasks.json',json(w.db.prepare('SELECT task_id,status,created FROM tasks WHERE session=? ORDER BY created,task_id').all(s)));
  set(prefix+'/memory/confirmed.json',json(mem.filter(m=>m.status==='confirmed')));set(prefix+'/memory/history.json',json(mem));
  const refs=w.db.prepare('SELECT mid,refs FROM v10_attachment_refs WHERE session=? ORDER BY mid').all(s).map(r=>({message:r.mid,files:JSON.parse(r.refs)}));
  set(prefix+'/resources/manifest.json',json({attachments:'names, MIME and message references only; no binaries or local paths',refs,linked_repositories:[]}));
  set(prefix+'/progress/current.json',json({source:'Local',stage:'checkpoint',message_count:count}));
  // Reuse immutable full chunks in a clean checked-out tree. Rebuild only the previous tail + new rows.
  const indexPath=prefix+'/conversations/index.json',localIndex=safePath(tree,indexPath,{file:true});
  const old=fs.existsSync(localIndex)?JSON.parse(fs.readFileSync(localIndex,'utf8')):{count:0,chunks:[]};
  if(!Array.isArray(old.chunks)||!Number.isSafeInteger(old.count)||old.count<0||old.count>count||old.chunks.some((c,i)=>c.file!==String(i+1).padStart(6,'0')+'.json'||!Number.isSafeInteger(c.count)||c.count<1||c.count>32||!/^[0-9a-f]{64}$/.test(c.sha256))||old.chunks.reduce((a,c)=>a+c.count,0)!==old.count)throw Error('Invalid checkpoint chunk index');
  const chunks=old.chunks.slice();let cursor=old.count;
  if(cursor<count&&chunks.length&&chunks.at(-1).count<32)cursor-=chunks.pop().count;
  const read=w.db.prepare('SELECT seq,mid,role,body,created,attachments FROM messages WHERE session=? AND seq>? ORDER BY seq LIMIT 32');
  while(cursor<count){
   const rows=read.all(s,cursor),group=[];let size=0;
   for(const m of rows){const b=Buffer.byteLength(JSON.stringify(m));if(group.length&&size+b>4*1024*1024)break;group.push(m);size+=b}
   if(!group.length)throw Error('Missing local message');const body=json(group),file=String(chunks.length+1).padStart(6,'0')+'.json';
   set(prefix+'/conversations/chunks/'+file,body);chunks.push({file,count:group.length,sha256:digest(body)});cursor=group.at(-1).seq;
  }
  set(indexPath,json({count,chunks}));w.db.exec('COMMIT');
 }catch(e){w.db.exec('ROLLBACK');throw e}
 // Stage only known projection paths, in small batches (also works below Windows argv limits).
 for(let i=0;i<changed.length;i+=32)git(['-C',tree,'add','--',...changed.slice(i,i+32)]);
 if(git(['-C',tree,'diff','--cached','--name-only']))git(['-C',tree,'-c','user.name=DotChat Workspace','-c','user.email=workspace@local.invalid','commit','-m','Workspace checkpoint '+s]);
 const rev=git(['-C',tree,'rev-parse','HEAD']);if(!sha(rev))throw Error('Invalid local revision');
 w.tx(()=>{w.db.prepare("UPDATE events SET state='snapshotted',revision=? WHERE session=? AND state='pending' AND rowid<=?").run(rev,s,watermark);
 w.db.prepare("UPDATE sessions SET checkpoint=?,sync_state=CASE WHEN remote_revision=? THEN 'synced' ELSE 'local' END WHERE id=?").run(rev,rev,s);
 w.db.prepare('INSERT OR REPLACE INTO v10_saves VALUES(?,?,?)').run(s,count,rev)});
 return rev
}
module.exports={openWorkspace,checkpoint,exportFact};
