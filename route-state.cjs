'use strict';
// No remote API calls: local session identity is stable, worker identities are replaceable.
function validKey(key){return typeof key==='string'&&/^[a-f0-9]{16}$/.test(key)}
function validBase(base){return typeof base==='string'&&/^s_[a-f0-9]{12}$/.test(base)}
function legacyName(base,count,i){return count===1?base:base+'_'+i}
function generatedName(base,key,count,i){return base+'_g'+key+'_'+count+'_'+i}
function allowedName(name,base,count,i){
 return name===legacyName(base,count,i)||typeof name==='string'&&new RegExp('^'+base+'_g[a-f0-9]{16}_'+count+'_'+i+'$').test(name)
}
function makePlan(session,base,key,full=true){
 const count=session.count;
 if(!validBase(base)||!validKey(key)||!Number.isInteger(count)||count<1||count>4)throw Error('Invalid routing identity');
 const saved=session.routing?.[String(count)];
 const primary=Array.from({length:count},(_,n)=>{
  const i=n+1,previous=Array.isArray(saved)?saved[n]:null;
  return allowedName(previous,base,count,i)?previous:legacyName(base,count,i)
 });
 const alternate=primary.map((_,n)=>generatedName(base,key,count,n+1));
 if(alternate.some((name,i)=>name===primary[i]))throw Error('Routing nonce collision');
 return {primary,alternate,full:full===true};
}
function validatePlan(plan,base,key,count){
 if(!validBase(base)||!validKey(key)||!Number.isInteger(count)||count<1||count>4||!plan||typeof plan.full!=='boolean'||
  !Array.isArray(plan.primary)||!Array.isArray(plan.alternate)||plan.primary.length!==count||plan.alternate.length!==count||
  plan.primary.some((name,n)=>!allowedName(name,base,count,n+1)||name===plan.alternate[n])||
  plan.alternate.some((name,n)=>name!==generatedName(base,key,count,n+1)))throw Error('Invalid routing plan');
 return plan;
}
function routingInstructions(plan,model,effort,key){
 const count=plan.primary.length;
 const slots=plan.primary.map((name,n)=>'代理 '+(n+1)+'：首选 '+name+'；备用 '+plan.alternate[n]).join('\n');
 return [
  '本地对话使用 '+count+' 个逻辑代理槽位，执行实例可恢复。实际 task_name 名单：\n'+slots,
  '先调用 list_agents。仅对列表中可用、空闲且名字精确匹配的首选代理调用 followup_task。'+(plan.full?'只有未找到或明确已关闭，才用首选名称调用 spawn_agent。model 为 '+model+'，reasoning_effort 为 '+effort+'，fork_turns 为 none。':'首选不可用时停止该槽位。'),
  plan.full?'仅当首选名称未在可用列表中，且 spawn_agent 明确因该名称 already exists 而拒绝、未提交任何任务时，才允许使用该槽位的备用名称调用 spawn_agent 一次。备用名称也必须先核对列表；如已存在则停止。成功后报告 recovered。':'本轮采用精简历史，禁止新建或更换执行实例；若首选不可用，则报告 blocked，本轮不要调用 spawn_agent。待下一轮完整上下文再恢复。',
  'spawn_agent 或 followup_task 超时、结果不明、正在运行，或已提交任务后出现错误时，绝不重派；也不要把任务发给别的槽位。每个槽位最多一次实际执行。未派发明确失败报告 blocked，已派发结果未确认报告 unknown。无论复用还是新建，传入完整 TASK。等待所有已成功派发的代理返回，不要自己补答。',
  '每个槽位的报告单独一行：ROUTE_'+key+' N ACTION NAME。N 为 1 到 '+count+'；ACTION 为 reuse（成功复用首选）、spawn（成功新建首选）、recovered（成功新建备用）、blocked（明确未派发）、unknown（结果不确定）。前3种只有拿到代理最终回答后才能报告，NAME 必须是实际使用且列出的准确名称；后2种 NAME 写 -。随后原样转发该槽位代理最终回答及其 MEM_/DONE_，失败槽位只报告失败原因，不伪造子代理回答或摘要。'
 ];
}
// Parse a bounded per-turn protocol. Reject duplicate, out-of-list, malformed, or incomplete slots.
// Only validated final answers enter the existing memory parser.
function parseRoutes(raw,key,plan){
 const count=plan.primary.length, marker='ROUTE_'+key+' ';
 const groups=new Map(),bad=new Set();
 let slot=0;
 for(const line of String(raw).replace(/\r\n?/g,'\n').split('\n')){
  const trimmed=line.trim();
  if(trimmed.startsWith('ROUTE_'+key)){
   const m=new RegExp('^'+marker+'([1-4]) (reuse|spawn|recovered|blocked|unknown) ([a-z0-9_]{1,36}|-)$').exec(trimmed);
   slot=m?Number(m[1]):0;
   if(!slot||slot>count){slot=0;continue}
   if(groups.has(slot)){bad.add(slot);slot=0;continue}
   groups.set(slot,{action:m[2],name:m[3],lines:[]});continue;
  }
  if(slot)groups.get(slot).lines.push(line);
 }
 const names=plan.primary.slice(),reports=[],parts=[];
 for(let i=1;i<=count;i++){
  const g=groups.get(i);let action='unknown';
  if(g&&!bad.has(i)){
   const a=g.action;
   const expected=a==='recovered'?plan.alternate[i-1]:plan.primary[i-1];
   if((a==='reuse'||a==='spawn'||a==='recovered')&&g.name===expected&&(a==='reuse'||plan.full)){
    const body=g.lines.join('\n').trim();
    let inNote=false;const visible=body.split('\n').some(l=>{const t=l.trim();if(t==='MEM_'+key||t.startsWith('MEM_'+key+' ')){inNote=true;return false}if(t==='DONE_'+key){inNote=false;return false}return !!t&&!inNote&&!t.startsWith('CHECK_'+key+' ')});
    const toolError=/^(?:Agent errored:|This agent's turn failed\.|派发失败[：:])/im.test(body);
    if(visible&&!toolError){
     action=a;names[i-1]=expected;
     parts.push(marker+i+' '+(a==='reuse'?'reuse':'spawn')+'\n'+body);
    }
   }else if(a==='blocked'&&g.name==='-')action='blocked';
  }
  if(action==='blocked'||action==='unknown')parts.push(marker+i+' unknown\n代理 '+i+(action==='blocked'?'：本轮明确未派发。':'：本轮执行结果未确认，请在原生 Dot 核对，勿自动重发。'));
  reports.push(action);
 }
 const complete=reports.filter(a=>['reuse','spawn','recovered'].includes(a)).length;
 return {answer:parts.join('\n\n'),reports,names,complete};
}
function saveRoutes(session,result){
 const key=String(session.count);
 const existing=session.routing&&typeof session.routing==='object'&&!Array.isArray(session.routing)?session.routing:{};
 session.routing={...existing,[key]:result.names.slice()};
}
module.exports={makePlan,validatePlan,routingInstructions,parseRoutes,saveRoutes};
