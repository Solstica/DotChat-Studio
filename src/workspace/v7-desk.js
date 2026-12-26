/* DotChat Studio: local workspace popover; never send files or commands to Dot. */
(function () {
  'use strict';
  if (window.DotV7Desk) return;
  const node = (tag, cls, text) => {
    const x = document.createElement(tag);
    if (cls) x.className = cls;
    if (text !== undefined) x.textContent = text;
    return x;
  };
  const paths = {
    panel:'M3 5h18v14H3zM15 5v14M18 9h1M18 12h1',
    close:'M6 6l12 12M18 6L6 18',
    file:'M6 3h8l4 4v14H6zM14 3v5h5',
    folder:'M3 6h7l2 2h9v12H3z',
    git:'M6 3v12a4 4 0 0 0 4 4h5M6 9h7a5 5 0 0 0 5-5',
    terminal:'M4 5h16v14H4zM7 9l3 3-3 3M12 15h5',
    refresh:'M20 11a8 8 0 1 0-2 6M20 5v6h-6',
    copy:'M9 9h11v12H9zM5 16H3V3h12v2',
    up:'M6 14l6-6 6 6'
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','17');svg.setAttribute('height','17');
    svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.65');
    svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('d',paths[name] || paths.file);svg.append(path);return svg;
  }
  function button(label, svg, fn, cls) {
    const x=node('button',cls || 'v7-button');x.type='button';
    if(svg)x.append(icon(svg));if(label)x.append(node('span','',label));x.addEventListener('click',fn);return x;
  }
  async function api(url,data) {
    const options={method:data===undefined?'GET':'POST',headers:{'X-Dot-Studio':'v7'},signal:AbortSignal.timeout(20000)};
    if (data!==undefined){options.headers['Content-Type']='application/json';options.body=JSON.stringify(data)}
    const res=await fetch(url,options);
    let j;try{j=await res.json()}catch{throw Error('本地服务返回了无效响应')}
    if (!res.ok || j?.ok===false) throw Error(typeof j?.error==='string'?j.error.slice(0,300):'本地服务请求失败');
    return j;
  }
  const query=(url,data)=>url+'?'+new URLSearchParams(data).toString();
  function mount() {
    if(document.getElementById('v7-desk'))return;
    const root=node('aside','v7-desk');root.id='v7-desk';root.hidden=true;root.setAttribute('aria-label','本地工作区');
    const launcher=button('工作区','panel',()=>open(root.hidden),'v7-launcher');launcher.id='v7-launcher';launcher.title='打开工作区（文件、Git、终端）';
    launcher.setAttribute('aria-controls',root.id);launcher.setAttribute('aria-expanded','false');
    const headline=node('header','v7-headline');
    const intro=node('div','v7-intro');intro.append(node('strong','','工作区'),node('small','','本机 · 不自动上传'));
    const close=button('','close',()=>open(false),'v7-icon');close.title='关闭';close.setAttribute('aria-label','关闭工作区');const size=button('展开','panel',()=>{expanded=!expanded;manual=null;size.lastElementChild.textContent=expanded?'紧凑':'展开';position()},'v7-button');
    const headtools=node('div','v71-headtools');headtools.append(size,close);headline.append(intro,headtools);
    let expanded=false,manual=null;
    const grip=node('button','v71-resize');grip.type='button';grip.title='拖动左下角调整宽高';grip.setAttribute('aria-label','调整工作区大小（方向键）');grip.textContent='◢';
    grip.addEventListener('pointerdown',e=>{
      if(e.button!==0)return;e.preventDefault();const b=root.getBoundingClientRect(),x=e.clientX,y=e.clientY,id=e.pointerId;
      grip.setPointerCapture(id);
      const move=ev=>{if(ev.pointerId===id){manual={w:b.width+x-ev.clientX,h:b.height+ev.clientY-y};position()}};
      const end=ev=>{if(ev.pointerId===id){grip.removeEventListener('pointermove',move);grip.removeEventListener('pointerup',end);grip.removeEventListener('pointercancel',end)}};
      grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',end);grip.addEventListener('pointercancel',end);
    });
    grip.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const b=root.getBoundingClientRect();manual={w:b.width+(e.key==='ArrowLeft'?40:e.key==='ArrowRight'?-40:0),h:b.height+(e.key==='ArrowDown'?40:e.key==='ArrowUp'?-40:0)};position()});
    const tabs=node('nav','v7-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','工作区视图');
    const legacy=window.DotV71Legacy;
    const body=legacy?.root||node('div','v7-body');body.className='v7-body';body.id='ds';body.hidden=false;body.removeAttribute('aria-label');
    const files=node('section','v7-section'),git=node('section','v7-section'),shell=node('section','v7-section');
    const progress=node('section','v7-section');
    const study=node('section','v7-section'),conversation=node('section','v7-section'),compare=node('section','v7-section');
    const panels=[files,git,shell,progress,study,conversation,compare];
    const names=['文件','Git','终端','进度','复习','对话','差异'];
    let active=0,gitMounted=false,progressMounted=false,shellMounted=false,nativeShell=null,loadingRepos=false;
    root.dataset.tab='0';
    const tabButtons=names.map((label,i)=>{
      const t=button(label,['folder','git','terminal','panel','file','panel','copy'][i],()=>select(i),'v7-tab');t.id='v7-tab-'+i;
      const p=panels[i];p.id=i===3?'v7-progress':'v7-pane-'+i;p.setAttribute('role','tabpanel');p.setAttribute('aria-labelledby',t.id);
      t.setAttribute('role','tab');t.setAttribute('aria-controls',p.id);
      t.addEventListener('keydown',e=>{
        if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();select((i+(e.key==='ArrowRight'?1:names.length-1))%names.length);tabButtons[active].focus();}
      });
      tabs.append(t);body.append(p);return t;
    });
    root.append(headline,tabs,body,grip);
    const controls=document.getElementById('topbarControls');
    if(controls?.parentElement){
      const host=node('div','v7-headtools');
      controls.before(host);host.append(controls,launcher);
      launcher.classList.add('v7-inbar');
    }else document.body.append(launcher);
    document.body.append(root);
    function position(){
      if(root.hidden)return;
      const r=launcher.getBoundingClientRect(),right=12,top=r.bottom+8;
      const maxW=Math.max(200,window.innerWidth-right-12),maxH=Math.max(150,window.innerHeight-top-12);
      const defaultW=active===1?1080:active===2?760:690;
      const w=Math.min(maxW,Math.max(Math.min(350,maxW),manual?.w??(expanded?maxW:defaultW)));
      const h=Math.min(maxH,Math.max(Math.min(250,maxH),manual?.h??(expanded?maxH:active===1?765:active===2?755:680)));
      root.style.right=right+'px';root.style.top=top+'px';root.style.width=w+'px';root.style.height=h+'px';root.style.maxHeight=maxH+'px';
    }
    window.addEventListener('resize',position);
    if(typeof ResizeObserver==='function'){new ResizeObserver(position).observe(launcher.parentElement)}
    let repository='',folder='',consoleFolder='',listId=0,previewId=0,consoleId=0,loaded=false,pending=false;
    const repoSelect=node('select','v7-select');repoSelect.setAttribute('aria-label','本地仓库');
    const shellRepo=node('select','v7-select');shellRepo.setAttribute('aria-label','终端仓库');
    const breadcrumb=node('div','v7-breadcrumb'), fileStatus=node('div','v7-status','尚未选择仓库');
    fileStatus.setAttribute('role','status');
    const tree=node('div','v7-tree'),preview=node('div','v7-preview');
    const tools=node('div','v7-toolbar');
    const refresh=button('','refresh',()=>loadRepos(),'v7-icon');refresh.title='刷新仓库和文件';refresh.setAttribute('aria-label','刷新仓库和文件');
    const chatFiles=button('对话附件','file',()=>{
      open(false);
      const opener=document.getElementById('dsopen');
      if(opener){opener.click();document.querySelectorAll('#ds nav button')[1]?.click();}
    });
    if(document.getElementById('dsopen'))tools.append(chatFiles);
    tools.prepend(repoSelect,refresh);
    files.append(tools,breadcrumb,fileStatus,tree,preview);
    const consoleHelp=node('p','v7-help','仅允许本地只读指令。支持 help、pwd、ls、cd <目录>、cat <文件>、git status、git log、git branch；不执行 PowerShell 或任意脚本。');
    const history=node('div','v7-console');history.setAttribute('role','log');history.setAttribute('aria-live','polite');
    const prompt=node('span','v7-prompt','/$');const command=node('input','v7-command');command.type='text';command.placeholder='输入命令';command.autocomplete='off';command.spellcheck=false;command.setAttribute('aria-label','本地只读命令');
    const form=node('form','v7-commandrow');const execute=node('button','v7-primary','运行');execute.type='submit';form.append(prompt,command,execute);
    const shellTools=node('div','v7-toolbar');shellTools.append(node('span','v7-help','工作目录'),shellRepo,button('刷新','refresh',()=>loadRepos()));
    const nativeHost=node('div','v71-shellhost');
    const readOnly=node('details','v71-readonly');readOnly.append(node('summary','','只读控制台（可选）'),button('清空只读输出','',()=>history.replaceChildren()),consoleHelp,history,form);
    shell.append(shellTools,nativeHost,readOnly);
    if(legacy){
      const add=(panel,label,items,collapse=false)=>{
        const block=node(collapse?'details':'div','v71-legacy-block');block.append(node(collapse?'summary':'h4','v71-legacy-label',label));
        for(const item of items){item.classList.add('v71-legacy');item.style.display='';block.append(item)}
        panel.append(block);
      };
      add(files,'对话附件与最近文件',legacy.files);
      add(study,'仓库资料与索引绑定',legacy.repo);
      add(study,'复习卡片',legacy.study);
      add(conversation,'对话工具',legacy.chat);
      add(compare,'代码片段比较',legacy.diff);
    }
    else{study.append(node('p','v7-help','复习卡片和仓库索引在已安装客户端中可用。'));conversation.append(node('p','v7-help','对话导出与分支在已安装客户端中可用。'));compare.append(node('p','v7-help','代码片段对比在已安装客户端中可用。'))}
    function setSelect(el,names,value) {
      const opt=node('option','','选择已登记仓库');opt.value='';el.replaceChildren(opt);
      for(const n of names){const x=node('option','',n);x.value=n;el.append(x)}
      el.value=names.includes(value)?value:'';
    }
    async function loadRepos() {
      if(pending||loadingRepos)return;loadingRepos=true;refresh.disabled=true;fileStatus.textContent='正在读取仓库列表…';
      try {
        const j=await api('/api/studio',{q:''});
        const names=(Array.isArray(j.repos)?j.repos:[]).map(x=>x?.name).filter(x=>typeof x==='string');
        setSelect(repoSelect,names,repository);setSelect(shellRepo,names,repository);
        if(!repoSelect.value&&names.length===1){repoSelect.value=names[0];shellRepo.value=names[0]}
        if(repository!==repoSelect.value)changeRepo(repoSelect.value);
        else await browse(folder);
        loaded=true;
      }catch(e){fileStatus.textContent=e.message}
      finally{refresh.disabled=false;loadingRepos=false;nativeShell?.setRepo(repository)}
    }
    function changeRepo(value) {
      repository=value;repoSelect.value=value;shellRepo.value=value;folder='';consoleFolder='';consoleId++;pending=false;
      history.replaceChildren();repoSelect.disabled=false;refresh.disabled=false;setConsole();nativeShell?.setRepo(repository);browse('');
    }
    repoSelect.addEventListener('change',()=>changeRepo(repoSelect.value));
    shellRepo.addEventListener('change',()=>changeRepo(shellRepo.value));
    function setConsole() {
      prompt.textContent=(repository?repository+'/'+consoleFolder:'')+'$';
      command.disabled=execute.disabled=!repository||pending;shellRepo.disabled=pending;
    }
    function crumbs() {
      breadcrumb.replaceChildren(button(repository||'仓库根目录','',()=>browse(''),'v7-crumb'));
      const segs=folder.split('/').filter(Boolean);
      segs.forEach((s,i)=>breadcrumb.append(node('span','','/'),button(s,'',()=>browse(segs.slice(0,i+1).join('/')),'v7-crumb')));
    }
    async function browse(path) {
      const id=++listId;previewId++;tree.replaceChildren();preview.replaceChildren();folder=path;crumbs();
      if(!repository){fileStatus.textContent='在旧工作区关联本地仓库后，即可在此浏览。';return}
      const repo=repository;fileStatus.textContent='正在读取本地目录…';
      try {
        const j=await api(query('/api/v7/files',{repo,path}));
        if(id!==listId||repo!==repository)return;
        folder=j.path || '';crumbs();const entries=Array.isArray(j.entries)?j.entries:[];
        if(folder)tree.append(button('上一级','up',()=>browse(folder.split('/').slice(0,-1).join('/')),'v7-file'));
        for(const e of entries) {
          if(!e || typeof e.path!=='string'||typeof e.name!=='string')continue;
          const b=button(e.name,e.type==='dir'?'folder':'file',()=>e.type==='dir'?browse(e.path):readFile(e.path),'v7-file');
          if(e.type==='file'&&Number.isFinite(e.size))b.append(node('small','',e.size<1024?e.size+' B':(e.size/1024).toFixed(1)+' KB'));
          if(e.type==='dir')b.classList.add('v7-folder');tree.append(b);
        }
        fileStatus.textContent=entries.length+' 项'+(j.limited?' · 已达到列表上限':'');
        if(!entries.length)tree.append(node('p','v7-help','此目录为空，或文件被安全范围过滤。'));
      }catch(e){if(id===listId)fileStatus.textContent=e.message}
    }
    async function readFile(path) {
      const id=++previewId,repo=repository;
      preview.replaceChildren(node('p','v7-help','正在读取 '+path+'…'));
      try {
        const j=await api(query('/api/v7/file',{repo,path}));if(id!==previewId||repo!==repository)return;
        if(typeof j.body!=='string')throw Error('此文件不支持文本预览');
        const header=node('div','v7-previewhead');header.append(node('strong','',path),button('复制','copy',async()=>{
          try{await navigator.clipboard.writeText(j.body);fileStatus.textContent='已复制文件文本'}catch{fileStatus.textContent='系统未允许访问剪贴板'}
        }));
        const pre=node('pre','v7-code');
        const lines=j.body.split(/\r?\n/);
        lines.slice(0,3000).forEach((line,i)=>{const row=node('span','v7-line');row.append(node('span','v7-line-no',String(i+1)),node('code','',line||' '));pre.append(row)});
        preview.replaceChildren(header,node('small','v7-help',lines.length+' 行'+(lines.length>3000?' · 仅预览前 3000 行':'')),pre);
      }catch(e){if(id===previewId)preview.replaceChildren(node('p','v7-help',e.message))}
    }
    function appendLog(cls,txt) {
      history.append(node('pre',cls,txt));while(history.children.length>120)history.firstElementChild.remove();
      history.scrollTop=history.scrollHeight;
    }
    const cmds=[];let histAt=0;
    command.addEventListener('keydown',e=>{
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();histAt=Math.max(0,Math.min(cmds.length,histAt+(e.key==='ArrowUp'?-1:1)));command.value=cmds[histAt]||''}
    });
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(pending||!repository)return;const cmd=command.value.trim();if(!cmd)return;
      const repo=repository,id=++consoleId;pending=true;setConsole();repoSelect.disabled=true;refresh.disabled=true;
      appendLog('v7-console-cmd',prompt.textContent+' '+cmd);cmds.push(cmd);if(cmds.length>100)cmds.shift();histAt=cmds.length;command.value='';
      try {
        const j=await api('/api/v7/console',{repo,path:consoleFolder,command:cmd});if(id!==consoleId)return;
        consoleFolder=j.path||'';appendLog(j.exitCode?'v7-console-error':'v7-console-out',String(j.output||'（无输出）'));
      }catch(err){if(id===consoleId)appendLog('v7-console-error',err.message)}
      finally{if(id===consoleId){pending=false;repoSelect.disabled=false;refresh.disabled=false;setConsole();if(active===2&&!root.hidden)command.focus()}}
    });
    function select(i) {
      const previous=active;active=i;root.dataset.tab=String(i);if(previous!==i)manual=null;panels.forEach((p,k)=>{p.hidden=k!==i;tabButtons[k].setAttribute('aria-selected',String(k===i));tabButtons[k].tabIndex=k===i?0:-1});
      if(((i===0||i===2)&&previous===1||i===2&&!loaded)&&!pending)loadRepos();
      if(i===2&&!shellMounted&&window.DotV71Shell?.mount){nativeShell=window.DotV71Shell.mount(nativeHost,{getRepo:()=>repository});shellMounted=true}
      position();
      if(i===3&&!progressMounted){
        if(typeof window.DotStudioProgress?.mount==='function'){try{window.DotStudioProgress.mount(progress);progressMounted=true}catch{progress.textContent='进度模块初始化失败'}}
        else progress.textContent='进度模块未加载，请重新安装 V7。';
      }
      if(i===1&&!gitMounted){
        if(typeof window.DotV7Git?.mount==='function'){try{window.DotV7Git.mount(git);gitMounted=true}catch{git.textContent='Git 工作区初始化失败'}}
        else git.textContent='Git 功能未加载，请重新安装 V7。';
      }
    }
    function open(on) {
      root.hidden=!on;launcher.setAttribute('aria-expanded',String(on));launcher.classList.toggle('v7-open',on);
      if(on){position();if(!loaded&&(active===0||active===2))loadRepos();tabButtons[active].focus()}
      else launcher.focus();
    }
    root.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();open(false)}});
    select(0);setConsole();
    window.DotV7Desk.show=(key='files')=>{const keys={files:0,git:1,shell:2,progress:3,study:4,chat:5,diff:6};select(keys[key]??0);open(true)};
    window.DotV7Desk.close=()=>open(false);
    if(legacy?.pending)window.DotV7Desk.show(legacy.pending);
  }
  window.DotV7Desk={mount};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
