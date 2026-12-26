'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {snapshot}=require('../../src/workspace/v7-progress.js');
const now=1700000000000;
const current={id:'current',agentName:'研究会话',messages:[{role:'assistant',content:'DO NOT COPY',createdAt:now-1000,meta:{timing:{queue:0,preparation:50,post:100,waiting:4000,polls:2},routes:['continued','rebuilt','unknown']}},{role:'user',content:'secret prompt'}]};
const input={current,health:{ready:true},pending:true,sessions:[{id:'other',agentName:'另一会话'}],jobs:new Map([
 ['current',{id:'current',since:new Date(now-6000).toISOString(),started:now-5000,position:0,stage:'查询失败，正在退避',polls:1,errors:1,nextPollAt:now+29000,lastErrorType:'http_429',retryReason:'retry_after',limit:60000}],
 ['other',{id:'other',since:new Date(now-100).toISOString(),position:1}]
])};

test('snapshot uses actual fields; no body, future inference, fabricated metrics',()=>{
 const x=snapshot(input,now);assert.equal(x.currentActive,true);assert.equal(x.jobs[0].elapsed,6000);assert.equal(x.jobs[0].started,5000);assert.equal(x.jobs[0].next,29);assert.equal(x.jobs[0].retry,'服务端 Retry-After');assert.equal(x.jobs[0].polls,1);assert.equal(x.jobs[1].polls,null);assert.equal(x.jobs[1].started,null);assert.equal(x.jobs[1].next,null);assert.equal(x.jobs[1].name,'另一会话');assert.equal(x.record.previous,true);assert.deepEqual(x.record.modes,['已报告复用','已报告重建','未知']);assert.equal(x.record.timing.queue,0);
 const raw=JSON.stringify(x);assert.ok(!raw.includes('DO NOT COPY'));assert.ok(!raw.includes('secret prompt'));assert.ok(!raw.includes('pendingId'));assert.ok(!raw.includes('percentage'));
});
test('invalid values omitted; zero counters retained; countdown never negative',()=>{
 const x=snapshot({jobs:new Map([['x',{id:'x',since:'no',nextPollAt:now-2000,polls:0,errors:-2,limit:1.2,retryReason:'__proto__',lastErrorType:'unexpected secret'}]])},now);
 assert.equal(x.jobs[0].elapsed,null);assert.equal(x.jobs[0].next,0);assert.equal(x.jobs[0].polls,0);assert.equal(x.jobs[0].errors,null);assert.equal(x.jobs[0].limit,null);assert.equal(x.jobs[0].error,'');assert.equal(x.jobs[0].retry,'');
});
test('historical timings optional, route reports not inferred from requested count',()=>{
 const x=snapshot({current:{count:4,messages:[{role:'assistant',meta:{timing:{polls:'2',waiting:0,queue:NaN},routes:[]}}]}},now);assert.deepEqual(x.record.timing,{waiting:0});assert.deepEqual(x.record.modes,[]);
});
function harness(){
 function node(tag){return {tag,children:[],textContent:'',style:{},classList:{add(){}},setAttribute(){},append(...kids){this.children.push(...kids)},replaceChildren(...kids){this.children=kids;}};}
 const host=node('div'),document={getElementById:id=>id==='v7-progress'?host:null,createElement:node};host.ownerDocument=document;
 const source=fs.readFileSync(require.resolve('../../src/workspace/v7-progress.js'),'utf8');const context=vm.createContext({window:{document,fetch(){throw Error('unexpected network')}},Date:class extends Date{static now(){return now}}});
 vm.runInContext(source,context);const api=context.window.DotStudioProgress;const text=()=>{function all(n){return [n.textContent,...n.children.map(all)].join('\n')};return all(host)};return {host,api,text};
}
test('browser entry: mount and update existing DOM; queue and retry labels and saved reports are visible',()=>{
 const h=harness();h.api.mount(h.host);h.api.update(input);const output=h.text();for(const s of ['研究会话','另一会话','排队 · 前方 1','查询失败，正在退避','29 秒后','http_429','上一条已存档回复','代理 1 · 已报告复用','非实时状态','不新增对远端的查询'])assert.ok(output.includes(s),s);assert.ok(!output.includes('secret prompt'));assert.ok(!output.includes('DO NOT COPY'));
});
test('browser entry: completed, failed, and no activity transitions accurately',()=>{
 const h=harness();h.api.update({current:{...current,failedId:'u'},health:{ready:false},jobs:new Map(),pending:false});assert.ok(h.text().includes('本轮未获得完整回复'));assert.ok(h.text().includes('避免因本地未取得回复而重复执行'));assert.ok(h.text().includes('没有可见的本地活动任务'));
 h.api.update({current:{id:'empty',messages:[]},preparing:true});assert.ok(h.text().includes('正在准备本地输入'));assert.ok(h.text().includes('暂无已保存回复'));
 h.api.update({current:{id:'done',messages:[current.messages[0]]}});assert.ok(h.text().includes('最近回复已保存'));assert.ok(!h.text().includes('上一条已存档回复'));
});

test('routing recovery and partial completion from PR2 visible without implying all completed',()=>{
 const h=harness();h.api.update({current:{messages:[{role:'assistant',meta:{routePartial:true,routes:['recovered','blocked','unknown']}}]}});for(const s of ['名称冲突已恢复','报告未派发','未知','仅确认部分代理完成'])assert.ok(h.text().includes(s),s);
 h.api.update({current:{failedId:'u',failure:'route_unknown',messages:[]}});assert.ok(h.text().includes('代理执行结果未确认'));
});
