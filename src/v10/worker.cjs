'use strict';
// Spawned by host only when work is due; one job per child, isolated from chat event loop.
const {drain}=require('./queue.cjs');
function work(root){const w=require('./runtime.cjs').openWorkspace(root);try{return drain(w)}finally{w.close()}}
if(require.main===module){if(process.argv.length!==3){process.exitCode=2}else{try{const result=work(process.argv[2]);if(result)process.stdout.write(JSON.stringify({state:result.state})+'\n')}catch{process.stderr.write('Workspace worker stopped; persisted queue retained.\n');process.exitCode=1}}}
module.exports={work};
