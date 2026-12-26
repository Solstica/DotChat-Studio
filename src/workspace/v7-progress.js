(function (scope) {
  'use strict';
  // The existing client supplies a local snapshot. This module never fetches,
  // opens a connection, requests another poll, or computes model percentages.
  const counters = ['queue', 'preparation', 'post', 'waiting', 'polls'];
  const labels = {queue:'排队', preparation:'准备 / 附件', post:'发送请求', waiting:'等待匹配回复'};
  const modeLabels = {continued:'已报告复用', created:'已报告新建', rebuilt:'已报告重建', recovered:'名称冲突已恢复', blocked:'报告未派发', unknown:'未知'};
  const reasonLabels = {initial_wait:'首次等待',normal_interval:'正常间隔',failure_backoff:'失败退避',retry_after:'服务端 Retry-After',shared_cooldown:'共享查询冷却',deadline:'预算不足',retry_after_exceeds_range:'等待时间超出范围',non_retryable_status:'不可重试状态',invalid_input:'输入无效',invalid_failure_count:'计数无效',invalid_response:'响应格式异常'};
  const failures={route_blocked:'代理未派发。保留了本轮提问和历史，可恢复至输入框后手动重试。',route_unknown:'代理执行结果未确认，请先核对原生 Dot。',route_upgrade:'桥接不支持当前接续协议，请关闭并重启客户端。',route_nested:'嵌套代理模式不支持当前接续协议。',zip_upload:'ZIP 上传失败，是否远端支持尚未确认。',cooldown:'共享冷却超过预算，本轮未发送。请稍后再试。',timeout:'等待回复超时，远端可能仍在运行。',login:'登录状态可能已经过期。',interrupted:'服务已重启，任务可能仍在远端运行。',unconfirmed:'回复未确认属于本轮，未写入对话。'};
  const uint = x => Number.isSafeInteger(x) && x >= 0 ? x : null;
  const timestamp = x => typeof x === 'string' ? (Number.isFinite(Date.parse(x)) ? Date.parse(x) : null) : uint(x);
  const str = (v, n=100) => typeof v === 'string' ? v.slice(0,n) : '';
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  function snapshot(input={}, now=Date.now()) {
    const c=input.current;
    const rows = Array.isArray(input.sessions) ? input.sessions : [];
    const jobs = input.jobs && typeof input.jobs.values === 'function' ? [...input.jobs.values()] : [];
    const active = jobs.map(j=>{
      const since=timestamp(j.since), started=timestamp(j.started), next=timestamp(j.nextPollAt), okAt=timestamp(j.okAt);
      const error = typeof j.lastErrorType==='string' && /^(network|read_timeout|invalid_response|http_[1-5]\d\d)$/.test(j.lastErrorType) ? j.lastErrorType : '';
      const position=uint(j.position);
      const name = str(rows.find(r=>r.id===j.id)?.agentName) || (j.id===c?.id?str(c.agentName):'本地对话');
      return {current: j.id===c?.id, name, position, stage:str(j.stage), polls:uint(j.polls), errors:uint(j.errors), error,
        elapsed:since===null?null:Math.max(0,now-since), started:started===null?null:Math.max(0,now-started),
        next:next!==null && next>0?Math.max(0,Math.ceil((next-now)/1000)):null, okAt:okAt && okAt>0?okAt:null,
        limit:uint(j.limit), retry:own(reasonLabels,j.retryReason)?reasonLabels[j.retryReason]:''};
    });
    let last=null;
    if(Array.isArray(c?.messages))for(let i=c.messages.length-1;i>=0;i--)if(c.messages[i]?.role==='assistant'){last=c.messages[i];break;}
    let record=null;
    if (last) {
      const timing = {};
      for(const k of counters) { const v=uint(last.meta?.timing?.[k]); if(v!==null)timing[k]=v; }
      const modes = Array.isArray(last.meta?.routes) ? last.meta.routes.slice(0,4).map(v=>own(modeLabels,v)?modeLabels[v]:modeLabels.unknown) : [];
      record={timing, modes, partial:last.meta?.routePartial===true, at:timestamp(last.createdAt), previous:c.messages.at(-1)!==last};
    }
    return {ready:input.health?.ready===true, currentName:str(c?.agentName), failed:!!c?.failedId, failure:own(failures,c?.failure)?failures[c.failure]:'',
      pending:!!input.pending, submitting:!!input.submitting, preparing:!!input.preparing, currentActive:active.some(j=>j.current), jobs:active, record};
  }
  let model=null, host=null, renderKey='';
  const fmt = ms => ms===null||ms===undefined ? '—' : ms<60000 ? (ms/1000).toFixed(1)+' 秒' : Math.floor(ms/60000)+' 分 '+Math.floor((ms%60000)/1000)+' 秒';
  function mount(el) {
    if (!el || typeof el.replaceChildren!=='function') return false;
    if(host!==el){host=el;renderKey='';host.classList.add('v7-progress');}
    render();return true;
  }
  function update(input) {
    model=snapshot(input);
    if(!host && scope.document) { const found=scope.document.getElementById('v7-progress'); if(found)mount(found); }
    render();
  }
  function render() {
    if(!host || !model || !scope.document)return;
    // Coarse elapsed times prevent a high-frequency full DOM rebuild. All data
    // comes from the existing local tick and is omitted if it was not supplied.
    const key=JSON.stringify(model,(k,v)=>['elapsed','started'].includes(k)&&typeof v==='number'?Math.floor(v/1000):v);
    if(key===renderKey)return;
    renderKey=key;
    const doc=host.ownerDocument||scope.document;
    const el=(tag,text='',cls='')=>{const x=doc.createElement(tag);x.textContent=text;if(cls)x.className=cls;return x;};
    const pair=(dl,k,v,cls='')=>{if(v===null||v===undefined||v==='')return;dl.append(el('dt',k,cls),el('dd',String(v)));};
    const badge=(text,status='')=>el('span',text,'v7p-badge '+status);
    const head=el('div','','v7p-header'), heading=el('div');
    heading.append(el('h3','任务活动'),el('p','本地任务与消息传输状态','v7p-muted'));
    head.append(heading,badge(model.ready?'桥接可用（最近状态）':'桥接状态未确认',model.ready?'ok':'unknown'));
    const summary=el('div','','v7p-summary');
    const localState=model.currentActive?'处理中':model.submitting?'正在提交本地请求':model.preparing?'正在准备本地输入':model.pending?'等待本地活动回报':model.failed?'本轮未获得完整回复':model.record?'最近回复已保存':'待提交';
    summary.append(el('div','当前对话：'+(model.currentName||'未选择'),'v7p-current'),el('div',localState,'v7p-state'), el('span',model.jobs.length+' 个本地活动任务','v7p-muted'));
    if(model.failed&&!model.pending&&!model.currentActive&&!model.submitting)summary.append(el('p',(model.failure?model.failure+' ':'')+'请先核对原生 Dot 是否已经处理，避免因本地未取得回复而重复执行。','v7p-note'));
    const tasks=el('div','','v7p-tasks');
    for(const j of model.jobs) {
      const card=el('article','','v7p-job'+(j.current?' current':''));
      const row=el('div','','v7p-job-title');
      row.append(el('strong',j.name),badge(j.position>0?'排队 · 前方 '+j.position:j.position===0?'队首': '状态待确认',j.position>0?'queued':'active'));
      card.append(row,el('div',j.stage||(j.position>0?'尚未派发':'桥接尚未报告阶段'),'v7p-stage'));
      const dl=el('dl','','v7p-stats');
      pair(dl,'已进入本地队列',fmt(j.elapsed));
      // The budget is an upper waiting setting, not an expected completion time.
      if(j.started!==null)pair(dl,'本地启动后',fmt(j.started));
      if(j.limit!==null)pair(dl,'等待上限设置',fmt(j.limit));
      pair(dl,'已报告查询次数',j.polls);pair(dl,'连续查询失败',j.errors);
      if(j.next!==null)pair(dl,'下次查询计划',j.next===0?'已到计划时刻（等待确认）':j.next+' 秒后');
      if(j.retry)pair(dl,'查询策略',j.retry);
      if(j.error)pair(dl,'上次查询错误',j.error);
      if(j.okAt!==null)pair(dl,'最近成功查询',new Date(j.okAt).toLocaleTimeString());
      card.append(dl);tasks.append(card);
    }
    if(!model.jobs.length)tasks.append(el('div','没有可见的本地活动任务','v7p-empty'));
    const record=el('section','','v7p-record');
    record.append(el('h4',model.record?.previous?'上一条已存档回复':'最近已存档回复'));
    if(model.record){
      const tm=model.record.timing;
      const entries=Object.keys(labels).filter(k=>own(tm,k)).map(k=>[k,labels[k],tm[k]]);
      if(entries.length){
        const total=entries.reduce((a,[,,v])=>a+v,0), bar=el('div','','v7p-timingbar'), legend=el('dl','','v7p-timinglegend');
        bar.setAttribute('aria-label','已记录的各阶段耗时比例，仅用于历史任务');
        for(const [k,label,value] of entries){const block=el('span','','v7p-segment '+k);block.style.flexGrow=String(value);block.title=label+' '+fmt(value);if(total>0&&value>0)bar.append(block);pair(legend,label,fmt(value),'v7p-dot '+k);}
        if(bar.children.length)record.append(bar);record.append(legend);
      }else record.append(el('p','这条历史回复没有分段耗时记录。','v7p-muted'));
      const info=el('dl','','v7p-stats');pair(info,'查询次数',tm.polls);
      if(model.record.at!==null)pair(info,'保存时间',new Date(model.record.at).toLocaleString());
      if(info.children.length)record.append(info);
      if(model.record.partial)record.append(el('p','此回复仅确认部分代理完成，请核对状态，不要重复发送整个任务。','v7p-note'));
      if(model.record.modes.length){
        const modes=el('div','','v7p-routes');modes.append(el('p','已完成回复中的路由报告（非实时状态）','v7p-muted'));
        model.record.modes.forEach((v,i)=>modes.append(badge('代理 '+(i+1)+' · '+v,v==='未知'?'unknown':v==='报告未派发'?'queued':'ok')));record.append(modes);
      }
    }else record.append(el('p','暂无已保存回复。','v7p-muted'));
    const foot=el('p','本页只复用现有本地活动与历史记录；当前接口未提供逐子代理执行步骤、实时推理进度或预计完成时间。不新增对远端的查询。','v7p-note');
    host.replaceChildren(head,summary,tasks,record,foot);
  }
  const api={mount,update,snapshot};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else scope.DotStudioProgress=api;
})(typeof window!=='undefined'?window:globalThis);
