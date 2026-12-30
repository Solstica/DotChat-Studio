// Runs production frontend JS in a deterministic simulated DOM with no network.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../src/workspace/v7-git.js'),'utf8');
const A='a'.repeat(40),B='b'.repeat(40),C='c'.repeat(40);
function harness(workspace=false){
 const calls=[],confirmations=[];
 class E{
  constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.dataset={};this.listeners={};this.style={setProperty(){}};this.hidden=false;this.disabled=false;this.className='';this._value='';this._text='';this.namespaceURI='http://www.w3.org/2000/svg';this.classList={add:x=>{if(!this.className.split(' ').includes(x))this.className+=' '+x},remove:x=>{this.className=this.className.split(' ').filter(y=>y!==x).join(' ')},toggle:(x,b)=>b?this.classList.add(x):this.classList.remove(x)}}
  get value(){return this._value||(this.tagName==='select'?this.children[0]?.value||'':'')}
  set value(v){this._value=v}
  set textContent(x){this._text=String(x);this.children=[]}
  get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
  append(...xs){for(const x of xs){if(x.tagName==='#fragment'){this.append(...x.children);continue}if(x.parentElement)x.remove();x.parentElement=this;this.children.push(x)}}
  prepend(...xs){for(const x of xs){if(x.parentElement)x.remove();x.parentElement=this}this.children.unshift(...xs)}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(x=>x!==this);this.parentElement=null}
  replaceChildren(...xs){for(const c of this.children)c.parentElement=null;this.children=[];this._text='';this.append(...xs)}
  setAttribute(k,v){this.attrs[k]=String(v)}
  getAttribute(k){return this.attrs[k]}
  addEventListener(k,v){(this.listeners[k]??=[]).push(v)}
  removeEventListener(k,v){this.listeners[k]=(this.listeners[k]||[]).filter(f=>f!==v)}
  getBoundingClientRect(){return {height:220}}
  get clientHeight(){return 500}
  scrollIntoView(){}
  querySelectorAll(selector){const match=x=>{if(selector.startsWith('.'))return x.className.split(' ').includes(selector.slice(1));if(selector==='input:checked')return x.tagName==='input'&&x.checked;const m=/^\[data-(\w+)(?:="([^"]+)")?\]$/.exec(selector);if(m)return m[2]===undefined?x.dataset[m[1]]!==undefined:x.dataset[m[1]]===m[2];return false};return all(this).slice(1).filter(match)}
  querySelector(s){return this.querySelectorAll(s)[0]}
  async click(){if(this.disabled)return;await this.onclick?.({preventDefault(){}});await settle()}
 }
 const all=n=>[n,...n.children.flatMap(all)],host=new E('section');
 const rows=[{id:A,subject:'Merge stable feature',refs:'HEAD -> main, tag: v1.2',author:'Lin',date:'2026-01-01T10:00:00Z',width:2,lane:0,active:[0],incoming:1,color:0,edges:[{from:0,to:0,color:0},{from:0,to:1,color:1}]},{id:B,subject:'Fix parser',refs:'topic',author:'Xu',date:'2025-12-31T12:00:00Z',width:2,lane:1,active:[0,1],incoming:2,color:1,edges:[{from:1,to:0,color:1}]}];
 const doc={createElement:t=>new E(t),createElementNS:(_,t)=>new E(t),createDocumentFragment:()=>new E('#fragment')};
 const w=workspace?{DotV10CurrentSession:'aaaaaaaa'}:{};
 const fake=async(url,opt)=>{
  const outer=JSON.parse(opt.body),b=outer.op==='git-view'?{...outer.gitOp,hostId:outer.hostId}:outer;calls.push(b);
  assert.equal(url,outer.op==='git-view'?'/api/v9/workspace':'/api/v7/git');assert.equal(opt.headers['X-Dot-Studio'],outer.op==='git-view'?'v9':'v7');
  if(outer.op==='git-view'&&b.op==='history'){const id=b.hostId==='aaaaaaaa'?A:B;return {ok:true,json:async()=>({branch:'chat/'+b.hostId,head:id,rev:id,shallow:false,limited:false,changes:[],rows:[{...rows[0],id,refs:'HEAD -> chat/'+b.hostId}]})}}
  if(outer.op==='git-view'&&b.op==='metadata')return {ok:true,json:async()=>({branches:[{name:'chat/'+b.hostId,kind:'local',sha:b.hostId==='aaaaaaaa'?A:B,current:true}],remotes:[],tags:[],stashes:[],submodules:[]})};
  let j;switch(b.op){
   case'repos':j={repos:[{name:'demo'}]};break;
   case'history':j={branch:'main',head:A,rev:A,shallow:true,limited:b.limit<500,changes:[{file:'demo.js'}],rows:b.ref===B?[rows[1]]:rows};break;
   case'metadata':j={branches:[{name:'main',sha:A,kind:'local',current:true},{name:'topic',sha:B,kind:'local'},{name:'origin/main',sha:A,kind:'remote'}],remotes:[{name:'origin',url:'https://github.com/example/demo.git'}],tags:[{name:'v1.2',sha:A}],stashes:[{id:C,ref:'stash@{0}',subject:'WIP'}],submodules:[{file:'docs',sha:C}]};break;
   case'files':j={files:[{file:'demo.js',status:' M'}]};break;
   case'diff':j={diff:'@@ -1 +1 @@\n-old\n+new'};break;
   case'detail':j={id:b.commit,parents:[C],author:'Xu',committer:'Lin',date:'2025-12-31T12:00:00Z',committerDate:'2025-12-31T12:20:00Z',subject:'Fix parser',body:'Complete message',shallowBoundary:true};break;
   case'tree':j={entries:b.dir?[{name:'README.md',path:'docs/README.md',type:'file',size:32}]:[{name:'docs',path:'docs',type:'directory'}]};break;
   case'preview':j={text:'<script>literal</script>',size:24};break;
   case'deepen':j={ok:true,shallow:false};break;
   default:throw Error('unexpected '+b.op);
  }return {ok:true,json:async()=>j};
 };
 vm.runInNewContext(workspace?require('../../src/v10/git-patch.cjs').frontend(source):source,{document:doc,window:w,fetch:fake,confirm:x=>{confirmations.push(x);return true}});
 w.DotV7Git.mount(host);
 const find=f=>all(host).find(f),button=t=>find(x=>x.tagName==='button'&&x.textContent===t),cls=c=>find(x=>x.className.split(' ').includes(c));return {host,calls,confirmations,find,button,cls,w};
}
async function settle(){for(let i=0;i<40;i++)await Promise.resolve()}
test('real Git frontend loads refs/history, searches without dropping rows, switches details and snapshot tree, explicitly deepens',async()=>{
 const h=harness();await settle();
 assert.ok(h.cls('vg-banner').textContent.includes('浅克隆'));assert.equal(h.cls('vg-log').children.length,3);
 assert.ok(h.cls('vg-nav').textContent.includes('origin/main'));
 assert.ok(h.cls('vg-nav').textContent.includes('stash@{0}'));
 const search=h.find(x=>x.tagName==='input'&&x.type==='search');search.value='parser';search.oninput();assert.equal(h.cls('vg-log').children.length,3);assert.ok(h.find(x=>x.dataset.commit===B).className.includes('vg-match'));
 await h.find(x=>x.dataset.nav==='ref:topic').click();assert.ok(h.calls.some(x=>x.op==='history'&&x.ref===B));assert.ok(h.cls('vg-commit-info').textContent.includes('Complete message'));assert.ok(h.cls('vg-commit-info').textContent.includes('浅克隆边界'));
 await h.button('Changes').click();await h.button('demo.js').click();assert.ok(h.cls('vg-diff').textContent.includes('+new'));assert.equal(h.cls('vg-diff').children[2].dataset.line,'add');
 await h.button('File Tree').click();await h.button('▸  docs').click();await h.button('·  README.md').click();assert.ok(h.cls('vg-tree-preview').textContent.includes('<script>literal</script>'));assert.ok(h.calls.some(x=>x.op==='preview'&&x.commit===B&&x.file==='docs/README.md'));
 await h.button('显示更多').click();assert.ok(h.calls.some(x=>x.op==='history'&&x.limit===500));
 await h.button('历史加深').click();assert.equal(h.confirmations.length,1);assert.ok(h.calls.some(x=>x.op==='deepen'&&x.expected===A&&x.depth===500&&x.confirm===true))
});

test('V10 Git view defaults to current chat, changes binding when switching chats, and explicit ordinary repo is retained',async()=>{
 const h=harness(true);await settle();const select=h.find(x=>x.tagName==='select');assert.equal(select.value,'@workspace');assert.match(h.cls('vg-banner').textContent,/chat\/aaaaaaaa/);
 h.w.DotV7Git.setSession('bbbbbbbb');await settle();assert.equal(select.value,'@workspace');assert.match(h.cls('vg-banner').textContent,/chat\/bbbbbbbb/);assert.doesNotMatch(h.cls('vg-banner').textContent,/aaaaaaaa/);
 assert.ok(h.calls.some(x=>x.op==='history'&&x.hostId==='bbbbbbbb'));
 select.value='demo';await select.onchange();await settle();assert.equal(select.value,'demo');assert.match(h.cls('vg-banner').textContent,/main/);assert.ok(h.calls.some(x=>x.op==='history'&&x.repo==='demo'));
 h.w.DotV7Git.setSession('aaaaaaaa');await settle();assert.equal(select.value,'@workspace');assert.match(h.cls('vg-banner').textContent,/chat\/aaaaaaaa/);
});
