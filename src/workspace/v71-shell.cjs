'use strict';
// Manual local-user PowerShell. Deliberately not callable by Dot's remote tool bridge.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawn,execFile}=require('node:child_process'),{StringDecoder}=require('node:string_decoder');
const DB=path.join(__dirname,'data','studio-index','local.db');
const COMMAND_LIMIT=8192,OUTPUT_CHARS=128*1024,OUTPUT_RECORDS=500;
const IDLE_MS=10*60*1000,COMMAND_MS=120*1000,READY_MS=10000;
const random=()=>crypto.randomBytes(24).toString('hex');
function error(message,status=400){throw Object.assign(Error(message),{status})}
function same(a,b){if(typeof a!=='string'||typeof b!=='string'||!(/^[a-f0-9]{48}$/).test(a)||!(/^[a-f0-9]{48}$/).test(b))return false;return crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b))}
function authorize(req){
 const remote=req.socket?.remoteAddress||'';
 if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote)||! /^(127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/i.test(String(req.headers.host||'')))error('仅支持本机连接',403);
 if(req.headers['sec-fetch-site']!=='same-origin'||req.headers['x-dot-studio']!=='v71')error('仅允许本地页面人工操作',403);
 const expected='http://'+req.headers.host;
 if((req.method==='POST'&&req.headers.origin!==expected)||(req.headers.origin&&req.headers.origin!==expected))error('来源不允许',403);
}
async function body(req){
 if(!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type']||'')))error('需要 JSON 请求');
 let size=0;const chunks=[];
 for await(const c of req){size+=c.length;if(size>60000)error('请求过大',413);chunks.push(c)}
 let b;try{b=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{error('JSON 无效')}
 if(!b||typeof b!=='object'||Array.isArray(b))error('JSON 无效');return b;
}
function rootFor(repo,dbPath){
 if(typeof repo!=='string'||!/^([\p{L}\p{N}_-]{1,48})$/u.test(repo))error('项目名无效');
 if(!fs.existsSync(dbPath))error('没有已登记的本地仓库',404);
 const {DatabaseSync}=require('node:sqlite'),d=new DatabaseSync(dbPath,{readOnly:true});
 let row;try{row=d.prepare('SELECT root FROM repos WHERE name=?').get(repo)}finally{d.close()}
 if(!row||!path.isAbsolute(row.root))error('仓库未登记',404);
 try{const r=fs.realpathSync(row.root),st=fs.lstatSync(row.root);
  if(!st.isDirectory()||st.isSymbolicLink()||path.relative(row.root,r)!==''||r===path.parse(r).root||/^\\\\/.test(r))error('仓库路径不可用',403);
  return r;
 }catch(e){if(e.status)throw e;error('仓库路径不可用',404)}
}
function cleanEnv(source=process.env){
 // Case-insensitive explicit allowlist. Never inherit bridge, API, auth or arbitrary user environment variables.
 const names=new Set(['SYSTEMROOT','WINDIR','PATH','PATHEXT','TEMP','TMP','USERPROFILE','HOMEDRIVE','HOMEPATH','LOCALAPPDATA','APPDATA','PROGRAMFILES','PROGRAMFILES(X86)','PROGRAMW6432','PROGRAMDATA','COMSPEC','OS','NUMBER_OF_PROCESSORS','PROCESSOR_ARCHITECTURE']);
 return Object.fromEntries(Object.entries(source).filter(([k,v])=>names.has(k.toUpperCase())&&typeof v==='string'));
}
function powerShellExecutable(){
 const root=process.env.SystemRoot||process.env.SYSTEMROOT||process.env.WINDIR;
 if(!root||!path.win32.isAbsolute(root))return null;
 const exe=path.join(root,'System32','WindowsPowerShell','v1.0','powershell.exe');
 return fs.existsSync(exe)?exe:null;
}
function spawnWindows(cwd){
 return spawn(powerShellExecutable(),['-NoLogo','-NoProfile','-NonInteractive','-Command','-'],{cwd,env:cleanEnv(),stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false});
}
function stopWindows(child){
 return new Promise(resolve=>{
  if(!child?.pid||child.exitCode!==null||child.signalCode!==null)return resolve();
  const root=process.env.SystemRoot||process.env.SYSTEMROOT||process.env.WINDIR;
  const taskkill=path.join(root,'System32','taskkill.exe');
  execFile(taskkill,['/PID',String(child.pid),'/T','/F'],{timeout:5000,windowsHide:true},(err)=>{
   // Fallback only on this ChildProcess handle, never arbitrary process names.
   if(err&&child.exitCode===null&&child.signalCode===null){try{child.kill()}catch{}}
   resolve();
  });
 });
}
const b64=x=>Buffer.from(x,'utf8').toString('base64');
// The nonce is unique per command. Marker uses a full standalone line, UTF-8 path encoded as base64.
// Dot-sourced expression retains user variables, functions, environment and location.
function readyScript(nonce){
 return "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); $OutputEncoding=[Console]::OutputEncoding; [Console]::WriteLine(''); [Console]::WriteLine('__DS71_"+nonce+"__|0|'+[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((Get-Location).Path)))";
}
function inputScript(command,nonce){
 return "try { $global:LASTEXITCODE=$null; . ([ScriptBlock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('"+b64(command)+"')))); if($?) { $__ds71_ec=0 } elseif($null -ne $LASTEXITCODE -and $LASTEXITCODE -ne 0) { $__ds71_ec=$LASTEXITCODE } else { $__ds71_ec=1 } } catch { [Console]::Error.WriteLine($_.ToString()); $__ds71_ec=1 }; [Console]::WriteLine(''); [Console]::WriteLine('__DS71_"+nonce+"__|'+$__ds71_ec+'|'+[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((Get-Location).Path)))";
}
function createShell({
 dbPath=DB,platform=process.platform,enabled=process.env.DOT_STUDIO_SHELL==='1',
 executableAvailable=()=>!!powerShellExecutable(),
 spawnShell=spawnWindows,killTree=stopWindows,makeReady=readyScript,makeInput=inputScript,
 announceCode=(code)=>console.log('[DotChat Studio] 本地 PowerShell 启用码（仅本机手动输入）：'+code),
 now=Date.now,idleMs=IDLE_MS,commandMs=COMMAND_MS,readyMs=READY_MS
}={}){
 const available=platform==='win32'&&enabled&&executableAvailable();
 let session=null,code=available?random():null,announced=false;
 function announce(){if(code&&!announced){announced=true;announceCode(code)}}
 function rotate(){if(available){code=random();announced=false;announce()}}
 function add(s,stream,text,meta={}){
  if(!text&&!meta.event)return;
  // Strip terminal control characters/ANSI, not markup; browser must render textContent only.
  text=String(text).replace(/\x1b\[[0-?]*[ -\/]*[@-~]/g,'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'');
  if(text.length>OUTPUT_CHARS)text=text.slice(-OUTPUT_CHARS);
  const entry={seq:++s.seq,stream,text,...meta};
  s.ring.push(entry);s.chars+=text.length;
  while(s.ring.length>OUTPUT_RECORDS||s.chars>OUTPUT_CHARS){s.chars-=s.ring.shift().text.length}
 }
 function clearTimers(s){clearTimeout(s.deadline);clearTimeout(s.idle);s.deadline=s.idle=null}
 function touch(s){clearTimeout(s.idle);s.lastActivity=now();s.idle=setTimeout(()=>stop(s,'空闲 10 分钟，已停止本地会话'),idleMs);s.idle.unref?.()}
 function deadline(s,ms,text){clearTimeout(s.deadline);s.deadline=setTimeout(()=>stop(s,text),ms);s.deadline.unref?.()}
 function finish(s,why,exitCode=null){
  if(!s.running)return;
  s.running=false;s.busy=false;s.exitCode=Number.isInteger(exitCode)?exitCode:null;
  clearTimers(s);add(s,'system',why,{event:'stopped',exitCode:s.exitCode,cwd:s.cwd});
  rotate();
 }
 async function stop(s,why='已请求停止本地会话'){
  if(!s?.running)return;
  if(s.stopping)return s.stopPromise;
  s.stopRequested=true;s.stopping=true;clearTimers(s);
  s.stopPromise=(async()=>{
   try{await killTree(s.child)}catch{}
   // Do not claim the tree stopped until ChildProcess exit is actually verified.
   if(s.child.exitCode!==null||s.child.signalCode!==null)finish(s,why,s.child.exitCode);
   else if(s.running){s.stopping=false;add(s,'system','停止已请求，尚未确认进程退出；可以再次请求停止');}
   // ChildProcess exit listener handles delayed termination.
  })();
  return s.stopPromise;
 }
 function line(s,stream,l){
  if(stream==='stdout'&&s.busy&&s.pendingNonce){
   const marker='__DS71_'+s.pendingNonce+'__|';
   if(l.startsWith(marker)){
    const m=l.slice(marker.length).match(/^(-?\d{1,12})\|([A-Za-z0-9+/]*={0,2})$/);
    if(m){
     const ec=Number(m[1]);const cwd=Buffer.from(m[2],'base64').toString('utf8');
     if(Number.isSafeInteger(ec)&&cwd.length<=32768&&!/[\x00-\x1f]/.test(cwd)){
      s.cwd=cwd;s.exitCode=ec;s.busy=false;s.pendingNonce=null;clearTimeout(s.deadline);
      const event=s.ready?'complete':'ready';s.ready=true;
      add(s,'system',event==='ready'?'PowerShell 已就绪':'命令已完成',{event,exitCode:ec,cwd});
      touch(s);return;
     }
    }
   }
  }
  add(s,stream,l+'\n');
 }
 function consume(s,stream,chunk){
  const state=s.streams[stream];state.buffer+=state.decoder.write(chunk);
  let idx;while((idx=state.buffer.indexOf('\n'))>=0){const l=state.buffer.slice(0,idx).replace(/\r$/,'');state.buffer=state.buffer.slice(idx+1);line(s,stream,l)}
  if(state.buffer.length>16384){add(s,stream,state.buffer.slice(0,-4096));state.buffer=state.buffer.slice(-4096)}
 }
 function flush(s,stream){
  const state=s.streams[stream];state.buffer+=state.decoder.end();
  if(state.buffer){add(s,stream,state.buffer);state.buffer=''}
 }
 function send(s,script){
  try{s.child.stdin.write(script+'\n',e=>{if(e)stop(s,'PowerShell 输入失败')})}catch{stop(s,'PowerShell 输入失败')}
 }
 function begin(repo,activationCode){
  if(!available)error('未启用本地 PowerShell；需要从本地终端启动客户端',403);
  if(session?.running)error('已经有一个本地 PowerShell 会话运行',409);
  if(!same(code,activationCode))error('本地启用码无效',403);
  const cwd=rootFor(repo,dbPath);
  // Consume one-time code before execution. No automatic retry/replay.
  code=null;announced=false;
  let child;try{child=spawnShell(cwd)}catch{rotate();error('无法启动 PowerShell',500)}
  const s=session={token:random(),id:random(),repo,cwd,child,seq:0,ring:[],chars:0,running:true,busy:true,ready:false,exitCode:null,pendingNonce:random(),streams:{stdout:{decoder:new StringDecoder('utf8'),buffer:''},stderr:{decoder:new StringDecoder('utf8'),buffer:''}}};
  child.stdout.on('data',c=>consume(s,'stdout',c));child.stderr.on('data',c=>consume(s,'stderr',c));
  child.stdin.on('error',()=>stop(s,'PowerShell 输入流失败'));
  child.once('error',()=>finish(s,'PowerShell 启动或进程错误'));
  child.once('close',(ec)=>{flush(s,'stdout');flush(s,'stderr');finish(s,'本地 PowerShell 已退出',ec)});
  deadline(s,readyMs,'PowerShell 启动超时，停止会话');touch(s);
  send(s,makeReady(s.pendingNonce));
  return {token:s.token,sessionId:s.id,cursor:0,cwd:repo,kind:'powershell'};
 }
 function byToken(req){
  if(!session||!same(session.token,req.headers['x-dot-shell-token']))error('会话已失效，请重新手动启用',403);
  return session;
 }
 function json(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data))}
 async function handle(req,res,url){
  const match=url.pathname.match(/^\/api\/v71\/shell\/(status|start|poll|input|stop)$/);
  if(!match)return false;
  try{
   authorize(req);const action=match[1];
   if(req.method!==(['status','poll'].includes(action)?'GET':'POST'))error('方法不允许',405);
   let data;
   if(action==='status'){
    data={available,enabled:!!session?.running,reason:available?'需要本地启用码':platform!=='win32'?'仅支持 Windows PowerShell':'未启用或 PowerShell 不可用'};
   }else if(action==='start'){
    const b=await body(req);if(b.kind!=='powershell')error('仅支持 PowerShell');data=begin(b.repo,b.activationCode);
   }else{
    const s=byToken(req);
    if(action==='poll'){
     const n=Number(url.searchParams.get('cursor')||'0');
     if(!Number.isSafeInteger(n)||n<0||n>s.seq)error('输出位置无效');
     data={entries:s.ring.filter(e=>e.seq>n),cursor:s.seq,running:s.running,busy:s.busy,limited:s.ring.length>0&&n<s.ring[0].seq-1,cwd:s.cwd,exitCode:s.exitCode};
    }else if(action==='stop'){
     await body(req);await stop(s);data={running:s.running};
    }else{
     const b=await body(req);
     if(!s.running||s.stopRequested)error('会话正在停止或已停止',409);
     if(s.busy||!s.ready)error('上一命令尚未完成',409);
     if(typeof b.command!=='string'||!b.command.trim()||b.command.length>COMMAND_LIMIT||b.command.includes('\0'))error('命令为空或过长');
     s.busy=true;s.exitCode=null;s.pendingNonce=random();touch(s);deadline(s,commandMs,'单条命令超过 120 秒，停止会话');
     send(s,makeInput(b.command,s.pendingNonce));data={};
    }
   }
   json(res,200,{ok:true,...data});
  }catch(e){if(!res.headersSent)json(res,e.status||500,{ok:false,error:e.status?e.message:'本地 Shell 操作失败'});}
  return true;
 }
 function shutdown(){return session?.running?stop(session,'本地服务正在关闭'):Promise.resolve()}
 return {handle,announce,shutdown};
}
const singleton=createShell();
module.exports={...singleton,createShell,cleanEnv,readyScript,inputScript};
