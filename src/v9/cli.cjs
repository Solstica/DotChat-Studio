'use strict';
const path=require('node:path'),{Workspace}=require('./workspace.cjs');
function command(args){
 const [op,root,...rest]=args;if(!root)throw Error('workspace init|list|status|create|checkpoint|search|fork|sync|pointer|enable-pointer <absolute-workspace-root> ...');
 if(op==='init'){if(rest.length)throw Error('Unexpected arguments');const w=Workspace.init(root);w.close();return {initialized:true,local_only:true,root:path.resolve(root)}}
 const w=new Workspace(root);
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
   case 'enable-pointer':if(rest.length!==2||rest[1]!=='--confirm-agent-access')throw Error('Confirm real agent can read the selected private repository and branch');w.enablePointer(rest[0],true,{confirmed:true});return w.status(rest[0]);
   case 'disable-pointer':w.enablePointer(rest[0],false);return w.status(rest[0]);
   case 'pointer':return w.pointer(rest[0],rest[1],rest[2]||'')||{mode:'legacy-fallback',reason:'not verified/synced or pending local events'};
   case 'rename':return w.rename(rest[0],rest[1]);
   case 'archive':return w.archive(rest[0]);
   default:throw Error('Unknown workspace command');
  }
 }finally{w.close()}
}
module.exports={command};
