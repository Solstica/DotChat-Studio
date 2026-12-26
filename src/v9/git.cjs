'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const safeEnv=()=>Object.fromEntries(['PATH','PATHEXT','SYSTEMROOT','WINDIR','SYSTEMDRIVE','COMSPEC','TEMP','TMP','TMPDIR','HOME','USERPROFILE','APPDATA','LOCALAPPDATA','XDG_CONFIG_HOME'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
const noConfig=process.platform==='win32'?'NUL':'/dev/null';
function git(args,{network=false,allowFailure=false,input}={}){
 const env={...safeEnv(),GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:noConfig,GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0',GIT_CONFIG_COUNT:'0'};
 const options=['-c','core.hooksPath='+noConfig,'-c','core.autocrlf=false','-c','core.fsmonitor=false','-c','protocol.ext.allow=never','-c','protocol.file.allow='+(network?'never':'always')];
 if(network)options.push('-c','credential.helper=','-c','credential.helper=!gh auth git-credential','-c','http.followRedirects=false');
 const r=cp.spawnSync('git',[...options,...args],{env,input,encoding:'utf8',timeout:network?120000:20000,maxBuffer:16*1024*1024,windowsHide:true});
 if(r.status!==0||r.error){if(allowFailure)return null;throw Error('Git operation failed: '+args.find(a=>!a.startsWith('-'))+'; inspect local state before retrying')}
 return r.stdout.trimEnd();
}
function safePath(base,rel,{file=false}={}){
 if(typeof rel!=='string'||!rel||rel.includes('\\')||rel.split('/').some(x=>!x||x==='.'||x==='..'||/[:\x00-\x1f]/.test(x)))throw Error('Unsafe path');
 let current=base;
 const rs=fs.lstatSync(base,{throwIfNoEntry:false});
 if(rs?.isSymbolicLink()||!rs?.isDirectory())throw Error('Workspace root must be physical directory');
 for(const part of rel.split('/')){
  current=path.join(current,part);const st=fs.lstatSync(current,{throwIfNoEntry:false});
  if(st?.isSymbolicLink()||st?.isFile()&&st.nlink!==1)throw Error('Linked path forbidden');
 }
 if(file){const st=fs.lstatSync(current,{throwIfNoEntry:false});if(st&&!st.isFile())throw Error('Not a regular file')}
 return current;
}
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const repoName=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(x)&&!x.endsWith('.git')&&!x.endsWith('/.')&&!x.endsWith('/..');
function verifyPrivate(name){
 if(!repoName(name))throw Error('Choose owner/repo (no URL or credentials)');
 const r=cp.spawnSync('gh',['repo','view',name,'--json','visibility,nameWithOwner'],{env:safeEnv(),encoding:'utf8',timeout:20000,maxBuffer:1024*1024,windowsHide:true});
 if(r.status!==0)throw Error('Private visibility not verified; GitHub CLI unavailable, repository inaccessible or not authorized');
 const data=JSON.parse(r.stdout);
 if(data.visibility!=='PRIVATE'||data.nameWithOwner?.toLowerCase()!==name.toLowerCase())throw Error('Only a verified private repository is permitted');
 return {name:data.nameWithOwner,visibility:'PRIVATE'};
}
function githubRemote(){
 return {verify:verifyPrivate,head(name,branch){
  const url='https://github.com/'+name+'.git';
  const out=git(['ls-remote','--heads',url,'refs/heads/'+branch],{network:true});
  if(!out)return null;const m=/^([a-f0-9]{40})\s+refs\/heads\//.exec(out);if(!m)throw Error('Invalid remote branch result');return m[1];
 },fetchMain(name,bare){
  git(['--git-dir='+bare,'fetch','--no-tags','--no-recurse-submodules','https://github.com/'+name+'.git','refs/heads/main:refs/remotes/workspace/main'],{network:true});
 },push(name,branch,rev,bare){
  git(['--git-dir='+bare,'push','--porcelain','https://github.com/'+name+'.git',rev+':refs/heads/'+branch],{network:true});
 }};
}
module.exports={git,safePath,sha,id,repoName,githubRemote};
