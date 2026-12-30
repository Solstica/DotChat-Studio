'use strict';
// Smoke-test actual installed 127.0.0.1 UI and source routes with disposable Git + bridge health stub.
// Copies source only (never config, authentication, or session files), never contacts a remote.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {execFileSync,spawn}=require('node:child_process'),{once}=require('node:events'),{setTimeout:wait}=require('node:timers/promises');
const host=path.resolve(process.argv[2]||'.');
test('installed client: browser routes + actual Git worker + files/console', {timeout:90000},async t=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'dotchat-v7-host-')),root=path.join(base,'ui'),repo=path.join(base,'project');
 fs.mkdirSync(path.join(root,'public'),{recursive:true});fs.mkdirSync(repo);
 const src=['server.mjs','memory.mjs','catalog.mjs','updates.mjs','studio-repo.cjs','route-state.cjs','v7-routes.cjs','v7-files.cjs','v7-git.cjs','v7-worker.cjs','v71-shell.cjs','package.json',
 ...['index.html','context.js','app.js','styles.css','updates.js','favicon.svg','v7-desk.js','v7-desk.css','v7-git.js','v7-git.css','v7-progress.js','v7-progress.css','v71-shell.js','v71-shell.css'].map(x=>'public/'+x)];
 if(fs.existsSync(path.join(host,'studio-v9/host.cjs')))src.push('studio-v9/git.cjs','studio-v9/workspace.cjs','studio-v9/host.cjs','public/studio-v9.js');
 const hasV10=fs.existsSync(path.join(host,'studio-v10/host.cjs'));if(hasV10)src.push(...['host','runtime','resolver','queue','worker','memory','projects'].map(n=>'studio-v10/'+n+'.cjs'));
 for(const f of src){fs.mkdirSync(path.dirname(path.join(root,f)),{recursive:true});fs.copyFileSync(path.join(host,f),path.join(root,f));}
 const env={PATH:process.env.PATH,HOME:base,USERPROFILE:base,TMPDIR:os.tmpdir(),TMP:os.tmpdir(),TEMP:os.tmpdir(),...(process.env.SystemRoot?{SystemRoot:process.env.SystemRoot}:{}),GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',LC_ALL:'C'};
 const run=(a)=>execFileSync('git',['-C',repo,...a],{env,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 run(['init','-b','main']);run(['config','user.name','Fixture']);run(['config','user.email','fixture@invalid.test']);
 fs.writeFileSync(path.join(repo,'README.md'),'# Workspace\n\nBefore.\n');run(['add','README.md']);run(['commit','-m','Start workspace']);
 for(const [name,msg,body] of [
 ['schema.md','Define workspace metadata','# Project schema\n\nLocal data model.\n'],
 ['theme.txt','Unify neutral surface colors','light / ink / border\n'],
 ['design.md','Describe the local workspace layout','# Workspace layout\n\nFile tree and activity.\n'],
 ['guide.md','Add setup guide','# Start\n\nLocal-only example.\n'],
 ['tests.txt','Record the offline verification cases','merge\ndiff\nfile tree\n']]){
   fs.writeFileSync(path.join(repo,name),body);run(['add',name]);run(['commit','-m',msg]);
 }
 run(['tag','v0.6']);run(['update-ref','refs/remotes/origin/main','HEAD']);run(['remote','add','origin','https://github.com/example/studio-demo.git']);
 run(['switch','-c','feature']);fs.writeFileSync(path.join(repo,'notes.txt'),'sample\n');run(['add','notes.txt']);run(['commit','-m','Add notes']);
 fs.writeFileSync(path.join(repo,'examples.txt'),'examples\n');run(['add','examples.txt']);run(['commit','-m','Add offline demo examples']);run(['switch','main']);fs.writeFileSync(path.join(repo,'readme2.txt'),'file\n');run(['add','readme2.txt']);run(['commit','-m','Add second file']);run(['merge','--no-ff','feature','-m','Merge sample']);
 fs.writeFileSync(path.join(repo,'README.md'),'# Workspace\n\nAfter.\nBrowse selected commits and inspect diffs.\nChanges stay local until you decide to share.\n');
 execFileSync(process.execPath,['studio-repo.cjs','index','Sample',repo],{cwd:root,env,stdio:'pipe'});
 const bridge=http.createServer((req,res)=>{assert.equal(req.url,'/health');res.setHeader('content-type','application/json');res.end(JSON.stringify({ok:true,service:'dot-subagent-server',supportsPerRequestOptions:true}))});bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 const tmp=http.createServer();tmp.listen(0,'127.0.0.1');await once(tmp,'listening');const port=tmp.address().port;await new Promise(r=>tmp.close(r));
 const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...env,DOT_SUPER_UPDATES:'off',UI_PORT:String(port),DOT_PORT:String(bridge.address().port),DOT_SERVER_SCRIPT:path.join(base,'unused'),CODEX_AUTH_PATH:path.join(base,'unused')},stdio:'ignore'});
 t.after(async()=>{if(child.exitCode===null&&child.signalCode===null){const ended=once(child,'exit');child.kill();await ended}await new Promise(r=>{bridge.close(r);bridge.closeAllConnections()});fs.rmSync(base,{recursive:true,force:true,maxRetries:5})});
 const url='http://127.0.0.1:'+port;
 for(let i=0;i<150;i++){try{if((await fetch(url+'/api/health')).ok)break}catch{}await wait(30)}
 const api=async(route,body,expect=200,headers={'X-Dot-Studio':'v7','Content-Type':'application/json'})=>{const r=await fetch(url+route,body?{method:'POST',headers,body:JSON.stringify(body)}:{});const j=await r.json();assert.equal(r.status,expect,JSON.stringify(j));return j};
 let head;
 await t.test('HTML entry serves all 6 CSS/JS assets and preserves host scripts',async()=>{
  const s=await (await fetch(url)).text();for(const f of src.filter(x=>x.startsWith('public/')&&!x.endsWith('.html'))){const rel='/'+f.slice(7);const r=await fetch(url+rel);assert.equal(r.status,200,rel);if(f.includes('/v7-')||f.includes('/v71-'))assert.ok(s.includes(rel),rel)}
  const app=await (await fetch(url+'/app.js')).text();assert.match(app,/DotStudioProgress\?\.update/);assert.match(app,/DotV71Legacy/);assert.doesNotMatch(app,/open.id='dsopen'/);assert.match(app,/data-k="course"/);assert.match(app,/回看与分支/);assert.match(app,/data-k="files"/);assert.match(app,/function fill6/);assert.ok(s.indexOf('/v7-progress.js')<s.indexOf('/app.js'))
 });
 await t.test('color lanes encode actual merge; worktree diff uses source bytes',async()=>{
  assert.equal((await api('/api/v7/git',{op:'repos'})).repos[0].name,'Sample');
  const h=await api('/api/v7/git',{op:'history',repo:'Sample'});head=h.head;const merge=h.rows.find(x=>x.parents.length===2);assert.equal(merge.id,head);assert.equal(merge.edges.length,2);assert.notEqual(...merge.edges.map(x=>x.color));
  const work=await api('/api/v7/git',{op:'files',repo:'Sample',commit:'work'});assert.ok(work.files.some(x=>x.file==='README.md'));
  assert.match((await api('/api/v7/git',{op:'diff',repo:'Sample',file:'README.md',commit:'work'})).diff,/\+After\./);
 });
 await t.test('rich Git detail, references, snapshot tree and restricted local shell',async()=>{
  const meta=await api('/api/v7/git',{op:'metadata',repo:'Sample'});assert.equal(meta.shallow,false);assert.ok(meta.branches.some(x=>x.name==='feature'));
  const detail=await api('/api/v7/git',{op:'detail',repo:'Sample',commit:head});assert.equal(detail.id,head);assert.equal(detail.parents.length,2);assert.equal(detail.author,'Fixture');
  const tree=await api('/api/v7/git',{op:'tree',repo:'Sample',commit:head,dir:''});assert.ok(tree.entries.some(x=>x.name==='README.md'));
  const preview=await api('/api/v7/git',{op:'preview',repo:'Sample',commit:head,file:'README.md'});assert.match(preview.text,/Before/);assert.doesNotMatch(preview.text,/After/);
  const shell=await fetch(url+'/api/v71/shell/status',{headers:{'X-Dot-Studio':'v71','Sec-Fetch-Site':'same-origin'}});assert.equal(shell.status,200);assert.equal((await shell.json()).available,false);
  await api('/api/v7/git',{op:'deepen',repo:'Sample',expected:head,depth:500},400);
 });
 await t.test('read live files, preview + narrow console through original HTTP server',async()=>{
  assert.ok((await api('/api/v7/files?repo=Sample')).entries.some(x=>x.name==='notes.txt'));
  assert.match((await api('/api/v7/file?repo=Sample&path=README.md')).body,/After/);
  assert.match((await api('/api/v7/console',{repo:'Sample',command:'git branch'})).output,/feature/);
  assert.equal((await api('/api/v7/console',{repo:'Sample',command:'pwd'})).output,'/');
  await api('/api/v7/git',{op:'repos'},403,{'Content-Type':'application/json'});
 });
 if(process.env.V71_CHROME)await t.test('real desktop Chromium, single workbench and all tabs', {timeout:45000},()=>{
  const args=[path.join(__dirname,'v71-browser-test.py'),url,head,process.env.V71_CHROME];
  if(process.env.V71_SCREENSHOTS)args.push(process.env.V71_SCREENSHOTS);
  execFileSync(process.env.V71_PYTHON||'python3',args,{timeout:42000,stdio:'inherit'});
 });
 await t.test('local commit needs explicit consent and precise HEAD; other files untouched',async()=>{
  fs.writeFileSync(path.join(repo,'other.txt'),'leave this untracked\n');
  const payload={op:'commit',repo:'Sample',files:['README.md'],message:'Commit just checked README',expected:head};
  await api('/api/v7/git',payload,400);await api('/api/v7/git',{...payload,confirm:true,expected:'1'.repeat(40)},400);
  const r=await api('/api/v7/git',{...payload,confirm:true});assert.equal(r.ok,true);
  assert.notEqual(run(['rev-parse','HEAD']),head);assert.equal(run(['diff-tree','--no-commit-id','--name-only','-r','HEAD']),'README.md');assert.match(run(['status','--short']),/\?\? other.txt/);
 });
});
