'use strict'
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto')
const {patchApp}=require('./zip-frontend.cjs')
const {patchServer,patchBridge}=require('./zip-backend.cjs')
const hash=s=>crypto.createHash('sha256').update(s).digest('hex')
const read=f=>fs.readFileSync(f,'utf8')
const file='data/studio-v6-backup/manifest.json',snap='data/studio-v6-backup/zip-sync-v1.json'
const targets=['public/app.js','studio-repo.cjs','server.mjs','dot_subagent_server.cjs']
const apply=(s,fn)=>{const eol=s.includes('\r\n')?'\r\n':'\n';return fn(s.replace(/\r\n/g,'\n')).replace(/\r?\n/g,eol)}
function workspace(s){
 const a=s.indexOf(' function changes(old,newer){'),b=s.indexOf(' setInterval(tick,1000);return {readDocs',a)
 const w=read(path.join(__dirname,'workspace.js')).replace(/\r\n/g,'\n')
 if(a<0||b<a||!w.startsWith(' function changes(old,newer){'))throw Error('Missing workspace boundaries')
 return s.slice(0,a)+w+s.slice(b)
}
function main(){
 const mode=process.argv[2]||'--apply'
 if(process.argv.length>3||!['--check','--apply','--undo'].includes(mode))throw Error('Usage: node sync.cjs [--check|--undo]')
 if(!fs.existsSync(file))throw Error('请先关闭服务，在已安装 Studio V6 的客户端根目录运行；这里没有找到 V6 清单。')
 const current=Object.fromEntries([...targets,file].map(k=>[k,read(k)])),manifest=JSON.parse(current[file])
 for(const f of targets)if(manifest[f]?.hash!==hash(current[f]))throw Error('Local modifications: '+f+'（未覆盖）')
 const after={}
 if(mode==='--undo'){
  if(!fs.existsSync(snap))throw Error('没有可还原的本次同步快照。')
  const saved=JSON.parse(read(snap))
  for(const f of [...targets,file]){
   if(typeof saved.before?.[f]!=='string'||saved.afterHashes?.[f]!==hash(current[f]))throw Error('同步后已有修改，未还原：'+f)
   after[f]=saved.before[f]
  }
  const oldManifest=JSON.parse(after[file])
  for(const f of targets)if(hash(after[f])!==oldManifest[f]?.hash)throw Error('备份校验失败：'+f)
 }else{
  cp.execFileSync(process.execPath,[path.join(__dirname,'test.cjs')],{stdio:'inherit'})
  after['public/app.js']=apply(current['public/app.js'],s=>patchApp(workspace(s)))
  after['studio-repo.cjs']=apply(current['studio-repo.cjs'],()=>read(path.join(__dirname,'studio-repo.cjs')))
  after['server.mjs']=apply(current['server.mjs'],patchServer)
  after['dot_subagent_server.cjs']=apply(current['dot_subagent_server.cjs'],patchBridge)
  for(const f of targets){
   cp.execFileSync(process.execPath,['--check','--input-type='+ (f.endsWith('.mjs')?'module':'commonjs')],{input:after[f]})
   manifest[f].hash=hash(after[f])
  }
  if(targets.every(f=>after[f]===current[f])){console.log('已是当前版本，无需重复同步。');return}
  if(mode==='--check'){console.log('兼容性和语法检查通过。未改动客户端。');return}
  after[file]=JSON.stringify(manifest)
  // Preserve the first reversible snapshot; never replace it on a second run.
  if(fs.existsSync(snap))throw Error('已有另一次 ZIP 同步快照；请先 --undo，再运行新版同步。')
  fs.writeFileSync(snap,JSON.stringify({before:current,afterHashes:Object.fromEntries([...targets,file].map(f=>[f,hash(after[f])]))}),{flag:'wx'})
 }
 try{for(const f of [...targets,file])if(after[f]!==current[f])fs.writeFileSync(f,after[f])}
 catch(e){for(const f of [...targets,file])fs.writeFileSync(f,current[f]);if(mode!=='--undo')fs.unlinkSync(snap);throw e}
 if(mode==='--undo')fs.unlinkSync(snap)
 console.log(mode==='--undo'?'已恢复同步前版本。':'已更新 ZIP 附件、工作区和索引器。请重启客户端并刷新页面。')
}
try{main()}catch(e){console.error(e.message);process.exitCode=1}
