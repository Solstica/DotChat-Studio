'use strict';
// Local-only, registered-repository file browser and deliberately restricted console.
const fs=require('node:fs');
const path=require('node:path');
const {execFile}=require('node:child_process');
const {promisify,TextDecoder}=require('node:util');
const gitExec=promisify(execFile);
const MAX_BYTES=512*1024, MAX_ENTRIES=500;
const registry=path.join(__dirname,'data','studio-index','local.db');
const denyName=/(?:^\.|^node_modules$|^dist$|^vendor$|^logs?$|^sessions?$|^__pycache__$|^auth(?:[. _-]|$)|^config[. _-]local|token|password|passwd|credential|secret|private[._ -]?key|id_rsa|id_ed25519|\.pem$|\.pfx$|\.p12$|\.key$|^package-lock\.json$)/i;
const textName=/(?:\.(md|txt|tex|json|csv|tsv|java|jsh|py|lean|js|jsx|ts|tsx|mjs|cjs|html?|css|scss|ya?ml|rst|cpp|cxx|cc|c|h|hpp|rs|toml|ini|cfg|xml|svg|sh|ps1|bat|sql|go|r|ipynb|vue|kt|gradle|cmake|diff|patch)$|^(README|LICENSE|NOTICE|Makefile|Dockerfile|CMakeLists\.txt))$/i;
const sensitiveText=/BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|(?:^|[^A-Za-z0-9_])sk-[a-zA-Z0-9_-]{25,}|(?:api[_-]?key|password|access[_-]?token|refresh[_-]?token|client[_-]?secret)\s*[:=]\s*["'][^"'\r\n]{8,}["']/im;
function fail(s,status=400){const e=new Error(s);e.status=status;throw e}
function safeName(n){return typeof n==='string'&&n.length<=255&&n!==''&&n!=='.'&&n!=='..'&&!/[\\/:\x00-\x1f\x7f<>|?*]/.test(n)&&!/[ .]$/.test(n)&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(n)&&!denyName.test(n)}
function parts(rel){if(typeof rel!=='string'||rel.length>2048)fail('路径无效');if(!rel)return [];const p=rel.split('/');if(!p.every(safeName))fail('路径不允许',403);return p}
function repoRoot(name,dbPath){
 if(typeof name!=='string'||!/^([\p{L}\p{N}_-]{1,48})$/u.test(name))fail('项目名无效');
 if(!fs.existsSync(dbPath))fail('没有已登记的本地仓库',404);
 const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(dbPath,{readOnly:true});
 let row;try{row=db.prepare('SELECT root FROM repos WHERE name=?').get(name)}finally{db.close()}
 if(!row||typeof row.root!=='string'||!path.isAbsolute(row.root))fail('项目未登记',404);
 try{const st=fs.lstatSync(row.root);if(!st.isDirectory()||st.isSymbolicLink())fail('仓库路径已变更',403);
 const root=fs.realpathSync(row.root);if(path.relative(root,row.root)!=='')fail('仓库路径已变更',403);
 // Only ordinary directories; reject file shares and device roots on Windows.
 if(/^\\\\/.test(root)||root===path.parse(root).root)fail('仓库位置不允许',403);
 return root;
 }catch(e){if(e.status)throw e;fail('仓库已不可用',404)}
}
function inspect(root,rel){
 let current=root;
 const p=parts(rel);
 let st=fs.lstatSync(root);
 for(const [i,s] of p.entries()){
  current=path.join(current,s);
  try{st=fs.lstatSync(current)}catch{fail('文件或目录不存在',404)}
  if(st.isSymbolicLink()||(!st.isDirectory()&&!st.isFile()))fail('不允许读取链接或特殊文件',403);
  if(i<p.length-1&&!st.isDirectory())fail('路径无效');
 }
 const actual=fs.realpathSync(current);
 if(path.relative(current,actual)!==''||path.relative(root,actual).split(path.sep)[0]==='..'||(st.isFile()&&st.nlink!==1))fail('不允许读取链接或仓库外文件',403);
 return {absolute:actual,stat:st};
}
function list(root,rel){
 const {absolute,stat}=inspect(root,rel);if(!stat.isDirectory())fail('请选择目录');
 const entries=[];let limited=false,scanned=0;
 const dir=fs.opendirSync(absolute);
 try{for(let ent;(ent=dir.readSync());){
  if(++scanned>10000){limited=true;break}
  if(!safeName(ent.name)||ent.isSymbolicLink()||(!ent.isFile()&&!ent.isDirectory()))continue;
  const sub=rel?rel+'/'+ent.name:ent.name;
  let s;try{s=inspect(root,sub).stat}catch{continue}
  if(entries.length>=MAX_ENTRIES){limited=true;break}
  entries.push({name:ent.name,path:sub,type:s.isDirectory()?'dir':'file',size:s.isDirectory()?null:s.size});
 }}finally{dir.closeSync()}
 entries.sort((a,b)=>(a.type===b.type?0:a.type==='dir'?-1:1)||a.name.localeCompare(b.name));
 return {entries,limited};
}
function preview(root,rel){
 if(!rel||!textName.test(parts(rel).at(-1)))fail('仅支持安全文本文件预览',415);
 const {absolute,stat}=inspect(root,rel);
 if(!stat.isFile())fail('请选择文件');if(stat.size>MAX_BYTES)fail('文件超过 512 KiB 预览限制',413);
 let fd;try{
  fd=fs.openSync(absolute,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  const after=fs.fstatSync(fd),checked=inspect(root,rel).stat;
  if(!after.isFile()||after.nlink!==1||after.dev!==stat.dev||after.ino!==stat.ino||after.dev!==checked.dev||after.ino!==checked.ino)fail('文件已变更，请重新选择',409);
  const buffer=Buffer.alloc(MAX_BYTES+1);let size=0,n;
  while(size<buffer.length&&(n=fs.readSync(fd,buffer,size,buffer.length-size,size)))size+=n;
  if(size>MAX_BYTES)fail('文件超过 512 KiB 预览限制',413);
  let body;try{body=new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,size))}catch{fail('文件不是 UTF-8 文本',415)}
  if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body))fail('文件不是普通文本',415);
  if(sensitiveText.test(body))fail('文件包含疑似敏感信息，已阻止预览',403);
  return {body,size};
 }catch(e){if(e.status)throw e;fail('无法读取文件',404)}finally{if(fd!==undefined)fs.closeSync(fd)}
}
function relativePath(base,input){
 if(!input||/[\\:\x00-\x1f\x7f]/.test(input)||input.startsWith('/'))fail('仅支持工作区相对路径');
 const out=parts(base);
 for(const p of input.split('/')){if(!p||p==='.')continue;if(p==='..'){if(!out.length)fail('不能离开仓库根目录',403);out.pop()}else{if(!safeName(p))fail('路径不允许',403);out.push(p)}}
 return out.join('/');
}
function argValue(s){
 if((s.startsWith('"')&&s.endsWith('"'))||(s.startsWith("'")&&s.endsWith("'")))s=s.slice(1,-1);
 return s.trim();
}
const gitCommands={
 'git status':['status','--porcelain=v1','-z','--untracked-files=normal','--ignore-submodules=all'],
 'git log':['log','-12','--format=%h %s','--no-decorate'],
 'git branch':['branch','--list','--no-color','--format=%(refname:short)']
};
async function consoleRun(root,rel,command){
 const {stat}=inspect(root,rel);if(!stat.isDirectory())fail('请选择工作目录');
 if(typeof command!=='string'||command.length>1024||/[\x00-\x1f\x7f]/.test(command))fail('命令无效');
 command=command.trim();let output='',next=rel;
 if(command==='help')output='help · pwd · ls · cd <相对路径> · cat <文本路径> · git status · git log · git branch\n只读工作区控制台，不支持系统 shell、管道、重定向或任意程序。';
 else if(command==='pwd')output='/'+rel;
 else if(command==='ls'){const {entries,limited}=list(root,rel);output=entries.map(x=>x.name+(x.type==='dir'?'/':'')).join('\n')+(limited?'\n… 列表已截断':'')}
 else if(command.startsWith('cd ')){next=relativePath(rel,argValue(command.slice(3)));if(!inspect(root,next).stat.isDirectory())fail('请选择目录');output='/'+next}
 else if(command.startsWith('cat ')){output=preview(root,relativePath(rel,argValue(command.slice(4)))).body}
 else if(Object.hasOwn(gitCommands,command)){
  // Never inherit Git-specific environment overrides or invoke user's pager or external fsmonitor.
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
  Object.assign(env,{GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0',GIT_NO_REPLACE_OBJECTS:'1'});
  try{
   const {stdout}=await gitExec('git',['--no-pager','--no-optional-locks','-c','core.fsmonitor=false','-C',root,...gitCommands[command]],{encoding:'utf8',maxBuffer:MAX_BYTES,timeout:5000,windowsHide:true,env});
   if(command==='git status'){
    const records=stdout.split('\0');const lines=[];
    for(let i=0;i<records.length;i++){const r=records[i];if(r.length<4)continue;const p=r.slice(3),rename=/[RC]/.test(r.slice(0,2)),old=rename?records[++i]:'';
     if(p.split('/').every(safeName)&&(!old||old.split('/').every(safeName)))lines.push(r.slice(0,2)+' '+(old?old+' → ':'')+p);
    }
    output=lines.join('\n')||'没有可显示的变更';
   }else output=stdout.trimEnd();
   if(sensitiveText.test(output))fail('输出包含疑似敏感信息，已阻止显示',403);
  }catch(e){if(e.status)throw e;return {path:next,output:'Git 命令失败或超时',command,exitCode:1}}
 }else fail('命令不在只读允许列表内',403);
 return {path:next,output,command,exitCode:0};
}
function localOrigin(req){
 const host=String(req.headers.host||'');
 if(!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host))fail('仅允许本地访问',403);
 if(req.headers.origin&&req.headers.origin!=='http://'+host&&req.headers.origin!=='https://'+host)fail('来源不允许',403);
 if(req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))fail('来源不允许',403);
}
async function readJson(req){
 if(!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type']||''))||req.headers['x-dot-studio']!=='v7')fail('请求格式无效',403);
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>8192)fail('请求过大',413);chunks.push(chunk)}
 let data;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{fail('JSON 格式无效')}
 if(!data||typeof data!=='object'||Array.isArray(data))fail('请求格式无效');
 return data;
}
function respond(res,status,data){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(JSON.stringify(data));
}
function createHandler({dbPath=registry}={}){
 return async function handle(req,res,url){
  if(!['/api/v7/files','/api/v7/file','/api/v7/console'].includes(url.pathname))return false;
  try{
   localOrigin(req);
   const consoleRequest=url.pathname==='/api/v7/console';
   if(req.method!==(consoleRequest?'POST':'GET'))fail('方法不允许',405);
   const data=consoleRequest?await readJson(req):{repo:url.searchParams.get('repo'),path:url.searchParams.get('path')??''};
   const repo=data.repo,rel=data.path??'',root=repoRoot(repo,dbPath);
   const result=consoleRequest?await consoleRun(root,rel,data.command):url.pathname==='/api/v7/files'?list(root,rel):preview(root,rel);
   respond(res,200,{ok:true,repo,path:rel,...result});
  }catch(e){if(!res.headersSent)respond(res,e.status||500,{ok:false,error:e.status?e.message:'工作区读取失败'});}
  return true;
 }
}
module.exports={handle:createHandler(),createHandler};
