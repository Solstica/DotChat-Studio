'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-check-'))
try{
 const call=(cmd,...args)=>cp.execFileSync(cmd,args,{cwd:tmp,encoding:'utf8'})
 const git=(...args)=>call('git',...args)
 fs.copyFileSync(path.join(__dirname,'studio-repo.cjs'),path.join(tmp,'studio-repo.cjs'))
 const repo=require(path.join(tmp,'studio-repo.cjs'))
 git('init','-q');fs.mkdirSync(path.join(tmp,'notes'))
 const write=(f,s)=>fs.writeFileSync(path.join(tmp,f),s)
 write('notes/课件.md','#### 热力学\n熵\n## 填空\n1. 变量__\n答案：\n1. 温度')
 write('notes/A.txt','exercise');write('auth.json','{}');write('demo.js','a\nb')
 git('add','notes','auth.json','demo.js');git('-c','user.name=Local','-c','user.email=test@example.org','commit','-qm','test')
 call(process.execPath,'studio-repo.cjs','index','Demo',tmp)
 const rev=git('rev-parse','HEAD').trim(),opts={repo:'Demo',rev}
 assert.deepEqual(repo.browse(opts).files,['demo.js','notes/A.txt','notes/课件.md'])
 write('demo.js','changed')
 assert.equal(repo.browse({...opts,file:'demo.js'}).body,'a\nb')
 for(const file of ['auth.json','../demo.js','not-tracked'])assert.throws(()=>repo.browse({...opts,file}))
 assert.throws(()=>repo.browse({...opts,rev:'HEAD'}))
 const docs=repo.course(opts).course
 assert.equal(docs.length,2);assert.equal(docs[0].cards[0].body,'exercise')
 assert.equal(docs[1].cards[0].title,'热力学');assert.equal(docs[1].cards[1].body,'温度')
 const ui=fs.readFileSync(path.join(__dirname,'workspace.js'),'utf8')
 const {changes,report}=Function(ui.slice(0,ui.indexOf(' const make='))+';return {changes,report}')()
 for(const [a,b] of [['a\nb','b\na'],['','1'],['x',''],['xx\nxx','xx'],['x\n','x']]){
  const rows=changes(a,b)
  for(const [skip,expected] of [['+',a],['-',b]])assert.equal(rows.filter(x=>x[0]!==skip).map(x=>x[3]).join('\n'),expected)
 }
 assert.throws(()=>changes('x\n'.repeat(3000),'a\n'.repeat(3000)))
 assert.deepEqual(report([{role:'user',content:'abc'},{role:'assistant',content:'abc',meta:{timing:{post:34,queue:'xyz',token:'private'}}}]),[{chars:3,post:34}])
 console.log('PASS · Git snapshots, file boundaries, review cards, diff, metrics')
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
