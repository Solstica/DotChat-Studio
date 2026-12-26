'use strict';
const {fork}=require('node:child_process'),path=require('node:path');
const files=require('./v7-files.cjs');
let workers=0; const mutating=new Set(), limit=3;
const readOps=new Set(['repos','history','files','diff','metadata','detail','tree','preview']),writeOps=new Set(['clone','update','commit','deepen']);
const error=(message,status)=>Object.assign(new Error(message),{status});
function respond(res,status,data){if(res.destroyed||res.writableEnded)return;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))}
function worker(body){
 const key=String(body.repo||'').toLowerCase(),write=writeOps.has(body.op);
 if(workers>=limit||mutating.has(key))throw error('项目正忙，请稍后手动刷新，不会自动重试。',409);
 if(write)mutating.add(key);workers++;
 return new Promise((resolve,reject)=>{
  let child,timer,completed=false;
  const done=(err,result)=>{if(completed)return;completed=true;clearTimeout(timer);workers--;if(write)mutating.delete(key);if(err)reject(err);else resolve(result)};
  try{
   const allow=new Set(['PATH','PATHEXT','WINDIR','SYSTEMROOT','SYSTEMDRIVE','COMSPEC','TEMP','TMP','TMPDIR','LANG','LC_ALL','USERPROFILE','HOME']);
   const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>allow.has(k.toUpperCase())));
   child=fork(path.join(__dirname,'v7-worker.cjs'),[],{cwd:__dirname,env,execArgv:[],silent:true,windowsHide:true,stdio:['ignore','ignore','ignore','ipc']});
   timer=setTimeout(()=>{child.kill();done(error(write?'操作结果未确认，请手动刷新检查，勿直接重试。':'Git 查询超时，请稍后刷新。',504))},210000);
   child.once('error',()=>done(error('本地 Git 工作进程无法启动。',503)));
   child.once('exit',()=>done(error(write?'操作结果未确认，请手动核对仓库状态。':'Git 工作进程已退出。',503)));
   child.once('message',m=>m?.ok===true?done(null,m.value):done(error(typeof m?.message==='string'?m.message:'Git 操作失败。',400)));
   child.send(body,e=>{if(e){child.kill();done(error('无法启动 Git 操作。',503))}});
  }catch{child?.kill();done(error('本地 Git 工作进程不可用。',503))}
 });
}
async function handle(req,res,url){
 if(!url.pathname.startsWith('/api/v7/'))return false;
 if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)){respond(res,403,{ok:false,error:'仅允许本机连接。'});return true}
 if(await files.handle(req,res,url))return true;
 if(url.pathname!=='/api/v7/git')return false;
 try{
  const host=String(req.headers.host||'');
  if(!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host)||req.headers.origin&&req.headers.origin!=='http://'+host||req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))throw error('仅允许本机同源请求。',403);
  if(req.method!=='POST')throw error('方法不允许。',405);
  if(req.headers['x-dot-studio']!=='v7'||!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw error('请从 Studio 工作区操作。',403);
  const chunks=[];let n=0;for await(const c of req){n+=c.length;if(n>32768)throw error('请求过大。',413);chunks.push(c)}
  let data;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw error('JSON 无效。',400)}
  if(!data||!readOps.has(data.op)&&!writeOps.has(data.op))throw error('未知操作。',400);
  if(writeOps.has(data.op)&&data.confirm!==true)throw error('请确认此次写入。',400);
  respond(res,200,await worker(data));
 }catch(e){respond(res,e.status||500,{ok:false,error:e.status?e.message:'Git 操作未完成。'})}
 return true;
}
module.exports={handle};
