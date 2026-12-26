'use strict';
const fs=require('node:fs');
function once(s,from,to,label){
 const i=s.indexOf(from);
 if(i<0||s.indexOf(from,i+from.length)>=0)throw Error('Route patch: unexpected source for '+label);
 return s.slice(0,i)+to+s.slice(i+from.length);
}
function patchBridge(s){
 const rep=(a,b,l)=>s=once(s,a,b,l);
 rep('const { planPoll } = require(\'./poll-policy.cjs\');','const { planPoll } = require(\'./poll-policy.cjs\');\nconst routeState = require(\'./route-state.cjs\');','route module');
 rep('  const agentKey = /^[a-z0-9_]{3,36}$/.test(agentKeyRaw) ? agentKeyRaw : \x27\x27;',
 "  const agentKey = /^[a-z0-9_]{3,36}$/.test(agentKeyRaw) ? agentKeyRaw : '';\n  const plannedRoutes=opts.routing?routeState.validatePlan(opts.routing,agentKey,opts.handoff,count):null;\n  if(plannedRoutes&&NESTED_MAIN)throw Error('routing requires direct agents');",'validate routing before uploads');
 rep('  } else if (agentKey) {\n    const names',`  } else if (plannedRoutes) {
    meta=[
      ...routeState.routingInstructions(plannedRoutes,model,effort,opts.handoff),
      ...(hasImages ? [imageInstruction] : []),
      '除查看附件、list_agents、followup_task、spawn_agent 和等待子代理外不要做其他操作。所有槽位处理后按序原样转发，不能把失败当作成功。',
      start, '<按序报告各槽位>', end, ...taskBlock
    ].join('\\n');
  } else if (agentKey) {
    const names`,'new tracked prompt');
 rep('supportsZipAttachments: true, supportsPerRequestOptions:', 'supportsZipAttachments: true, supportsRouteRecovery: true, supportsPerRequestOptions:', 'capability');
 rep('        handoff: body.handoff,','        handoff: body.handoff,\n        routing: body.routing,','route forwarding');
 return s;
}
function patchServer(s){
 const rep=(a,b,l)=>s=once(s,a,b,l);
 rep("import {plan,finish} from './memory.mjs';","import {plan,finish} from './memory.mjs';\nimport routes from './route-state.cjs';",'route import');
 rep('async function callDot({ prompt, model, effort, count, images, agentKey, handoff }) {','async function callDot({ prompt, model, effort, count, images, agentKey, handoff, routing }) {','route call');
 rep('agentKey, handoff, timeoutMs:dotTimeout','agentKey, handoff, routing, timeoutMs:dotTimeout','route transport');
 rep('  const probe=probeStart(session,packet,basePrompt,key);','  const agentKey=agentKeyForSession(session.id);\n  const routing=routes.makePlan(session,agentKey,key,!packet?.delta);\n  const probe=probeStart(session,packet,basePrompt,key);','stable route plan');
 rep("      if (!health.ready) throw new Error('Dot backend unavailable');","      if (!health.ready) throw new Error('Dot backend unavailable');\n      if(health.info?.nestedMain)throw Object.assign(Error('Routing requires direct agents'),{reason:'route_nested'});\n      if(health.info?.supportsRouteRecovery!==true)throw Object.assign(Error('Routing bridge unsupported'),{reason:'route_upgrade'});",'guard old bridge');
 rep('        agentKey: agentKeyForSession(session.id),','        agentKey, routing,','pass plan');
 rep('      const {answer,memory,continuity} = probeFinish(latest,result,probe,key,packet,fallback);',`      const routed=routes.parseRoutes(result.answer,key,routing);
      if(!routed.complete){
        const blocked=routed.reports.every(x=>x==='blocked');
        throw Object.assign(Error('No confirmed agent response'),{reason:blocked?'route_blocked':'route_unknown'});
      }
      const {answer,memory,continuity} = probeFinish(latest,{...result,answer:routed.answer},probe,key,packet,fallback);
      routes.saveRoutes(latest,routed);
      routed.reports.forEach((action,i)=>{
        if(action==='recovered')memory.agents[i].mode='recovered';
        if(action==='blocked'||action==='unknown'){
          const old=latest.memory?.agents?.[i];
          if(old)memory.agents[i]={...old,mode:action};
          else memory.agents[i].mode=action;
        }
      });`,'parse/correlate per slot');
 rep('meta:{...result.meta, continuity, routes:memory.agents.map(a=>a.mode)}};', 'meta:{...result.meta, continuity, routes:memory.agents.map(a=>a.mode), routePartial:routed.complete!==session.count}};', 'partial metadata');
 rep("handoffVersion: 1,", "handoffVersion: 2,", 'route protocol version');
 rep(": e.reason==='zip_upload' ?",": e.reason==='route_blocked' ? '本轮代理未派发，请以完整历史手动重试。' : e.reason==='route_unknown' ? '代理执行结果未确认，请先核对原生 Dot。' : e.reason==='route_nested' ? '接续恢复需要直接子代理模式。' : e.reason==='route_upgrade' ? '请重启已升级的本地桥接。' : e.reason==='zip_upload' ?",'friendly errors');
 return s;
}
function patchApp(s){
 const rep=(a,b,l)=>s=once(s,a,b,l);
 rep('  const failures = {',"  const failures = {\n    route_blocked:'代理未派发。已保留提问和历史；恢复到输入框后手动重试（本轮将使用完整历史）。',\n    route_unknown:'代理执行结果未确认。请先核对原生 Dot，确认未执行后再手动重试。',\n    route_upgrade:'桥接不支持新版接续协议，请关闭并重启客户端。',\n    route_nested:'嵌套代理模式不支持此接续协议；请切换至直接子代理模式。',",'route failure UI');
 rep("rebuilt:'重建 · 已传入上下文',unknown:'接续未确认'", "rebuilt:'重建 · 已传入上下文',recovered:'名称冲突已恢复 · 已传入上下文',blocked:'未派发',unknown:'接续未确认'",'badge');
 rep("rebuilt:'重建',unknown:'未确认'", "rebuilt:'重建',recovered:'已恢复',blocked:'未派发',unknown:'未确认'",'multi badge');
 rep("rebuilt:'报告重建',unknown:'路由未确认'", "rebuilt:'报告重建',recovered:'名称冲突已恢复',blocked:'未派发',unknown:'路由未确认'",'route history');
 rep("rebuilt:'报告重建'}[x]", "rebuilt:'报告重建',recovered:'名称冲突已恢复',blocked:'未派发'}[x]",'progress routes');
 rep("if(!j&&c?.failure==='cooldown'&&c.failedId)el('events').textContent=failures.cooldown;", "if(!j&&c?.failedId&&failures[c.failure])el('events').textContent=failures[c.failure];\n  if(!j&&meta?.routePartial)el('events').textContent+='\\n部分代理未完成，请核对状态，勿重复发送整个任务。';",'progress error');
 return s;
}
module.exports={patchBridge,patchServer,patchApp};
