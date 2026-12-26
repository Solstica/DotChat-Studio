'use strict';
(()=>{
 let sid=null,el=null,busy=false,generation=0;
 const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
 function setSession(id){if(sid===id)return;sid=id;generation++;if(el){el.querySelector('[data-v9-status]').textContent=id?'会话已切换，点击刷新查看绑定。':'尚未选择对话。';el.querySelector('[data-v9-actions]').hidden=!id}}
 async function request(body){
  if(busy||!sid)return;
  busy=true;const g=generation,current=sid;const out=el.querySelector('[data-v9-status]');
  try{
   const r=await fetch('/api/v9/workspace',{method:'POST',headers:{'X-Dot-Studio':'v9','Content-Type':'application/json'},body:JSON.stringify({...body,hostId:current})});const j=await r.json();
   if(g!==generation)return;if(!r.ok)throw Error(j.error||'操作失败');
   const s=j.session,ctx=j.context;
   if(!s){out.textContent='未绑定。只同步后续消息到本地 SQLite，不导入既有对话，不自动上传。';return}
   out.textContent=['会话 '+s.id,'分支 '+s.branch,'本地检查点 '+(s.checkpoint||'未生成'),'待快照 '+(s.pending??'请刷新'),'GitHub '+(s.remote_confirmed?'上次同步已核实':'未确认/纯本地'),'上下文 '+(ctx?.source||'请刷新'),'任务提示字符 '+(Number.isSafeInteger(ctx?.direct_chars)?ctx.direct_chars:'未测量')+'（不含桥接路由包装）','代理实际读取：未确认 / 仅显示提供的引用'].join('\n');
  }catch(e){if(g===generation)out.textContent=e.message}
  finally{busy=false}
 }
 function mount(container){
  if(el||!container)return;el=node('section');el.className='v71-legacy-block';el.append(node('h4','V9 Git 工作空间（本地优先）'));
  const status=node('pre','尚未选择对话。');status.dataset.v9Status='';status.style.whiteSpace='pre-wrap';status.style.overflowWrap='anywhere';el.append(status);
  const actions=node('div');actions.dataset.v9Actions='';actions.hidden=!sid;
  const button=(label,fn)=>{const b=node('button',label);b.type='button';b.className='v7-button';b.addEventListener('click',fn);actions.append(b)};
  button('刷新',()=>request({op:'status'}));
  button('绑定此对话',()=>{if(!sid||!confirm('仅从现在起保存当前对话的未来消息到本地独立工作区；不上传、不导入历史。继续？'))return;const name=prompt('项目 ID（英文、数字、短横线）','default');if(name!==null)request({op:'bind',project:name,confirm:true})});
  button('本地检查点',()=>{if(confirm('把当前会话已保存的后续消息生成本地 Git 快照？不会推送。'))request({op:'checkpoint',confirm:true})});
  button('关闭引用模式',()=>request({op:'pointer',enabled:false,confirm:true}));
  el.append(actions,node('small','远端私库同步与启用 Git 引用模式须在命令行明确确认，默认仍用原安全接续；本页没有新增远端轮询。'));container.prepend(el)
 }
 window.DotV9Workspace={mount,setSession};
})();
