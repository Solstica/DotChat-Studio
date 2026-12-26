(function (global) {
  'use strict';
  const mountMap=new WeakMap();
  const MAX_LOG=500,MAX_HISTORY=50,MAX_CMD=8192;
  function mount(container,options={}) {
    if (!container || typeof container.replaceChildren!=='function') throw new Error('Shell container missing');
    if(mountMap.has(container))return mountMap.get(container);
    const doc=container.ownerDocument||global.document;
    const node=(tag,cls='',txt='')=>{let e=doc.createElement(tag);e.className=cls;e.textContent=txt;return e};
    const button=(txt,cls='')=>{const b=node('button','v71-btn '+cls,txt);b.type='button';return b};
    const section=node('section','v71-shell');
    const heading=node('div','v71-sh-head'),hText=node('div');
    hText.append(node('strong','','PowerShell · 本地终端'),node('small','','真实本地命令，仅由你手动执行'));
    const stateBadge=node('span','v71-sh-badge','已关闭');heading.append(hText,stateBadge);
    const hint=node('p','v71-sh-help','此终端是实际 Windows PowerShell 进程，与只读控制台不同。命令拥有 Studio 当前 Windows 用户的权限，可以更改或删除文件、联网、启动程序。初始工作目录是选定的本地仓库，但命令并不限制在仓库中。请确认粘贴内容，无需管理员权限。');
    const consentRow=node('label','v71-sh-consent'),consent=node('input');consent.type='checkbox';consent.autocomplete='off';consent.checked=false;
    consentRow.append(consent,node('span','','我理解真实本地命令的权限和风险，且仅执行自己确认的内容。'));
    const codeRow=node('label','v71-sh-code'),activation=node('input','v71-sh-activation');activation.type='password';activation.autocomplete='off';activation.spellcheck=false;activation.maxLength=128;activation.placeholder='输入本地 Studio 窗口显示的激活码';codeRow.append(node('span','','一次性激活码（从本地启动窗口复制）'),activation);
    const controls=node('div','v71-sh-controls'),start=button('启用终端','v71-primary'),stop=button('停止会话','v71-danger'),clear=button('清屏'),refresh=button('检查可用性');
    controls.append(start,stop,clear,refresh);
    const info=node('p','v71-sh-info','检查本地终端是否可用…');info.setAttribute('role','status');
    const output=node('div','v71-sh-output');output.setAttribute('role','log');output.setAttribute('aria-label','PowerShell 输出');output.setAttribute('aria-live','polite');output.tabIndex=0;
    const prompt=node('div','v71-sh-prompt','PS >');
    const input=node('textarea','v71-sh-input');input.rows=3;input.spellcheck=false;input.autocomplete='off';input.maxLength=MAX_CMD;input.placeholder='输入或粘贴多行 PowerShell，检查后点击运行';input.setAttribute('aria-label','PowerShell 命令');
    const commandControls=node('div','v71-sh-controls'),run=button('运行命令','v71-primary');commandControls.append(run,node('small','v71-sh-shortcuts','Ctrl+Enter 运行 · Alt+↑/↓ 历史 · Enter 换行'));
    const notice=node('p','v71-sh-help','只在此浏览器显示命令和结果；不发送给 Dot、不保存日志或命令历史到本地存储。输出为普通文本，不是交互式 PTY；等待键盘输入的程序可能阻塞，请停止会话。');
    section.append(heading,hint,consentRow,codeRow,controls,info,output,prompt,input,commandControls,notice);container.replaceChildren(section);
    let token='',active=false,starting=false,stopping=false,posting=false,busy=false,checking=false,available=false,occupied=false,destroyed=false;
    let repoName=typeof options.repo==='string'?options.repo:'',startingRepo='',cwd='',lastExit=null,cursor=0,timer=null,pollController=null,pollGeneration=0,pollFailures=0;
    let history=[],historyAt=0,savedDraft='';
    const getRepo=()=>{try{return String(typeof options.getRepo==='function'?options.getRepo()||repoName:repoName)}catch{return repoName}};
    const safeDisplay=(value,n=240)=>typeof value==='string'?value.slice(0,n):'';
    const trusted=e=>e?.isTrusted===true;
    function display(msg){info.textContent=msg}
    function textLine(kind,text){
      if(typeof text!=='string'||!text.length)return;
      const follow=output.scrollHeight-output.scrollTop-output.clientHeight<50;
      output.append(node('div','v71-sh-line '+kind,text));
      while(output.children.length>MAX_LOG)output.firstChild.remove();
      if(follow)output.scrollTop=output.scrollHeight;
    }
    function sync() {
      const selected=getRepo();section.dataset.active=String(active);codeRow.hidden=active;consentRow.hidden=active;
      stateBadge.textContent=stopping?'正在停止':starting?'正在启动':active?(busy||posting?'命令运行中':'终端已启用'):'已关闭';
      stateBadge.dataset.mode=active?(busy||posting?'busy':'on'):(starting||stopping?'busy':'off');
      consent.disabled=active||starting||stopping;
      start.disabled=!available||occupied||!consent.checked||!selected||active||starting||stopping;
      stop.disabled=!active||stopping;
      activation.disabled=!available||occupied||active||starting||stopping;
      start.disabled=start.disabled||!activation.value.trim();
      run.disabled=!active||busy||posting||stopping||pollFailures>0||!input.value.trim();
      input.disabled=!active||busy||posting||stopping||pollFailures>0;
      clear.disabled=!output.children.length;
      refresh.disabled=checking||active||starting||stopping;
      prompt.textContent='PS '+(cwd||startingRepo||selected||'未选择仓库')+' >'+(lastExit===null?'':' · 上次退出 '+lastExit);
    }
    function setRepo(name){repoName=typeof name==='string'?name:'';if(active&&getRepo()!==startingRepo)display('终端仍在原仓库会话中；停止后可从当前仓库重新启用。');sync()}
    function http(url,{method='GET',body,auth=false,signal,keepalive=false}={}){
      const headers={'X-Dot-Studio':'v71'};
      if(auth){if(!token)throw Error('终端未启用');headers['X-Dot-Shell-Token']=token;}
      if(method==='POST')headers['Content-Type']='application/json';
      return global.fetch(url,{method,headers,credentials:'same-origin',cache:'no-store',redirect:'error',body:method==='POST'?JSON.stringify(body||{}):undefined,signal,keepalive})
        .then(async res=>{let data;try{data=await res.json()}catch{};if(!res.ok||!data||data.ok!==true){const err=new Error('本地终端请求未确认（HTTP '+res.status+'）');err.status=res.status;throw err}return data});
    }
    async function check(){
      if(destroyed||checking||active||starting||stopping)return;
      checking=true;sync();
      try{const j=await http('/api/v71/shell/status',{signal:AbortSignal.timeout(5000)});if(destroyed)return;available=j.available===true;occupied=j.enabled===true;
        display(!available?'默认未启用或真实终端不可用。仅支持 Windows PowerShell；请关闭 Studio，再使用允许真实终端的本地启动方式启动（DOT_STUDIO_SHELL=1）。':occupied?'已有本地 PowerShell 会话，但本页没有会话凭证。请在原页面停止，或关闭 Studio 后重新启动。':getRepo()?'已支持本地终端，输入本地启动窗口的激活码并选中确认项后可启用。':'请选择一个已关联的本地仓库。');
      }catch{available=occupied=false;display('无法确认本地终端服务是否可用。请检查客户端版本。')}
      finally{checking=false;sync()}
    }
    function clearPoll(){if(timer!==null)global.clearTimeout(timer);timer=null;pollGeneration++;if(pollController)pollController.abort();pollController=null;}
    function schedule(ms=350){if(destroyed||!active||stopping)return;if(timer!==null)global.clearTimeout(timer);const gen=pollGeneration;timer=global.setTimeout(()=>{timer=null;if(gen===pollGeneration)poll(gen)},ms)}
    function localClose(message){clearPoll();token='';active=busy=posting=stopping=occupied=false;startingRepo='';cwd='';consent.checked=false;activation.value='';history=[];historyAt=0;savedDraft='';input.value='';display(message);sync()}
    async function poll(gen){
      if(gen!==pollGeneration||!active||stopping||destroyed||pollController)return;
      const ctl=new AbortController(),kill=global.setTimeout(()=>ctl.abort(),10000);pollController=ctl;
      try{const j=await http('/api/v71/shell/poll?cursor='+encodeURIComponent(String(cursor)),{auth:true,signal:ctl.signal});
        if(destroyed||gen!==pollGeneration)return;
        for(const entry of Array.isArray(j.entries)?j.entries:[]) {
          if(!entry||!Number.isSafeInteger(entry.seq)||entry.seq<=cursor||!['stdout','stderr','system'].includes(entry.stream))continue;
          textLine(entry.stream,typeof entry.text==='string'?entry.text:'');
          if(typeof entry.cwd==='string')cwd=safeDisplay(entry.cwd,1024);
          if(Number.isSafeInteger(entry.exitCode))lastExit=entry.exitCode;
          cursor=entry.seq;
        }
        if(Number.isSafeInteger(j.cursor)&&j.cursor>=cursor)cursor=j.cursor;
        if(typeof j.cwd==='string')cwd=safeDisplay(j.cwd,1024);
        if(Number.isSafeInteger(j.exitCode))lastExit=j.exitCode;
        busy=j.busy===true;
        const recovering=pollFailures>0;pollFailures=0;
        if(j.limited===true)display('输出超过保留上限，部分较早内容已省略。');
        else if(recovering)display('已恢复本地终端输出连接。');
        if(j.running!==true){localClose('本地 PowerShell 会话已结束。');return}
        sync();
      }catch(e){
        if(destroyed||gen!==pollGeneration)return;
        if([401,403,404,410].includes(e.status)){localClose('终端会话已失效；没有自动重新启动。');return}
        pollFailures++;
        display('暂时无法读取输出；会话可能仍在运行。仅重试读取，不自动重放命令。');
      }finally{global.clearTimeout(kill);if(pollController===ctl)pollController=null;if(gen===pollGeneration&&active&&!destroyed&&!stopping)schedule(pollFailures?Math.min(5000,1000*pollFailures):(busy?350:1000))}
    }
    async function doStart(e){
      if(!trusted(e)||destroyed||active||starting||stopping||!available||occupied||!consent.checked)return;
      const repo=getRepo(),activationCode=activation.value.trim();if(!repo||!activationCode)return;activation.value='';
      starting=true;display('正在启动独立本地 PowerShell 会话…');sync();
      try{
        const j=await http('/api/v71/shell/start',{method:'POST',body:{repo,kind:'powershell',activationCode},signal:AbortSignal.timeout(15000)});
        if(typeof j.token!=='string'||!j.token)throw Error('invalid response');token=j.token;
        // If the panel was explicitly destroyed while start was in flight, stop
        // the newly-created process, never expose the capability to the page.
        if(destroyed){try{await http('/api/v71/shell/stop',{method:'POST',auth:true,keepalive:true})}catch{}token='';return}
        cursor=Number.isSafeInteger(j.cursor)&&j.cursor>=0?j.cursor:0;startingRepo=repo;cwd=safeDisplay(j.cwd,1024)||repo;
        active=true;occupied=true;busy=true;lastExit=null;history=[];historyAt=0;savedDraft='';pollFailures=0;output.replaceChildren();input.value='';display('已启动本地 PowerShell。请手动运行命令。');schedule(0);
      }catch{token='';consent.checked=false;available=false;display('未确认终端已启动。不会自动重试；若已启动但连接丢失，请关闭 Studio 以清理会话。')}
      finally{starting=false;sync();if(active)input.focus()}
    }
    async function doRun(e){
      if(!trusted(e)||destroyed||!active||posting||busy||stopping||pollFailures>0)return;
      const command=input.value;if(!command.trim()||command.length>MAX_CMD)return;
      // Single POST, even for multiple lines. Never repeat a command if its
      // request fails or status is uncertain. A later read may clarify status.
      clearPoll();const runToken=token;posting=true;busy=true;input.value='';history.push(command);if(history.length>MAX_HISTORY)history.shift();historyAt=history.length;savedDraft='';
      textLine('command','PS '+(cwd||startingRepo)+' > '+command);display('正在提交本地命令…');sync();
      try{await http('/api/v71/shell/input',{method:'POST',body:{command},auth:true,signal:AbortSignal.timeout(15000)});if(active&&!stopping&&token===runToken)display('已提交命令，等待本地输出。')}
      catch{if(active&&!stopping&&token===runToken){display('命令提交结果未确认。请检查输出或停止会话，勿直接重复运行。');busy=true}}
      finally{if(token===runToken){posting=false;sync();if(active&&!stopping){clearPoll();schedule(0)}}}
    }
    async function doStop(e){
      if(!trusted(e)||!active||stopping)return;
      stopping=true;clearPoll();display('正在停止并清理 PowerShell 会话…');sync();
      try{const j=await http('/api/v71/shell/stop',{method:'POST',auth:true,signal:AbortSignal.timeout(12000)});if(j.running===false)localClose('已停止 PowerShell 会话。');else {stopping=false;busy=true;display('停止请求已发出，进程退出尚未确认。可再次手动停止。');sync();schedule(0)}}
      catch{stopping=false;display('停止结果尚未确认；本地进程可能仍在运行。可再次手动停止或关闭 Studio。');sync();schedule(0)}
    }
    function pageClose(){if(!token)return;try{http('/api/v71/shell/stop',{method:'POST',auth:true,keepalive:true}).catch(()=>{})}catch{};token='';active=false;occupied=true;activation.value='';input.value='';history=[];historyAt=0;savedDraft='';consent.checked=false;clearPoll();display('本地终端已断开；请确认旧会话已停止后重新启用。');sync();}
    function destroy(){if(destroyed)return;destroyed=true;pageClose();global.removeEventListener('pagehide',pageClose);history=[];input.value='';activation.value='';container.replaceChildren();mountMap.delete(container)}
    consent.addEventListener('change',sync);activation.addEventListener('input',sync);start.addEventListener('click',doStart);stop.addEventListener('click',doStop);run.addEventListener('click',doRun);
    clear.addEventListener('click',e=>{if(trusted(e)){output.replaceChildren();sync()}});
    refresh.addEventListener('click',e=>{if(trusted(e))check()});input.addEventListener('input',sync);
    input.addEventListener('keydown',e=>{
      if(!trusted(e)||!active||busy||posting||stopping)return;
      if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.repeat){e.preventDefault();doRun(e);return}
      if(e.altKey&&['ArrowUp','ArrowDown'].includes(e.key)){
        e.preventDefault();if(!history.length)return;
        if(historyAt===history.length)savedDraft=input.value;
        historyAt=Math.max(0,Math.min(history.length,historyAt+(e.key==='ArrowUp'?-1:1)));input.value=historyAt===history.length?savedDraft:history[historyAt];input.setSelectionRange(input.value.length,input.value.length);sync();
      }
    });
    global.addEventListener('pagehide',pageClose);
    const api={setRepo,destroy};mountMap.set(container,api);sync();check();return api;
  }
  global.DotV71Shell={mount};
})(typeof window!=='undefined'?window:globalThis);
