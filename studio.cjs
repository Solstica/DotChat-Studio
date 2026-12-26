#!/usr/bin/env node
'use strict';
const {install}=require('./src/v10/install.cjs'),v9=require('./src/v9/install.cjs'),stable=require('./src/host/install.cjs'),fs=require('node:fs'),path=require('node:path');
// Keep the V9 maintenance command vocabulary, now using the V10 checkpoint projection.
function workspaceCommand(args){
 const [op,root,...rest]=args;if(!root)throw Error('workspace init|list|status|create|checkpoint|search|fork|sync|pointer ... <absolute-workspace-root>');
 const {openWorkspace}=require('./src/v10/runtime.cjs');
 if(op==='init'){if(rest.length)throw Error('Unexpected arguments');const w=openWorkspace(root,{init:true});w.close();return {initialized:true,local_only:true,root:path.resolve(root)}}
 const w=openWorkspace(root);
 try{
  switch(op){
   case 'list':return w.list();
   case 'status':return w.status(rest[0]);
   case 'create':return w.create({title:rest[0]||'Untitled',project:rest[1]||'default'});
   case 'checkpoint':return {revision:w.checkpoint(rest[0]),session:w.status(rest[0])};
   case 'search':return w.search(rest[0],rest[1]||'');
   case 'fork':return w.fork(rest[0],rest[1],{title:rest[2]||'Fork'});
   case 'adopt-private':if(rest.length!==2||rest[1]!=='--confirm-private-sync')throw Error('Explicit private adoption confirmation required');return w.adoptPrivate(rest[0],{confirm:true});
   case 'sync':if(rest.length!==3||rest[2]!=='--confirm-private-sync')throw Error('Explicit sync confirmation required');return w.sync(rest[0],rest[1],{confirm:true});
   case 'enable-pointer':if(rest.length!==2||rest[1]!=='--confirm-agent-access')throw Error('Confirm actual agent read access');w.enablePointer(rest[0],true,{confirmed:true});return w.status(rest[0]);
   case 'disable-pointer':w.enablePointer(rest[0],false);return w.status(rest[0]);
   case 'pointer':return w.pointer(rest[0],rest[1],rest[2]||'')||{mode:'legacy-fallback',reason:'not verified/synced or pending local events'};
   case 'rename':return w.rename(rest[0],rest[1]);
   case 'archive':return w.archive(rest[0]);
   default:throw Error('Unknown workspace command');
  }
 }finally{w.close()}
}
try{
 const [cmd='doctor',...args]=process.argv.slice(2);
 let result;
 if(cmd==='workspace')result=workspaceCommand(args);
 else{
  const [root=process.cwd(),...rest]=args;
  if(rest.length||!['doctor','verify','install','update','rollback','rollback-v9','rollback-stable'].includes(cmd))throw Error('Usage: node studio.cjs doctor|verify|install|update|rollback|rollback-v9|rollback-stable|workspace ...');
  if(['rollback-v9','rollback-stable'].includes(cmd)&&fs.existsSync(path.resolve(root,'data/studio-v6-backup/v10-memory-layer.json')))throw Error('Rollback V10 first');
  if(cmd==='rollback-stable'&&fs.existsSync(path.resolve(root,'data/studio-v6-backup/v9-workspace-layer.json')))throw Error('Rollback V9 first');
  result=cmd==='rollback-stable'?stable.install(root,'undo'):cmd==='rollback-v9'?v9.install(root,'undo'):install(root,cmd==='rollback'?'undo':['install','update'].includes(cmd)?'apply':'check');
 }
 console.log(JSON.stringify(result,null,2));
}catch(e){console.error(e.message);process.exitCode=1}
