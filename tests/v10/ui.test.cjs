// Production frontend JS, simulated browser DOM and local HTTP responses; no network.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../src/v10/ui.js'),'utf8');
async function settle(){for(let i=0;i<40;i++)await Promise.resolve()}
function harness(){
 const calls=[],confirms=[],observers=[],responses=[];let permitted=true;
 class E{
  constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.dataset={};this.listeners={};this.style={};this.hidden=false;this.disabled=false;this.className='';this.value='';this._text=''}
  get textContent(){return this._text+this.children.map(c=>c.textContent).join(' ')}
  set textContent(x){this._text=String(x);this.children=[]}
  append(...c){for(const x of c){x.parentElement=this;this.children.push(x)}}
  prepend(...c){for(const x of c)x.parentElement=this;this.children.unshift(...c)}
  replaceChildren(...c){this._text='';this.children=[];this.append(...c)}
  setAttribute(k,v){this.attrs[k]=String(v)}
  addEventListener(k,v){(this.listeners[k]??=[]).push(v)}
  async event(k){if(this.disabled)return;for(const fn of this.listeners[k]||[])await fn({target:this});await settle()}
  async click(){return this.event('click')}
  match(s){if(s==='[hidden]')return this.hidden;if(s==='#v7-desk')return this.id==='v7-desk';if(s.startsWith('[')){const k=s.slice(6,-1).replace(/-([a-z])/g,(_,x)=>x.toUpperCase());return k in this.dataset}return this.tagName===s}
  closest(s){return this.match(s)?this:this.parentElement?.closest(s)||null}
  querySelectorAll(s){return all(this).slice(1).filter(x=>x.match(s))}
  querySelector(s){return this.querySelectorAll(s)[0]}
 }
 const all=x=>[x,...x.children.flatMap(all)],host=new E('div'),desk=new E('aside');desk.id='v7-desk';desk.hidden=true;desk.append(host);
 const fixture=(id)=>({initialized:true,settings:{enabled:true,mode:'local',project:'p'},session:{id:'test-'+id,title:'Synthetic session '+id,branch:'chat/abc',project:'p',remote_confirmed:false,pending:3},queue:{state:'LOCAL_SAVED',pending:3},context:{mode:'D',provided_reference:false,confirmed_agent_read:false,user_chars:42},memories:[{id:'mem1',key:'<script>literal</script>',scope:'session',status:'active',value:3.6,unit:'um',source:{role:'user',message_id:'m3'},supersedes:'old'},{id:'mem2',key:'candidate',scope:'project',status:'candidate',value:'example'}]});
 const fake=async(url,opt)=>{const b=JSON.parse(opt.body);assert.equal(url,'/api/v9/workspace');assert.equal(opt.headers['X-Dot-Studio'],'v9');calls.push(b);
  if(responses.length){const p=responses.shift();if(p)return await p}
  return {ok:true,json:async()=>fixture(b.hostId)};
 };
 const document={createElement:t=>new E(t),visibilityState:'visible',addEventListener(k,v){if(k==='visibilitychange')observers.push(v)}};
 const window={confirm:x=>{confirms.push(x);return permitted}},MutationObserver=class{constructor(fn){observers.push(fn)}observe(){}};
 vm.runInNewContext(source,{window,document,MutationObserver,fetch:fake,AbortSignal});
 const api=window.DotV9Workspace;api.mount(host);
 const show=async()=>{desk.hidden=false;for(const fn of observers)fn();await settle()};
 const hide=async()=>{desk.hidden=true;for(const fn of observers)fn();await settle()};
 return {host,calls,confirms,fixture,api,show,hide,responses,allow:x=>permitted=x,find:f=>all(host).find(f),button:t=>all(host).find(x=>x.tagName==='button'&&x.textContent===t),notify:()=>observers.forEach(fn=>fn())};
}
test('V10 hidden desk never reads, opening reads once; context does not claim an unverified read',async()=>{
 const h=harness();h.api.setSession('1');await settle();assert.equal(h.calls.length,0);
 await h.show();assert.equal(h.calls.length,1);assert.match(h.host.textContent,/本地已保存/);
 assert.match(h.host.textContent,/未提供/);h.notify();await settle();assert.equal(h.calls.length,1);
 await h.button('上下文').click();assert.match(h.host.textContent,/未核实/);assert.match(h.host.textContent,/42/);
 await h.hide();h.api.setSession('2');await settle();assert.equal(h.calls.length,1);
 await h.show();assert.equal(h.calls[1].hostId,'2');assert.equal(h.calls.length,2)
});
test('V10 memory search is local, HTML stays text, review needs confirmation and refreshes actual state',async()=>{
 const h=harness();h.api.setSession('1');await h.show();await h.button('记忆').click();
 assert.match(h.host.textContent,/<script>literal<\/script>/);assert.equal(h.find(x=>x.tagName==='script'),undefined);
 assert.match(h.host.textContent,/m3/);const search=h.find(x=>x.type==='search');search.value='candidate';await search.event('input');
 assert.equal(h.calls.length,1);assert.ok(!h.host.textContent.includes('<script>literal</script>'));
 h.allow(false);await h.button('确认').click();assert.equal(h.calls.length,1);
 h.allow(true);await h.button('确认').click();
 assert.equal(h.calls[1].op,'review');assert.equal(h.calls[1].id,'mem2');assert.equal(h.calls[1].confirm,true);
 assert.equal(h.calls[2].op,'status');
});
test('V10 settings default local, validate private repo before authorization; no credentials in request',async()=>{
 const h=harness();h.api.setSession('1');await h.show();await h.button('设置').click();
 h.allow(false);await h.button('保存设置').click();assert.equal(h.calls.length,1);assert.equal(h.confirms.length,1);
 const mode=h.find(x=>x.tagName==='select');mode.value='background';h.allow(true);await h.button('保存设置').click();assert.equal(h.calls.length,1);
 const repo=h.find(x=>x.attrs['aria-label']==='私人 GitHub 仓库');repo.value='https://example.com/secret';await h.button('保存设置').click();assert.equal(h.calls.length,1);
 repo.value='fixture/private';await h.button('保存设置').click();assert.equal(h.calls[1].op,'configure');assert.equal(h.calls[1].mode,'background');assert.equal(h.calls[1].repo,'fixture/private');assert.equal(h.calls[1].confirm,true);assert.equal(h.calls[2].op,'status')
});
test('V10 stale session response never paints another session, refreshes switched visible session',async()=>{
 const h=harness();let release;h.responses.push(new Promise(r=>release=r));h.api.setSession('old');await h.show();
 h.api.setSession('new');await settle();release({ok:true,json:async()=>h.fixture('old')});await settle();
 assert.equal(h.calls.length,2);assert.equal(h.calls[1].hostId,'new');assert.match(h.host.textContent,/Synthetic session new/);assert.doesNotMatch(h.host.textContent,/Synthetic session old/)
});
test('V10 failure never repeats action, user sees unverified status',async()=>{
 const h=harness();h.api.setSession('1');await h.show();h.responses.push(Promise.resolve({ok:false,json:async()=>({error:'mock error'})}));await h.button('立即同步').click();
 assert.equal(h.calls.length,2);assert.equal(h.calls[1].op,'sync');assert.match(h.host.textContent,/mock error/);assert.match(h.host.textContent,/不会自动重试/)
});
