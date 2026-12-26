(function(){
'use strict';
const palette=['#168c73','#487fe0','#be8b25','#a45bb8','#d85d70','#6870c5','#2b9b9e','#82973e'];
const make=(tag,txt='',cls='')=>{const e=document.createElement(tag);e.textContent=txt;if(cls)e.className=cls;return e};
const btn=(text,action,cls='')=>{const x=make('button',text,cls);x.type='button';x.onclick=action;return x};
const date=v=>Number.isNaN(Date.parse(v))?'':new Date(v).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const fullDate=v=>Number.isNaN(Date.parse(v))?'未知':new Date(v).toLocaleString('zh-CN',{hour12:false});
const short=s=>typeof s==='string'?s.slice(0,8):'';
function graph(row,width){
 const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('width',String(Math.max(1,width)*12+8));s.setAttribute('height','27');s.setAttribute('viewBox','0 0 '+(Math.max(1,width)*12+8)+' 27');s.setAttribute('aria-hidden','true');
 const x=i=>8+i*12;
 function line(d,c){const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',d);p.setAttribute('stroke',palette[c%palette.length]);p.setAttribute('stroke-width','1.85');p.setAttribute('fill','none');s.append(p)}
 row.active.slice(0,row.incoming??row.active.length).forEach((c,i)=>line('M '+x(i)+' 0 V 13.5',c));
 row.edges.forEach(({from,to,color})=>line('M '+x(from)+' 13.5 Q '+x(from)+' 20 '+x(to)+' 27',color));
 const dot=document.createElementNS(s.namespaceURI,'circle');dot.setAttribute('cx',x(row.lane));dot.setAttribute('cy','13.5');dot.setAttribute('r','3.8');dot.setAttribute('fill',palette[row.color%palette.length]);dot.setAttribute('stroke','var(--vg-bg)');dot.setAttribute('stroke-width','.8');s.append(dot);return s
}
function mount(host){
 if(!host||host.dataset.v7GitMounted)return;host.dataset.v7GitMounted='1';
 const root=make('div');root.id='v7git';host.append(root);
 const toolbar=make('div','','vg-toolbar'),repo=make('select'),reload=btn('↻ 刷新',()=>loadRepos(repo.value||undefined)),update=btn('↓ 更新',()=>{if(latest&&confirm('对 origin 执行仅快进更新（要求工作区干净）？'))mutate({op:'update',repo:repo.value,expected:latest.head})}),deepen=btn('历史加深',()=>{if(latest?.shallow&&confirm('从远端获取最多 500 层更多提交历史？不会推送或修改工作区文件。'))mutate({op:'deepen',repo:repo.value,expected:latest.head,depth:500})}),clone=btn('＋ 克隆',()=>cloneBox.hidden=!cloneBox.hidden);
 repo.setAttribute('aria-label','Git 仓库');toolbar.append(repo,reload,update,deepen,clone);deepen.hidden=true;
 const moreHistory=btn('显示更多',()=>{historyLimit=500;refresh()},'vg-more-history');moreHistory.hidden=true;
 const banner=make('div','','vg-banner'),notice=make('div','','vg-notice');notice.setAttribute('role','status');
 const cloneBox=make('div','','vg-clone'),url=make('input'),name=make('input'),go=btn('创建本地仓库',()=>{if(!busy&&confirm('克隆到客户端管理的本地仓库目录？不会上传或推送任何文件。'))mutate({op:'clone',url:url.value.trim(),repo:name.value.trim()})}),hide=btn('取消',()=>cloneBox.hidden=true);
 url.placeholder='https://github.com/owner/repo.git';url.setAttribute('aria-label','GitHub HTTPS 仓库 URL');name.placeholder='项目名称';name.setAttribute('aria-label','本地项目名');cloneBox.hidden=true;cloneBox.append(url,name,go,hide);
 const split=make('div','','vg-main'),sidebar=make('aside','','vg-side'),right=make('div','','vg-right'),sideTitle=make('div','仓库','vg-side-title');
 const search=make('input');search.type='search';search.placeholder='搜索提交…';search.setAttribute('aria-label','提交搜索');const searchResult=make('small','','vg-search-result');
 const navigation=make('div','','vg-nav');sidebar.append(sideTitle,search,searchResult,navigation);
 const table=make('div','','vg-table'),tableHead=make('div','','vg-thead'),log=make('div','','vg-log');
 ['分支图','提交说明 / 引用','作者','哈希','日期'].forEach(x=>tableHead.append(make('span',x)));table.append(tableHead,log);
 const divider=make('div','','vg-divider');divider.tabIndex=0;divider.setAttribute('role','separator');divider.setAttribute('aria-label','调整提交详情高度');divider.setAttribute('aria-orientation','horizontal');
 const details=make('div','','vg-details'),detailTabs=make('nav','','vg-detail-tabs'),commitInfo=make('section','','vg-commit-info'),changesPane=make('section','','vg-changes'),treePane=make('section','','vg-tree-pane');
 const detailPanels=[commitInfo,changesPane,treePane];let detailTab=1;
 const detailButtons=['Commit','Changes','File Tree'].map((t,i)=>{const b=btn(t,()=>selectDetail(i));b.setAttribute('role','tab');detailTabs.append(b);return b});detailTabs.setAttribute('role','tablist');
 const changed=make('div','','vg-files'),diff=make('pre','请选择一个文件查看差异','vg-diff'),changesBody=make('div','','vg-splitpane'),commitBox=make('div','','vg-commit');
 const message=make('textarea');message.placeholder='提交说明（仅本地提交）';message.rows=2;message.setAttribute('aria-label','提交说明');
 const submit=btn('提交选中文件',()=>{const files=[...changed.querySelectorAll('input:checked')].map(c=>c.value);if(!files.length||!message.value.trim()){show('请选择文件并填写提交说明');return}if(latest&&!busy&&confirm('在本地创建提交，包含 '+files.length+' 个选中文件？不会推送。'))mutate({op:'commit',repo:repo.value,expected:latest.head,files,message:message.value.trim()})},'vg-primary');
 commitBox.append(message,submit);changesBody.append(changed,diff);changesPane.append(changesBody,commitBox);
 const treeBar=make('div','','vg-treebar'),treeList=make('div','','vg-files vg-tree-list'),treePreview=make('pre','','vg-diff vg-tree-preview'),treeBody=make('div','','vg-splitpane');treeBody.append(treeList,treePreview);treePane.append(treeBar,treeBody);
 details.append(detailTabs,...detailPanels);right.append(table,divider,details);split.append(sidebar,right);root.append(toolbar,banner,notice,cloneBox,split);
 let serial=0,pick=0,subpick=0,latest=null,meta=null,selected='work',busy=false,refFilter='',treeDir='',navSelected='all',historyLimit=160;
 function show(msg){notice.textContent=msg||''}
 function setBusy(x){busy=x;repo.disabled=x;reload.disabled=x;update.disabled=x||!latest;deepen.disabled=x||!latest?.shallow;clone.disabled=x;go.disabled=x;submit.disabled=x;moreHistory.disabled=x}
 async function api(body){
  const r=await fetch('/api/v7/git',{method:'POST',headers:{'content-type':'application/json','X-Dot-Studio':'v7'},body:JSON.stringify(body)});
  let j;try{j=await r.json()}catch{throw Error('Git 服务返回格式无效')};if(!r.ok||j.error)throw Error(j.error||'Git 操作失败');return j
 }
 function tabVisibility(){detailPanels.forEach((p,i)=>{p.hidden=i!==detailTab;detailButtons[i].setAttribute('aria-selected',String(i===detailTab))})}
 function selectDetail(i){detailTab=i;tabVisibility();return loadDetail()}
 function group(title,rows){const d=make('details','','vg-group');d.open=true;const s=make('summary',title+'  '+rows.length);d.append(s,...rows);navigation.append(d)}
 function navItem(label,key,fn,info=''){const b=btn(label,fn,'vg-nav-item');b.dataset.nav=key;if(info)b.title=info;b.setAttribute('aria-current',String(navSelected===key));return b}
 function selectNav(key){navSelected=key;for(const x of navigation.querySelectorAll('[data-nav]'))x.setAttribute('aria-current',String(x.dataset.nav===key))}
 function buildNav(){
  navigation.replaceChildren();
  navigation.append(navItem('◉  本地更改  '+(latest?.changes?.length||0),'work',()=>{selectNav('work');choose('work')}));
  navigation.append(navItem('▰  所有提交','all',()=>{selectNav('all');refFilter='';historyLimit=160;refresh()}));
  if(!meta)return;
  const branches=Array.isArray(meta.branches)?meta.branches:[];
  group('本地分支',branches.filter(b=>b.kind!=='remote').map(b=>navItem((b.current?'●  ':'⑂  ')+b.name,'ref:'+b.name,()=>chooseRef(b),[short(b.sha),b.upstream].filter(Boolean).join(' · '))));
  const remotes=Array.isArray(meta.remotes)?meta.remotes:[];
  group('远程仓库',remotes.map(r=>{const d=make('details','','vg-group vg-subgroup');d.open=true;d.append(make('summary','◌  '+r.name));const list=branches.filter(b=>b.kind==='remote'&&(b.name.startsWith(r.name+'/')||b.name.startsWith('refs/remotes/'+r.name+'/')));if(list.length)for(const b of list)d.append(navItem('⑂  '+b.name,'ref:'+b.name,()=>chooseRef(b),short(b.sha)));else d.append(make('small','未发现本地远程跟踪分支','vg-empty'));if(r.url)d.title=r.url;return d}));
  group('标签',(Array.isArray(meta.tags)?meta.tags:[]).map(t=>navItem('◇  '+t.name,'tag:'+t.name,()=>chooseRef(t,'tag:'+t.name),[short(t.sha),t.subject].filter(Boolean).join(' · '))));
  group('暂存',(Array.isArray(meta.stashes)?meta.stashes:[]).map(s=>navItem('▣  '+(s.ref||short(s.id)), 'stash:'+s.id,()=>{chooseRef({sha:s.id},'stash:'+s.id)},s.subject)));
  group('子模块',(Array.isArray(meta.submodules)?meta.submodules:[]).map(s=>navItem('▤  '+s.file,'sub:'+s.file,()=>{selectNav('sub:'+s.file);show('子模块 '+s.file+' · 固定版本 '+short(s.sha)+'（仅展示引用，不进入子仓库或自动更新）')},s.sha)));
  if(meta.limited)navigation.append(make('small','部分引用已达读取上限','vg-empty'));
 }
 async function chooseRef(x,key='ref:'+x.name){if(busy)return;if(!x.sha){show('该标签未指向提交，不能查看提交历史。');return}selectNav(key);refFilter=x.sha;historyLimit=160;selected=x.sha;await refresh();if(selected===x.sha)log.querySelector('[data-commit="'+x.sha+'"]')?.scrollIntoView({block:'nearest'})}
 function makeRow(id,subject,row,width){
  const b=btn('',()=>{if(id==='work')selectNav('work');else if(!refFilter)selectNav('all');choose(id)},'vg-row');
  b.dataset.commit=id;
  const g=make('span','','vg-graphcell');if(row)g.append(graph(row,width));else g.append(make('span','●','vg-working-dot'));
  const desc=make('span','','vg-subject-cell');desc.append(make('span',subject,'vg-subject'));
  for(const ref of String(row?.refs||'').split(/,\s*/).filter(Boolean).slice(0,8)){
    const chip=make('span',ref,'vg-ref');chip.dataset.kind=ref.includes('HEAD')?'head':ref.includes('tag:')?'tag':ref.includes('/')?'remote':'branch';chip.title=ref;desc.prepend(chip)
  }
  if((row?.refs||'').length)b.title=(row.refs+' · '+subject);
  b.append(g,desc,make('span',row?.author||'','vg-author'),make('span',id==='work'?'':short(id),'vg-hash'),make('span',row?date(row.date):'','vg-date'));
  b.setAttribute('aria-pressed',String(selected===id));return b
 }
 function renderHistory(){
  log.replaceChildren();if(!latest)return;const rows=latest.rows||[],width=Math.max(1,...rows.map(x=>x.width||1));root.style.setProperty('--vg-graph',Math.max(58,width*12+16)+'px');
  log.append(makeRow('work','本地更改 · '+(latest.changes?.length||0)+' 个变更',null,width));
  for(const r of rows)log.append(makeRow(r.id,r.subject||'(无标题)',r,width));
  applySearch()
 }
 function searchMatches(){
  const q=search.value.trim().toLowerCase();return q?(latest?.rows||[]).filter(r=>[r.id,r.subject,r.author,r.refs,r.date].some(x=>String(x||'').toLowerCase().includes(q))):[];
 }
 function applySearch(){
  const q=search.value.trim(),hits=searchMatches(),ids=new Set(hits.map(x=>x.id));
  for(const el of log.querySelectorAll('[data-commit]'))el.classList.toggle('vg-match',ids.has(el.dataset.commit));
  searchResult.textContent=q?(hits.length+' 个匹配 · Enter 跳转'):'';
 }
 search.oninput=applySearch;search.onkeydown=e=>{if(e.key!=='Enter')return;e.preventDefault();const matches=searchMatches();if(!matches.length)return;const idx=matches.findIndex(r=>r.id===selected),id=matches[(idx+1)%matches.length].id;if(!refFilter)selectNav('all');choose(id);log.querySelector('[data-commit="'+id+'"]')?.scrollIntoView({block:'nearest'})};
 async function loadRepos(preferred){
  setBusy(true);show('正在加载本地仓库…');
  try{
   const {repos}=await api({op:'repos'});const previous=repo.value;repo.replaceChildren();
   for(const r of repos||[]){const o=make('option',r.name);o.value=r.name;repo.append(o)}
   if(preferred&&repos.some(r=>r.name===preferred)){if(previous!==preferred){refFilter='';historyLimit=160;selected='work';navSelected='all'}repo.value=preferred;}
   if(!repos.length){latest=meta=null;deepen.hidden=true;moreHistory.hidden=true;banner.textContent='尚未登记或克隆仓库';log.replaceChildren();navigation.replaceChildren();commitInfo.textContent='请选择仓库';changed.replaceChildren();diff.textContent='请选择或克隆仓库';treeList.replaceChildren();treePreview.textContent='';show('通过克隆添加 GitHub HTTPS 项目，或在原版登记本地仓库。')}
   else await refresh();
  }catch(e){show(e.message)}finally{setBusy(false)}
 }
 async function refresh(){
  const token=++serial,key=repo.value;if(!key)return;pick++;subpick++;
  setBusy(true);latest=null;meta=null;show('读取本地 Git 历史…');log.replaceChildren();navigation.replaceChildren();commitInfo.textContent='读取中…';changed.replaceChildren();diff.textContent='';treeList.replaceChildren();treePreview.textContent='';
  try{
   const h=await api({op:'history',repo:key,limit:historyLimit,...(refFilter?{ref:refFilter}:{})});if(token!==serial)return;latest=h;
   banner.replaceChildren(make('strong',h.branch||'分离 HEAD'),make('span',short(h.head)+' · '+(h.changes?.length||0)+' 个变更 · 最近 '+(h.rows?.length||0)+' 条'),...(h.shallow?[make('span','浅克隆','vg-shallow')]:[]),...(h.rev!==h.head?[make('span','索引待刷新','vg-shallow')]:[]),...(refFilter?[make('span','当前引用 '+short(refFilter),'vg-shallow')]:[]),...(h.limited&&historyLimit>=500?[make('span','显示前 500 条','vg-shallow')]:[]),moreHistory);moreHistory.hidden=!h.limited||historyLimit>=500;
   deepen.hidden=!h.shallow;renderHistory();
   try{meta=await api({op:'metadata',repo:key});if(token!==serial)return}catch(e){meta=null;show('引用信息不可用：'+e.message)}
   buildNav();if(meta)show(h.shallow?'浅克隆：只显示本地已有历史，点击「历史加深」可显式获取更多。':'本地历史 · 搜索仅高亮匹配，不改写 Git 图');
   choose(selected==='work'||h.rows.some(r=>r.id===selected)?selected:(refFilter&&h.rows[0]?.id||'work'));
  }catch(e){if(token===serial){latest=meta=null;show(e.message)}}finally{if(token===serial)setBusy(false)}
 }
 function selectCurrent(id){for(const b of log.querySelectorAll('[data-commit]'))b.setAttribute('aria-pressed',String(b.dataset.commit===id))}
 async function choose(commit){
  if(!latest)return;selected=commit;selectCurrent(commit);treeDir='';detailTab=commit==='work'?1:0;tabVisibility();loadDetail();
 }
 function truncText(raw){const s=String(raw||'');return s.length>180000?s.slice(0,180000)+'\n… 预览已截断':s}
 function renderLines(target,text,isDiff){
  target.replaceChildren();const s=truncText(text),rows=s.split('\n',2201),f=document.createDocumentFragment();
  for(const [i,l] of rows.slice(0,2200).entries()){const el=make('span',isDiff?(l||' '):(String(i+1).padStart(4)+'  '+l));if(isDiff)el.dataset.line=l.startsWith('+')?'add':l.startsWith('-')?'del':l.startsWith('@@')?'hunk':'';f.append(el)}
  if(rows.length>2200)f.append(make('span','… 预览已截断，请在本地 Git 查看完整内容。'));target.append(f)
 }
 function metaRow(dl,key,value){dl.append(make('dt',key),make('dd',value||'—'))}
 async function loadDetail(){
  if(!latest)return;const token=serial,request=++pick,repoName=repo.value,commit=selected,revision=commit==='work'?latest.head:commit,tab=detailTab;subpick++;
  const valid=()=>token===serial&&request===pick&&repo.value===repoName&&selected===commit&&tab===detailTab;
  if(tab===0){
   commitInfo.textContent='正在读取提交详情…';
   if(commit==='work'){commitInfo.replaceChildren(make('h3','本地工作区'),make('p','这里没有提交对象。请选择 Changes 查看未提交变更，或 File Tree 查看当前 HEAD 快照。'));return}
   try{
    const d=await api({op:'detail',repo:repoName,commit});if(!valid())return;
    const dl=make('dl','','vg-meta-grid');metaRow(dl,'提交',d.id);metaRow(dl,'父提交',(d.parents||[]).join(' / '));metaRow(dl,'作者',d.author);metaRow(dl,'作者时间',fullDate(d.date));metaRow(dl,'提交者',d.committer);metaRow(dl,'提交时间',fullDate(d.committerDate));metaRow(dl,'引用',Array.isArray(d.refs)?d.refs.join(', '):d.refs);if(d.shallowBoundary)metaRow(dl,'历史状态','浅克隆边界 · 父提交可能未下载');
    commitInfo.replaceChildren(make('h3',d.subject||'(无标题)'),dl,make('pre',(d.body||'无附加说明')+(d.bodyLimited?'\n… 提交说明已截断':''),'vg-message'));
    const fileGroup=make('details','','vg-commit-files'),fileSummary=make('summary','变更文件 · 展开查看'),fileBody=make('div','','vg-commit-file-list');fileGroup.append(fileSummary,fileBody);commitInfo.append(fileGroup);
    let fetched=false;fileGroup.addEventListener('toggle',async()=>{
     if(!fileGroup.open||fetched||!valid())return;fetched=true;fileBody.textContent='读取变更…';
     try{const {files}=await api({op:'files',repo:repoName,commit});if(!valid())return;fileBody.replaceChildren();fileSummary.textContent='变更文件 · '+(files?.length||0)+' 项';
      for(const f of files||[]){const b=btn(f.status+'  '+f.file,async()=>{await selectDetail(1);if(selected!==commit||repo.value!==repoName||detailTab!==1)return;[...changed.querySelectorAll('[data-file]')].find(x=>x.dataset.file===f.file)?.click()},'vg-commit-file');b.title=f.file;fileBody.append(b)}
      if(!files?.length)fileBody.textContent='无可显示文件';
     }catch(e){if(valid()){fileBody.textContent=e.message;fetched=false}}
    });
   }catch(e){if(valid())commitInfo.textContent=e.message}
  }else if(tab===1){
   changed.textContent='读取变更…';diff.textContent='请选择一个文件查看差异';commitBox.hidden=commit!=='work';
   try{
    const {files}=await api({op:'files',repo:repoName,commit});if(!valid())return;changed.replaceChildren();
    for(const row of files||[]){
     const line=make('div','','vg-file'),status=make('span',row.status.trim(),'vg-status');status.dataset.kind=row.status.includes('D')?'deleted':row.status.includes('A')||row.status.includes('?')?'added':'modified';
     if(commit==='work'){const cb=make('input');cb.type='checkbox';cb.value=row.file;cb.setAttribute('aria-label','提交 '+row.file);line.append(cb)}
     const b=btn(row.file,async()=>{const own=++subpick;for(const x of changed.querySelectorAll('.vg-file'))x.classList.remove('vg-file-active');line.classList.add('vg-file-active');diff.textContent='读取差异…';try{const {diff:s}=await api({op:'diff',repo:repoName,commit,file:row.file});if(valid()&&own===subpick)renderLines(diff,s,true)}catch(e){if(valid()&&own===subpick)diff.textContent=e.message}});
     b.title=row.file;b.dataset.file=row.file;line.append(status,b);changed.append(line)
    }
    if(!files?.length)changed.textContent='没有可展示的变更文件';
   }catch(e){if(valid())changed.textContent=e.message}
  }else{
   treeBar.replaceChildren(make('span','快照 '+short(revision)+(commit==='work'?'（HEAD，不含未提交文件）':'')));treeList.textContent='读取提交树…';treePreview.textContent='选择文件预览';
   if(treeDir)treeBar.append(btn('↑ 上一级',()=>{treeDir=treeDir.split('/').slice(0,-1).join('/');loadDetail()}),make('span',treeDir));
   try{
    const {entries,limited}=await api({op:'tree',repo:repoName,commit:revision,dir:treeDir});if(!valid())return;treeList.replaceChildren();
    for(const x of entries||[]){const prefix=x.type==='directory'?'▸  ':x.type==='submodule'?'▣  ':'·  ';
     const b=btn(prefix+x.name,async()=>{if(x.type==='directory'){treeDir=x.path;loadDetail();return}if(x.type==='submodule'){treePreview.textContent='子模块引用：'+x.path;return}const own=++subpick;treePreview.textContent='读取文件…';try{const {text,size}=await api({op:'preview',repo:repoName,commit:revision,file:x.path});if(valid()&&own===subpick){let p=treeBar.querySelector('.vg-tree-selected');if(!p){p=make('span','','vg-tree-selected');treeBar.append(p)}p.textContent=x.path+(Number.isFinite(size)?' · '+size+' B':'');renderLines(treePreview,text,false)}}catch(e){if(valid()&&own===subpick)treePreview.textContent=e.message}},'vg-tree-entry');
     b.title=x.path;treeList.append(b)
    }
    if(!entries?.length)treeList.textContent='此目录为空';
    if(limited)treeList.append(make('small','目录读取已达上限','vg-empty'));
   }catch(e){if(valid())treeList.textContent=e.message}
  }
 }
 async function mutate(args){if(busy)return;setBusy(true);show('Git 操作正在进行…');try{const result=await api({...args,confirm:true});const warning=result.warning;cloneBox.hidden=true;await loadRepos(args.repo);if(warning)show(warning)}catch(e){show(e.message+'。请先刷新确认状态，不会自动重试。')}finally{setBusy(false)}}
 function resize(px){const max=Math.max(180,right.clientHeight-100);const value=Math.max(155,Math.min(max,px));right.style.setProperty('--vg-detail',value+'px');divider.setAttribute('aria-valuenow',String(value))}
 divider.addEventListener('pointerdown',e=>{e.preventDefault();const start=e.clientY,base=details.getBoundingClientRect().height;divider.setPointerCapture(e.pointerId);const move=q=>resize(base+start-q.clientY),end=()=>{divider.removeEventListener('pointermove',move);divider.removeEventListener('pointerup',end);divider.removeEventListener('pointercancel',end)};divider.addEventListener('pointermove',move);divider.addEventListener('pointerup',end);divider.addEventListener('pointercancel',end)});
 divider.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();resize(details.getBoundingClientRect().height+(e.key==='ArrowUp'?18:-18))}});
 repo.onchange=()=>{selected='work';navSelected='all';refFilter='';historyLimit=160;search.value='';refresh()};tabVisibility();loadRepos();
}
window.DotV7Git={mount};
})();
