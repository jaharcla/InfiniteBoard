import {CONTEXT_PATH} from './context-path.js';
const $=id=>document.getElementById(id);
let current=null,activeThoughtId=null,frame=null,partialFrame=null,partialPort=null,port=null,pending=null,draft=null,queue=Promise.resolve(),generation=null,savedItems=[],workspaceCurrent=null,showArchived=false,selectedTargetIds=new Set(),targetDraft=new Set(),materializationEpoch=0,currentSourceFiles=[];
const note=(message,tone='')=>{$('notice').textContent=message;$('notice').dataset.tone=tone||(/failed|could not|unavailable|stopped|error/i.test(message)?'error':'')};
const api=async(path,body,signal,method)=>{const requestMethod=method||(body===undefined?'GET':'POST');const r=await fetch('/api/'+path,{method:requestMethod,headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal});const text=await r.text();let data;try{data=text?JSON.parse(text):{}}catch{throw new Error('API '+path+' returned a non-JSON response (HTTP '+r.status+')')}if(!r.ok)throw new Error(data.error||'Request failed (HTTP '+r.status+')');if(!text)throw new Error('API '+path+' returned an empty response (HTTP '+r.status+')');return data};
async function streamGenerate(body,signal,onEvent){
 const response=await fetch('/api/generate/stream',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
 if(!response.ok){
  const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{}}catch{}
  throw new Error(data.error||'Generation failed (HTTP '+response.status+')');
 }
 if(!response.body)throw new Error('Streaming responses are unavailable in this browser.');
 const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',result=null;
 const consume=frame=>{
  const line=frame.split(/\r?\n/).find(value=>value.startsWith('data:'));
  if(!line)return;
  const event=JSON.parse(line.slice(5).trim());
  onEvent(event);
  if(event.type==='error')throw new Error(event.message||'Generation failed.');
  if(event.type==='complete')result=event;
 };
 try{
  while(true){
   const {value,done}=await reader.read();
   buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});
   let boundary;
   while((boundary=buffer.indexOf('\n\n'))>=0){consume(buffer.slice(0,boundary));buffer=buffer.slice(boundary+2)}
   if(done)break;
  }
  if(buffer.trim())consume(buffer);
 }finally{reader.releaseLock()}
 if(!result)throw new Error('Generation stream ended before a candidate was ready.');
 return result;
}
let buildNodes=new Map(),buildState={};
function renderBuildNodes(nodes,parent){
 const list=parent||document.createElement('ol');
 for(const entry of nodes){
  const item=document.createElement('li');item.className='build-node';item.dataset.nodeId=entry.id;item.dataset.state=buildState[entry.id]?.state||'pending';buildNodes.set(entry.id,item);
  const row=document.createElement('div');row.className='build-row';
  const dot=document.createElement('span');dot.className='build-dot';dot.setAttribute('aria-hidden','true');
  const label=document.createElement('span');label.className='build-label';label.textContent=entry.label;
  row.append(dot,label);item.append(row);
  const detail=document.createElement('p');detail.className='build-detail';detail.textContent=buildState[entry.id]?.detail||'Waiting';item.append(detail);
  if(entry.children?.length)renderBuildNodes(entry.children,item);
  list.append(item);
 }
 return list;
}
function setBuildState(id,state,detail=''){
 const item=buildNodes.get(id);if(!item)return;
 item.dataset.state=state;const text=item.querySelector(':scope > .build-detail');if(text&&detail)text.textContent=detail;
 buildState[id]={state,detail:detail||buildState[id]?.detail||''};
}
function startBuild(prompt){
 clearMaterialization();
 buildState={};buildNodes.clear();$('build-tree').replaceChildren();renderBuildNodes(CONTEXT_PATH,$('build-tree'));
 $('build-progress').hidden=false;$('build-progress').classList.toggle('is-overlay',Boolean(current));$('build-progress').classList.remove('is-ready');$('build-progress').setAttribute('aria-busy','true');$('review-candidate').hidden=true;
 document.body.classList.add('is-building');$('formation-field').dataset.phase='context';$('build-stage').dataset.active='context';$('build-heading').textContent='Gathering what matters';
 $('welcome').hidden=true;$('panel').hidden=true;$('workspace-panel').hidden=true;if(!current)$('surface').hidden=true;
 $('build-prompt').textContent=prompt;$('build-caption').textContent='Finding the most useful context for this request.';
 setBuildState('intention','complete','Request captured.');
 setBuildState('associative-context-engine','active','Associating the request with available context.');
 setBuildState('hierarchical-retrieval','pending','Waiting for source discovery.');
}
function applyBuildEvent(event){
 if(event.type==='tree'){setBuildState(event.id,event.state,event.detail);if(event.state==='active')$('build-caption').textContent=event.detail;return}
 if(event.type==='start'){$('build-caption').textContent='Context tree started · discovering and relating relevant information.';return}
 if(event.type!=='phase')return;
 if(event.phase==='materializing'&&event.html){
  setBuildState('design-build','active','Materializing a safe preview as the model writes.');
  $('formation-field').dataset.phase='build';$('build-stage').dataset.active=event.complete?'verify':'build';$('build-heading').textContent=event.complete?'A working version is ready':'Building in front of you';$('build-caption').textContent=event.complete?'Running final checks before anything is saved.':'This emerging preview is scriptless and isolated until verification completes.';
  if(event.complete)materializeInteractive(event.html).catch(error=>note('Interactive preview unavailable · '+error.message));else materialize(event.html);return;
 }
 if(event.phase==='generating'||event.phase==='repairing'){
  setBuildState('associative-context-engine','complete');
  setBuildState('design-build','active',event.phase==='repairing'?'Refining the experience after inspection.':'Designing and building the experience.');
  $('formation-field').dataset.phase='design';$('build-stage').dataset.active='build';$('build-heading').textContent=event.phase==='repairing'?'Refining what is taking shape':'Shaping the environment';
  $('build-caption').textContent=event.phase==='repairing'?'Refining the draft against inspection results.':'AI is building the experience from the retrieved context.';
 }else if(event.phase==='building'){
  setBuildState('design-build','complete');
  setBuildState('execute-inspect-refine','active','Compiling the generated experience.');
  $('formation-field').dataset.phase='build';$('build-stage').dataset.active='build';$('build-heading').textContent='Bringing the pieces together';
  $('build-caption').textContent='Compiling the first working experience.';
 }else if(event.phase==='verifying'){
  setBuildState('execute-inspect-refine','active','Inspecting the experience in a browser and checking interactions.');
  $('formation-field').dataset.phase='verify';$('build-stage').dataset.active='verify';$('build-heading').textContent='Testing the experience';
  $('build-caption').textContent='Running browser inspection and refining if needed.';
 }
}
function renderDirectResponse(response,prompt,model,{saved=true}={}){
 clearMaterialization();unload();
 const surface=$('surface');surface.replaceChildren();surface.hidden=false;$('welcome').hidden=true;
 const article=document.createElement('article');article.className='response-surface';
 const eyebrow=document.createElement('p');eyebrow.className='eyebrow';eyebrow.textContent=current?'A THOUGHT ABOUT THIS EXPERIENCE':'A THOUGHT IN MOTION';
 const heading=document.createElement('h2');heading.textContent='Here is what I found';
 const request=document.createElement('blockquote');request.className='response-request';request.textContent=prompt;
 const answer=document.createElement('div');answer.className='response-answer';
 for(const paragraph of response.split(/\n\s*\n/)){
  const block=document.createElement('p');
  for(const [index,part] of paragraph.split(/\*\*/).entries()){
   if(index%2){const strong=document.createElement('strong');strong.textContent=part;block.append(strong)}
   else block.append(document.createTextNode(part));
  }
  answer.append(block);
 }
 const footer=document.createElement('div');footer.className='response-continuation';
 const label=document.createElement('span');label.textContent=saved?'Saved in this workspace · keep going below.':'Not saved · keep going below or copy this answer now.';
 footer.append(label);if(current){const back=document.createElement('button');back.type='button';back.textContent='Return to '+current.title;back.onclick=()=>open(current.id).catch(error=>note(error.message));footer.append(back)}
 article.append(eyebrow,heading,request,answer,footer);surface.append(article);
 document.body.classList.add('has-response');document.body.classList.remove('is-building');$('build-progress').hidden=true;
 $('operation-response-dialog').open&&$('operation-response-dialog').close();
 note(saved?'Thought saved in this workspace'+(model?' · '+model:''):'Answer ready, but could not be saved.');
}
async function saveAndShowThought(response,prompt,experienceId,model){
 let saved=null;
 try{saved=await api('workspace/thoughts',{prompt,response,experienceId,parentThoughtId:activeThoughtId});renderRecent().catch(()=>{})}catch(error){note('Answer ready, but could not be saved · '+error.message,'error')}
 if(saved){activeThoughtId=saved.id;resetPrompt();sourceFiles.splice(0);renderSourceFiles()}
 renderDirectResponse(response,prompt,model,{saved:!!saved});
 if(!saved)note('Answer ready, but could not be saved. Your original request remains in the composer.','error');
}
function renderScopeControls(){const scope=$('operation-scope');if(!scope)return;const selection=scope.value==='selection';$('revision-mode').hidden=!current;$('creation-options').querySelector('.revision-action-label').hidden=$('revision-mode').hidden;$('choose-targets').hidden=!selection;$('selected-target-count').textContent=selection?(selectedTargetIds.size?selectedTargetIds.size+' selected':'No experiences selected'):'';$('choose-targets').textContent=selectedTargetIds.size?'Choose experiences ('+selectedTargetIds.size+')':'Choose experiences';$('creation-options').classList.toggle('has-selection',scope.value==='selection'||scope.value==='workspace')}
function controls(){for(const id of ['source','history','retry','connect-experience','branch','pin-experience','export-experience','archive-experience'])$(id).disabled=!current;$('connect-current').hidden=!current;const mode=$('revision-mode');if(!current)mode.value='update';mode.hidden=!current;$('generate').textContent='Send';$('prompt').placeholder=current?'What do you want to explore or change?':'Describe what you want to make possible…';$('composer-title').textContent=current?'Continue with '+current.title:'What is on your mind?';$('name').textContent=current?.title||'';$('pin-experience').textContent=current?.pinned?'Unpin experience':'Pin experience';$('operation-scope').value='auto';renderScopeControls()}
function unload(){renderEpoch++;port?.close();port=null;frame?.remove();frame=null}
let renderEpoch=0;
function safePartialDocument(html){
 const parsed=new DOMParser().parseFromString(String(html),'text/html');
 parsed.querySelectorAll('script,iframe,object,embed,form,base,meta[http-equiv],link[rel=preload],link[rel=modulepreload]').forEach(node=>node.remove());
 for(const element of parsed.querySelectorAll('*'))for(const attribute of [...element.attributes]){
  const name=attribute.name.toLowerCase(),value=attribute.value.trim();
  if(name.startsWith('on')||name==='srcdoc'||((name==='src'||name==='href'||name==='poster')&&!/^(?:data:|blob:|#|\/(?!\/)|\.{0,2}\/)/i.test(value)))element.removeAttribute(attribute.name);
 }
 const policy=parsed.createElement('meta');policy.httpEquiv='Content-Security-Policy';policy.content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:";parsed.head.prepend(policy);
 return '<!doctype html>'+parsed.documentElement.outerHTML;
}
function materialize(html){
 if(!partialFrame){partialFrame=document.createElement('iframe');partialFrame.className='partial-frame';partialFrame.title='Experience materializing';partialFrame.setAttribute('sandbox','');partialFrame.referrerPolicy='no-referrer';$('surface').append(partialFrame)}
 $('surface').hidden=false;document.body.classList.add('has-partial');partialFrame.srcdoc=safePartialDocument(html);
}
async function materializeInteractive(html){
 const epoch=++materializationEpoch;partialPort?.close();partialPort=null;partialFrame?.remove();partialFrame=null;
 const nonce=crypto.randomUUID(),preview=await api('preview',{html,nonce,experienceId:current?.id,readOnly:true,sourceFiles:currentSourceFiles});window.infiniteBoardRegisterPreview?.(preview.url,window.infiniteBoardWorkspaceHost?.active,preview.serviceSession,preview.readOnly);if(epoch!==materializationEpoch)return;
 const candidate=document.createElement('iframe');candidate.className='partial-frame interactive-candidate';candidate.title='Interactive candidate preview';candidate.setAttribute('sandbox','allow-scripts');candidate.referrerPolicy='no-referrer';partialFrame=candidate;
 const onReady=event=>{if(epoch!==materializationEpoch||event.source!==candidate.contentWindow||event.data?.type!=='board-ready'||event.data.nonce!==nonce)return;window.removeEventListener('message',onReady);const channel=new MessageChannel();partialPort=channel.port1;partialPort.onmessage=message=>{if(message.data?.type!=='save')return;partialPort.postMessage({type:'save-result',requestId:message.data.requestId,ok:false,error:'Candidate preview changes are not saved until publication.'})};partialPort.start();candidate.contentWindow.postMessage({type:'board-init',nonce},'*',[channel.port2]);partialPort.postMessage({type:'state',data:current?.state||{}})};
 window.addEventListener('message',onReady);setTimeout(()=>window.removeEventListener('message',onReady),10000);candidate.src=preview.url;$('surface').append(candidate);$('surface').hidden=false;document.body.classList.add('has-partial','has-interactive');
}
function clearMaterialization(){materializationEpoch++;partialPort?.close();partialPort=null;partialFrame?.remove();partialFrame=null;document.body.classList.remove('has-partial','has-interactive')}
async function runtime(html,state,experience){
 clearMaterialization();unload();const epoch=++renderEpoch;$('welcome').hidden=true;$('surface').hidden=false;
 const nonce=crypto.randomUUID();
 const preview=await api('preview',{html,nonce,experienceId:experience||undefined});window.infiniteBoardRegisterPreview?.(preview.url,window.infiniteBoardWorkspaceHost?.active,preview.serviceSession,preview.readOnly);if(epoch!==renderEpoch)return;
 frame=document.createElement('iframe');frame.title='Generated experience';frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';
 const local=frame;const onReady=e=>{if(e.source!==local.contentWindow||e.data?.type!=='board-ready'||e.data.nonce!==nonce)return;window.removeEventListener('message',onReady);if(frame!==local)return;
 const channel=new MessageChannel(),localPort=channel.port1;port=localPort;localPort.onmessage=event=>{if(frame!==local||event.data?.type!=='save')return;const {requestId,data}=event.data,reply=(ok,error,saved)=>{try{localPort.postMessage({type:'save-result',requestId,ok,error,data:saved})}catch{}};if(!Number.isSafeInteger(requestId)||requestId<1){return}if(!data||typeof data!=='object'||Array.isArray(data)){reply(false,'Saved state must be an object.');return}if(!experience){reply(false,'This experience has not been saved yet.');return}const task=queue.catch(()=>{}).then(()=>api('experiences/'+experience+'/state',data));queue=task.catch(()=>{});task.then(saved=>reply(true,null,saved),error=>{note(error.message);reply(false,error.message)})};localPort.start();local.contentWindow.postMessage({type:'board-init',nonce},'*',[channel.port2]);localPort.postMessage({type:'state',data:state||{}})};
 window.addEventListener('message',onReady);setTimeout(()=>window.removeEventListener('message',onReady),10000);
 frame.src=preview.url;
 $('surface').replaceChildren(frame);
}
function relativeTime(value){const seconds=Math.max(0,Math.round((Date.now()-Number(value))/1000));if(seconds<60)return'Just now';if(seconds<3600)return Math.floor(seconds/60)+'m ago';if(seconds<86400)return Math.floor(seconds/3600)+'h ago';if(seconds<604800)return Math.floor(seconds/86400)+'d ago';return new Date(Number(value)).toLocaleDateString()}
function renderSaved(){
 const query=$('experience-search').value.trim().toLowerCase(),items=savedItems.filter(item=>item.title.toLowerCase().includes(query));$('saved').replaceChildren();
 $('library-title').textContent=showArchived?'Archived experiences':'Continue where you left off';$('toggle-archived').textContent=showArchived?'Show active':'Show archived';
 $('experience-count').textContent=savedItems.length;
 if(!items.length){const empty=document.createElement('div');empty.className='library-empty';empty.innerHTML=query?'<strong>No matching experiences</strong><span>Try a different name or search every workspace with ⌘K.</span>':showArchived?'<strong>No archived experiences</strong><span>Anything you archive will wait here until you restore it.</span>':'<strong>This workspace is open</strong><span>Share an intention below. Your first useful experience will be saved here automatically.</span>';$('saved').append(empty);return}
 for(const item of items){const b=document.createElement('button');b.className='saved-item';b.dataset.experience=item.id;const glyph=document.createElement('span');glyph.className='saved-glyph';glyph.textContent=item.title.trim().slice(0,1).toUpperCase()||'∞';const copy=document.createElement('span');const title=document.createElement('strong');title.textContent=item.title;const meta=document.createElement('small');meta.textContent=(item.pinned?'Pinned · ':'')+'Updated '+relativeTime(item.updated);copy.append(title,meta);const arrow=document.createElement('span');arrow.className='saved-arrow';arrow.textContent=showArchived?'Restore':'Open';b.append(glyph,copy,arrow);b.onclick=()=>showArchived?restoreExperience(item.id).catch(error=>note(error.message)):open(item.id).catch(error=>note(error.message));$('saved').append(b)}
}
async function list(){savedItems=await api(showArchived?'experiences/archived':'experiences');renderSaved();if(!showArchived)renderRecent().catch(()=>{})}
async function renderRecent(){const [activity,thoughts]=await Promise.all([api('activity?limit=6'),api('workspace/thoughts?limit=8')]),root=$('recent-intentions');root.replaceChildren();const entries=[...activity.filter(item=>item.prompt).map(item=>({type:'experience',...item})),...thoughts.map(item=>({type:'thought',...item}))].sort((a,b)=>b.created-a.created);const unique=[];for(const item of entries){if(unique.some(entry=>entry.prompt===item.prompt))continue;unique.push(item);if(unique.length===4)break}$('recent-section').hidden=!unique.length;for(const item of unique){const button=document.createElement('button');button.type='button';const prompt=document.createElement('span');prompt.textContent=item.prompt;const detail=document.createElement('small');detail.textContent=item.type==='thought'?'Thought · '+relativeTime(item.created):item.title+' · '+relativeTime(item.created);button.append(prompt,detail);button.onclick=()=>item.type==='thought'?openThought(item.id).catch(error=>note(error.message)):open(item.experience).catch(error=>note(error.message));root.append(button)}}
async function openThought(id){await queue;const thought=await api('workspace/thoughts/'+id);current=thought.experienceId?await api('experiences/'+thought.experienceId):null;activeThoughtId=thought.id;draft=null;controls();renderDirectResponse(thought.response,thought.prompt);resetPrompt();$('prompt').focus()}

async function restoreExperience(id){await api('experiences/'+id,{archived:false},undefined,'PATCH');await list();note('Experience restored to this workspace.')}
async function showTargetPicker(){const root=$('target-picker-items');root.replaceChildren();const items=await api('experiences');targetDraft=new Set(selectedTargetIds);if(!targetDraft.size&&current)targetDraft.add(current.id);if(!items.length){const empty=document.createElement('p');empty.className='muted';empty.textContent='This workspace has no saved experiences yet.';root.append(empty)}for(const item of items){const label=document.createElement('label');label.className='target-option';const input=document.createElement('input');input.type='checkbox';input.value=item.id;input.checked=targetDraft.has(item.id);input.onchange=()=>{input.checked?targetDraft.add(item.id):targetDraft.delete(item.id)};const copy=document.createElement('span');const title=document.createElement('strong');title.textContent=item.title;const meta=document.createElement('small');meta.textContent=item.id===current?.id?'Open experience':'Updated '+relativeTime(item.updated);copy.append(title,meta);label.append(input,copy);root.append(label)}$('apply-target-picker').disabled=!items.length;$('target-picker-dialog').showModal()}
function closeTargetPicker(){if($('target-picker-dialog').open)$('target-picker-dialog').close()}
function applyTargetPicker(){selectedTargetIds=new Set(targetDraft);closeTargetPicker();renderScopeControls()}
async function showConnectionDialog(){
 if(!current)return;closeAppMenu();const root=$('connection-items');root.replaceChildren();$('connection-intent').value='';const items=await api('experiences/'+current.id+'/connections?limit=12');
 if(!items.length){const empty=document.createElement('div');empty.className='library-empty';empty.innerHTML='<strong>No other experiences yet</strong><span>Create another experience in this workspace, then connect them here.</span>';root.append(empty);$('prepare-connection').disabled=true}
 else{$('prepare-connection').disabled=false;for(const item of items){const label=document.createElement('label');label.className='connection-option';const input=document.createElement('input');input.type='radio';input.name='connection-target';input.value=item.id;const copy=document.createElement('span');const title=document.createElement('strong');title.textContent=item.title;const detail=document.createElement('small');const serviceCount=(item.services||[]).reduce((sum,service)=>sum+(service.functions?.length||0),0);detail.textContent=serviceCount?serviceCount+' reusable service'+(serviceCount===1?'':'s'):item.sharedTerms?.length?'Related context · '+item.sharedTerms.join(', '):item.description||'Available in this workspace';copy.append(title,detail);label.append(input,copy);root.append(label)}root.querySelector('input')?.click()}
 $('connection-dialog').showModal();
}
function closeConnectionDialog(){if($('connection-dialog').open)$('connection-dialog').close()}
function prepareConnection(){
 const target=$('connection-items').querySelector('input:checked'),intent=$('connection-intent').value.trim();if(!target){note('Choose an experience to connect.');return}if(!intent){$('connection-intent').focus();note('Describe what the connection should make possible.');return}
 selectedTargetIds=new Set([current.id,target.value]);$('operation-scope').value='selection';renderScopeControls();$('creation-options').open=true;const targetName=target.closest('label').querySelector('strong').textContent;$('prompt').value='Connect '+current.title+' with '+targetName+' so they can '+intent.replace(/[.!?]+$/,'')+'. Preserve both apps and their existing data.';resizePrompt();closeConnectionDialog();$('prompt').focus();note('Connection request ready. Review it, then send when you are ready.');
}
let operationApprovalResolve=null,operationApprovalCancelHandler=null;
function settleOperationApproval(approved){const dialog=$('operation-confirmation-dialog');if(operationApprovalCancelHandler){dialog.removeEventListener('cancel',operationApprovalCancelHandler);operationApprovalCancelHandler=null}if(dialog.open)dialog.close();const resolve=operationApprovalResolve;operationApprovalResolve=null;resolve?.(approved)}
function requestOperationApproval(items,request,coordination,inferredScope){const root=$('operation-confirmation-items');root.replaceChildren();$('operation-confirmation-request').textContent=String(request||'');if(inferredScope==='inferred-selection'||inferredScope==='workspace'){const scopeNote=document.createElement('p');scopeNote.className='muted';scopeNote.style.marginBottom='12px';scopeNote.textContent=inferredScope==='inferred-selection'?'InfiniteBoard found '+items.length+' experience'+(items.length===1?'':'s')+' this request depends on.':'InfiniteBoard inspected the whole workspace for this request.';root.append(scopeNote)}if(coordination?.mode==='shared-contract'&&coordination.contract){const plan=document.createElement('div');plan.className='connection-plan';const label=document.createElement('span');label.textContent='SHARED CONNECTION';const summary=document.createElement('strong');summary.textContent=coordination.contract.summary;const detail=document.createElement('small');detail.textContent=coordination.contract.resources.length+' shared resource'+(coordination.contract.resources.length===1?'':'s')+' · '+coordination.contract.flows.length+' planned data flow'+(coordination.contract.flows.length===1?'':'s')+' · each app passed isolated checks';plan.append(label,summary,detail);root.append(plan)}for(const item of items){const row=document.createElement('div');row.className='operation-confirmation-item';const isNew=item.action==='create'||item.kind==='create'||(!item.experience&&!item.id)||item.expectedRevision===undefined;const title=document.createElement('strong');title.textContent=(isNew?'Create new experience · ':'Focused update · ')+String(item.title||'Untitled experience');row.append(title);const detail=String(item.request||item.prompt||'').trim();if(detail&&detail!==request){const planned=document.createElement('small');planned.textContent=detail;row.append(planned)}root.append(row)}return new Promise(resolve=>{operationApprovalResolve=resolve;operationApprovalCancelHandler=event=>{event.preventDefault();settleOperationApproval(false)};$('operation-confirmation-dialog').addEventListener('cancel',operationApprovalCancelHandler);$('operation-confirmation-dialog').showModal()})}
async function open(id){resetPrompt();await queue;current=await api('experiences/'+id);activeThoughtId=null;draft=null;$('revision-mode').value='update';controls();document.body.classList.remove('is-building','has-response');document.body.classList.add('has-experience');$('build-progress').hidden=true;await runtime(current.html,current.state,id);$('panel').hidden=true;$('workspace-panel').hidden=true;note('Saved · '+relativeTime(current.updated))}
function showSource(){const tree=draft?.sourceTree||current?.sourceTree,entry=tree?.entry||'index.html';$('panel').hidden=false;$('panel-title').textContent=draft?'Review candidate':'Source';$('editor').hidden=false;$('title').hidden=false;$('publish').hidden=false;$('revisions').classList.remove('connections');$('revisions').replaceChildren();$('title').value=draft?.title||current?.title||'Untitled';$('editor').value=tree?.files?.[entry]??draft?.html??current?.html??'';$('editor').dataset.project=tree?'true':'false';$('source-editor-label').textContent=tree?'Editable source · '+entry:'HTML, CSS and JavaScript';}
let oauthPopup=null,oauthExpectedOrigin=null,oauthPoll=null;
const providerDescriptions={tinyfish:'Public web search and page retrieval',context7:'Framework and API documentation · no sign-in',openalex:'Academic literature search'};
let clineMarketplaceType='mcp';
let clineMarketplaceItems=[];
async function showConnections(){
  $('panel').hidden=false;
  $('panel-title').textContent='Connections & Marketplace';
  $('editor').hidden=true;$('title').hidden=true;$('publish').hidden=true;
  const root=$('revisions');root.classList.add('connections');root.replaceChildren();
  const data=await api('mcp/providers').catch(error=>{note(error.message);return {providers:[]};});
  const connected=document.createElement('section');connected.className='marketplace-connections';
  const connectedTitle=document.createElement('h3');connectedTitle.textContent='Connected sources';connected.append(connectedTitle);
  if(!(data.providers||[]).length){const empty=document.createElement('p');empty.className='muted';empty.textContent='No sources connected yet.';connected.append(empty);}
  for(const provider of data.providers||[]){
    const row=document.createElement('div');row.className='connection-row';
    const copy=document.createElement('div');copy.className='connection-copy';
    const label=document.createElement('strong');label.textContent=provider.label;
    const detail=document.createElement('span');detail.textContent=provider.connected?'Connected; read-only tools are available.':provider.authRequired?'Authorization is required.':'Ready to connect.';
    copy.append(label,detail);row.append(copy);
    if(provider.marketplace){const button=document.createElement('button');button.type='button';button.textContent='Disconnect';button.onclick=async()=>{try{await api('marketplace/disconnect',{id:provider.id});await showConnections();}catch(error){note(error.message);}};row.append(button);}
    else if(provider.authRequired&&!provider.connected){const button=document.createElement('button');button.type='button';button.textContent='Connect';button.onclick=()=>connectProvider(provider.id);row.append(button);}
    connected.append(row);
  }
  const market=document.createElement('section');market.className='marketplace-shell';
  const heading=document.createElement('h3');heading.textContent='Cline Marketplace';
  const description=document.createElement('p');description.className='muted';description.textContent='Connect hosted MCP servers. Browse Cline plugins and skills from this catalog.';
  const disclosure=document.createElement('p');disclosure.className='marketplace-disclosure';disclosure.textContent='Connected sources expose non-destructive tools. Using one may send relevant board context to its MCP endpoint.';
  const search=document.createElement('input');search.id='marketplace-search';search.type='search';search.placeholder='Search marketplace';search.setAttribute('aria-label','Search marketplace');
  const tabs=document.createElement('div');tabs.className='marketplace-tabs';tabs.setAttribute('role','tablist');
  for(const opt of [{id:'mcp',label:'MCP servers'},{id:'plugin',label:'Plugins'},{id:'skill',label:'Skills'}]){const button=document.createElement('button');button.type='button';button.className='marketplace-tab';button.dataset.type=opt.id;button.textContent=opt.label;button.setAttribute('role','tab');button.setAttribute('aria-pressed',String(opt.id===clineMarketplaceType));button.onclick=async()=>{clineMarketplaceType=opt.id;tabs.querySelectorAll('button').forEach(tab=>tab.setAttribute('aria-pressed',String(tab.dataset.type===opt.id)));await loadMarketplace(opt.id);};tabs.append(button);}
  const status=document.createElement('p');status.id='marketplace-status';status.className='muted';
  const grid=document.createElement('div');grid.id='marketplace-grid';grid.className='marketplace-grid';search.oninput=renderMarketplaceItems;
  market.append(heading,description,disclosure,search,tabs,status,grid);root.append(connected,market);await loadMarketplace(clineMarketplaceType);return data;
}

async function loadMarketplace(type){
  const status=$('marketplace-status'),grid=$('marketplace-grid');if(!status||!grid)return;
  status.textContent='Loading marketplace…';grid.replaceChildren();
  try{const data=await api('marketplace?type='+encodeURIComponent(type));clineMarketplaceItems=data.items||[];status.textContent=clineMarketplaceItems.length+' listings from Cline Marketplace';renderMarketplaceItems();}
  catch(error){status.textContent=error.message||'Marketplace could not be loaded.';}
}
function renderMarketplaceItems(){
  const grid=$('marketplace-grid'),search=$('marketplace-search');if(!grid||!search)return;
  const q=search.value.trim().toLowerCase();const items=clineMarketplaceItems.filter(item=>[item.name,item.description,item.author,...(item.tags||[])].join(' ').toLowerCase().includes(q));grid.replaceChildren();
  if(!items.length){const empty=document.createElement('p');empty.className='muted';empty.textContent='No matching listings.';grid.append(empty);return;}
  for(const item of items){
    const card=document.createElement('article');card.className='marketplace-card';
    const title=document.createElement('h4');title.textContent=item.name;
    const kind=document.createElement('span');kind.className='marketplace-badge';kind.textContent=item.kind==='mcp'?'MCP server':item.kind==='plugin'?'Cline plugin':'Cline skill';
    const description=document.createElement('p');description.className='marketplace-description';description.textContent=item.description||'No description provided.';
    const meta=document.createElement('p');meta.className='muted marketplace-meta';meta.textContent=[item.author,...(item.tags||[])].filter(Boolean).join(' · ');
    const actions=document.createElement('div');actions.className='marketplace-actions';
    if(item.kind==='mcp'&&item.compatible){
      if(item.connected){const badge=document.createElement('span');badge.className='marketplace-connected';badge.textContent='Connected';actions.append(badge);const disconnect=document.createElement('button');disconnect.type='button';disconnect.textContent='Disconnect';disconnect.onclick=async()=>{try{await api('marketplace/disconnect',{id:item.connectionId});await showConnections();}catch(error){note(error.message);}};actions.append(disconnect);}
      else{const button=document.createElement('button');button.type='button';button.textContent='Connect';button.onclick=()=>showMarketplaceConnectForm(item,card);actions.append(button);}
    }else{const reason=document.createElement('span');reason.className='muted marketplace-compatibility';reason.textContent=item.compatibilityReason||'This Cline package is browse-only in InfiniteBoard.';actions.append(reason);}
    const link=document.createElement('a');link.href=item.homepage||item.listing||'https://github.com/cline/marketplace';link.target='_blank';link.rel='noopener noreferrer';link.textContent=item.kind==='mcp'&&item.compatible?'View listing':'Open in Cline Marketplace';actions.append(link);
    card.append(title,kind,description,meta,actions);grid.append(card);
  }
}
function showMarketplaceConnectForm(item,card){
  card.querySelector('.marketplace-connect-form')?.remove();const form=document.createElement('form');form.className='marketplace-connect-form';
  const noteText=document.createElement('p');noteText.textContent='Only non-destructive tools are exposed. Relevant board context may be sent when you use this source.';form.append(noteText);
  for(const field of item.requiredInputs||[]){const label=document.createElement('label');label.textContent=field.name+(field.required?' *':'');const input=document.createElement('input');input.type='password';input.autocomplete='off';input.dataset.credential=field.name;input.required=field.required;label.append(input);form.append(label);if(field.description){const help=document.createElement('small');help.className='muted';help.textContent=field.description;form.append(help);}if(field.url){const link=document.createElement('a');link.href=field.url;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Get credential';form.append(link);}}
  const actions=document.createElement('div');actions.className='marketplace-actions';const submit=document.createElement('button');submit.type='submit';submit.textContent='Connect source';const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.onclick=()=>form.remove();const message=document.createElement('small');message.className='muted';actions.append(submit,cancel);form.append(actions,message);
  form.onsubmit=async event=>{event.preventDefault();submit.disabled=true;message.textContent='Connecting…';const credentials=Object.fromEntries([...form.querySelectorAll('[data-credential]')].map(input=>[input.dataset.credential,input.value]));try{await api('marketplace/connect',{id:item.id,credentials});note('Connected '+item.name+'.');await showConnections();}catch(error){submit.disabled=false;message.textContent=error.message||'Connection failed.';}};card.append(form);
}

async function connectProvider(id){
 const popup=window.open('about:blank','infiniteboard-oauth-'+id,'popup,width=520,height=720');
 if(!popup){note('Allow popups to connect this source.');return}
 oauthPopup=popup;note('Starting provider authorization…');
 try{
  const result=await api('mcp/'+encodeURIComponent(id)+'/connect',{});
  if(result.authorizationUrl){
   const target=new URL(result.authorizationUrl);
   if(target.protocol!=='https:')throw new Error('Provider returned an insecure authorization link.');
   oauthExpectedOrigin=result.callbackOrigin||location.origin;
   popup.location=target.href;note('Continue in the authorization window.');
   clearInterval(oauthPoll);
   oauthPoll=setInterval(async()=>{
    if(!popup.closed)return;
    clearInterval(oauthPoll);oauthPoll=null;oauthPopup=null;oauthExpectedOrigin=null;
    await new Promise(resolve=>setTimeout(resolve,700));
    try{const status=await showConnections();const connected=status.providers?.find(item=>item.id===id)?.connected;note(connected?'Provider connected.':'Authorization window closed; provider is still disconnected.')}
    catch(error){note(error.message)}
   },500);
  }else{popup.close();oauthPopup=null;oauthExpectedOrigin=null;await showConnections();note('Provider is already connected.')}
 }catch(error){popup.close();oauthPopup=null;oauthExpectedOrigin=null;clearInterval(oauthPoll);oauthPoll=null;note(error.message)}
}
window.addEventListener('message',event=>{
 if(event.origin!==oauthExpectedOrigin||event.source!==oauthPopup||event.data?.type!=='infiniteboard-mcp-oauth')return;
 clearInterval(oauthPoll);oauthPoll=null;oauthPopup=null;oauthExpectedOrigin=null;
 showConnections().catch(error=>note(error.message));note(event.data.ok?'Provider connected.':'Connection failed. Retry from Context.');
});

async function showWorkspaces(){
 $('workspace-panel').hidden=false;$('panel').hidden=true;$('workspace-button').setAttribute('aria-expanded','true');
 const [workspaces,activeWorkspace]=await Promise.all([api('workspaces'),api('workspaces/current')]);workspaceCurrent=activeWorkspace;
 $('workspace-label').textContent=activeWorkspace.name;$('workspace-list').replaceChildren();
 for(const workspace of workspaces){
  const row=document.createElement('button');row.type='button';row.className='workspace-row';row.dataset.active=String(workspace.id===activeWorkspace.id);
  const copy=document.createElement('span');const label=document.createElement('strong');label.textContent=workspace.name;const count=document.createElement('small');count.textContent=workspace.experienceCount+' experience'+(workspace.experienceCount===1?'':'s');copy.append(label,count);
  const state=document.createElement('span');state.textContent=workspace.id===activeWorkspace.id?'Current':'Open';row.append(copy,state);
  row.onclick=()=>window.infiniteBoardWorkspaceHost?.switchTo(workspace.id);$('workspace-list').append(row);
 }
 $('workspace-name').value=activeWorkspace.name;$('workspace-description').value=activeWorkspace.description||'';$('workspace-instructions').value=activeWorkspace.instructions||'';
 $('workspace-settings').hidden=false;$('archive-workspace').hidden=activeWorkspace.id==='workspace-default';
}
function closeWorkspaces(){$('workspace-panel').hidden=true;$('workspace-button').setAttribute('aria-expanded','false')}
$('workspace-button').onclick=()=>{$('workspace-panel').hidden?showWorkspaces().catch(error=>note(error.message)):closeWorkspaces()};
$('close-workspaces').onclick=closeWorkspaces;
$('workspace-create-form').onsubmit=async event=>{event.preventDefault();const input=$('new-workspace-name'),name=input.value.trim();if(!name)return;try{const created=await api('workspaces',{name});input.value='';window.infiniteBoardWorkspaceHost?.switchTo(created.id)}catch(error){note(error.message)}};
$('save-workspace').onclick=async()=>{if(!workspaceCurrent)return;try{workspaceCurrent=await api('workspaces/'+workspaceCurrent.id,{name:$('workspace-name').value,description:$('workspace-description').value,instructions:$('workspace-instructions').value},undefined,'PATCH');$('workspace-label').textContent=workspaceCurrent.name;await showWorkspaces();note('Workspace settings saved.')}catch(error){note(error.message)}};
$('archive-workspace').onclick=async()=>{if(!workspaceCurrent||workspaceCurrent.id==='workspace-default')return;try{await api('workspaces/'+workspaceCurrent.id+'/archive',{});window.infiniteBoardWorkspaceHost?.switchTo('workspace-default')}catch(error){note(error.message)}};
$('experience-search').oninput=renderSaved;
$('toggle-archived').onclick=()=>{showArchived=!showArchived;list().catch(error=>note(error.message))};

let commandEpoch=0;
function commandRow({label,detail,kind='Experience',action}){
 const button=document.createElement('button');button.type='button';button.className='command-row';const badge=document.createElement('span');badge.textContent=kind;const copy=document.createElement('span');const title=document.createElement('strong');title.textContent=label;const description=document.createElement('small');description.textContent=detail||'';copy.append(title,description);button.append(badge,copy);button.onclick=action;return button;
}
function closeCommands(){$('command-palette').close()}
async function renderCommands(){
 const epoch=++commandEpoch,query=$('command-search-input').value.trim(),root=$('command-results');root.replaceChildren();
 if(!query){
  const commands=[
   {label:'Start a new experience',detail:'Return home and express a new intention',kind:'Command',action:()=>{closeCommands();$('home').click()}},
   {label:'Manage workspaces',detail:'Switch spaces or update standing guidance',kind:'Command',action:()=>{closeCommands();showWorkspaces().catch(error=>note(error.message))}},
   {label:'Connect sources',detail:'Browse context providers and MCP capabilities',kind:'Command',action:()=>{closeCommands();showConnections().catch(error=>note(error.message))}},
   {label:'Import an experience',detail:'Open a portable InfiniteBoard JSON export',kind:'Command',action:()=>{closeCommands();$('import-file').click()}}
  ];for(const command of commands)root.append(commandRow(command));
  const [activity,thoughts]=await Promise.all([api('activity?limit=8').catch(()=>[]),api('workspace/thoughts?limit=8').catch(()=>[])]);if(epoch!==commandEpoch)return;
  const entries=[...activity.map(item=>({type:'experience',...item})),...thoughts.map(item=>({type:'thought',...item}))].sort((a,b)=>b.created-a.created).slice(0,8);
  if(entries.length){const heading=document.createElement('p');heading.className='command-section';heading.textContent='Recent intentions';root.append(heading);for(const item of entries)root.append(commandRow({label:item.prompt,detail:item.type==='thought'?'Thought · '+relativeTime(item.created):item.title+' · '+relativeTime(item.created),kind:'History',action:()=>{closeCommands();(item.type==='thought'?openThought(item.id):open(item.experience)).catch(error=>note(error.message))}}))}
  return;
 }
 if(query.length<2){root.append(commandRow({label:'Keep typing',detail:'Search uses two or more characters',kind:'Search',action:()=>$('command-search-input').focus()}));return}
 const results=await api('search?q='+encodeURIComponent(query)+'&limit=30').catch(error=>{note(error.message);return[]});if(epoch!==commandEpoch)return;
 if(!results.length){root.append(commandRow({label:'No matching experiences',detail:'Searches titles and the intentions that created them',kind:'Search',action:()=>{}}));return}
 for(const item of results)root.append(commandRow({label:item.title,detail:item.workspaceName+(item.prompt?' · '+item.prompt:''),kind:'Experience',action:()=>{closeCommands();if(item.workspaceId===window.infiniteBoardWorkspaceHost?.active)open(item.id).catch(error=>note(error.message));else{sessionStorage.setItem('infiniteboard.openExperience',item.id);window.infiniteBoardWorkspaceHost?.switchTo(item.workspaceId)}}}));
}
function openCommands(){const dialog=$('command-palette');if(!dialog.open)dialog.showModal();$('command-search-input').value='';renderCommands().catch(error=>note(error.message));$('command-search-input').focus()}
$('command-button').onclick=openCommands;$('command-search-input').oninput=()=>renderCommands().catch(error=>note(error.message));
$('command-palette').onkeydown=event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){const rows=[...$('command-results').querySelectorAll('.command-row')];if(!rows.length)return;event.preventDefault();const currentIndex=rows.indexOf(document.activeElement),direction=event.key==='ArrowDown'?1:-1,index=currentIndex<0?(direction>0?-1:rows.length):currentIndex;rows[Math.max(0,Math.min(rows.length-1,index+direction))]?.focus()}else if(event.key==='Enter'&&document.activeElement===$('command-search-input')){event.preventDefault();$('command-results').querySelector('.command-row')?.click()}};
$('command-palette').onclick=event=>{if(event.target===$('command-palette'))closeCommands()};

const closeAppMenu=()=>{$('app-menu').open=false};
const setChromeHidden=hidden=>{document.body.classList.toggle('ui-hidden',hidden);$('toggle-ui')?.setAttribute('aria-pressed',String(hidden));if($('show-ui'))$('show-ui').hidden=!hidden;if(hidden){$('panel').hidden=true;closeWorkspaces();closeAppMenu()}};$('toggle-ui').onclick=()=>setChromeHidden(true);$('show-ui').onclick=()=>setChromeHidden(false);document.addEventListener('keydown',event=>{if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){event.preventDefault();openCommands();return}if((event.metaKey||event.ctrlKey)&&event.key==='Enter'&&document.activeElement===$('prompt')){event.preventDefault();$('prompt-form').requestSubmit();return}if(event.key==='Escape'){if($('command-palette').open)closeCommands();else if(document.body.classList.contains('ui-hidden'))setChromeHidden(false);else{$('panel').hidden=true;closeWorkspaces();closeAppMenu()}}});$('source').onclick=()=>{closeAppMenu();showSource()};$('connectors').onclick=()=>showConnections().catch(e=>note(e.message));$('close').onclick=()=>{$('panel').hidden=true};$('review-candidate').onclick=showSource;
$('home').onclick=async()=>{await queue;generation?.abort();clearMaterialization();unload();current=null;activeThoughtId=null;draft=null;resetPrompt();controls();document.body.classList.remove('is-building','has-experience','has-response');$('panel').hidden=true;closeWorkspaces();$('build-progress').hidden=true;$('build-progress').classList.remove('is-ready','is-overlay');$('surface').hidden=true;$('welcome').hidden=false;await list();note('')};
$('revision-mode').onchange=controls;
 $('publish').onclick=async()=>{try{await queue;const baseTree=draft?.sourceTree||current?.sourceTree;let html=$('editor').value,sourceTree;if(baseTree){const entry=baseTree.entry||'index.html',candidate={...baseTree,files:{...baseTree.files,[entry]:$('editor').value}},compiled=await api('compile',candidate);html=compiled.html;sourceTree=compiled.source}else sourceTree=undefined;const targetId=draft?.branchId||current?.id,targetRevision=draft?.branchRevision||current?.active,data=await api('experiences',{experience:targetId,expectedRevision:targetRevision,title:$('title').value,html,prompt:draft?.prompt||current?.prompt||'',context:draft?.context||current?.context||{},sourceTree});if(draft?.state)await api('experiences/'+data.id+'/state',draft.state);await open(data.id);await list();note(draft?.branchId?'Branch saved.':'Revision saved. You can restore the previous version from history.')}catch(e){note(e.message)}};
$('history').onclick=async()=>{if(!current)return;closeAppMenu();current=await api('experiences/'+current.id);$('panel').hidden=false;$('panel-title').textContent='Revision history';$('revisions').classList.remove('connections');$('editor').hidden=true;$('title').hidden=true;$('publish').hidden=true;$('revisions').replaceChildren();for(const r of current.history){const b=document.createElement('button');b.className='revision-item';b.textContent=(r.id===current.active?'Current · ':'Restore · ')+new Date(r.created).toLocaleString();b.onclick=async()=>{await queue;await api('experiences/'+current.id+'/restore',{revision:r.id});await open(current.id)};$('revisions').append(b)}};
$('branch').onclick=async()=>{try{closeAppMenu();await queue;const result=await api('experiences/'+current.id+'/fork',{});await open(result.id);await list();note('Branch created. Changes here will not affect the original.')}catch(e){note(e.message)}};
$('retry').onclick=()=>{if(!current?.prompt)return;closeAppMenu();$('prompt').value=current.prompt;$('prompt-form').requestSubmit()};
$('connect-experience').onclick=()=>showConnectionDialog().catch(error=>note(error.message));
$('connect-current').onclick=()=>showConnectionDialog().catch(error=>note(error.message));
$('close-connection-dialog').onclick=closeConnectionDialog;
$('cancel-connection').onclick=closeConnectionDialog;
$('prepare-connection').onclick=prepareConnection;
$('pin-experience').onclick=async()=>{if(!current)return;try{closeAppMenu();await api('experiences/'+current.id,{pinned:!current.pinned},undefined,'PATCH');current.pinned=!current.pinned;controls();await list();note(current.pinned?'Pinned to the top of this workspace.':'Removed from pinned experiences.')}catch(error){note(error.message)}};
$('archive-experience').onclick=async()=>{if(!current)return;try{closeAppMenu();await api('experiences/'+current.id,{archived:true},undefined,'PATCH');note('Experience archived.');$('home').click()}catch(error){note(error.message)}};
 $('export-experience').onclick=()=>{if(!current)return;closeAppMenu();const payload={kind:'infiniteboard/experience-export@1',exportedAt:new Date().toISOString(),title:current.title,html:current.html,prompt:current.prompt,context:current.context,state:current.state,sourceTree:current.sourceTree||undefined};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=current.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'.infiniteboard.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);note('Portable experience exported.')};
$('import-experience').onclick=()=>{closeAppMenu();$('import-file').click()};
 $('import-file').onchange=async()=>{const file=$('import-file').files?.[0];$('import-file').value='';if(!file)return;try{if(file.size>5*1024*1024)throw new Error('Experience exports must be under 5 MB.');const value=JSON.parse(await file.text());if(value.kind!=='infiniteboard/experience-export@1'||typeof value.html!=='string'||typeof value.title!=='string')throw new Error('This is not a valid InfiniteBoard experience export.');const saved=await api('experiences',{title:value.title,html:value.html,prompt:String(value.prompt||''),context:value.context&&typeof value.context==='object'?value.context:{},sourceTree:value.sourceTree&&typeof value.sourceTree==='object'?value.sourceTree:undefined});if(value.state&&typeof value.state==='object'&&!Array.isArray(value.state))await api('experiences/'+saved.id+'/state',value.state);await open(saved.id);await list();note('Experience imported into '+$('workspace-label').textContent+'.')}catch(error){note(error.message)}};
$('cancel').onclick=()=>generation?.abort();
$('revision-mode').onchange=controls;
$('operation-scope').onchange=()=>{renderScopeControls();if($('operation-scope').value==='selection')showTargetPicker().catch(error=>note(error.message))};
$('choose-targets').onclick=()=>showTargetPicker().catch(error=>note(error.message));
$('close-target-picker').onclick=closeTargetPicker;
$('cancel-target-picker').onclick=closeTargetPicker;
$('apply-target-picker').onclick=applyTargetPicker;
$('close-operation-response').onclick=()=>$('operation-response-dialog').close();
$('close-operation-confirmation').onclick=()=>settleOperationApproval(false);
$('cancel-operation-changes').onclick=()=>settleOperationApproval(false);
$('apply-operation-changes').onclick=()=>settleOperationApproval(true);
$('prompt-form').onsubmit=async e=>{
 e.preventDefault();
 if(generation)return;
 if(draft?.unsaved){$('review-candidate').click();note('Review or save the verified candidate before starting another build.');return}
 const prompt=$('prompt').value.trim();if(!prompt)return;
 const starting=current,revisionMode=starting?$('revision-mode').value:'update';
 let scope=$('operation-scope').value;
 if(scope==='auto')scope='experience';
 const targetExperiences=scope==='selection'?[...selectedTargetIds]:[];
 if(scope==='selection'&&!targetExperiences.length){note('Choose at least one experience for this operation.');$('choose-targets').focus();return}
 generation=new AbortController();$('generate').disabled=true;$('cancel').hidden=false;$('revision-mode').disabled=true;$('operation-scope').disabled=true;$('choose-targets').disabled=true;
 startBuild(prompt);note(starting?'Working on your intention…':'Your environment is taking shape…');
 try{
  await queue;
  const request={prompt,experience:starting?.id,expectedRevision:starting?.active,revisionMode,scope,targetExperiences,replyToThoughtId:activeThoughtId,sourceFiles:sourceFiles.map(({name,type,size,text,pdfBase64,officeBase64})=>({name,type,size,text,pdfBase64,officeBase64}))};
   currentSourceFiles=request.sourceFiles.map(file=>({name:file.name,type:file.type||'text/plain',sourceBytes:file.size??new TextEncoder().encode(file.text||'').length,text:file.text||'',pages:file.pages||[]}));
  const result=await streamGenerate(request,generation.signal,applyBuildEvent);
  if(typeof result.response==='string'&&result.response.trim()){
   await saveAndShowThought(result.response.trim(),prompt,starting?.id||null,result.model);return;
  }
  if(result.operation){
   const items=Array.isArray(result.operation.items)?result.operation.items:[];
   if(!items.length){
    const response=String(result.operation.response||'').trim();
    if(response){
     await saveAndShowThought(response,prompt,starting?.id||null,result.model);
    }else{
     document.body.classList.remove('is-building');
     $('build-progress').hidden=true;
     if(starting){
      $('surface').hidden=false;
      $('welcome').hidden=true;
     }else{
      $('surface').hidden=true;
      $('welcome').hidden=false;
     }
     note('No experience changes were made.');
    }
    return;
   }
   const approved=await requestOperationApproval(items,prompt,result.operation.coordination,result.operation.scope);
   if(!approved){clearMaterialization();document.body.classList.remove('is-building');$('build-progress').hidden=true;if(starting){$('surface').hidden=false;$('welcome').hidden=true}else{$('surface').hidden=true;$('welcome').hidden=false}note('No changes applied. Existing experiences are unchanged.');return}
   setBuildState('persist-update-context','active','Saving the verified coordinated changes.');$('build-stage').dataset.active='save';$('build-caption').textContent='Saving '+items.length+' verified experience updates together.';
   const published=await api('experiences/batch',{items}),savedItems=Array.isArray(published.items)?published.items:[];
   resetPrompt();sourceFiles.splice(0);renderSourceFiles();
   const startingIndex=items.findIndex(item=>item.experience&&item.experience===starting?.id),openId=savedItems[startingIndex>=0?startingIndex:0]?.id;
   if(!openId)throw new Error('Coordinated changes were saved, but no experience id was returned.');
   await open(openId);await list();note('Coordinated update saved to '+items.length+' experience'+(items.length===1?'':'s')+' · '+result.model);
   return;
  }
  draft=result.candidate;
  if(revisionMode==='copy'&&starting){const branch=await api('experiences/'+starting.id+'/fork',{});draft.branchId=branch.id;draft.branchRevision=branch.revision}
  draft.state=starting?(await api('experiences/'+starting.id)).state:{};
  setBuildState('persist-update-context','active',revisionMode==='copy'?'Saving the derived experience and its independent data.':'Saving the verified experience so you can return to it anytime.');$('build-stage').dataset.active='save';$('build-heading').textContent='Making it yours';$('build-caption').textContent='The verified revision is being saved so you can return to it anytime.';
  const targetId=draft.branchId||starting?.id,targetRevision=draft.branchRevision||starting?.active,saved=await api('experiences',{experience:targetId,expectedRevision:targetRevision,title:draft.title,html:draft.html,prompt:draft.prompt||prompt,context:draft.context||{},sourceTree:draft.sourceTree});
  if(Object.keys(draft.state||{}).length)await api('experiences/'+saved.id+'/state',draft.state);
  setBuildState('persist-update-context','complete','Saved to this workspace.');resetPrompt();sourceFiles.splice(0);renderSourceFiles();await open(saved.id);await list();note(revisionMode==='copy'?'New branch created · '+result.model:(starting?'Revision saved':'Experience created')+' · '+result.model);
 }catch(e){
  if(draft){draft.unsaved=true;$('review-candidate').hidden=false;$('review-candidate').textContent='Review unsaved candidate'}
  document.body.classList.remove('is-building');clearMaterialization();$('build-progress').classList.remove('is-overlay');$('build-progress').setAttribute('aria-busy','false');
  for(const [id,value] of Object.entries(buildState))if(value.state==='active')setBuildState(id,'error',e.name==='AbortError'?'Cancelled.':e.message);
  $('build-caption').textContent=draft?'The experience passed verification but could not be saved. Review the candidate and retry.':e.name==='AbortError'?'Cancelled.':'The build stopped before a verified experience was ready.';
  if(starting){$('build-progress').hidden=true;$('surface').hidden=false}else $('build-progress').classList.add('is-ready');note(draft?'Verified candidate retained for review · '+e.message:e.name==='AbortError'?'Cancelled':e.message)
 }finally{generation=null;$('generate').disabled=false;$('cancel').hidden=true;$('revision-mode').disabled=false;$('operation-scope').disabled=false;renderScopeControls()}
};
function resizePrompt(){const field=$('prompt');field.style.height='auto';field.style.height=Math.min(field.value?field.scrollHeight:31,112)+'px'}
function resetPrompt(){const field=$('prompt');field.value='';field.style.height='';resizePrompt()}
$('prompt').addEventListener('input',resizePrompt);
for(const starter of document.querySelectorAll('[data-intention]'))starter.onclick=()=>{$('prompt').value=starter.dataset.intention;resizePrompt();$('prompt').focus()};
$('overview-context').onclick=()=>showConnections().catch(error=>note(error.message));
controls();Promise.all([list(),api('workspaces/current')]).then(([,workspace])=>{$('workspace-label').textContent=workspace.name;refreshCourseLibrary().catch(error=>note(error.message));const target=sessionStorage.getItem('infiniteboard.openExperience');if(target){sessionStorage.removeItem('infiniteboard.openExperience');open(target).catch(error=>note(error.message))}}).catch(e=>note(e.message));api('status').then(s=>{const label=s.model?'Model · '+s.model:'Model offline';$('model-label').textContent=label;$('provider-status').textContent=label;$('provider-status').dataset.ready=String(s.providerReady);$('provider-banner').hidden=s.providerReady;if(!s.providerReady)note('Creation is offline · saved experiences are ready to use.')});

const sourceFiles=[];const sourceInput=$('source-files-input');let workspaceDocuments=[],courseLibraryAvailable=false
function renderSourceFiles(){
 const list=$('source-files-list');list.replaceChildren()
 const library=document.createElement('button');library.type='button';library.className='source-library-button';library.textContent=courseLibraryAvailable?'Sources ('+workspaceDocuments.length+')':'Sources unavailable';library.title=courseLibraryAvailable?'Open indexed workspace sources':'Server update required';library.onclick=()=>openCourseLibrary().catch(error=>note(error.message));list.append(library)
 sourceFiles.forEach((file,index)=>{const chip=document.createElement('span');chip.className='source-file-chip';const name=document.createElement('span');name.textContent=file.name;const remove=document.createElement('button');remove.type='button';remove.setAttribute('aria-label','Remove '+file.name);remove.textContent='×';remove.onclick=()=>{sourceFiles.splice(index,1);renderSourceFiles()};chip.append(name,remove);list.append(chip)})
}
async function refreshCourseLibrary(){try{workspaceDocuments=await api('workspace/documents');courseLibraryAvailable=true}catch{workspaceDocuments=[];courseLibraryAvailable=false}$('source-count').textContent=workspaceDocuments.length;renderSourceFiles();return workspaceDocuments}
function renderCourseLibrary(){
 const root=$('course-library-items');root.replaceChildren()
 if(!courseLibraryAvailable){const empty=document.createElement('p');empty.className='muted';empty.textContent='Persistent indexing is unavailable until the updated local server is loaded. Files attached here still work for the current build.';root.append(empty);return}if(!workspaceDocuments.length){const empty=document.createElement('p');empty.className='muted';empty.textContent='No sources indexed in this workspace yet.';root.append(empty);return}
 for(const documentItem of workspaceDocuments){const row=document.createElement('div');row.className='course-library-item';const details=document.createElement('div'),name=document.createElement('strong'),meta=document.createElement('small'),remove=document.createElement('button');name.textContent=documentItem.name;meta.textContent=documentItem.chunks+' searchable excerpts';remove.type='button';remove.textContent='Remove';remove.onclick=async()=>{try{await api('workspace/documents/'+documentItem.id,{},undefined,'DELETE');await refreshCourseLibrary();renderCourseLibrary();note('Removed '+documentItem.name+' from this workspace.')}catch(error){note(error.message)}};details.append(name,meta);row.append(details,remove);root.append(row)}
}
async function openCourseLibrary(){renderCourseLibrary();$('course-library-dialog').showModal()}
 $('close-course-library').onclick=()=>$('course-library-dialog').close();$('add-source-files').onclick=()=>sourceInput.click();function encodeBase64(buffer){const bytes=new Uint8Array(buffer);let binary='';for(let offset=0;offset<bytes.length;offset+=32768)binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));return btoa(binary)}async function loadSourceFile(file){const pdf=/\.pdf$/i.test(file.name),office=/\.(?:docx|pptx)$/i.test(file.name),type=pdf?'application/pdf':office?(file.name.toLowerCase().endsWith('.docx')?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'application/vnd.openxmlformats-officedocument.presentationml.presentation'):file.type||'text/plain',entry={name:file.name,type,size:file.size};if(pdf)entry.pdfBase64=encodeBase64(await file.arrayBuffer());else if(office)entry.officeBase64=encodeBase64(await file.arrayBuffer());else entry.text=await file.text();return entry}sourceInput.onchange=async()=>{const files=[...sourceInput.files];sourceInput.value='';if(sourceFiles.length+files.length>10){note('Attach up to 10 source files.');return}const supported=/\.(txt|md|markdown|csv|tsv|log|jsonl|yaml|yml|xml|py|js|mjs|ts|tsx|jsx|sql|toml|ini|sh|ipynb|pdf|docx|pptx)$/i;if(files.some(file=>!supported.test(file.name))){note('Choose text dumps, notes, CSV, logs, code, searchable PDFs, DOCX, or PPTX files.');return}if([...sourceFiles,...files].reduce((size,file)=>size+file.size,0)>4*1024*1024){note('Keep source files under 4 MB total.');return}try{const loaded=await Promise.all(files.map(loadSourceFile));sourceFiles.push(...loaded);renderSourceFiles();const results=await Promise.allSettled(loaded.map(file=>api('workspace/documents',{file})));await refreshCourseLibrary();const failed=results.filter(result=>result.status==='rejected');note(loaded.length+' file'+(loaded.length===1?'':'s')+' attached; '+(loaded.length-failed.length)+' indexed for this workspace.'+(failed.length?' '+failed[0].reason.message:''))}catch{note('Could not read the selected source files.')}};
