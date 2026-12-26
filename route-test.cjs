'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),r=require('./route-state.cjs');
const base='s_123456789abc',k='1234567890abcdef',next='fedcba0987654321';
const session={count:1},p=r.makePlan(session,base,k),tag='ROUTE_'+k+' ';
const line=(i,action,name,body='')=>tag+i+' '+action+' '+name+'\n'+body;
test('legacy exact mapping, one unique fallback per slot, bound to session and count',()=>{
 a.equal(p.primary[0],base);a.equal(p.alternate[0],base+'_g'+k+'_1_1');
 a.equal(p.alternate[0].length,36);
 const q=r.makePlan({count:2},base,k);a.equal(new Set([...q.primary,...q.alternate]).size,4);
 a.throws(()=>r.validatePlan({...p,alternate:['wrong']},base,k,1));
 a.throws(()=>r.validatePlan({...p,primary:['s_000000000000']},base,k,1));
 a.throws(()=>r.validatePlan(p,base,next,1));
});
test('explicit collision fallback instruction, one attempt, no uncertain replay',()=>{
 const t=r.routingInstructions(p,'model','high',k).join('\n');
 a.match(t,/already exists/);a.match(t,/一次/);a.match(t,/绝不重派/);
 const q=r.makePlan(session,base,k,false);
 a.match(r.routingInstructions(q,'model','high',k).join('\n'),/禁止新建/);
 a.equal(r.parseRoutes(line(1,'recovered',q.alternate[0],'bad'),k,q).complete,0);
});
test('reuse remains stable; recovered mapping persists; next turn reuses new name',()=>{
 const first=r.parseRoutes(line(1,'reuse',base,'answer'),k,p);
 a.equal(first.complete,1);a.deepEqual(first.names,[base]);
 const result=r.parseRoutes(line(1,'recovered',p.alternate[0],'answer\nMEM_'+k+'\nnote\nDONE_'+k),k,p);
 a.deepEqual(result.reports,['recovered']);a.match(result.answer,/ 1 spawn\nanswer/);
 const s={count:1};r.saveRoutes(s,result);
 const reload=JSON.parse(JSON.stringify(s)),other=r.makePlan(reload,base,next);
 a.equal(other.primary[0],p.alternate[0]);a.notEqual(other.alternate[0],other.primary[0]);
});
test('blocked or unconfirmed never produces a confirmed answer or updates name',()=>{
 for(const [action,name] of [['blocked','-'],['unknown','-'],['unknown',base],['recovered','s_000000000000'],['spawn',p.alternate[0]],['reuse',base]]){
  const v=r.parseRoutes(line(1,action,name,action==='reuse'?'':'fake error'),k,p);
  a.equal(v.complete,0);a.deepEqual(v.names,[base]);a.doesNotMatch(v.answer,/fake error/);
 }
});
test('duplicate, missing name, wrong nonce, wrong slot, and summary-only are unconfirmed',()=>{
 for(const raw of [line(1,'reuse',base,'one')+'\n'+line(1,'reuse',base,'two'),tag+'1 spawn\nanswer',line(2,'reuse',base,'answer'),line(1,'reuse',base,'MEM_'+k+'\nnote\nDONE_'+k),line(1,'reuse',base,'answer').replace(k,next),line(1,'spawn',base,'Agent errored: model unsupported'),line(1,'spawn',base,"This agent's turn failed.")]){
  a.equal(r.parseRoutes(raw,k,p).complete,0);
 }
});
test('partial success preserves failed slot identity and does not re-run successful slots',()=>{
 const q=r.makePlan({count:2},base,k);
 const v=r.parseRoutes(line(1,'recovered',q.alternate[0],'answer')+'\n'+line(2,'blocked','-','failed'),k,q);
 a.equal(v.complete,1);a.deepEqual(v.names,[q.alternate[0],q.primary[1]]);a.deepEqual(v.reports,['recovered','blocked']);
 a.match(v.answer,/代理 2：本轮明确未派发/);
 const s={count:2};r.saveRoutes(s,v);s.count=1;a.equal(r.makePlan(s,base,next).primary[0],base);
 s.count=2;a.equal(r.makePlan(s,base,next).primary[0],q.alternate[0]);
});
