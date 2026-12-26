'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const {DatabaseSync}=require('node:sqlite');
const {handle,lanes,denyPath,remoteUrl}=require('../../src/workspace/v7-git.cjs');
test('Git DAG preserves every parent edge and lanes through merge',()=>{
 const rows=lanes([{id:'m',parents:['a','b']},{id:'a',parents:['r']},{id:'b',parents:['r']},{id:'r',parents:[]}]);
 assert.equal(rows[0].edges.length,2);assert.notEqual(rows[0].edges[0].color,rows[0].edges[1].color);assert.equal(rows[2].edges.length,2);assert.equal(rows[3].edges.length,0);
});
test('strict project confinement and HTTPS URL validation',()=>{
 for(const p of ['.git/config','../../other','/tmp/file','secret.txt','auth.json','folder/.env','x\\outside'])assert.equal(denyPath(p),true);
 assert.equal(denyPath('src/main.js'),false);assert.equal(remoteUrl('https://github.com/abc/repo.git'),true);
 for(const u of ['file:///tmp/repo','https://github.com.evil/a/b','https://user@github.com/a/b','https://github.com/a/b?x=y'])assert.equal(remoteUrl(u),false);
});
test('actual local repo: merge DAG, complete history, committed and working diff, selected commit and guards',()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'dotv7-git-')),root=path.join(base,'repo');fs.mkdirSync(root);
 const git=(...args)=>cp.execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const write=(f,s)=>fs.writeFileSync(path.join(root,f),s);
 try{
  git('init','-b','main');git('config','user.name','V7 Tester');git('config','user.email','test@example.invalid');write('a.txt','one\n');git('add','a.txt');git('commit','-m','root');const first=git('rev-parse','HEAD');
  git('switch','-c','branch');write('b.txt','two\n');git('add','b.txt');git('commit','-m','branch');git('switch','main');write('a.txt','main\n');git('commit','-am','main');git('merge','--no-ff','branch','-m','merge');const merged=git('rev-parse','HEAD');
  const dir=path.join(base,'data','studio-index');fs.mkdirSync(dir,{recursive:true});const db=new DatabaseSync(path.join(dir,'local.db'));db.exec('CREATE TABLE repos(name TEXT PRIMARY KEY, root TEXT, rev TEXT)');db.prepare('INSERT INTO repos VALUES(?,?,?)').run('Test',root,merged);db.close();
  const request=(op,extra={})=>handle({repo:'Test',op,...extra},{base});
  assert.deepEqual(request('repos').repos.map(x=>({...x})),[{name:'Test',rev:merged}]);
  const h=request('history');assert.equal(h.rows.length,4);assert.equal(h.rows[0].parents.length,2);assert.equal(h.branch,'main');assert.equal(h.rows[0].edges.length,2);
  assert.equal(request('files',{commit:first}).files[0].file,'a.txt');
  assert.match(request('diff',{commit:first,file:'a.txt'}).diff,/\+one/);
  assert.equal(request('files',{commit:merged}).files[0].file,'b.txt');assert.match(request('diff',{commit:merged,file:'b.txt'}).diff,/\+two/);
  write('a.txt','changed\n');write('new.txt','hello\n');write('auth.json','do not expose');
  assert.deepEqual(request('files',{commit:'work'}).files.map(x=>x.file),['a.txt','new.txt']);
  assert.match(request('diff',{commit:'work',file:'a.txt'}).diff,/\+changed/);assert.match(request('diff',{commit:'work',file:'new.txt'}).diff,/\+hello/);assert.throws(()=>request('diff',{commit:'work',file:'auth.json'}));
  assert.throws(()=>request('commit',{files:['a.txt'],message:'test',expected:merged}),/刷新确认/);
  assert.throws(()=>request('update',{expected:merged,confirm:true}),/不干净/);
  git('add','new.txt');assert.throws(()=>request('commit',{files:['a.txt'],message:'test',expected:merged,confirm:true}),/已有暂存/);git('restore','--staged','new.txt');
  const result=request('commit',{files:['a.txt'],message:'local change',expected:merged,confirm:true});assert.equal(result.ok,true);assert.equal(git('show','-s','--format=%s'),'local change');assert.equal(git('show','--name-only','--format='),'a.txt');assert.match(git('status','--porcelain'),/\?\? new.txt/);
  assert.throws(()=>request('history',{repo:'../../other'}),/有效项目/);
 }finally{fs.rmSync(base,{recursive:true,force:true})}
});
function fixture(base,name,root,rev){
 const dir=path.join(base,'data','studio-index');fs.mkdirSync(dir,{recursive:true});
 const db=new DatabaseSync(path.join(dir,'local.db'));
 try{db.exec('CREATE TABLE IF NOT EXISTS repos(name TEXT PRIMARY KEY, root TEXT, rev TEXT)');db.prepare('INSERT INTO repos VALUES(?,?,?)').run(name,root,rev)}finally{db.close()}
 return (op,extra={})=>handle({repo:name,op,...extra},{base})
}
test('metadata, remote redaction, real ancestry and full commit detail; snapshot tree and protected file reads',()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'dotv71-metadata-')),root=path.join(base,'repo');fs.mkdirSync(root);
 const git=(...args)=>cp.execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const write=(f,s)=>fs.writeFileSync(path.join(root,f),s);
 try{
  git('init','-b','main');git('config','user.name','V7 Tester');git('config','user.email','test@example.invalid');
  fs.mkdirSync(path.join(root,'src'));write('src/a.txt','old\n');write('auth.json','placeholder hidden');write('src/binary.bin',Buffer.from([1,0,2]));write('src/large.txt',Buffer.alloc(512*1024+1,'a'));write('src/private-note.txt','safe');write('src/config.txt','password = "synthetic_not_a_real_credential"');
  fs.symlinkSync('a.txt',path.join(root,'src','link.txt'));
  git('add','.');git('commit','-m','first','-m','full body');const first=git('rev-parse','HEAD');
  git('tag','v1');git('tag','-a','annotated','-m','tag description');git('tag','blobtag',git('rev-parse','HEAD:src/a.txt'));
  git('switch','-c','topic');write('src/a.txt','topic\n');git('commit','-am','topic');const topic=git('rev-parse','HEAD');
  git('switch','main');write('main.txt','main\n');git('add','main.txt');git('commit','-m','main');
  git('merge','--no-ff','topic','-m','merge','-m','explanation paragraph');const merge=git('rev-parse','HEAD');
  git('update-index','--add','--cacheinfo','160000,'+first+',lib/external');git('commit','-m','gitlink');
  const tip=git('rev-parse','HEAD');git('remote','add','origin','https://github.com/example/repo.git');git('remote','add','other','https://placeholder-credential@example.invalid/owner/repo');git('update-ref','refs/remotes/origin/topic',topic);
  write('main.txt','stash text');git('stash','push','-m','saved test');
  const request=fixture(base,'Test',root,tip);
  const m=request('metadata');assert.equal(m.head,tip);assert.equal(m.branch,'main');assert.equal(m.shallow,false);assert.equal(m.branches.find(b=>b.current).name,'main');assert.equal(m.branches.find(b=>b.kind==='remote').sha,topic);
  assert.equal(m.remotes.find(r=>r.name==='origin').url,'https://github.com/example/repo.git');assert.ok(!JSON.stringify(m).includes('placeholder-credential'));
  assert.equal(m.tags.find(t=>t.name==='annotated').sha,first);assert.notEqual(m.tags.find(t=>t.name==='annotated').tagSha,first);assert.equal(m.tags.find(t=>t.name==='blobtag').sha,null);
  assert.equal(m.stashes.length,1);assert.equal(m.submodules[0].file,'lib/external');assert.equal(m.submodules[0].sha,first);
  const h=request('history',{ref:'refs/heads/topic'});assert.deepEqual(h.rows.map(x=>x.id),[topic,first]);assert.equal(h.limited,false);
  const h2=request('history',{ref:merge,limit:2});assert.equal(h2.rows.length,2);assert.equal(h2.limited,true);assert.equal(h2.rows[0].parents.length,2);
  assert.throws(()=>request('history',{ref:'--all'}),/无效/);assert.throws(()=>request('history',{limit:501}),/1–500/);
  const d=request('detail',{commit:merge});assert.equal(d.parents.length,2);assert.equal(d.id,merge);assert.match(d.body,/explanation paragraph/);assert.equal(d.author,'V7 Tester');assert.equal(d.committer,'V7 Tester');assert.ok(!JSON.stringify(d).includes('test@example.invalid'));
  assert.equal(request('detail',{commit:m.stashes[0].id}).id,m.stashes[0].id);assert.throws(()=>request('detail',{commit:'HEAD'}),/无效/);
  const tree=request('tree',{commit:tip});assert.ok(tree.entries.some(x=>x.name==='src'&&x.type==='directory'));assert.ok(!tree.entries.some(x=>x.name==='auth.json'));
  assert.equal(request('tree',{commit:tip,dir:'lib'}).entries[0].type,'submodule');
  const src=request('tree',{commit:first,dir:'src'});assert.ok(!src.entries.some(x=>x.name==='link.txt'));assert.ok(src.entries.some(x=>x.name==='a.txt'&&x.size===4));
  assert.equal(request('preview',{commit:first,file:'src/a.txt'}).text,'old\n');assert.equal(request('preview',{commit:topic,file:'src/a.txt'}).text,'topic\n');
  for(const f of ['auth.json','src/link.txt','src/binary.bin','src/large.txt','src/config.txt','../src/a.txt','lib/external'])assert.throws(()=>request('preview',{commit:tip,file:f}));
  assert.throws(()=>request('tree',{commit:first,dir:'../'}));assert.throws(()=>request('tree',{commit:first,dir:'src/a.txt'}));
 }finally{fs.rmSync(base,{recursive:true,force:true})}
});
test('actual local shallow clone boundary and deepen gate; no real network',()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'dotv71-shallow-')),origin=path.join(base,'origin'),root=path.join(base,'repo');fs.mkdirSync(origin);
 const git=(dir,...args)=>cp.execFileSync('git',['-C',dir,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 try{
  git(origin,'init','-b','main');git(origin,'config','user.name','V7 Tester');git(origin,'config','user.email','test@example.invalid');
  for(let i=0;i<3;i++){fs.writeFileSync(path.join(origin,'file.txt'),String(i));git(origin,'add','file.txt');git(origin,'commit','-m','revision '+i)}
  // file:// transport is used only by the fixture to simulate an actually shallow clone.
  git(base,'-c','protocol.file.allow=always','clone','--depth=1','file://'+origin,root);
  const tip=git(root,'rev-parse','HEAD'),request=fixture(base,'Shallow',root,tip);
  assert.equal(request('history').shallow,true);assert.equal(request('history').rows.length,1);assert.equal(request('metadata').shallow,true);
  const d=request('detail',{commit:tip});assert.equal(d.shallowBoundary,true);assert.equal(d.parents.length,1);assert.throws(()=>request('files',{commit:tip}),/浅克隆边界/);
  assert.throws(()=>request('deepen',{expected:tip,depth:100}),/刷新确认/);assert.throws(()=>request('deepen',{expected:tip,depth:5,confirm:true}),/100–1000/);assert.throws(()=>request('deepen',{expected:tip,depth:100,confirm:true}),/GitHub HTTPS/);
  // Offline native git deepen, validating that our read endpoints now show full parent ancestry.
  git(root,'-c','protocol.file.allow=always','fetch','--deepen=100','--no-recurse-submodules','--no-auto-maintenance','--','origin');
  assert.equal(request('history').shallow,false);assert.equal(request('history').rows.length,3);assert.equal(request('detail',{commit:tip}).shallowBoundary,false);assert.equal(request('files',{commit:tip}).files[0].file,'file.txt');
 }finally{fs.rmSync(base,{recursive:true,force:true})}
});
