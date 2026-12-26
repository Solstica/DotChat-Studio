 function changes(old,newer){
  const lines=x=>x?x.replaceAll('\r\n','\n').split('\n'):[];
  const a=lines(old),b=lines(newer),m=a.length,n=b.length;
  if(m+n>5000||m*n>4000000||old.length+newer.length>300000)throw Error('片段过长，请选取较小的行范围');
  const t=Array.from({length:m+1},()=>new Uint16Array(n+1));
  for(let i=m-1;i>=0;i--)for(let j=n-1;j>=0;j--)t[i][j]=a[i]===b[j]?1+t[i+1][j+1]:Math.max(t[i+1][j],t[i][j+1]);
  const out=[];let i=0,j=0;
  while(i<m||j<n){
   if(i<m&&j<n&&a[i]===b[j])out.push([' ',++i,++j,a[i-1]]);
   else if(i<m&&(j===n||t[i+1][j]>=t[i][j+1]))out.push(['-',++i,'',a[i-1]]);
   else out.push(['+','',++j,b[j-1]])
  }
  return out
 }
 function report(messages){
  return messages.filter(m=>m.role==='assistant').map(m=>{
   const row={chars:m.content?.length||0};
   for(const key of ['queue','preparation','post','waiting','polls']){
    const v=m.meta?.timing?.[key];if(Number.isSafeInteger(v)&&v>=0)row[key]=v
   }
   return row
  })
 }
 const make=(tag,txt='')=>{const x=document.createElement(tag);x.textContent=txt;return x};
 const [task,filesBox,study,gitBox,branch,art]=root.querySelectorAll('section');
 const header=root.querySelector('header'),nav=make('nav'),diff=make('section'),guide=make('section','在「仓库」选择项目。复习读取已索引的 Markdown 和 TXT，按标题拆卡。旧索引请先 refresh。'),tree=make('section'),filterPath=make('input'),paths=make('div'),preview=make('div');
 const style=make('style',`
 #ds{background:#fafafa;color:#252525;padding:0 12px 24px;scrollbar-width:thin}
 #ds header{background:#fafafa;gap:10px;padding:14px 0 10px}
 #ds nav{display:flex;width:100%;background:#ececec;border-radius:13px;padding:3px}
 #ds nav button{flex:1;display:grid;justify-items:center;gap:3px;font-size:12px;border:none;background:transparent;padding:7px 0;color:#626262}
 #ds nav button[aria-pressed=true]{background:white;box-shadow:0 1px 4px #0002;color:#111}
 #ds section{border-color:#e7e7e7;box-shadow:none}
 #ds button.primary{background:#222;border-color:#222}
 #ds summary,#ds [data-k=clock]{color:#222}
 #ds :focus-visible{outline:2px solid #147967}
 #ds .paths{overflow:auto;max-height:32vh;margin:6px 0}
 #ds .paths details{border:0;margin:0;padding-left:9px;border-left:1px solid #ddd}
 #ds .paths summary{padding:4px 0}
 #ds .paths button{display:block;border:0;text-align:left;width:100%;padding:4px 10px;overflow-wrap:anywhere}
 #ds textarea{font:12px/1.6 monospace;min-height:95px;resize:vertical}
 #ds pre.code6{white-space:pre;max-height:45vh;background:#f7f7f7;padding:6px}
 #ds .code6 span{display:block;width:max-content;min-width:100%}
 #ds section[hidden]{display:none!important}
 @media(min-width:1221px){#ds{width:var(--dw)}body.ds-open .app{margin-right:var(--dw)}}
 `);
 const wider=btn('加宽',()=>width(!wide));let wide=false;
 function width(x){wide=x;document.body.style.setProperty('--dw',x?'min(49vw,800px)':'360px');wider.textContent=x?'还原':'加宽'}
 width(false);header.append(wider,nav);root.append(style,tree,guide,diff);
 const groups=[[task,branch],[filesBox,art],[gitBox,tree],[study,guide],[diff]];
 function tab6(i){
  groups.forEach((xs,j)=>{for(const x of xs)x.style.display=j===i?'':'none';nav.children[j].setAttribute('aria-pressed',String(j===i))});
  root.scrollTop=0
 }
 const icons=['M2 12h5l3-8 4 16 3-8h5','M3 6h7l2 3h9v11H3z','M6 3v12q0 4 4 4h8M6 9h12M18 7v4M18 17v4','M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14','M8 6l-6 6 6 6M16 6l6 6-6 6'];
 ['进度','文件','仓库','复习','差异'].forEach((label,i)=>{
  const b=btn(label,()=>tab6(i));b.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[i]+'"/></svg>');nav.append(b)
 });tab6(0);
 task.append(btn('导出耗时 JSON',()=>download('metrics.json',JSON.stringify({unit:'ms',replies:report(state.current?.messages||[])},null,2))),make('small','耗时文件仅含回复字数、可用的分段耗时与查询次数。MD 含对话原文。'));
 const left=make('textarea'),right=make('textarea'),stats=make('small'),result=make('pre');
 result.className='code6';left.placeholder='原代码 · 可从仓库选取';right.placeholder='修改后 · 可从文件页选择回复代码';
 function compare(){
  result.replaceChildren();
  try{
   const rows=changes(left.value,right.value);
   stats.textContent='新增 '+rows.filter(r=>r[0]==='+').length+' 行　删除 '+rows.filter(r=>r[0]==='-').length+' 行';
   for(const [op,i,j,s] of rows){
    const line=make('span',String(i).padStart(4)+' '+String(j).padStart(4)+' '+op+' '+s);
    line.style.background=op==='+'?'#d5f5e2':op==='-'?'#ffe1df':'';result.append(line)
   }
  }catch(e){stats.textContent=e.message}
 }
 function fill6(x,s){x.value=s;tab6(4);compare()}
 left.oninput=right.oninput=compare;
 diff.append(make('b','代码对比'),make('small','仅本页编辑，不写回仓库。切换会话清空。'),left,right,btn('交换',()=>{[left.value,right.value]=[right.value,left.value];compare()}),btn('下载新版',()=>download('edited.txt',right.value)),stats,result);
 filterPath.placeholder='筛选目录或文件名';paths.className='paths';
 tree.append(make('b','已索引文件'),filterPath,paths,preview);
 let serial=0;
 async function browse6(k,r){
  const v=++serial;let pick=0;
  preview.replaceChildren();paths.textContent=r?'读取快照…':'请先关联仓库';filterPath.oninput=null;
  if(!r)return;
  const current=()=>v===serial&&k===id()&&el('repo').value===r.name;
  const read=file=>api('/api/studio',{method:'POST',body:JSON.stringify({browse:true,repo:r.name,rev:r.rev,file})});
  async function view(file){
   const p=++pick;preview.textContent='读取中…';
   try{
    const {body}=await read(file);if(!current()||p!==pick)return;
    const lines=body.split(/\r?\n/),a=make('input'),b=make('input'),pre=make('pre');pre.className='code6';
    for(const x of [a,b]){x.type='number';x.min=1;x.max=lines.length;x.style.width='39%'}
    a.value=1;b.value=Math.min(150,lines.length);
    function part(){return lines.slice(+a.value-1,+b.value).join('\n')}
    function draw(){
     const valid=a.checkValidity()&&b.checkValidity()&&+a.value>=1&&+b.value>=+a.value&&b.value-a.value<500;
     pre.textContent=valid?part().split('\n').map((l,i)=>String(+a.value+i).padStart(4)+'  '+l).join('\n'):'选择有效范围，最多 500 行';
     send.disabled=base.disabled=!valid
    }
    const send=btn('加入草稿',()=>insert(r.name+'@'+r.rev.slice(0,8)+' '+file+' L'+a.value+'–'+b.value,part(),k)),base=btn('作为原版',()=>fill6(left,part()));
    a.oninput=b.oninput=draw;draw();preview.replaceChildren(make('b',file),make('small','共 '+lines.length+' 行 · 起止行'),a,' – ',b,pre,send,base)
   }catch{if(current()&&p===pick)preview.textContent='快照不可用，请刷新索引'}
  }
  try{
   const {files}=await read();if(!current())return;
   filterPath.oninput=()=>{
    const q=filterPath.value.trim().toLowerCase(),folders=new Map();paths.replaceChildren();
    for(const f of files.filter(f=>f.toLowerCase().includes(q))){
     const parts=f.split('/'),name=parts.pop();let host=paths,key='';
     for(const part of parts){
      key+='/'+part;
      if(!folders.has(key)){const d=make('details');d.open=!!q;d.append(make('summary',part));host.append(d);folders.set(key,d)}
      host=folders.get(key)
     }
     host.append(btn(name,()=>view(f)))
    }
    if(!paths.children.length)paths.textContent='无匹配文件'
   };filterPath.oninput()
  }catch{if(current())paths.textContent='请刷新仓库列表'}
 }
