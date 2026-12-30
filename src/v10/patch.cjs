'use strict';
// Apply only to V9 sources already verified by the reversible installer.
function once(s,a,b){const p=s.indexOf(a);if(p<0||s.indexOf(a,p+a.length)!==-1)throw Error('V10 anchor mismatch: '+a.slice(0,48));return s.slice(0,p)+b+s.slice(p+a.length)}
function server(s){
 s=once(s,"from './studio-v9/host.cjs'","from './studio-v10/host.cjs'");
 s=once(s,'  saveSession(session);\n  writeRecord(session);\n  return session;', '  saveSession(session);\n  studioV9.created(session);\n  writeRecord(session);\n  return session;');
 s=once(s,'  const workspaceRef=packet?.delta',`  const userMessageId = crypto.randomUUID();
  const workspacePlan=studioV9.plan(session,text,userMessageId,packet,{attachments:images.length});
  const workspaceRef=workspacePlan||packet?.delta`);
 // Conditional precedence: workspacePlan or old probe disables old/reference path.
 s=once(s,`workspaceRef?{history:''}:packet`,`workspacePlan?{history:workspacePlan.body}:workspaceRef?{history:''}:packet`);
 s=once(s,'  const {prompt:basePrompt,key} = plan(workspaceRef||', '  const {prompt:basePrompt,key} = plan(workspacePlan||workspaceRef||');
 s=once(s,':session,taskPrompt);',":session,workspacePlan?taskPrompt+'\\n\\n'+workspacePlan.protocol:taskPrompt);");
 // On automatic V10 turns, do not request a second cumulative summary.
 // MEM/DONE parsing and the unique route key remain unchanged; explicit
 // context/probe/delta paths retain the old compatibility protocol.
 s=once(s,"const {prompt:basePrompt,key} = plan(workspacePlan||workspaceRef||packet?.handoff===false?{...session,memory:null}:session,workspacePlan?taskPrompt+'\\n\\n'+workspacePlan.protocol:taskPrompt);",`const {prompt:basePrompt,key} = workspacePlan?.noLegacyHandoff&&!packet?.probe&&!packet?.delta
  ? (()=>{const key=crypto.randomBytes(8).toString('hex');return {key,prompt:[taskPrompt,workspacePlan.protocol].filter(Boolean).join('\\n\\n')}})()
  : plan(workspacePlan||workspaceRef||packet?.handoff===false?{...session,memory:null}:session,workspacePlan?taskPrompt+'\\n\\n'+workspacePlan.protocol:taskPrompt);`);
 s=once(s,'  studioV9.notePrompt(session.id,prompt.length,workspaceRef);\n  const userMessageId = crypto.randomUUID();',`  studioV9.notePrompt(session.id,prompt.length,workspaceRef,workspacePlan?{v10:true,user_chars:text.length,task_body_chars:taskBody.length,context_chars:workspacePlan.body.length,return_protocol_chars:workspacePlan.protocol.length,base_prompt_chars:prompt.length,local_wrapper_chars:prompt.length-taskBody.length-workspacePlan.protocol.length}:null);`);
 s=once(s,'    saveSession(session);\n    writeRecord(session);\n    studioV9.task','    saveSession(session);\n    writeRecord(session);\n    studioV9.task');
 s=once(s,'const fallback = contextTools.extractNotes(contextTools.historyEntries(latest.messages.slice(0,-1)));','const fallback = workspacePlan ? \'\' : contextTools.extractNotes(contextTools.historyEntries(latest.messages.slice(0,-1)));');
 s=once(s,'      const message = {id:crypto.randomUUID(), role:\'assistant\', content:answer,',`      const clean=workspacePlan?studioV9.split(sessionId,answer,userMessageId,{expectFooter:workspacePlan.expectFooter!==false}):{text:answer};
      const message = {id:crypto.randomUUID(), role:'assistant', content:clean.text,`);
 s=once(s,'      studioV9.task(sessionId,userMessageId,text,"complete");',`      studioV9.task(sessionId,userMessageId,text,"complete");
      if(workspacePlan)studioV9.record(sessionId,userMessageId,clean,clean.raw,{...result.meta.measurement,t8:Date.now()});`);
 s=once(s,'  return {answer,meta:{model,effort,count,timing}};',`  const measurement={};for(const k of ['actual_total_chars','bridge_wrapper_chars','attachment_instruction_chars','t4','t5','t7'])if(Number.isSafeInteger(data.measurement?.[k])&&data.measurement[k]>=0)measurement[k]=data.measurement[k];
  return {answer,meta:{model,effort,count,timing,measurement}};`);
 return s;
}
function app(s){s=once(s,'  window.DotV9Workspace?.setSession(state.current?.id||null);','  window.DotV9Workspace?.setSession(state.current?.id||null);\n  window.DotV10CurrentSession=state.current?.id||null;window.DotV7Git?.setSession(window.DotV10CurrentSession);');return once(s,'return {history:r.output,handoff:o.handoff,limit:o.limit,probe:!!o.probe,delta:r.delta}',"return {history:r.output,handoff:o.handoff,limit:o.limit,probe:!!o.probe,delta:r.delta,v10Auto:!(o.pins?.length||o.skip?.length||o.project||o.note||o.handoff===false||o.limit!==18000||o.recent!==24||o.search===false)}")}
function bridge(s){
 s=once(s,'  const beforeSend=performance.now();','  const t4=Date.now();\n  const beforeSend=performance.now();');
 s=once(s,'  const started = performance.now();','  const t5=Date.now();\n  const started = performance.now();');
 return once(s,'    answer: marked.text,',`    answer: marked.text,
    measurement:{actual_total_chars:meta.length,bridge_wrapper_chars:meta.length-prompt.length,attachment_instruction_chars:imageInstruction.length,t4,t5,t7:Date.now()},`)
}
module.exports={server,app,bridge};
