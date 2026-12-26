'use strict';
process.once('message',body=>{
 let message;
 try{const value=require('./v7-git.cjs').handle(body);message={ok:true,value}}
 catch(e){message={ok:false,message:(String(e?.message||'Git 操作失败')).slice(0,420)}}
 process.send(message,()=>process.disconnect());
});
