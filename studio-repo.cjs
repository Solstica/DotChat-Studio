'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const dir=path.join(__dirname,'data','studio-index');
function db(write=false){
 const {DatabaseSync}=require('node:sqlite');fs.mkdirSync(dir,{recursive:true});
 const d=new DatabaseSync(path.join(dir,'local.db'),{readOnly:!write});
 if(write)d.exec(`CREATE TABLE IF NOT EXISTS repos(name TEXT PRIMARY KEY,root TEXT,rev TEXT,n INTEGER,at INTEGER);
 CREATE TABLE IF NOT EXISTS chapters(repo TEXT,file TEXT,body TEXT); CREATE VIRTUAL TABLE IF NOT EXISTS notes USING fts5(repo UNINDEXED,file UNINDEXED,a UNINDEXED,b UNINDEXED,body UNINDEXED,words,tokenize='unicode61');`);
 return d
}
function words(s){
 const t=new Set();
 for(const x of s.toLowerCase().match(/[a-z0-9_]{2,80}|[\u3400-\u9fff]+/gu)||[]){
  if(/^[a-z0-9_]/.test(x)){t.add(x);for(const w of x.split('_'))if(w.length>=2)t.add(w)}
  else if(x.length===1)t.add(x);else for(let i=1;i<x.length;i++)t.add(x.slice(i-1,i+1))
 }
 return [...t]
}
function lookup({repo,q}){
 if(!fs.existsSync(path.join(dir,'local.db')))return {repos:[],hits:[]};
 const d=db();
 try{
 const repos=d.prepare('SELECT name,rev,n,at FROM repos ORDER BY name').all();
 const terms=words(String(q||'').slice(0,500)).filter(w=>!['一下','什么','这个','怎么','可以','一个','请问','我们','的是'].includes(w)).slice(0,32);
 const hits=terms.length&&repos.some(x=>x.name===repo)?d.prepare('SELECT file,a,b,body FROM notes WHERE words MATCH ? AND repo=? ORDER BY rank LIMIT 8').all(terms.map(x=>'"'+x+'"').join(' OR '),repo):[];
 return {repos,hits}
 }finally{d.close()}
}
function splitCourse(file,text){
 const lines=text.split(/\r?\n/),entries=[];
 const cuts=lines.map((s,i)=>/^#{1,6} /.test(s)?i:-1).filter(i=>i>=0);
 for(let j=0;j<cuts.length;j++){
  const i=cuts[j],end=cuts[j+1]??lines.length;
  const title=lines[i].replace(/^#+ /,''),body=lines.slice(i+1,end).join('\n').trim();
  if(!body)continue;
  if(title.includes('填空')){
   const pivot=lines.findIndex((s,k)=>k>i&&k<end&&/^答案[：:]/.test(s));
   const questions=lines.slice(i+1,pivot).map((s,k)=>({a:i+k+2,t:s.trim()})).filter(x=>/^\d+\. /.test(x.t));
   const replies=new Map();
   for(let k=pivot+1;k<end;k++)for(const m of lines[k].matchAll(/(\d+)\.\s+(.+?)(?=\d+\.\s+|$)/g))replies.set(+m[1],{b:k+1,answer:m[2].trim()});
   if(pivot>i&&questions.length>0&&questions.every((x,k)=>parseInt(x.t)===k+1&&replies.has(k+1))){
    questions.forEach((q,k)=>entries.push({a:q.a,title:q.t,body:replies.get(k+1).answer,b:replies.get(k+1).b,blank:true}));
    const oa=lines.findIndex((x,k)=>k>pivot&&k<end&&x.startsWith('OA专题'));
    if(oa>=0)entries.push({a:oa+1,b:end,title:'OA 专题说明',body:lines.slice(oa,end).join('\n')});
    continue
   }
  }
  entries.push({a:i+1,b:end,title,body})
 }
 if(!entries.length)for(let i=0;i<lines.length;i+=24){
  const body=lines.slice(i,i+24).join('\n').trim();
  if(body)entries.push({a:i+1,b:Math.min(lines.length,i+24),title:file.split('/').pop()+' · L'+(i+1),body})
 }
 return entries
}
function course({repo}){
 if(!fs.existsSync(path.join(dir,'local.db')))return {course:[]};
 const d=db();try{
 const row=d.prepare('SELECT rev FROM repos WHERE name=?').get(repo);
 if(!row)return {course:[]};
 const course=[];let size=0;
 for(const x of d.prepare('SELECT file,body FROM chapters WHERE repo=? ORDER BY file').iterate(repo)){
  size+=x.body.length;
  if(size>1500000||course.length>=200)return {rev:row.rev,course,limited:true};
  const cards=splitCourse(x.file,x.body);
  if(cards.length)course.push({file:x.file,label:x.file,cards})
 }
 return {rev:row.rev,course}
 }finally{d.close()}
}
function browse({repo,file,rev}){
 const d=db();
 try{
  const r=d.prepare('SELECT root,rev FROM repos WHERE name=?').get(repo);
  if(!r||rev!==r.rev)throw Error('请刷新索引列表');
  if(file===undefined)return {files:d.prepare('SELECT DISTINCT file FROM notes WHERE repo=? ORDER BY file').all(repo).map(x=>x.file)};
  if(typeof file!=='string'||!d.prepare('SELECT 1 FROM notes WHERE repo=? AND file=? LIMIT 1').get(repo,file))throw Error('文件未索引');
  try{
   const body=execFileSync('git',['--no-replace-objects','-C',r.root,'cat-file','blob',rev+':'+file],{encoding:'utf8',timeout:5000,maxBuffer:1600000,windowsHide:true,env:{...process.env,GIT_NO_LAZY_FETCH:'1',GIT_TERMINAL_PROMPT:'0'},stdio:['ignore','pipe','ignore']});
   return {body}
  }catch{throw Error('无法读取本地快照')}
 }finally{d.close()}
}
module.exports={browse,lookup,course,splitCourse};
if(require.main===module){
 const [action,name,arg]=process.argv.slice(2);
 if(!/^[\p{L}\p{N}_-]{1,48}$/u.test(name||'')||!['index','refresh','forget'].includes(action))throw Error('node studio-repo.cjs index 项目名 "本地仓库路径" 或 refresh / forget 项目名');
 const d=db(true);
 try{
 if(action==='forget'){
  d.exec('BEGIN');d.prepare('DELETE FROM chapters WHERE repo=?').run(name);d.prepare('DELETE FROM notes WHERE repo=?').run(name);d.prepare('DELETE FROM repos WHERE name=?').run(name);d.exec('COMMIT;VACUUM');console.log('已移除此索引');return
 }
 const existing=d.prepare('SELECT root FROM repos WHERE name=?').get(name);
 const root=fs.realpathSync(action==='index'?arg:existing?.root||'unknown-studio-repo');
 if(existing&&root!==existing.root)throw Error('项目名已被其他路径使用');
 const git=(args,input)=>execFileSync('git',['-C',root,...args],{input,windowsHide:true,maxBuffer:40*1024*1024,timeout:60000,env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1'}});
 if(fs.realpathSync(git(['rev-parse','--show-toplevel']).toString().trim())!==root)throw Error('请选择 Git 仓库根目录');
 const rev=git(['rev-parse','--verify','HEAD^{commit}']).toString().trim();
 const files=[];let total=0,skipped=0;
 for(const row of git(['ls-tree','-rlz',rev]).toString().split('\0')){
  const m=row.match(/^100(?:644|755) blob ([a-f0-9]+) +([0-9]+)\t(.+)$/);
  if(!m)continue;const [,hash,size,file]=m;
  if(!/\.(md|txt|tex|json|csv|java|jsh|py|lean|js|ts|mjs|cjs|ya?ml|rst|cpp|c|h|rs)$/i.test(file)||/(^|\/)(\.|node_modules\/|dist\/|data\/sessions\/|logs\/|vendor\/)|auth\.json|config\.local|token|password|credential|secret|private.key|package-lock/i.test(file)||+size>1500000||total+(+size)>32000000||files.length>=5000){skipped++;continue}
  total+=+size;files.push({hash,file})
 }
 const bytes=files.length?git(['cat-file','--batch'],files.map(x=>x.hash).join('\n')+'\n'):Buffer.alloc(0);
 let at=0,n=0;d.exec('BEGIN IMMEDIATE');d.prepare('DELETE FROM chapters WHERE repo=?').run(name);d.prepare('DELETE FROM notes WHERE repo=?').run(name);
 const put=d.prepare('INSERT INTO notes VALUES(?,?,?,?,?,?)');
 for(const {hash,file} of files){
  const end=bytes.indexOf(10,at),[oid,kind,len]=bytes.subarray(at,end).toString().split(' ');
  if(oid!==hash||kind!=='blob')throw Error('读取 Git 对象失败');
  at=end+1;const raw=bytes.subarray(at,at+(+len));at+=+len+1;
  let txt;try{txt=new TextDecoder('utf-8',{fatal:true}).decode(raw)}catch{skipped++;continue}
  if(txt.includes('\0')||/BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{20}|sk-[a-zA-Z0-9_-]{25}/.test(txt)){skipped++;continue}
  if(/\.(md|txt)$/i.test(file)&&txt.length<=120000)d.prepare('INSERT INTO chapters VALUES(?,?,?)').run(name,file,txt);
  let a=1,chunk='',line=0;
  function flush(){if(chunk.trim())put.run(name,file,a,line,chunk,words(file+' '+chunk).join(' '));chunk=''}
  for(const l of txt.split(/\r?\n/)){
   if(chunk&&(chunk.length+l.length>1150||line-a>=30||/^#{2,3} /.test(l)))flush();line++;
   if(!chunk)a=line;
   for(let j=0;j<l.length;j+=1100){if(j){flush();a=line}chunk+=l.slice(j,j+1100)}
   chunk+='\n'
  }
  flush();n++
 }
 d.prepare('INSERT OR REPLACE INTO repos VALUES(?,?,?,?,?)').run(name,root,rev,n,Date.now());d.exec('COMMIT');
 console.log(name,rev.slice(0,10),'已索引',n,'个文本文件；未收录',skipped,'个普通文件，含图片及超限文件。')
 }finally{d.close()}
}
