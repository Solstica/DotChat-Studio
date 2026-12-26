'use strict';
const vm=require('node:vm'),{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(process.argv[2]||'.');
const original=fs.readFileSync(path.join(dir,'public/app.js'),'utf8');
const src=original.replace(/\r\n/g,'\n');
const single=(start,end)=>{
 const a=src.indexOf(start),b=src.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a,"missing extracted frontend anchors "+start);
 return src.slice(a,b)
};
const code=[
 single("  function imageButtonHtml(img) {","\n  function "),
 single("  function renderAttachments() {","\n  function updateComposerState()"),
 single("  async function sendMessage(e) {","\n  /* ------------------------------------------------------------------------ */"),
 single("  function readAsDataUrl(file) {","\n  function waitLabel(job)"),
 single("  async function addFiles(fileList) {","\n  let lastImageFocus"),
 "function bindFixture(){",
 single("    els.input.addEventListener('paste',","\n    document.querySelector('.composer-tools')"),
 "}",
 "globalThis.fn={bindFixture,renderAttachments,addFiles,sendMessage,imageButtonHtml};"
].join("\n");
const zipBytes=Buffer.from('UEsDBBQAAAAAAAAAIQBbgIuIBAAAAAQAAAAIAAAAZGF0YS5iaW4A/wqAUEsBAhQDFAAAAAAAAAAhAFuAi4gEAAAABAAAAAgAAAAAAAAAAAAAAIABAAAAAGRhdGEuYmluUEsFBgAAAAABAAEANgAAACoAAAAAAA==','base64');
const zip=(name='archive.zip',type='application/zip')=>new File([zipBytes],name,{type});
const png=new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR42mP8z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','base64')],'test.png',{type:'image/png'});
function harness(){
 const listeners={};let serial=0;
 function el(n,attrs={}){
  return {hidden:false,value:'',innerHTML:'',...attrs,addEventListener(event,cb){(listeners[n+'.'+event]??=[]).push(cb)},setAttribute(){},
   classList:{add(){},remove(){}},click(){},focus(){}}
 }
 const els={attachStrip:el('strip'),input:el('input'),fileInput:el('picker',{accept:'image/*',files:[]}),attachBtn:el('attach'),
             composer:el('composer'),composerError:el('error')};
 const state={config:{},current:{id:'abcdef23',messages:[]},health:{ready:true},attachments:[],submitting:false,pending:false,preparing:false,error:''};
 const docs=[],requests=[];
 class Reader{readAsDataURL(f){f.arrayBuffer().then(buf=>{this.result='data:'+f.type+';base64,'+Buffer.from(buf).toString('base64');this.onload()})}}
 class Img{naturalWidth=1;naturalHeight=1;set src(value){queueMicrotask(()=>this.onload())}}
 const context=vm.createContext({
   Blob,File,FileReader:Reader,Image:Img,Buffer,Uint8Array,MAX_IMAGES:8,MAX_IMAGE_EDGE:1600,
   state,els, uid:()=>String(++serial),esc:s=>String(s??'').replace(/[&<>"]/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[x])),
   busy:()=>state.preparing||state.submitting||state.pending,document:{querySelector:()=>el('dropZone')},
   studio:{readDocs:async list=>docs.push(...list)},ctxInspector:{prepare:()=>({history:[]})},
   toast(){},autoGrow(){},updateHealthUi(){},updateComposerState(){},remember(){},cacheSending(){},saveTextDraft(){},renderAll(){},scrollThreadBottom(){},
   clearSending(){},trackReply(){},refreshSessions:async()=>{},setTimeout(){},
   api:async(url,options)=>{requests.push([url,JSON.parse(options.body)]);return {session:state.current}}
 });
 vm.runInContext(code,context,{filename:'actual-v6-zip-fragments.cjs'});
 context.fn.bindFixture();
 async function event(name,payload={}){
   for(const cb of listeners[name]||[])await cb({preventDefault(){},...payload});
   // Paste callback is fire-and-forget; allow final asynchronous attachment decode.
   for(let i=0;i<10&&state.preparing;i++)await new Promise(r=>setImmediate(r));
 }
 return {state,els,docs,requests,event,fn:context.fn}
}
test('ZIP picker accepts; valid file bytes intact and safe removable chip; no outgoing request',async()=>{
 const h=harness();
 assert.match(h.els.fileInput.accept,/\.zip/);
 h.els.fileInput.files=[zip('项目.ZIP','')];
 await h.event('picker.change');
 assert.equal(h.state.attachments.length,1);const a=h.state.attachments[0];
 assert.equal(a.kind,'zip');assert.equal(a.mime,'application/zip');assert.equal(a.name,'项目.ZIP');
 assert.deepEqual(Buffer.from(a.dataUrl.split(',')[1],'base64'),zipBytes);
 assert.match(h.els.attachStrip.innerHTML,/ZIP/);assert.doesNotMatch(h.els.attachStrip.innerHTML,/<img /);
 assert.equal(h.requests.length,0);
 await h.event('strip.click',{target:{closest:()=>({dataset:{remove:'0'}})}});
 assert.equal(h.state.attachments.length,0);assert.equal(h.els.attachStrip.hidden,true);
});
test('ZIP drop plus ordinary text and PNG: text stays preview and two binary files compose mock request',async()=>{
 const h=harness();
 const note=new File(['local note'],'local.md',{type:'text/plain'});
 await h.event('dropZone.drop',{dataTransfer:{files:[zip('drop.zip','application/x-zip-compressed'),note,png]}});
 assert.equal(h.docs.length,1);assert.equal(h.docs[0],note);
 assert.equal(h.state.attachments.length,2);assert.equal(h.state.attachments[1].mime,'image/png');
 assert.match(h.els.attachStrip.innerHTML,/ZIP/);assert.match(h.els.attachStrip.innerHTML,/<img /);
 h.els.input.value='fake question';
 await h.fn.sendMessage({preventDefault(){}});
 assert.equal(h.requests.length,1);const [url,body]=h.requests[0];
 assert.equal(url,'/api/sessions/abcdef23/messages');assert.equal(body.text,'fake question');
 assert.equal(body.images.length,2);const z=body.images[0];
 assert.equal(z.kind,'zip');assert.deepEqual(Buffer.from(z.dataUrl.split(',')[1],'base64'),zipBytes);
 assert.equal(body.images[1].kind,undefined);
 assert.ok(!JSON.stringify(body).includes('local note'));
 assert.match(h.fn.imageButtonHtml(z),/ZIP/);assert.doesNotMatch(h.fn.imageButtonHtml(z),/<img /);
});
test('file signature, per-file limit, path-like name rejected without network',async()=>{
 const h=harness();
 for (const bad of [new File(['bad'],'bad.zip',{type:'application/zip'}),new File([Buffer.alloc(8*1024*1024+1)],'large.zip'),zip('../path.zip')]){
  h.els.fileInput.files=[bad];await h.event('picker.change');
  assert.equal(h.state.attachments.length,0);assert.match(h.state.error,/ZIP/);
 }
 assert.equal(h.requests.length,0);
});
test('paste supports ZIP without altering text-only paste',async()=>{
 const h=harness();
 await h.event('input.paste',{clipboardData:{items:[{kind:'file',getAsFile:()=>zip('pasted.zip')}]}});
 assert.equal(h.state.attachments.length,1);assert.equal(h.state.attachments[0].name,'pasted.zip');
 await h.event('input.paste',{clipboardData:{items:[{kind:'string',type:'text/plain',getAsFile:()=>null}]}});
 assert.equal(h.state.attachments.length,1);
});

