'use strict';
// Real Windows-only protocol check on an isolated temporary cwd, never the user's Git repo.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn,execFileSync}=require('node:child_process'),{createInterface}=require('node:readline'),{once}=require('node:events');
const {readyScript,inputScript,cleanEnv}=require('../../src/workspace/v71-shell.cjs');
test('actual Windows PowerShell 5.1: persistent cwd and env + native Git + exit', {skip:process.platform!=='win32',timeout:30000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'ds71-powershell-'));fs.mkdirSync(path.join(root,'sub'));
 const sys=process.env.SystemRoot||process.env.WINDIR,ps=path.join(sys,'System32','WindowsPowerShell','v1.0','powershell.exe');
 const child=spawn(ps,['-NoLogo','-NoProfile','-NonInteractive','-Command','-'],{cwd:root,env:cleanEnv(),stdio:['pipe','pipe','pipe'],shell:false,windowsHide:true});
 const close=once(child,'close');let active=null;
 t.after(async()=>{if(child.exitCode===null&&child.signalCode===null){try{execFileSync(path.join(sys,'System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{timeout:5000,windowsHide:true,stdio:'ignore'})}catch{child.kill()}}await close.catch(()=>{});fs.rmSync(root,{recursive:true,force:true,maxRetries:5})});
 child.stderr.on('data',()=>{});child.stdin.on('error',()=>{});
 createInterface({input:child.stdout}).on('line',line=>{
  if(!active)return;const mark='__DS71_'+active.nonce+'__|';if(line.startsWith(mark)){const [code,loc]=line.slice(mark.length).split('|');active.resolve({code:Number(code),cwd:Buffer.from(loc,'base64').toString('utf8'),output:active.lines.join('\n')});active=null;}else active.lines.push(line)
 });
 async function run(nonce,script){return await Promise.race([new Promise((resolve,reject)=>{active={nonce,lines:[],resolve};child.stdin.write(script+'\n',err=>{if(err)reject(err)})}),new Promise((_,reject)=>{const tm=setTimeout(()=>reject(Error('PowerShell completion marker not received')),4000);tm.unref()})])}
 assert.equal((await run('smoke_ready',readyScript('smoke_ready'))).code,0);
 assert.equal((await run('smoke_1',inputScript("Set-Location sub\n$env:STUDIO_V71_TEST='ok'\n$testVar=17",'smoke_1'))).code,0);
 const result=await run('smoke_2',inputScript("Write-Output ($env:STUDIO_V71_TEST + ':' + $testVar)\ngit --version",'smoke_2'));
 assert.equal(path.basename(result.cwd),'sub');assert.match(result.output,/ok:17/);assert.match(result.output,/git version/i);assert.equal(result.code,0);
 const failed=await run('smoke_3',inputScript("cmd.exe /d /c exit 7",'smoke_3'));assert.notEqual(failed.code,0);
});
