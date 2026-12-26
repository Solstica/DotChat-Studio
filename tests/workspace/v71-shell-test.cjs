'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../../src/workspace/v71-shell.js'),'utf8');
function harness({enabled=true,failInput=false,stopUnconfirmed=false}={}){
  let timerId=0,seq=0,started=false,busy=false,err=false,stopCount=0;
  const jobs=new Map(),calls=[],controls={},events={},timers=new Map(),sessionToken='fixture-token-abc',activationCode='fixture-code-secret';
  class El{
    constructor(tag){this.tagName=tag;this.children=[];this.parent=null;this.events={};this.style={};this.dataset={};this.className='';this.textContent='';this.value='';this.checked=false;this.disabled=false;this.scrollTop=this.scrollHeight=this.clientHeight=0;}
    append(...xs){for(const x of xs){this.children.push(x);if(x&&typeof x==='object')x.parent=this;}}
    replaceChildren(...xs){this.children=[];this.textContent='';this.append(...xs)}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)}
    get firstChild(){return this.children[0]}
    addEventListener(name,h){this.events[name]=h}
    setAttribute(k,v){this[k]=v}
    focus(){}
    setSelectionRange(){}
    fire(ev,more={}){if(this.disabled&&['click','input','change','keydown'].includes(ev))return;return this.events[ev]?.({isTrusted:true,preventDefault(){},...more})}
  }
  const root=new El('main');const document={createElement:tag=>new El(tag)};root.ownerDocument=document;
  const json=(obj,status=200)=>({ok:status===200,status,json:async()=>obj});
  const fakeFetch=async(path,opts)=>{
    const body=opts.body?JSON.parse(opts.body):undefined;calls.push({path,opts,body});
    assert.equal(opts.headers['X-Dot-Studio'],'v71');
    if(path==='/api/v71/shell/status')return json({ok:true,available:enabled,enabled:false});
    if(path==='/api/v71/shell/start'){
      assert.equal(body.activationCode,activationCode);assert.equal(body.repo,'Repo');assert.equal(body.kind,'powershell');started=true;busy=true;return json({ok:true,token:sessionToken,sessionId:'fixture-session',cursor:0,cwd:'Repo',kind:'powershell'});
    }
    assert.equal(opts.headers['X-Dot-Shell-Token'],sessionToken);
    if(path.startsWith('/api/v71/shell/poll')){
      assert.ok(!path.includes(sessionToken));busy=false;
      return json({ok:true,running:started,busy:false,entries:[{seq:++seq,stream:err?'stderr':'stdout',text:err?'fixture error text':'<b>literal output</b>'},{seq:++seq,stream:'system',event:'complete',cwd:'C:/Example',exitCode:err?1:0,text:'done'}],cursor:seq,cwd:'C:/Example',exitCode:err?1:0});
    }
    if(path==='/api/v71/shell/input'){busy=true;err=failInput;if(failInput)throw new Error('simulated network failure');return json({ok:true})}
    if(path==='/api/v71/shell/stop'){if(!stopUnconfirmed)started=false;stopCount++;return json({ok:true,running:started})}
    throw Error('Unexpected endpoint');
  };
  const win={document,fetch:fakeFetch,setTimeout(fn,ms){const id=++timerId;timers.set(id,{fn,ms});return id},clearTimeout(id){timers.delete(id)},addEventListener(name,h){events[name]=h},removeEventListener(name){delete events[name]}};
  vm.runInNewContext(source,{window:win,AbortController,AbortSignal,WeakMap,Error,Number,JSON,String,encodeURIComponent});
  const api=win.DotV71Shell.mount(root,{getRepo:()=> 'Repo'});
  const inspect=()=>{function walk(x){if(typeof x!=='object')return;controls[x.className]??=x;if(x.tagName==='button')controls[x.textContent]=x;if(x.tagName==='input'&&x.type==='checkbox')controls.consent=x;for(const child of x.children)walk(child)}walk(root)};inspect();
  const wait=async()=>{for(let i=0;i<8;i++)await Promise.resolve()};
  const tick=async()=>{const next=[...timers.entries()].filter(([,x])=>x.ms<=5000).sort((a,b)=>a[1].ms-b[1].ms)[0];assert.ok(next,'next poll must exist');timers.delete(next[0]);next[1].fn();await wait()};
  const unlock=async()=>{await wait();controls.consent.checked=true;controls.consent.fire('change');controls['v71-sh-activation'].value=activationCode;controls['v71-sh-activation'].fire('input');await controls['启用终端'].fire('click');await wait();await tick()};
  const allText=()=>{const all=x=>[x.textContent||'',...x.children.filter(c=>typeof c==='object').map(all)].join('\n');return all(root)};
  return {root,controls,calls,api,events,wait,tick,unlock,allText,token:sessionToken,activationCode,get stopCount(){return stopCount}};
}
test('default OFF; unavailable local enablement prevents start and all commands',async()=>{const h=harness({enabled:false});await h.wait();assert.equal(h.calls.length,1);assert.match(h.allText(),/默认未启用/);assert.equal(h.controls['启用终端'].disabled,true);assert.equal(h.controls['运行命令'].disabled,true);assert.equal(h.controls['v71-sh-input'].disabled,true);assert.equal(h.controls['v71-sh-activation'].type,'password')});
test('explicit consent and activation; trusted start only; no token or activation in UI output',async()=>{const h=harness();await h.wait();assert.equal(h.controls['启用终端'].disabled,true);h.controls.consent.checked=true;h.controls.consent.fire('change');h.controls['v71-sh-activation'].value=h.activationCode;h.controls['v71-sh-activation'].fire('input');await h.controls['启用终端'].fire('click',{isTrusted:false});assert.equal(h.calls.length,1);await h.controls['启用终端'].fire('click');await h.wait();await h.tick();assert.equal(h.controls['v71-sh-activation'].value,'');assert.match(h.allText(),/<b>literal output<\/b>/);assert.match(h.allText(),/PS C:\/Example >/);assert.ok(!h.allText().includes(h.token));assert.ok(!h.allText().includes(h.activationCode));assert.equal(h.controls['运行命令'].disabled,true)});
test('multiline command in one POST, manual Ctrl+Enter, history, monitor and manual stop',async()=>{const h=harness();await h.unlock();const input=h.controls['v71-sh-input'];input.value='$x = 1\nSet-Location example\n$x';input.fire('input');assert.equal(h.controls['运行命令'].disabled,false);await input.fire('keydown',{key:'Enter',ctrlKey:true});await h.wait();assert.equal(h.calls.filter(x=>x.path.endsWith('/input')).length,1);assert.equal(h.calls.find(x=>x.path.endsWith('/input')).body.command,'$x = 1\nSet-Location example\n$x');await h.tick();input.fire('keydown',{key:'ArrowUp',altKey:true});assert.equal(input.value,'$x = 1\nSet-Location example\n$x');assert.match(h.allText(),/上次退出 0/);await h.controls['停止会话'].fire('click');assert.equal(h.stopCount,1);assert.match(h.allText(),/已停止 PowerShell/);assert.equal(input.disabled,true);assert.equal(input.value,'')});
test('uncertain command submission is not retried; only reads occur; stderr is shown',async()=>{const h=harness({failInput:true});await h.unlock();let input=h.controls['v71-sh-input'];input.value='Write-Output example';input.fire('input');await h.controls['运行命令'].fire('click');assert.match(h.allText(),/命令提交结果未确认/);await h.tick();assert.equal(h.calls.filter(x=>x.path.endsWith('/input')).length,1);assert.match(h.allText(),/fixture error text/);assert.match(h.allText(),/上次退出 1/)});
test('pagehide cleans up with capability only in request header, no automatic start',async()=>{const h=harness();await h.unlock();h.events.pagehide();await h.wait();const stop=h.calls.find(x=>x.path.endsWith('/stop'));assert.ok(stop);assert.equal(stop.opts.keepalive,true);assert.equal(stop.opts.headers['X-Dot-Shell-Token'],h.token);assert.equal(h.calls.filter(x=>x.path.endsWith('/start')).length,1);assert.equal(h.controls['运行命令'].disabled,true)});

test('stop request accepted but process exit unconfirmed remains active and reports uncertainty',async()=>{const h=harness({stopUnconfirmed:true});await h.unlock();await h.controls['停止会话'].fire('click');assert.match(h.allText(),/进程退出尚未确认/);assert.equal(h.controls['停止会话'].disabled,false);assert.equal(h.controls['启用终端'].disabled,true);assert.ok(!h.allText().includes('已停止 PowerShell 会话。'))});
