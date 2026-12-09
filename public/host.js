const $=id=>document.getElementById(id);
let current=null,frame=null,port=null,pending=null,draft=null,queue=Promise.resolve(),generation=null;
const note=message=>{$('notice').textContent=message};
const api=async(path,body,signal)=>{const r=await fetch('/api/'+path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal});const data=await r.json();if(!r.ok)throw new Error(data.error||'Request failed');return data};
function controls(){for(const id of ['history','branch'])$(id).disabled=!current;$('generate').textContent=current?'Revise ↗':'Create ↗';$('name').textContent=current?.title||''}
function unload(){renderEpoch++;port?.close();port=null;frame?.remove();frame=null}
let renderEpoch=0;
async function runtime(html,state,experience){
 unload();const epoch=++renderEpoch;$('welcome').hidden=true;$('surface').hidden=false;
 const nonce=crypto.randomUUID();
 const preview=await api('preview',{html,nonce});if(epoch!==renderEpoch)return;
 frame=document.createElement('iframe');frame.title='Generated experience';frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';
 const local=frame;const onReady=e=>{if(e.source!==local.contentWindow||e.data?.type!=='board-ready'||e.data.nonce!==nonce)return;window.removeEventListener('message',onReady);if(frame!==local)return;
 const channel=new MessageChannel();port=channel.port1;port.onmessage=event=>{if(frame!==local||event.data?.type!=='save'||!event.data.data||typeof event.data.data!=='object'||Array.isArray(event.data.data))return;const data=event.data.data;if(!experience){if(draft)draft.state=data;return}queue=queue.catch(()=>{}).then(()=>api('experiences/'+experience+'/state',data)).catch(e=>note(e.message))};port.start();local.contentWindow.postMessage({type:'board-init',nonce},'*',[channel.port2]);port.postMessage({type:'state',data:state||{}})};
 window.addEventListener('message',onReady);setTimeout(()=>window.removeEventListener('message',onReady),10000);
 frame.src=preview.url;
 $('surface').replaceChildren(frame);
}
async function list(){const items=await api('experiences');$('saved').replaceChildren();for(const item of items){const b=document.createElement('button');b.className='saved-item';b.textContent=item.title+'  ↗';b.onclick=()=>open(item.id).catch(e=>note(e.message));$('saved').append(b)}}
async function open(id){await queue;current=await api('experiences/'+id);draft=null;controls();await runtime(current.html,current.state,id);$('panel').hidden=true;note('Saved experience · '+current.active.slice(0,8))}
function showSource(){ $('panel').hidden=false;$('panel-title').textContent=draft?'Review candidate':'Source';$('editor').hidden=false;$('title').hidden=false;$('publish').hidden=false;$('revisions').replaceChildren();$('title').value=draft?.title||current?.title||'Untitled';$('editor').value=draft?.html||current?.html||'';}
$('source').onclick=showSource;$('close').onclick=()=>{$('panel').hidden=true};
$('home').onclick=async()=>{await queue;generation?.abort();unload();current=null;draft=null;controls();$('panel').hidden=true;$('surface').hidden=true;$('welcome').hidden=false;await list();note('')};
$('publish').onclick=async()=>{try{await queue;const data=await api('experiences',{experience:current?.id,expectedRevision:current?.active,title:$('title').value,html:$('editor').value,prompt:draft?.prompt||'',context:draft?.context||{}});if(draft?.state)await api('experiences/'+data.id+'/state',draft.state);await open(data.id);await list()}catch(e){note(e.message)}};
$('history').onclick=async()=>{if(!current)return;current=await api('experiences/'+current.id);$('panel').hidden=false;$('panel-title').textContent='Revision history';$('editor').hidden=true;$('title').hidden=true;$('publish').hidden=true;$('revisions').replaceChildren();for(const r of current.history){const b=document.createElement('button');b.textContent=(r.id===current.active?'Current · ':'Restore · ')+new Date(r.created).toLocaleString();b.onclick=async()=>{await queue;await api('experiences/'+current.id+'/restore',{revision:r.id});await open(current.id)};$('revisions').append(b)}};
$('branch').onclick=async()=>{try{await queue;const result=await api('experiences/'+current.id+'/fork',{});await open(result.id)}catch(e){note(e.message)}};
$('cancel').onclick=()=>generation?.abort();
$('prompt-form').onsubmit=async e=>{e.preventDefault();if(generation)return;generation=new AbortController();$('generate').disabled=true;$('cancel').hidden=false;note('Generating a new candidate…');try{await queue;const result=await api('generate',{prompt:$('prompt').value,experience:current?.id,expectedRevision:current?.active},generation.signal);draft=result.candidate;draft.state=current?(await api('experiences/'+current.id)).state:{};await runtime(draft.html,draft.state,null);showSource();note('Candidate preview — review and save when satisfied. Model: '+result.model)}catch(e){note(e.name==='AbortError'?'Cancelled':e.message)}finally{generation=null;$('generate').disabled=false;$('cancel').hidden=true}};
controls();list().catch(e=>note(e.message));api('status').then(s=>{if(!s.providerReady)note('Model provider not configured. You can import or edit any HTML experience using Source.')});
