'use strict'
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto')
const hash=s=>crypto.createHash('sha256').update(s).digest('hex')
const read=f=>fs.readFileSync(f,'utf8')
const root=process.cwd(),file='data/studio-v6-backup/manifest.json',snapshot='data/studio-v6-backup/previous.json'
const manifest=JSON.parse(read(file)),before={},after={}
cp.execFileSync(process.execPath,[path.join(__dirname,'test.cjs')],{stdio:'inherit'})
for(const f of ['public/app.js','studio-repo.cjs']){
 const x=before[f]=read(f)
 if(hash(x)!==manifest[f].hash)throw Error('Local modifications: '+f)
 const eol=x.includes('\r\n')?'\r\n':'\n'
 const src=read(path.join(__dirname,f==='public/app.js'?'workspace.js':f)).replace(/\r?\n/g,eol)
 if(f==='public/app.js'){
  const a=x.indexOf(' function changes(old,newer){'),b=x.indexOf(' setInterval(tick,1000);return {readDocs',a)
  if(a<0||b<a||!src.startsWith(' function changes(old,newer){'))throw Error('Missing workspace boundaries')
  after[f]=x.slice(0,a)+src+x.slice(b)
 }else after[f]=src
 cp.execFileSync(process.execPath,['--check'],{input:after[f]})
 manifest[f].hash=hash(after[f])
}
before[file]=read(file);after[file]=JSON.stringify(manifest)
fs.writeFileSync(snapshot,JSON.stringify(before))
try{for(const f in after)fs.writeFileSync(f,after[f])}catch(e){for(const f in before)fs.writeFileSync(f,before[f]);throw e}
console.log('Updated workspace and indexer')
