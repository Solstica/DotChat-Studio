'use strict';
// Exact previously-generated trace overlay fixture; only patch() is called.
function dxReason(e){
 const known=['ECONNRESET','ECONNREFUSED','ETIMEDOUT','EAI_AGAIN','ENOTFOUND','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET','UND_ERR_HEADERS_TIMEOUT','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','SELF_SIGNED_CERT_IN_CHAIN','ERR_TLS_CERT_ALTNAME_INVALID','TimeoutError','AbortError','SyntaxError','TypeError','ReferenceError','EACCES','ENOENT','ENOSPC','bridge','timeout','route_unknown','route_blocked','login','unconfirmed','cooldown'];
 const msg=String(e?.message||e||'');
 return [e?.cause?.code,e?.code,e?.reason,e?.name].find(x=>known.includes(x))||
 (/unauthorized/i.test(msg)?'local-auth':/timeout|timed out/i.test(msg)?'timeout':/no file id|invalid image/i.test(msg)?'attachment':/invalid json|unexpected token/i.test(msg)?'parse':/marker|correlat/i.test(msg)?'correlation':/empty|no reply/i.test(msg)?'empty':/cooldown|retry.after/i.test(msg)?'cooldown':'other');
}
function traceV2(role){
 const {channel}=process.getBuiltinModule('node:diagnostics_channel');
 const fs=process.getBuiltinModule('node:fs'),path=process.getBuiltinModule('node:path');
 const f=path.join(path.dirname(process.argv[1]),'logs','bridge-check-v2.log');
 const inflight=new WeakMap();
 function write(stage,status=0,ms=0,kind='-'){
  try{
   if(fs.existsSync(f)&&fs.statSync(f).size>2097152)return;
   fs.appendFileSync(f,[new Date().toISOString(),role,stage,Number.isInteger(status)?status:0,ms,kind].join(' ')+'\n')
  }catch{}
 }
 function on(name,fn){channel(name).subscribe(data=>{try{fn(data)}catch{}})}
 on('undici:request:create',({request:r})=>{
  const p=r.path.split('?')[0];
  const stage=p.endsWith('/ask')?'local.ask':p.endsWith('/health')?null:p.endsWith('/prepare')?'remote.prepare':p.endsWith('/files')?'remote.upload':p.endsWith('/messages')?(r.method==='POST'?'remote.send':'remote.poll'):role==='bridge'?'remote.other':null;
  if(stage){inflight.set(r,{stage,t:Date.now()});if(stage!=='remote.poll')write(stage+'.start')}
 });
 on('undici:request:headers',({request:r,response})=>{
  const x=inflight.get(r);if(x)write(x.stage,response.statusCode,Date.now()-x.t)
 });
 on('undici:request:error',({request:r,error})=>{
  const x=inflight.get(r);if(x)write(x.stage,0,Date.now()-x.t,dxReason(error))
 });
 on('http.server.request.start',({request:r,response})=>{
  if(r.url.split('?')[0]!=='/ask')return;
  const t=Date.now();write('bridge.in');response.once('finish',()=>write('bridge.out',response.statusCode,Date.now()-t))
 });
 write('started')
}
function patch(s,i){
 if(s.includes('/*dot-trace-v2*/'))throw Error('Already patched');
 const code='\n/*dot-trace-v2*/\n;(()=>{'+dxReason.toString()+';('+traceV2.toString()+')("'+(i?'bridge':'ui')+'")})();\n';
 const prefix=s.match(/^\uFEFF?(?:#![^\n]*\n)?(?:\s*["']use strict["'];)?/);
 const n=prefix[0].length;
 return s.slice(0,n)+code+s.slice(n)
}

module.exports=patch;
