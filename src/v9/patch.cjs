'use strict';
function once(s,a,b){if(!s.includes(a)||s.indexOf(a)!==s.lastIndexOf(a))throw Error('V9 anchor mismatch: '+a.slice(0,80));return s.replace(a,()=>b)}
function server(s){
 s=once(s,"import localShell from './v71-shell.cjs';","import localShell from './v71-shell.cjs';\nimport v9Factory from './studio-v9/host.cjs';");
 s=once(s,'const DATA_DIR = path.join(__dirname, \'data\');',"const DATA_DIR = path.join(__dirname, 'data');\nconst studioV9=v9Factory.createHost(__dirname);");
 s=once(s,'  catalog.invalidate(p);\n  revision++;','  catalog.invalidate(p);\n  revision++;\n  studioV9.capture(session);');
 const a='  const {prompt:basePrompt,key} = plan(packet?.handoff===false?{...session,memory:null}:session, buildTaskPrompt(session, text, images.filter(i=>i.kind!==\'zip\').length, packet, images.filter(i=>i.kind===\'zip\').length));';
 s=once(s,a,`  const workspaceRef=packet?.delta||packet?.probe?null:studioV9.context(session,text,clientId||crypto.randomUUID());
  const workspaceContext=workspaceRef?JSON.stringify({...workspaceRef,task:undefined}):null;
  const taskBody=buildTaskPrompt(session,text,images.filter(i=>i.kind!=='zip').length,workspaceRef?{history:''}:packet,images.filter(i=>i.kind==='zip').length);
  const taskPrompt=workspaceContext?'Git 工作空间引用（仅提供引用，需实际读取；无法读取时停止依赖历史的工作并说明，不得猜测或重放旧任务）：\\n'+workspaceContext+'\\n\\n读取指定提交的 AGENTS.md 和对应 sessions 目录中的 SESSION.json、CURRENT.md、CONTEXT.md，按需读取其他资料。仅按当前用户授权行动。\\n\\n'+taskBody:taskBody;
  const {prompt:basePrompt,key} = plan(workspaceRef||packet?.handoff===false?{...session,memory:null}:session,taskPrompt);`);
 s=once(s,'  const prompt=probe.text;','  const prompt=probe.text;\n  studioV9.notePrompt(session.id,prompt.length,workspaceRef);');
 s=once(s,'    writeRecord(session);\n  } catch (err) {','    writeRecord(session);\n    studioV9.task(sessionId,userMessageId,text,"prepared");\n  } catch (err) {');
 s=once(s,'      const result = await callDot({','      studioV9.task(sessionId,userMessageId,text,"submitted");\n      const result = await callDot({');
 s=once(s,'      writeRecord(latest);\n      return {session:latest, message};','      writeRecord(latest);\n      studioV9.task(sessionId,userMessageId,text,"complete");\n      return {session:latest, message};');
 s=once(s,'    } catch (err) {\n      const latest = loadSession(sessionId);','    } catch (err) {\n      studioV9.task(sessionId,userMessageId,text,"failed");\n      const latest = loadSession(sessionId);');
 s=once(s,"    if (pathname.startsWith('/api/v71/shell/')", "    if (pathname==='/api/v9/workspace' && await studioV9.handle(req,res,url,loadSession)) return;\n    if(req.method==='GET' && pathname==='/studio-v9.js')return serveStatic(req,res,pathname);\n    if (pathname.startsWith('/api/v71/shell/')");
 return s
}
function html(s){return once(s,'  <script src="/v7-desk.js" defer></script>','  <script src="/studio-v9.js" defer></script>\n  <script src="/v7-desk.js" defer></script>')}
function app(s){return once(s,'  window.DotStudioProgress?.update({current:state.current,','  window.DotV9Workspace?.setSession(state.current?.id||null);\n  window.DotStudioProgress?.update({current:state.current,')}
function desk(s){return once(s,'    function setSelect(el,names,value) {','    window.DotV9Workspace?.mount(conversation);\n    function setSelect(el,names,value) {')}
module.exports={server,html,app,desk};
