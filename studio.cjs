#!/usr/bin/env node
'use strict';
const {install}=require('./src/v9/install.cjs'),stable=require('./src/host/install.cjs');
try{
 const [cmd='doctor',...args]=process.argv.slice(2);
 let result;
 if(cmd==='workspace')result=require('./src/v9/cli.cjs').command(args);
 else{
  const [root=process.cwd(),...rest]=args;
  if(rest.length||!['doctor','verify','install','update','rollback','rollback-stable'].includes(cmd))throw Error('Usage: node studio.cjs doctor|verify|install|update|rollback|workspace ...');
  result=cmd==='rollback-stable'?stable.install(root,'undo'):install(root,cmd==='rollback'?'undo':['install','update'].includes(cmd)?'apply':'check')
 }
 console.log(JSON.stringify(result,null,2));
}catch(e){console.error(e.message);process.exitCode=1}
