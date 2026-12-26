#!/usr/bin/env node
'use strict';
const {install}=require('./src/host/install.cjs');
try{
 const [cmd='doctor',root=process.cwd(),...rest]=process.argv.slice(2);
 if(rest.length||!['doctor','verify','install','update','rollback'].includes(cmd))throw Error('Usage: node studio.cjs doctor|verify|install|update|rollback [host-root]');
 console.log(JSON.stringify(install(root,cmd==='rollback'?'undo':['install','update'].includes(cmd)?'apply':'check'),null,2));
}catch(e){console.error(e.message);process.exitCode=1}
