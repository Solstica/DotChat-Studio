'use strict';
/* V10 local workspace controls. No remote requests or hidden-panel polling. */
(()=>{
 if(window.DotV9Workspace)return;
 let sid=null, root=null, panel=null, generation=0, busy=false, current=null, refreshNeeded=false, wasVisible=false;
 let view='overview', filter='', scope='', statusFilter='';
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
 const text=(value)=>value===undefined||value===null||value===''?'未提供':typeof value==='object'?JSON.stringify(value):String(value);
 const record=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
 const array=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
 const names={LOCAL_SAVED:'本地已保存',CHECKPOINT_PENDING:'等待检查点',CHECKPOINTED:'已生成检查点',SYNC_PENDING:'等待同步',SYNCING:'正在同步',SYNCED:'已同步',CONFLICT:'冲突：保留本地，需处理',OFFLINE:'离线：保留本地',FAILED:'操作失败：保留本地',PAUSED:'已暂停'};
 const scopes={personal:'个人',profile:'个人',project:'项目',session:'对话',task:'当前工作',work:'当前工作',history:'历史'};
 const states={active:'有效',confirmed:'有效',candidate:'待确认',superseded:'已替代',invalid:'已失效',invalidated:'已失效',archived:'已归档',inactive:'已停用',conflict:'冲突',resolved:'已解决'};
 const timestamp=v=>Number.isSafeInteger(v)&&v>0?new Date(v).toLocaleString():v;
 const modes={A:'轻量连续',B:'Git 引用恢复',C:'项目检索',D:'本地降级',E:'精确历史回查'};
 const isVisible=()=>!!panel&&!panel.hidden&&!panel.closest?.('[hidden]')&&document.visibilityState!=='hidden';
 const button=(label,fn)=>{const b=node('button',label,'v7-button');b.type='button';b.addEventListener('click',fn);return b};
 function title(label){return node('h4',label)}
 function help(s){return node('p',s,'v7-help')}
 function pair(k,v){const r=node('div',undefined,'v10-kv');r.append(node('small',k),node('span',text(v)));return r}
 function status(label,error=false){const e=root?.querySelector('[data-v10-status]');if(e){e.textContent=label;e.style.color=error?'#b45309':''}}
 function selectOption(label,choices,value,fn){const wrap=node('label',label),s=node('select',undefined,'v7-select');for(const [id,name] of choices){const o=node('option',name);o.value=id;s.append(o)}s.value=value;s.addEventListener('change',()=>fn(s.value));wrap.append(s);return wrap}
 function setSession(id){
  if(sid===id)return;
  sid=id;generation++;current=null;refreshNeeded=!!id;filter=scope=statusFilter='';
  if(root){render();status(id?'等待读取当前会话的本地状态。':'尚未选择对话。');if(isVisible())loadStatus()}
 }
 async function api(body,id){
  const r=await fetch('/api/v9/workspace',{method:'POST',headers:{'X-Dot-Studio':'v9','Content-Type':'application/json'},body:JSON.stringify({...body,hostId:id}),signal:AbortSignal.timeout(30000)});
  let j;try{j=await r.json()}catch{throw Error('本地服务返回无效响应')}
  if(!r.ok||j?.ok===false)throw Error(typeof j?.error==='string'?j.error.slice(0,300):'本地工作区请求失败');return record(j)
 }
 async function request(body){
  if(!sid||busy)return;
  const g=generation,id=sid;busy=true;refreshNeeded=false;status(body.op==='status'?'正在读取本地状态…':'正在执行本地操作…');setBusy(true);
  try{
   let j=await api(body,id);if(g!==generation)return;
   if(body.op!=='status')j=await api({op:'status'},id);
   if(g!==generation)return;
   current=j;render();status('已读取本地状态。');
  }catch(e){if(g===generation){status((e?.message||'操作失败')+'。如操作已提交，请先刷新核实，不会自动重试。',true)}}
  finally{busy=false;setBusy(false);if(g!==generation&&isVisible()&&refreshNeeded)loadStatus()}
 }
 function setBusy(on){if(!root)return;for(const b of root.querySelectorAll('button'))b.disabled=on||(!sid&&b.dataset.action==='true')}
 function loadStatus(){if(!sid)return;if(busy){refreshNeeded=true;return}return request({op:'status'})}
 function visibility(){const v=isVisible();if(v&&!wasVisible&&sid)loadStatus();wasVisible=v}
 const ask=(message,body)=>{if(sid&&window.confirm(message))request({confirm:true,...body})};
 function actionBar(actions){
  const x=node('div',undefined,'v10-actions');for(const [label,fn] of actions){const b=button(label,fn);b.dataset.action='true';b.disabled=busy||!sid;x.append(b)}return x
 }
 function overview(c){
  const s=record(c.session),q=record(c.queue),cfg=record(c.settings);
  if(!s.id){const tmp=s.temporary||c.temporary===true;if(tmp)return help('临时对话：不写入长期工作空间、不上传。此处仅显示工作空间状态。');
   const box=node('div');box.append(help(cfg.enabled?'自动工作空间已配置；新对话将在本地绑定。现有未绑定对话可仅收录今后的消息。':'工作空间尚未配置或此对话未绑定。先在设置中选择本地或经授权的私人仓库。'),actionBar([
    ['绑定此对话（仅后续）',()=>ask('将当前对话今后的消息纳入本地工作空间？不导入旧聊天。当前同步范围以设置为准。',{op:'bind',project:cfg.project||'default'})],
    ['设为临时对话',()=>ask('此未绑定对话不纳入长期工作空间、不上传。继续？',{op:'temporary',enabled:true})]
   ]));return box
  }
  const grid=node('div',undefined,'v10-grid'),queueState=q.status??q.state, syncState=s.sync_state;
  grid.append(pair('项目',s.project),pair('项目绑定依据',c.projectBinding?.reason??'旧版手动绑定'),pair('会话',s.title??s.id),pair('状态',names[queueState]??queueState??syncState),
   pair('分支',s.branch),pair('最近成功同步',timestamp(q.last_success??q.lastSuccess??q.lastSyncedAt??s.last_synced_at)),
   pair('待检查点事件',q.pending??q.pending_count??s.pending),pair('远端待同步',s.checkpoint&&s.remote_revision?s.checkpoint===s.remote_revision?'无待同步检查点':'本地检查点尚未同步':undefined),pair('本地检查点',s.checkpoint),pair('已确认的远端提交',s.remote_revision),
   pair('记忆数',c.memory_count??(c.memories===undefined?undefined:array(c.memories).length)),pair('上下文',modes[c.context?.mode]??c.context?.source),pair('当前任务',q.task??s.task??c.task),pair('代理状态',c.agent?.status??c.agent_status));
  const r=node('div');if(c.projectBinding?.state==='pending'&&Array.isArray(cfg.aliases)&&cfg.aliases.length){
   const picker=node('select',undefined,'v7-select');for(const row of cfg.aliases){const o=node('option',row.project);o.value=row.project;picker.append(o)}picker.value=cfg.aliases[0].project;
   r.append(help('首轮将按注册别名识别；若希望明确选择，可在发送前固定项目。'),picker,actionBar([['固定此项目',()=>ask('将这个空对话固定到所选项目？发送后不自动换项目。',{op:'select-project',project:picker.value})]]))
  }
  if(!c.projectBinding&&cfg.enabled)r.append(actionBar([['启用 V10 本地捕获',()=>ask('保留此会话已有工作空间和历史，仅启用 V10 本地增量；不会自动授权上传。',{op:'adopt-v9'})]]));r.append(grid,help(q.error||q.last_error||s.error||'历史同步不代表此刻在线。代理读取情况见上下文。'), actionBar([
   ['生成本地检查点',()=>ask('合并当前工作状态生成本地 Git 检查点？不会因此另行授权上传。',{op:'checkpoint'})],
   ['立即同步',()=>ask('授权将此工作空间已收录的当前会话状态与记录同步至配置的私库？如曾绑定旧会话，已收录的历史也属于同步范围。冲突时保留本地，不覆盖远端。',{op:'sync'})],
   [q.paused||queueState==='PAUSED'?'继续同步':'暂停同步',()=>ask(q.paused||queueState==='PAUSED'?'继续已授权的后台同步？':'暂停此工作空间后台同步？',{op:q.paused||queueState==='PAUSED'?'resume':'pause'})]
  ]));
  if(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s.remote_repo||'')&&s.remote_confirmed){
   const a=node('a','打开已确认的 GitHub 工作空间','v7-help');a.href='https://github.com/'+s.remote_repo+(s.branch?'/tree/'+encodeURIComponent(s.branch):'');a.target='_blank';a.rel='noopener noreferrer';r.append(a)
  }
  const d=node('details');d.append(node('summary','详细标识'),pair('会话 ID',s.id),pair('逻辑代理 ID',s.logical_agent),pair('本地消息数',s.count));r.append(d);return r
 }
 function memory(c){
  const r=node('div'),list=node('div'),items=[...array(c.memories),...array(c.sharedMemories)], search=node('input',undefined,'v7-select');
  search.type='search';search.placeholder='搜索记忆、参数或来源';search.value=filter;search.setAttribute('aria-label','搜索记忆');
  const show=()=>{
   const q=filter.toLocaleLowerCase();const selected=items.filter(x=>(!scope||x.scope===scope||scope==='personal'&&x.scope==='profile')&&(!statusFilter||x.status===statusFilter)&&(!q||JSON.stringify(x).toLocaleLowerCase().includes(q)));
   list.replaceChildren(help(selected.length?'显示 '+Math.min(selected.length,100)+' / '+selected.length+' 条本地返回的记录':'没有符合条件的本地记录。'));
   for(const x of selected.slice(0,100)){
    const a=node('article',undefined,'v10-memory'),source=record(x.source),label=(scopes[x.scope]??x.scope??'范围未提供')+(x.shared?' · 同项目明确共享':'')+' · '+(states[x.status]??x.status??'状态未提供'),id=x.id??x.mid;
    a.append(node('strong',text(x.key??x.kind??x.type)),node('small',label),node('div',text(x.value??x.body??x.content)+(x.unit?' '+x.unit:'')),pair('范围 / 条件',x.condition??x.conditions??x.object??x.project),pair('来源',source.role??x.source_role??x.source_type),pair('创建 / 修改',x.updated_at??x.created_at??x.created));
    const details=node('details');details.append(node('summary','来源与版本'),pair('记录 ID',id),pair('来源会话',x.source_session),pair('消息 ID',source.message_id??x.source_message??x.source_turn),pair('提交',source.commit??x.source_commit),pair('替代记录',x.supersedes),pair('依据',source.evidence??x.evidence),pair('可信类别',x.confidence));a.append(details);
    const actions=[];
    if(id&&!x.shared&&['candidate'].includes(x.status))actions.push(['确认',()=>ask('确认此条候选记忆？只在其现有授权范围内使用。',{op:'review',id,action:'accept'})]);
    if(id&&!x.shared&&x.scope==='project'&&x.status==='active')actions.push(['共享到本项目',()=>ask('仅将此条明确用户事实授权给同项目、同同步范围的其他会话；不共享原会话历史。',{op:'share',id})]);
    if(id&&!x.shared&&['candidate','active','confirmed'].includes(x.status))actions.push(['停用',()=>ask('停用此记录？历史仍保留。',{op:'review',id,action:'archive'})]);
    if(id&&!x.shared&&['archived','inactive'].includes(x.status))actions.push(['恢复',()=>ask('恢复此记录？若与当前值冲突，需由后台拒绝或等待确认。',{op:'review',id,action:'restore'})]);
    if(actions.length)a.append(actionBar(actions));list.append(a)
   }
  };
  search.addEventListener('input',()=>{filter=search.value;show()});
  r.append(help('记忆来自本地结构化记录。模型报告、假设和已失效事实不会被视为新的已确认事实。'),search,
   selectOption('范围 ',[['','全部'],...Object.entries(scopes).filter(([k])=>k!=='profile')],scope,v=>{scope=v;show()}),
   selectOption('状态 ',[['','全部'],...Object.entries(states)],statusFilter,v=>{statusFilter=v;show()}),
   list);show();return r
 }
 function context(c){
  const r=node('div'),x=record(c.context),stats=record(x.stats);
  const fields=[['记忆增量状态',x.memory_result??'未提供'],['模式',modes[x.mode]??x.mode??x.source],['来源/原因',x.reason??x.fallback_reason??x.source],
   ['输入字符',stats.user_chars??stats.input_chars??x.user_chars],
   ['直接历史字符',stats.history_chars??x.history_chars],
   ['记忆字符',stats.memory_chars??x.memory_chars],['Git 引用字符',stats.reference_chars??x.reference_chars],
   ['任务主体字符',x.direct_chars??stats.direct_chars],['桥接包装字符',stats.bridge_wrapper_chars??stats.wrapper_chars??x.wrapper_chars],
   ['实际发送总长',stats.actual_total_chars??stats.total_chars??x.actual_total_chars],['检索数',stats.matches??x.matches],
   ['提交',x.revision],['已提供引用',x.provided_reference===true?'是':x.provided_reference===false?'否':undefined],
   ['代理报告已读',x.agent_reported_read===true?'代理报告：已读':undefined],
   ['已由工具核实读取',x.confirmed_agent_read===true?'已核实':'未核实']];
  const grid=node('div',undefined,'v10-grid');grid.append(...fields.map(([k,v])=>pair(k,v)));r.append(grid,help('未提供的测量未被估算；Git 引用不等于代理已读取。'));
  for(const [label,key] of [['来源文件','source_files'],['直接提供的内容','body'],['检索来源','sources']]){
   const value=x[key];if(value!==undefined){const d=node('details');d.append(node('summary',label),node('pre',text(value),'v10-text'));r.append(d)}
  }
  return r
 }
 function settings(c){
  const cfg=record(c.settings),s=record(c.session),r=node('div'),mode=node('select',undefined,'v7-select'),repo=node('input',undefined,'v7-select'),project=node('input',undefined,'v7-select'),access=node('input'),automatic=node('input'),registry=node('textarea',undefined,'v7-select');
  for(const [id,label] of [['local','仅本地'],['manual','手动同步'],['background','本地优先 · 后台同步']]){const o=node('option',label);o.value=id;mode.append(o)}
  mode.value=cfg.mode==='auto'?'background':['local','manual','background'].includes(cfg.mode)?cfg.mode:'local';
  repo.placeholder='owner/private-repository';repo.value=cfg.repo??'';repo.setAttribute('aria-label','私人 GitHub 仓库');
  project.value=cfg.project??s.project??'default';project.placeholder='项目 ID';project.setAttribute('aria-label','默认项目 ID');
  access.type='checkbox';access.checked=cfg.agentAccessConfirmed===true;
  automatic.type='checkbox';automatic.checked=cfg.enabled?cfg.automatic===true:true;
  registry.value=(cfg.aliases||[]).map(x=>x.project+': '+x.aliases.join(', ')).join('\n');registry.placeholder='materials: BaTiO3, 铁电储能\ncourse: 材料制备原理';registry.setAttribute('aria-label','项目别名登记');
  const label=(name,e)=>{const x=node('label',name);x.append(e);return x};
  const save=()=>{
   const m=mode.value;if(!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(project.value.trim()))return status('项目 ID 需为英文小写、数字、短横线或下划线。',true);
   if(m!=='local'&&!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo.value.trim()))return status('请输入私人仓库 owner/name；不会接受 URL 或凭证。',true);
   const warning=m==='local'?'启用自动本地工作空间？无远端同步。':m==='manual'?'允许指定私人仓库保存新授权的对话范围，但仅手动同步？':'允许指定私人仓库在后台同步新授权的对话范围？旧聊天不会自动纳入。';
   let projects=[];try{projects=registry.value.split(/\r?\n/).filter(x=>x.trim()).map(line=>{const i=line.indexOf(':');if(i<=0)throw Error();return {project:line.slice(0,i).trim(),aliases:line.slice(i+1).split(/[,，]/).map(v=>v.trim()).filter(Boolean)}})}catch{return status('项目别名格式：每行一个项目 ID: 别名1, 别名2。',true)}
   ask(warning,{op:'configure',enabled:true,mode:m,...(m==='local'?{}:{repo:repo.value.trim()}),project:project.value.trim(),agentAccessConfirmed:access.checked,automatic:automatic.checked,projects})
  };
  r.append(help('首次配置后，普通新会话可自动绑定；修改设置不代表授权上传旧对话。仅本地是默认策略。认证和私库可见性由本地服务核查，不在此输入令牌。'),label('同步方式',mode),label('私人仓库',repo),label('固定默认项目（关闭自动识别时使用）',project),label('自动识别首轮项目（未命中或多个命中时独立隔离）',automatic),label('项目别名登记（每行 ID: 别名1, 别名2）',registry),
   label('授权让代理读取此工作空间的指定 Git 提交（须已配置连接） ',access), pair('工作区目录',cfg.root??cfg.directory),pair('认证状态',cfg.authentication??cfg.auth_status),actionBar([['保存设置',save]]));
  return r
 }
 function render(){
  if(!root)return;
  const body=root.querySelector('[data-v10-body]');body.replaceChildren();const c=current||{};
  for(const b of root.querySelectorAll('[data-page]'))b.setAttribute('aria-pressed',String(b.dataset.page===view));
  if(!sid){body.append(help('选择普通对话后配置或查看工作空间。'));return}
  if(!current){body.append(help('打开面板或点击刷新以读取会话状态。'));return}
  body.append((view==='memory'?memory:view==='context'?context:view==='settings'?settings:overview)(c));setBusy(busy)
 }
 function mount(container){
  if(root||!container)return;
  panel=container;root=node('section',undefined,'v71-legacy-block v10-workspace');root.setAttribute('aria-label','自动记忆与工作空间');
  const style=node('style',`.v10-workspace{min-width:0;overflow-wrap:anywhere}.v10-workspace .v10-actions{display:flex;flex-wrap:wrap;gap:.4rem;margin:.5rem 0}.v10-workspace [aria-pressed=true]{outline:2px solid currentColor;outline-offset:-2px}.v10-workspace .v10-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:.45rem}.v10-workspace .v10-kv{min-width:0;display:flex;flex-direction:column;gap:.2rem;padding:.35rem 0}.v10-workspace .v10-kv small,.v10-workspace article small{opacity:.75}.v10-workspace .v10-memory{padding:.65rem;border:1px solid currentColor;border-radius:.5rem;margin:.5rem 0;min-width:0}.v10-workspace article strong,.v10-workspace article small{display:block}.v10-workspace label{display:block;margin:.5rem 0}.v10-workspace input:not([type=checkbox]),.v10-workspace select{max-width:100%;box-sizing:border-box;display:block;width:100%}.v10-workspace .v10-text{white-space:pre-wrap;overflow-wrap:anywhere;max-height:16rem;overflow:auto}`);
  const header=title('V10 自动记忆与工作空间'), nav=node('nav',undefined,'v10-actions');
  for(const [page,label] of [['overview','概览'],['memory','记忆'],['context','上下文'],['settings','设置']]){
   const b=button(label,()=>{view=page;render()});b.dataset.page=page;nav.append(b)
  }
  nav.append(button('刷新',()=>loadStatus()));const live=node('div','尚未选择对话。','v7-status');live.dataset.v10Status='';live.setAttribute('role','status');
  const body=node('div');body.dataset.v10Body='';root.append(style,header,nav,live,body);container.prepend(root);render();
  if(typeof MutationObserver==='function'){
   const obs=new MutationObserver(visibility);obs.observe(container,{attributes:true,attributeFilter:['hidden']});
   const desk=container.closest?.('#v7-desk');if(desk)obs.observe(desk,{attributes:true,attributeFilter:['hidden']})
  }
  document.addEventListener?.('visibilitychange',visibility);visibility()
 }
 window.DotV9Workspace={mount,setSession};
})();
