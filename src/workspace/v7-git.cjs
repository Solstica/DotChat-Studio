'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {DatabaseSync}=require('node:sqlite');
const HOME=__dirname;
const MAX=2*1024*1024;
const validName=s=>typeof s==='string'&&/^[\p{L}\p{N}_-]{1,48}$/u.test(s);
const oid=x=>typeof x==='string'&&/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(x);
const denyName=/(?:^\.|^node_modules$|^dist$|^vendor$|^logs?$|^sessions?$|^__pycache__$|^auth(?:[. _-]|$)|^config[. _-]local|token|password|passwd|credential|secret|private[._ -]?key|id_rsa|id_ed25519|\.pem$|\.pfx$|\.p12$|\.key$|^package-lock\.json$)/i;
const denyPath=p=>typeof p!=='string'||!p||p.length>4096||/[\x00-\x1f\\:]/.test(p)||path.isAbsolute(p)||p.split('/').some(x=>!x||denyName.test(x));
const sensitiveText=/BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|(?:^|[^A-Za-z0-9_])sk-[a-zA-Z0-9_-]{25,}|(?:api[_-]?key|password|access[_-]?token|refresh[_-]?token|client[_-]?secret)\s*[:=]\s*["'][^"'\r\n]{8,}["']/im;

function cleanEnv(){
 const e={...process.env};
 for(const key of Object.keys(e))if(/^GIT_/i.test(key))delete e[key];
 return {...e,GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',GIT_CONFIG_COUNT:'0',GIT_OPTIONAL_LOCKS:'0',GIT_ATTR_NOSYSTEM:'1'};
}
function git(root,args,{codes=[0],maxBuffer=MAX,timeout=12000,input,env={},encoding="utf8"}={}){
 const r=cp.spawnSync('git',['--no-replace-objects','--literal-pathspecs','-c','core.fsmonitor=false','-c','core.attributesFile='+(process.platform==='win32'?'NUL':'/dev/null'),'-c','core.hooksPath='+ (process.platform==='win32'?'NUL':'/dev/null'),'-c','commit.gpgsign=false','-c','credential.helper=','-c','http.followRedirects=false','-c','protocol.file.allow=never','-c','protocol.ext.allow=never','-c','protocol.ssh.allow=never','-c','protocol.http.allow=never','-c','protocol.https.allow=always','-C',root,...args],{encoding,windowsHide:true,timeout,maxBuffer,input,env:{...cleanEnv(),...env},stdio:['pipe','pipe','pipe']});
 if(r.error||!codes.includes(r.status))throw Error(r.error?.code==='ETIMEDOUT'?'Git 操作超时；请手动核查后再试':r.error?.code==='ENOBUFS'?'Git 输出超过安全上限':'Git 操作未完成；请查看仓库状态或使用原生 Git 排查');
 return r.stdout||'';
}
function parseStatus(s){
 const result=[];for(const row of s.split('\0'))if(row.length>=4){const file=row.slice(3);if(!denyPath(file))result.push({file,status:row.slice(0,2)})}
 return result;
}
function parseFiles(s){
 const a=s.split('\0'),out=[];
 for(let i=0;i+1<a.length&&a[i];i+=2)if(!denyPath(a[i+1]))out.push({status:a[i],file:a[i+1]});
 return out;
}
function lanes(rows){
 let active=[],counter=0;
 const node=(id)=>({id,color:counter++%8});
 return rows.map(r=>{
  const incoming=active.length;let i=active.findIndex(x=>x.id===r.id);
  if(i<0){i=active.length;active.push(node(r.id))}
  const old=active.slice(),current=old[i];active.splice(i,1);
  let pos=i;
  for(const p of r.parents){
   if(active.some(x=>x.id===p))continue;
   active.splice(pos++,0,p===r.parents[0]?{id:p,color:current.color}:node(p));
  }
  let edges=[];
  for(let j=0;j<old.length;j++){
   if(j===i){for(const p of r.parents){const to=active.findIndex(x=>x.id===p);if(to>=0)edges.push({from:j,to,color:active[to].color})}}
   else{const to=active.findIndex(x=>x.id===old[j].id);if(to>=0)edges.push({from:j,to,color:old[j].color})}
  }
  return {...r,lane:i,color:current.color,incoming,active:old.map(x=>x.color),edges,width:Math.max(old.length,active.length)}
 })
}
function hidden(s){return sensitiveText.test(s)?'[已隐藏：可能含凭据]':s}
function shallow(root){return git(root,['rev-parse','--is-shallow-repository']).trim()==='true'}
function requireCommit(root,id){
 if(!oid(id)||git(root,['cat-file','-t',id]).trim()!=='commit')throw Error('无效或不可用的完整提交 SHA');
 return id
}
function historyRef(root,ref){
 if(oid(ref))return requireCommit(root,ref);
 if(typeof ref!=='string'||ref.length>1024||!/^refs\/(?:heads|remotes|tags)\//.test(ref)||/[\x00-\x20\x7f]/.test(ref))throw Error('无效的 Git 引用');
 const full=git(root,['show-ref','--verify','--hash',ref]).trim();
 if(!oid(full))throw Error('不存在该 Git 引用');
 const id=git(root,['rev-parse','--verify',ref+'^{commit}']).trim();
 return requireCommit(root,id)
}
function history(root,{ref,limit=160}={}){
 if(!Number.isInteger(limit)||limit<1||limit>500)throw Error('历史条数仅支持 1–500');
 const range=ref===undefined?['--all','HEAD']:[historyRef(root,ref)];
 const raw=git(root,['log','--topo-order','-n',String(limit+1),'--format=%H%x00%P%x00%aI%x00%an%x00%D%x00%s%x00',...range,'--'],{maxBuffer:MAX});
 const chunks=raw.split('\0'),rows=[];
 for(let i=0;i+5<chunks.length;i+=6){
  const id=chunks[i].trim();if(!oid(id))throw Error('Git 历史格式异常');
  const parents=chunks[i+1].split(' ').filter(oid);
  rows.push({id,parents,date:chunks[i+2],author:hidden(chunks[i+3]).slice(0,100),refs:hidden(chunks[i+4]).slice(0,500),subject:hidden(chunks[i+5]).slice(0,500)})
 }
 const result=lanes(rows.slice(0,limit));
 return {rows:result,limited:rows.length>limit}
}
function fieldRows(raw,n){
 const parts=raw.split('\0'),out=[];
 for(let i=0;i+n<=parts.length;i+=n){
  const row=parts.slice(i,i+n);row[0]=row[0].replace(/^\r?\n/,'');
  if(row[0].trim())out.push(row)
 }
 return out
}
function metadata(root){
 const current=git(root,['branch','--show-current']).trim(),tip=head(root);
 const raw=git(root,['for-each-ref','--count=501','--format=%(refname)%00%(objectname)%00%(objecttype)%00%(*objectname)%00%(*objecttype)%00%(upstream:short)%00%(subject)%00','refs/heads','refs/remotes','refs/tags']);
 const all=fieldRows(raw,7),branches=[],tags=[];
 let limited=all.length>500;
 for(const [ref,sha,type,peeled,peeledType,upstream,subject] of all.slice(0,500)){
  if(!oid(sha)||sensitiveText.test(ref))continue;
  if(ref.startsWith('refs/tags/')){
   if(type==='commit'||peeledType==='commit')tags.push({name:ref.slice(10),ref,sha:type==='commit'?sha:peeled,tagSha:sha,subject:hidden(subject).slice(0,500)});
   else tags.push({name:ref.slice(10),ref,sha:null,tagSha:sha,subject:hidden(subject).slice(0,500)});
  }else{
   const remote=ref.startsWith('refs/remotes/');
   const name=ref.replace(/^refs\/(heads|remotes)\//,'');
   branches.push({name,ref,sha,kind:remote?'remote':'local',upstream:hidden(upstream),current:!remote&&name===current})
  }
 }
 const remoteNames=git(root,['remote']).split(/\r?\n/).filter(Boolean);
 if(remoteNames.length>100)limited=true;
 const remotes=remoteNames.slice(0,100).filter(name=>!sensitiveText.test(name)&&/^[a-z0-9_.\/-]+$/i.test(name)&&!name.startsWith('-')).map(name=>{
  let url;try{url=git(root,['remote','get-url',name]).trim()}catch{url=''}
  return {name,url:remoteUrl(url)||/^git@github\.com:[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(url)?url:'[已隐藏：非标准 GitHub 地址]',https:remoteUrl(url)}
 });
 const stashRaw=git(root,['stash','list','-n','101','--format=%H%x00%gd%x00%s%x00%aI%x00']);
 const stashRows=fieldRows(stashRaw,4);if(stashRows.length>100)limited=true;
 const stashes=stashRows.slice(0,100).filter(x=>oid(x[0])).map(([id,ref,subject,date])=>({id,ref,subject:hidden(subject).slice(0,500),date}));
 // Gitlink objects in the selected HEAD; no checkout, recursion inside submodules or URL reading.
 const subRaw=git(root,['ls-tree','-r','-z',tip]);
 const submodules=[];
 for(const line of subRaw.split('\0')){const match=/^160000 commit ([a-f0-9]{40,64})\t(.+)$/.exec(line);if(match&&!denyPath(match[2]))submodules.push({file:match[2],sha:match[1]})}
 if(submodules.length>100)limited=true;
 return {branch:current,head:tip,shallow:shallow(root),branches,remotes,tags,stashes,submodules:submodules.slice(0,100),limited}
}
function commitDetail(root,id){
 requireCommit(root,id);
 const raw=git(root,['show','-s','--no-notes','--format=%H%x00%an%x00%aI%x00%cn%x00%cI%x00%D%x00%s%x00%B%x00',id,'--']);
 const fields=raw.split('\0');if(fields.length<9||fields[0]!==id)throw Error('Git 提交格式异常');
 // Raw commit headers include parents even at a shallow history boundary.
 const rawCommit=git(root,['cat-file','commit',id]);
 const headers=rawCommit.split('\n\n',1)[0],parents=headers.split('\n').filter(x=>x.startsWith('parent ')).map(x=>x.slice(7)).filter(oid);
 const body=hidden(fields[7]);
 return {id,parents,author:hidden(fields[1]),date:fields[2],committer:hidden(fields[3]),committerDate:fields[4],refs:hidden(fields[5]),subject:hidden(fields[6]),body:body.slice(0,65536),bodyLimited:body.length>65536,shallowBoundary:parents.length>0&&git(root,['show','-s','--format=%P',id]).trim()===''}
}
function treeEntries(root,id,dir=''){
 requireCommit(root,id);
 if(dir!==''&&denyPath(dir))throw Error('无效快照目录');
 let tree=id+'^{tree}';
 if(dir){
  // Resolve the directory by walking one literal path component at a time.
  for(const part of dir.split('/')){
   const row=readTree(root,tree).find(x=>x.name===part&&x.type==='directory');
   if(!row)throw Error('快照目录不存在');tree=row.sha
  }
 }
 const entries=readTree(root,tree,dir);
 return {entries:entries.slice(0,1000).map(({sha,...entry})=>entry),limited:entries.length>1000}
}
function readTree(root,tree,dir=''){
 const raw=git(root,['ls-tree','-l','-z',tree]);
 const out=[];
 for(const line of raw.split('\0')){
  const m=/^(040000|100644|100755|160000) (tree|blob|commit) ([a-f0-9]{40,64})\s+(-|\d+)\t([\s\S]+)$/.exec(line);
  if(!m)continue;
  const [,mode,kind,sha,sz,name]=m,file=dir?dir+'/'+name:name;
  if(name.includes('/')||denyPath(file)||sensitiveText.test(file))continue;
  out.push({name,path:file,type:kind==='tree'?'directory':kind==='commit'?'submodule':'file',sha,size:sz==='-'?null:Number(sz)})
 }
 return out
}
function preview(root,id,file){
 requireCommit(root,id);
 if(denyPath(file))throw Error('无效或敏感快照路径');
 const pieces=file.split('/');let tree=id+'^{tree}',row;
 for(let i=0;i<pieces.length;i++){
  const last=i===pieces.length-1;
  row=readTree(root,tree).find(x=>x.name===pieces[i]&&x.type===(last?'file':'directory'));
  if(!row)throw Error('文件不存在、非普通文件或不可预览');tree=row.sha
 }
 if(!Number.isSafeInteger(row.size)||row.size>512*1024)throw Error('快照文件超过 512 KiB');
 const data=git(root,['cat-file','blob',row.sha],{encoding:'buffer',maxBuffer:512*1024+1});
 if(!Buffer.isBuffer(data)||data.length!==row.size)throw Error('无法读取完整快照文件');if(data.includes(0))throw Error('不支持预览二进制文件');
 let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(data)}catch{throw Error('快照不是 UTF-8 文本')}
 if(sensitiveText.test(text))throw Error('快照可能含有凭据，已禁止显示');
 return {text,size:row.size}
}
function safeOutput(s){
 if(sensitiveText.test(s))throw Error('此差异可能含有凭据，已禁止显示');
 return s;
}
function status(root){return parseStatus(git(root,['status','--porcelain=v1','-z','--no-renames','--untracked-files=all']))}
function head(root){return git(root,['rev-parse','--verify','HEAD']).trim()}
function getRepo(db,name){
 if(!validName(name))throw Error('请选择有效项目');
 const r=db.prepare('SELECT name,root,rev FROM repos WHERE name=?').get(name);
 if(!r)throw Error('项目未注册，请先克隆或索引');
 const root=fs.realpathSync(r.root);
 requireMutation(root);
 if(fs.realpathSync(git(root,['rev-parse','--show-toplevel']).trim())!==root)throw Error('仓库路径已变更');
 return {...r,root};
}
function committed(root,commit){
 requireCommit(root,commit);
 const p=git(root,['show','-s','--format=%P',commit+'^{commit}']).trim().split(' ').filter(oid);
 if(!p.length&&git(root,['cat-file','commit',commit]).split('\n\n',1)[0].split('\n').some(x=>x.startsWith('parent ')))throw Error('浅克隆边界：父提交未载入，无法比较该提交，请先深化历史');
 const args=p.length?['diff','--no-ext-diff','--no-textconv','--no-renames',p[0],commit]:['diff-tree','--root','--no-commit-id','-r','--no-renames',commit];
 return {args,parent:p[0]||null,files:parseFiles(git(root,[...args,'--name-status','-z']))}
}
function safeWorkingPath(root,file){
 const p=path.join(root,file);
 let current=root;
 for(const part of file.split('/')){
  current=path.join(current,part);
  let stat;try{stat=fs.lstatSync(current)}catch(e){if(e.code==='ENOENT')break;throw e}
  if(stat.isSymbolicLink()||fs.realpathSync(current)!==current)throw Error('工作区文件包含链接，禁止访问');
  if(current===p&&(!stat.isFile()||stat.nlink!==1||stat.size>MAX))throw Error('工作区文件为硬链接、非普通文件或超限');
 }
 return p;
}
function requireCleanOperation(root){
 for(const marker of ['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply','sequencer','BISECT_LOG']){
  const target=git(root,['rev-parse','--path-format=absolute','--git-path',marker]).trim();
  if(fs.existsSync(target))throw Error('Git 仓库有未完成的合并、变基或其他操作，请先处理');
 }
}
function list(db){return db.prepare('SELECT name,rev FROM repos ORDER BY name').all()}
function remoteUrl(s){return typeof s==='string'&&/^https:\/\/github\.com\/[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}(?:\.git)?$/.test(s)&&!s.split('/').slice(-2).some(x=>x==='.'||x==='..')}
function requireMutation(root){
 // Local custom Git filters, includes and URL rewrites may run commands or redirect network requests.
 const s=git(root,['config','--local','--no-includes','--name-only','--get-regexp','^(filter\\.|include\\.|includeif\\.|url\\.|core\\.(sshcommand|askpass)|http\\.|credential\\.|remote\\.[^.]+\\.(uploadpack|receivepack|proxy|vcs))'],{codes:[0,1]});
 const worktree=git(root,['config','--local','--no-includes','--get','extensions.worktreeconfig'],{codes:[0,1]}).trim();
 if(s.trim()||/^(true|yes|on|1)$/i.test(worktree))throw Error('仓库存在自定义 Git 执行/重定向配置，请使用原生 Git 操作');
}
function refreshIndex(base,name,root){
 try {
  cp.execFileSync(process.execPath,[path.join(base,'studio-repo.cjs'),'index',name,root],{timeout:90000,windowsHide:true,maxBuffer:1024*1024,env:cleanEnv(),stdio:['ignore','pipe','ignore']});
  return null
 }catch{return 'Git 操作完成，但课程索引未更新；可手动 refresh'}
}
function openDb(base,write=false){
 const filename=path.join(base,'data','studio-index','local.db');
 if(!fs.existsSync(filename))return null;
 return new DatabaseSync(filename,{readOnly:!write})
}
function handle(body,{base=HOME}={}){
 const op=body?.op;
 if(typeof op!=='string')throw Error('缺少操作');
 if(op==='clone'){
  if(!validName(body.repo)||!remoteUrl(body.url)||body.confirm!==true)throw Error('克隆须确认 GitHub HTTPS 地址及本地项目名');
  const root=path.join(base,'data','studio-repos');fs.mkdirSync(root,{recursive:true});
  if(fs.realpathSync(root)!==root)throw Error('托管克隆目录路径已变化');
  const dest=path.join(root,body.repo);
  if(fs.existsSync(dest))throw Error('本地项目已存在');
  const db=openDb(base);try{if(db&&list(db).some(r=>r.name===body.repo))throw Error('项目名已注册')}finally{db?.close()}
  git(root,['clone','--no-recurse-submodules','--',body.url,dest],{timeout:90000});
  return {ok:true,warning:refreshIndex(base,body.repo,dest)}
 }
 const db=openDb(base);
 if(!db){if(op==='repos')return {repos:[]};throw Error('没有本地仓库索引')}
 try{
  if(op==='repos')return {repos:list(db)};
  const {root,rev}=getRepo(db,body.repo);
  if(op==='history')return {...history(root,{ref:body.ref,limit:body.limit}),head:head(root),branch:git(root,['branch','--show-current']).trim(),rev,changes:status(root),shallow:shallow(root)};
  if(op==='metadata')return metadata(root);
  if(op==='detail')return commitDetail(root,body.commit);
  if(op==='tree')return treeEntries(root,body.commit,body.dir??'');
  if(op==='preview')return preview(root,body.commit,body.file);
  if(op==='deepen'){
   if(body.confirm!==true||body.expected!==head(root))throw Error('仓库已变化，请刷新确认');
   if(!Number.isInteger(body.depth)||body.depth<100||body.depth>1000)throw Error('每次深化深度仅支持 100–1000');
   if(!shallow(root))throw Error('当前不是浅克隆仓库，无需深化');
   requireMutation(root);requireCleanOperation(root);
   const origin=git(root,['remote','get-url','origin']).trim();
   if(!remoteUrl(origin))throw Error('仅支持 GitHub HTTPS origin；SSH 等可用原生 Git');
   git(root,['fetch','--deepen='+String(body.depth),'--no-recurse-submodules','--no-auto-maintenance','--','origin'],{timeout:90000});
   return {ok:true,shallow:shallow(root)}
  }
  if(op==='files')return body.commit==='work'?{files:status(root)}:committed(root,body.commit);
  if(op==='diff'){
   const work=body.commit==='work',data=work?{files:status(root),args:['diff','--no-ext-diff','--no-textconv','--no-renames','HEAD']}:committed(root,body.commit);
   const row=data.files.find(x=>x.file===body.file);
   if(!row||denyPath(body.file))throw Error('文件不在当前差异列表');
   if(work)safeWorkingPath(root,row.file);
   if(work&&row.status==='??'){
    const p=path.join(root,row.file),stat=fs.lstatSync(p);
    if(!stat.isFile()||stat.size>MAX||fs.realpathSync(p)!==p)throw Error('未跟踪文件为链接或超出展示上限');
    const bytes=fs.readFileSync(p);if(bytes.includes(0))return {diff:'二进制文件'};
    let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{return {diff:'非 UTF-8 文件'}}
    return {diff:safeOutput(raw.split(/\r?\n/).map(l=>'+'+l).join('\n'))}
   }
   return {diff:safeOutput(git(root,[...data.args,'-p','--',body.file]))}
  }
  if(op==='update'){
   if(body.confirm!==true||body.expected!==head(root))throw Error('仓库已变化，请刷新确认');
   requireMutation(root);requireCleanOperation(root);
   if(git(root,['status','--porcelain=v1','-z','--untracked-files=all']).length)throw Error('工作区不干净，暂不更新');
   const url=git(root,['remote','get-url','origin']).trim();
   if(!remoteUrl(url))throw Error('仅支持 GitHub HTTPS origin；SSH 等可用原生 Git');
   git(root,['pull','--ff-only','--no-rebase','--no-recurse-submodules','origin'],{timeout:90000});
   return {ok:true,warning:refreshIndex(base,body.repo,root)}
  }
  if(op==='commit'){
   if(body.confirm!==true||body.expected!==head(root))throw Error('仓库已变化，请刷新确认');
   requireMutation(root);requireCleanOperation(root);
   const selected=body.files,changes=status(root),message=body.message;
   if(!Array.isArray(selected)||!selected.length||selected.length>100||new Set(selected).size!==selected.length||selected.some(f=>denyPath(f)||!changes.some(x=>x.file===f))||typeof message!=='string'||!message.trim()||message.length>500||message.includes('\0'))throw Error('请选择当前变更文件，并输入提交说明');
   for(const file of selected)safeWorkingPath(root,file);
   // Use only pre-staged changes if any are already staged. Otherwise stage selected and commit only those.
   // Refuse preexisting staged data to preserve the user's index.
   if(git(root,['diff','--cached','--name-only','-z']).length)throw Error('已有暂存内容，为避免覆盖，请先通过原生 Git 完成或取消暂存');
   const author=git(root,['config','--local','--get','user.name'],{codes:[0,1]}).trim();
   const email=git(root,['config','--local','--get','user.email'],{codes:[0,1]}).trim();
   if(!author||!email)throw Error('请先在本地仓库设置 Git user.name / user.email（本工具不会读取全局配置）');
   try{
    git(root,['add','--',...selected],{env:{GIT_OPTIONAL_LOCKS:'1'}});
    if(head(root)!==body.expected)throw Error('HEAD changed');
    requireCleanOperation(root);
    git(root,['commit','--only','--no-verify','--no-gpg-sign','-m',message,'--',...selected],{env:{GIT_OPTIONAL_LOCKS:'1'}});
   }catch(e){
    // If concurrent external git changed the index, do not restore over it; staged work is preserved.
    throw Error('本地提交未确认完成；请刷新并检查暂存区，不自动重试或回滚')
   }
   return {ok:true,warning:refreshIndex(base,body.repo,root)}
  }
  throw Error('未知 Git 操作');
 }finally{db.close()}
}
module.exports={handle,lanes,parseFiles,parseStatus,history,denyPath,remoteUrl};
