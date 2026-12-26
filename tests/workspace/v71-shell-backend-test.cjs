'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {spawn}=require('node:child_process'),{DatabaseSync}=require('node:sqlite');
const {createShell,cleanEnv,inputScript,readyScript}=require('../../src/workspace/v71-shell.cjs');
const fixture=String.raw`
const rl=require('node:readline').createInterface({input:process.stdin});
let cwd=process.cwd(),env='';
const marker=(nonce,exit=0)=>process.stdout.write('\n__DS71_'+nonce+'__|'+exit+'|'+Buffer.from(cwd).toString('base64')+'\n');
rl.on('line',line=>{
 const {nonce,cmd}=JSON.parse(line);
 if(cmd==='hang')return;
 if(cmd==='exit'){process.exit(7);return}
 if(cmd==='set'){cwd+=' /sub';env='preserved'}
 if(cmd==='show')process.stdout.write(env+'\n');
 if(cmd==='big')process.stdout.write('x'.repeat(160000)+'\n');
 if(cmd==='many')for(let i=0;i<600;i++)process.stdout.write(i+'\n');
 if(cmd==='err')process.stderr.write('fixture stderr\n');
 marker(nonce,cmd==='err'?9:0);
});`;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function setup(options={}){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-v71-shell-')),root=path.join(tmp,'repo');fs.mkdirSync(root);
 const dbPath=path.join(tmp,'db'),d=new DatabaseSync(dbPath);d.exec('CREATE TABLE repos(name TEXT,root TEXT)');d.prepare('INSERT INTO repos VALUES(?,?)').run('test',fs.realpathSync(root));d.close();
 const codes=[];let starts=0,kills=0;
 const api=createShell({dbPath,platform:'win32',enabled:true,executableAvailable:()=>true,
  spawnShell(cwd){starts++;return spawn(process.execPath,['-e',fixture],{cwd,env:{PATH:process.env.PATH},stdio:['pipe','pipe','pipe']})},
  killTree(c){kills++;return new Promise(r=>{if(c.exitCode!==null||c.signalCode!==null)return r();c.once('close',r);c.kill()})},
  makeReady:nonce=>JSON.stringify({nonce,cmd:'ready'}),makeInput:(cmd,nonce)=>JSON.stringify({cmd,nonce}),
  announceCode:code=>codes.push(code),readyMs:2000,idleMs:2000,commandMs:2000,...options});
 api.announce();
 const server=http.createServer(async(req,res)=>{if(!await api.handle(req,res,new URL(req.url,'http://localhost')))res.writeHead(404).end()});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 async function req(action,b,token,extra={}){
  const headers={'X-Dot-Studio':'v71','Sec-Fetch-Site':'same-origin',...extra};
  if(token)headers['X-Dot-Shell-Token']=token;
  if(b!==undefined){headers['Content-Type']='application/json';if(!('Origin' in headers))headers.Origin=base}
  const r=await fetch(base+'/api/v71/shell/'+action,{method:b===undefined?'GET':'POST',headers,body:b===undefined?undefined:JSON.stringify(b)});
  return {status:r.status,...await r.json()};
 }
 async function start(overrides={}){return req('start',{repo:'test',kind:'powershell',activationCode:codes.at(-1),...overrides})}
 async function poll(token,cursor=0){return req('poll?cursor='+cursor,undefined,token)}
 async function wait(token,pred){for(let i=0;i<100;i++){const p=await poll(token);if(pred(p))return p;await delay(15)}throw Error('condition not reached')}
 async function close(){await api.shutdown();await new Promise(r=>server.close(r));fs.rmSync(tmp,{recursive:true,force:true})}
 return {root,codes,req,start,poll,wait,close,get starts(){return starts},get kills(){return kills}};
}
test('default off, non-Windows always disabled',async()=>{
 const s=await setup({platform:'linux'});try{assert.equal((await s.req('status')).available,false);assert.equal((await s.start()).status,403);assert.equal(s.starts,0);assert.equal(s.codes.length,0)}finally{await s.close()}
 const t=await setup({enabled:false});try{assert.equal((await t.req('status')).available,false);assert.equal((await t.start()).status,403)}finally{await t.close()}
});
test('manual one-time code, token and origin required; one active shell',async()=>{
 const s=await setup();try{
  assert.equal((await s.start({activationCode:'bad'})).status,403);assert.equal(s.starts,0);
  assert.equal((await s.req('start',{repo:'test',kind:'powershell',activationCode:s.codes[0]},null,{'Origin':'http://evil.test'})).status,403);
  assert.equal((await s.req('status',undefined,null,{'Sec-Fetch-Site':'cross-site'})).status,403);
  const x=await s.start();assert.equal(x.status,200);assert.match(x.token,/^[a-f0-9]{48}$/);assert.equal(s.starts,1);
  assert.equal((await s.start()).status,409);assert.equal((await s.req('input',{command:'show'})).status,403);
  const p=await s.wait(x.token,p=>p.running&&!p.busy);assert.ok(p.entries.some(e=>e.event==='ready'));
  assert.equal((await s.req('stop',{},'bad')).status,403);
  await s.req('stop',{},x.token);await s.wait(x.token,p=>!p.running);
  assert.equal(s.kills,1);assert.equal(s.codes.length,2);assert.notEqual(s.codes[0],s.codes[1]);
  assert.equal((await s.start({activationCode:s.codes[0]})).status,403);
  const y=await s.start();assert.equal(y.status,200);assert.notEqual(x.token,y.token);assert.equal((await s.poll(x.token)).status,403);
 }finally{await s.close()}
});
test('persistent child, cwd and environment, stdout/stderr, exit code, bounded ring',async()=>{
 const s=await setup();try{
  const x=await s.start(),token=x.token;
  await s.wait(token,p=>!p.busy);
  for(const c of ['set','show','err','big','many']){
   const prev=(await s.poll(token)).cursor;
   assert.equal((await s.req('input',{command:c},token)).status,200);
   const p=await s.wait(token,p=>!p.busy&&p.cursor>prev);
   assert.ok(p.entries.some(e=>e.event==='complete'));assert.match(p.cwd,/sub$/);
   if(c==='show')assert.ok(p.entries.some(e=>e.text.includes('preserved')));
   if(c==='err'){assert.equal(p.exitCode,9);assert.ok(p.entries.some(e=>e.stream==='stderr'&&e.text.includes('fixture stderr')))}
   if(c==='big'||c==='many'){assert.ok(p.limited);assert.ok(p.entries.length<=500);assert.ok(p.entries.reduce((n,e)=>n+e.text.length,0)<=128*1024)}
  }
  assert.equal(s.starts,1);
  assert.equal((await s.req('input',{command:'a'.repeat(8193)},token)).status,400);
  assert.equal((await s.req('input',{command:'exit'},token)).status,200);
  const stopped=await s.wait(token,p=>!p.running);assert.equal(stopped.exitCode,7);
 }finally{await s.close()}
});
test('no replay, busy guard, execution timeout and idle timeout',async()=>{
 const s=await setup({idleMs:400,commandMs:100});try{
  let x=await s.start(),token=x.token;await s.wait(token,p=>!p.busy);
  await s.req('input',{command:'hang'},token);assert.equal((await s.req('input',{command:'show'},token)).status,409);
  await s.wait(token,p=>!p.running);assert.equal(s.kills,1);
  x=await s.start();token=x.token;await s.wait(token,p=>!p.busy);
  await s.wait(token,p=>!p.running);assert.equal(s.kills,2);
 }finally{await s.close()}
});
test('explicit environment whitelist and encoded command envelope',()=>{
 assert.deepEqual(cleanEnv({Path:'git',OPENAI_API_KEY:'fake',CODEX_HOME:'fake',GITHUB_TOKEN:'fake',SYSTEMROOT:'win',DOT_STUDIO_SHELL:'1',SHELL:'zsh'}),{Path:'git',SYSTEMROOT:'win'});
 const cmd="Write-Output 'a';\n$env:FOO='bar'";const script=inputScript(cmd,'a'.repeat(48));assert.ok(script.includes(Buffer.from(cmd).toString('base64')));assert.ok(!script.includes(cmd));assert.ok(script.includes('. ([ScriptBlock]::Create'));assert.match(readyScript('test'),/__DS71_test__/);
});
