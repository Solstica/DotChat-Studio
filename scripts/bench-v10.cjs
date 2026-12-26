'use strict';
// Synthetic local benchmark. No real accounts, remote calls, credentials or user content.
const {performance}=require('node:perf_hooks'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openWorkspace}=require('../src/v10/runtime.cjs');const {resolve,retrieve}=require('../src/v10/resolver.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-v10-bench-'));let w;
const timed=fn=>{const start=performance.now();const value=fn();return {ms:+(performance.now()-start).toFixed(2),value}};
const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];const report=[];
try{w=openWorkspace(path.join(root,'ws'),{init:true});for(const n of [10,100,1000,10000]){
 const s=w.create({title:'synthetic benchmark '+n,project:'bench-'+n}).id;
 const append=timed(()=>{for(let i=0;i<n;i++)w.append(s,{id:'sample-'+i,role:i%2?'assistant':'user',content:i===2?'Synthetic calibration parameter 温度标记 450 K, marker calibration-450, provenance raw message.':`Synthetic unrelated ${i}: `+'Repeated fictional data '.repeat(9),createdAt:'2000-01-01T00:00:00Z'})});
 w.memory(s,{kind:'parameter',content:'Synthetic calibration parameter 450 K',sourceType:'user',sourceTurn:3,status:'confirmed'});
 const full=timed(()=>w.messages(s).map(m=>m.role+': '+m.body).join('\n'));const ck=timed(()=>w.checkpoint(s));
 const searches=[],lookups=[],exact=[],unverified=[],light=[],reference=[];
 for(let i=0;i<5;i++){
  searches.push(timed(()=>retrieve(w,s,'calibration-450 温度标记',{results:8})).ms);
  const r=timed(()=>resolve(w,s,{text:'继续实验参数 calibration-450 温度标记'}));lookups.push(r.ms);exact.push(r.value.body.length);
  const d=timed(()=>resolve(w,s,{text:'继续'}));unverified.push(d.value.body.length);
  light.push(timed(()=>resolve(w,s,{text:'继续',continuity:'verified',allowAgentReplacement:false})).value.body.length)
 }
 const rev=ck.value;w.db.prepare("UPDATE sessions SET pointer_enabled=1,remote_repo='example/private-bench',remote_revision=?,sync_state='synced' WHERE id=?").run(rev,s);
 const now=Date.now(), opts={text:'继续实验参数',agentAccessConfirmed:true,remoteVerifiedRevision:rev,remoteVerifiedAt:now,nowMs:now};const pinned=timed(()=>resolve(w,s,opts));
 w.append(s,{id:'delta-1',role:'user',content:'Fictional local increment after checkpoint.'});const delta=timed(()=>resolve(w,s,opts));
 if(pinned.value.mode!=='B'||delta.value.mode!=='B')throw Error('Reference benchmark failed: '+pinned.value.reason+' / '+delta.value.reason);
 report.push({messages:n,append_ms:append.ms,full_materialize_ms:full.ms,full_history_chars:full.value.length,fts_search_median_ms:median(searches),resolver_median_ms:median(lookups),retrieved_context_chars:median(exact),normal_context_chars:median(unverified),continuity_context_chars:median(light),local_checkpoint_ms:ck.ms,pinned_reference_ms:pinned.ms,pinned_reference_chars:pinned.value.body.length,reference_delta_ms:delta.ms,reference_delta_chars:delta.value.body.length,heap_mib:+(process.memoryUsage().heapUsed/1024/1024).toFixed(1),rss_mib:+(process.memoryUsage().rss/1024/1024).toFixed(1)});
 }console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,report},null,2));
}finally{w?.close();fs.rmSync(root,{recursive:true,force:true})}
