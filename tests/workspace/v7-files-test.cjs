'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {execFileSync}=require('node:child_process');
const {DatabaseSync}=require('node:sqlite');
const {createHandler}=require('../../src/workspace/v7-files.cjs');
let tmp,base,server,root;
const git=(...args)=>execFileSync('git',['-C',root,...args],{stdio:'ignore'});
before(async()=>{
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-v7-test-'));
 root=path.join(tmp,'repo');fs.mkdirSync(root);fs.mkdirSync(path.join(root,'src'));
 fs.writeFileSync(path.join(root,'README.md'),'hello 世界');
 fs.writeFileSync(path.join(root,'src','index.js'),'const x = 1;\n');
 fs.writeFileSync(path.join(root,'.env'),'hidden value');
 fs.writeFileSync(path.join(root,'auth.json'),'{}');
 fs.writeFileSync(path.join(root,'config.local.json'),'{}');
 fs.writeFileSync(path.join(root,'big.md'),Buffer.alloc(512*1024+1));
 fs.writeFileSync(path.join(root,'binary.txt'),Buffer.from([0,1,2]));
 fs.writeFileSync(path.join(root,'sensitive.md'),'password = "fake-example-not-real"');
 fs.writeFileSync(path.join(tmp,'outside.md'),'outside');
 fs.symlinkSync(path.join(tmp,'outside.md'),path.join(root,'linked.md'),'file');
 fs.linkSync(path.join(tmp,'outside.md'),path.join(root,'hard.md'));
 fs.symlinkSync(tmp,path.join(root,'linkdir'),'junction');
 git('init');git('add','README.md','src/index.js');git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-m','initial');
 const dbPath=path.join(tmp,'registry.db'),db=new DatabaseSync(dbPath);
 db.exec('CREATE TABLE repos(name TEXT PRIMARY KEY,root TEXT,rev TEXT,n INTEGER,at INTEGER)');
 db.prepare('INSERT INTO repos VALUES(?,?,?,?,?)').run('demo',fs.realpathSync(root),'dummy',2,1);
 db.close();
 const handle=createHandler({dbPath});
 server=http.createServer(async(req,res)=>{
  if(!await handle(req,res,new URL(req.url,'http://localhost')))res.writeHead(404).end();
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{await new Promise(r=>server.close(r));fs.rmSync(tmp,{recursive:true,force:true});});
async function get(endpoint,rel='',repo='demo',headers){const r=await fetch(base+'/api/v7/'+endpoint+'?'+new URLSearchParams({repo,path:rel}),{headers});return [r.status,await r.json()]}
async function run(command,rel='',headers={}){const r=await fetch(base+'/api/v7/console',{method:'POST',headers:{'Content-Type':'application/json','X-Dot-Studio':'v7',...headers},body:JSON.stringify({repo:'demo',path:rel,command})});return [r.status,await r.json()]}
test('actual endpoint lists registered files, skips credentials and links',async()=>{
 const [status,x]=await get('files');assert.equal(status,200);assert.deepEqual(x.entries.map(y=>y.name),['src','big.md','binary.txt','README.md','sensitive.md']);assert.equal(x.entries[0].type,'dir');
});
test('actual endpoint reads UTF-8 from relative path',async()=>{
 assert.deepEqual((await get('file','src/index.js'))[1].body,'const x = 1;\n');
 assert.equal((await get('file','README.md'))[1].body,'hello 世界');
});
test('unregistered repo, traversal, drive, hidden, linked and hardlinked reads refused',async()=>{
 assert.equal((await get('files','','missing'))[0],404);
 for(const p of ['../outside.md','C:/abc.md','/README.md','src\\index.js','.env','auth.json','linked.md','hard.md','linkdir/outside.md','config.local.json'])assert.ok((await get('file',p))[0]>=400,p);
});
test('limits and sensitive-text detection',async()=>{
 assert.equal((await get('file','big.md'))[0],413);
 assert.equal((await get('file','binary.txt'))[0],415);
 assert.equal((await get('file','sensitive.md'))[0],403);
});
test('console useful, stays relative to current path',async()=>{
 assert.equal((await run('pwd','src'))[1].output,'/src');
 assert.equal((await run('cd src'))[1].path,'src');
 assert.equal((await run('cd ..','src'))[1].path,'');
 assert.equal((await run('cat "index.js"','src'))[1].output,'const x = 1;\n');
 assert.equal((await run('cat ../README.md','src'))[1].output,'hello 世界');
 assert.match((await run('ls'))[1].output,/src\//);
 assert.match((await run('git log'))[1].output,/initial/);
 assert.equal((await run('git branch'))[0],200);
 assert.doesNotMatch((await run('git status'))[1].output,/\.env|auth\.json/);
});
test('no arbitrary commands, cross-origin or unsupported method',async()=>{
 for(const c of ['cd ..','cat ../outside.md','git config --list','git status; whoami','powershell','npm install','cat auth.json','ls | more'])assert.ok((await run(c))[0]>=400,c);
 assert.equal((await run('pwd','',{'X-Dot-Studio':'x'}))[0],403);
 assert.equal((await get('files','','demo',{'Origin':'http://evil.example'}))[0],403);
 assert.equal((await get('files','','demo',{'Sec-Fetch-Site':'cross-site'}))[0],403);
 assert.equal((await fetch(base+'/api/v7/console')).status,405);
 assert.equal((await fetch(base+'/unmatched')).status,404);
});
