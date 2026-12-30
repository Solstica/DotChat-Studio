'use strict';
// Narrow adaptation of the unchanged Fork-style V7 Git view. Ordinary project
// repos keep their existing behavior; a chat worktree is explicitly read-only.
function once(s,a,b){const i=s.indexOf(a);if(i<0||s.indexOf(a,i+a.length)!==-1)throw Error('Git view anchor mismatch: '+a.slice(0,55));return s.slice(0,i)+b+s.slice(i+a.length)}
function workspaceRead(root,branch,sid,project,body){
 if(!/^[a-f0-9]{32}$/.test(sid)||branch!=='chat/'+sid||!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(project)||git(root,['branch','--show-current']).trim()!==branch)throw Error('当前会话工作区分支不匹配');
 const tip=requireCommit(root,head(root)),prefix='sessions/'+sid;
 const fixed=['README.md','AGENTS.md','MEMORY.md','workspace.json','profile/preferences.md','profile/writing-style.md','profile/environment.md','index/projects.json','index/knowledge.json','templates/chat.md','templates/research.md','templates/study.md','templates/development.md','templates/brainstorming.md','projects/'+project+'/PROJECT.md',...['SESSION.json','CURRENT.md','CONTEXT.md','TASKS.md','tasks.json','memory/confirmed.json','memory/history.json','resources/manifest.json','progress/current.json','conversations/index.json'].map(x=>prefix+'/'+x)];
 const allow=p=>typeof p==='string'&&(fixed.some(x=>x===p||x.startsWith(p+'/'))||p===prefix+'/conversations/chunks'||p.startsWith(prefix+'/conversations/chunks/')&&/^\d{6}\.json$/.test(p.slice((prefix+'/conversations/chunks/').length)));
 function scoped(commit){
  const x=requireCommit(root,commit);
  if(git(root,['merge-base',x,tip]).trim()!==x)throw Error('该提交不属于当前会话历史');
  return x
 }
 const normalizeRefs=refs=>String(refs||'').split(/,\s*/).filter(x=>x===branch||x==='HEAD -> '+branch||x==='main'||x==='origin/'+branch).join(', ');
 const op=body?.op;
 if(op==='history'){
  const h=history(root,{ref:body.ref===undefined?tip:scoped(body.ref),limit:body.limit});
  h.rows=h.rows.map(r=>({...r,refs:normalizeRefs(r.refs)}));
  return {...h,head:tip,rev:tip,branch,changes:status(root,allow),shallow:shallow(root)}
 }
 if(op==='metadata')return {branch,head:tip,shallow:shallow(root),branches:[{name:branch,ref:'refs/heads/'+branch,sha:tip,kind:'local',current:true}],remotes:[],tags:[],stashes:[],submodules:[],limited:false};
 if(op==='detail'){const d=commitDetail(root,scoped(body.commit));return {...d,refs:normalizeRefs(d.refs)}}
 if(op==='tree')return treeEntries(root,scoped(body.commit),body.dir??'',allow);
 if(op==='preview')return preview(root,scoped(body.commit),body.file,allow);
 if(op==='files')return body.commit==='work'?{files:status(root,allow)}:committed(root,scoped(body.commit),allow);
 if(op==='diff'){
  const work=body.commit==='work',data=work?{files:status(root,allow),args:['diff','--no-ext-diff','--no-textconv','--no-renames','HEAD']}:committed(root,scoped(body.commit),allow);
  const row=data.files.find(x=>x.file===body.file);if(!row||!allow(row.file))throw Error('文件不在当前会话差异列表');
  if(work)safeWorkingPath(root,row.file);
  if(work&&row.status==='??'){
   const p=path.join(root,row.file),stat=fs.lstatSync(p);if(!stat.isFile()||stat.size>MAX||fs.realpathSync(p)!==p)throw Error('未跟踪文件为链接或超出展示上限');
   const bytes=fs.readFileSync(p);if(bytes.includes(0))return {diff:'二进制文件'};
   let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{return {diff:'非 UTF-8 文件'}}
   return {diff:safeOutput(raw.split(/\r?\n/).map(l=>'+'+l).join('\n'))}
  }
  return {diff:safeOutput(git(root,[...data.args,'-p','--',row.file]))}
 }
 throw Error('当前会话工作区只读；检查点和同步由后台管理')
}
function backend(s){
 const p=(a,b)=>s=once(s,a,b);
 p('function parseStatus(s){','function parseStatus(s,allow=f=>!denyPath(f)){');p('if(!denyPath(file))result.push','if(allow(file))result.push');
 p('function parseFiles(s){','function parseFiles(s,allow=f=>!denyPath(f)){');p('if(!denyPath(a[i+1]))out.push','if(allow(a[i+1]))out.push');
 p("function treeEntries(root,id,dir=''){","function treeEntries(root,id,dir='',allow=f=>!denyPath(f)){");
 p("if(dir!==''&&denyPath(dir))","if(dir!==''&&!allow(dir))");
 p("for(const part of dir.split('/')){\n   const row=readTree(root,tree).find","let prefix='';for(const part of dir.split('/')){\n   const row=readTree(root,tree,prefix,allow).find");
 p("if(!row)throw Error('快照目录不存在');tree=row.sha","if(!row)throw Error('快照目录不存在');tree=row.sha;prefix=prefix?prefix+'/'+part:part");
 p('const entries=readTree(root,tree,dir);','const entries=readTree(root,tree,dir,allow);');
 p("function readTree(root,tree,dir=''){","function readTree(root,tree,dir='',allow=f=>!denyPath(f)){");
 p("name.includes('/')||denyPath(file)","name.includes('/')||!allow(file)");
 p('function preview(root,id,file){','function preview(root,id,file,allow=f=>!denyPath(f)){');
 p("if(denyPath(file))throw Error('无效或敏感快照路径');","if(!allow(file))throw Error('无效或敏感快照路径');");
 p("row=readTree(root,tree).find(x=>x.name===pieces[i]","row=readTree(root,tree,pieces.slice(0,i).join('/'),allow).find(x=>x.name===pieces[i]");
 p("function status(root){return parseStatus(git(root,['status','--porcelain=v1','-z','--no-renames','--untracked-files=all']))}","function status(root,allow=f=>!denyPath(f)){return parseStatus(git(root,['status','--porcelain=v1','-z','--no-renames','--untracked-files=all']),allow)}");
 p('function committed(root,commit){','function committed(root,commit,allow=f=>!denyPath(f)){');
 p("files:parseFiles(git(root,[...args,'--name-status','-z']))","files:parseFiles(git(root,[...args,'--name-status','-z']),allow)");
 p("module.exports={handle,lanes,parseFiles,parseStatus,history,denyPath,remoteUrl};",workspaceRead.toString()+"\nmodule.exports={handle,lanes,parseFiles,parseStatus,history,denyPath,remoteUrl,workspaceRead};\nif(require.main===module&&process.argv[2]==='workspace-view'){\n try{const x=JSON.parse(fs.readFileSync(0,'utf8'));process.stdout.write(JSON.stringify({ok:true,result:workspaceRead(x.root,x.branch,x.sid,x.project,x.body)}))}\n catch(e){process.stdout.write(JSON.stringify({ok:false,error:String(e.message||'工作区 Git 查询失败').slice(0,200)}))}\n}");
 return s
}
function frontend(s){
 const p=(a,b)=>s=once(s,a,b);
 p('function mount(host){','let selectChat=null;\nfunction mount(host){');
 p("let serial=0,pick=0,subpick=0,latest=null,meta=null,selected='work',busy=false,refFilter='',treeDir='',navSelected='all',historyLimit=160;","let serial=0,pick=0,subpick=0,latest=null,meta=null,selected='work',busy=false,refFilter='',treeDir='',navSelected='all',historyLimit=160,repoGeneration=0,hostId=window.DotV10CurrentSession||null;\n const WS='@workspace',isWorkspace=()=>repo.value===WS;");
 p("update.disabled=x||!latest;deepen.disabled=x||!latest?.shallow;clone.disabled=x;go.disabled=x;submit.disabled=x;","update.disabled=x||!latest||isWorkspace();deepen.disabled=x||!latest?.shallow||isWorkspace();clone.disabled=x;go.disabled=x;submit.disabled=x||isWorkspace();");
 p("const r=await fetch('/api/v7/git',{method:'POST',headers:{'content-type':'application/json','X-Dot-Studio':'v7'},body:JSON.stringify(body)});","const workspace=body.repo===WS;const r=await fetch(workspace?'/api/v9/workspace':'/api/v7/git',{method:'POST',headers:{'content-type':'application/json','X-Dot-Studio':workspace?'v9':'v7'},body:JSON.stringify(workspace?{op:'git-view',hostId,gitOp:{...body,repo:undefined}}:body)});");
 p("navItem('▰  所有提交','all'","navItem(isWorkspace()?'▰  当前会话提交':'▰  所有提交','all'");
 p("setBusy(true);show('正在加载本地仓库…');","const epoch=++repoGeneration;setBusy(true);show('正在加载本地仓库…');");
 p("const {repos}=await api({op:'repos'});const previous=repo.value;repo.replaceChildren();","const {repos}=await api({op:'repos'});if(epoch!==repoGeneration)return;const previous=repo.value;repo.replaceChildren();if(hostId){const current=make('option','当前会话工作区');current.value=WS;repo.append(current)}");
 p("if(preferred&&repos.some(r=>r.name===preferred))","if(preferred&&(preferred===WS&&hostId||repos.some(r=>r.name===preferred)))");
 p("if(!repos.length){latest=meta=null;","if(!repos.length&&!hostId){latest=meta=null;");
 p("}catch(e){show(e.message)}finally{setBusy(false)}\n }\n async function refresh","}catch(e){if(epoch===repoGeneration)show(e.message)}finally{if(epoch===repoGeneration)setBusy(false)}\n }\n async function refresh");
 p("show('读取本地 Git 历史…');log.replaceChildren()","show('读取本地 Git 历史…');banner.textContent='读取 Git 历史…';log.replaceChildren()");
 p("if(token===serial){latest=meta=null;show(e.message)}","if(token===serial){latest=meta=null;banner.textContent=isWorkspace()?'当前会话工作区不可用':'Git 仓库不可用';show(e.message)}");
 p("commitBox.hidden=commit!=='work';","commitBox.hidden=commit!=='work'||isWorkspace();");
 p("if(commit==='work'){const cb=make('input');","if(commit==='work'&&!isWorkspace()){const cb=make('input');");
 p("async function mutate(args){if(busy)return;","async function mutate(args){if(busy||args.repo===WS)return;");
 p("repo.onchange=()=>{selected='work';navSelected='all';refFilter='';historyLimit=160;search.value='';refresh()};tabVisibility();loadRepos();","repo.onchange=()=>{selected='work';navSelected='all';refFilter='';historyLimit=160;search.value='';refresh()};\n selectChat=id=>{if(id===hostId)return;hostId=id||null;++serial;++pick;++subpick;++repoGeneration;latest=meta=null;selected='work';navSelected='all';refFilter='';historyLimit=160;search.value='';log.replaceChildren();navigation.replaceChildren();banner.textContent='切换会话工作区…';commitInfo.textContent='';changed.replaceChildren();diff.textContent='';treeList.replaceChildren();treePreview.textContent='';loadRepos(hostId?WS:undefined)};tabVisibility();loadRepos(hostId?WS:undefined);");
 p("window.DotV7Git={mount};","window.DotV7Git={mount,setSession(id){window.DotV10CurrentSession=id||null;selectChat?.(id||null)}};");
 return s
}
module.exports={backend,frontend};
