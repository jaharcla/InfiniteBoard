import {CONTEXT_PATH} from './context-path.js';
const $=id=>document.getElementById(id);
let current=null,frame=null,port=null,pending=null,draft=null,queue=Promise.resolve(),generation=null,savedItems=[],workspaceCurrent=null;
const note=message=>{$('notice').textContent=message};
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
 buildState={};buildNodes.clear();$('build-tree').replaceChildren();renderBuildNodes(CONTEXT_PATH,$('build-tree'));
 $('build-progress').hidden=false;$('build-progress').classList.toggle('is-overlay',Boolean(current));$('build-progress').classList.remove('is-ready');$('build-progress').setAttribute('aria-busy','true');$('review-candidate').hidden=true;
 document.body.classList.add('is-building');$('formation-field').dataset.phase='context';$('build-heading').textContent='Understanding what matters';
 $('welcome').hidden=true;$('panel').hidden=true;$('workspace-panel').hidden=true;if(!current)$('surface').hidden=true;
 $('build-prompt').textContent=prompt;$('build-caption').textContent='Mapping your intent to available context.';
 setBuildState('intention','complete','Request captured.');
 setBuildState('associative-context-engine','active','Associating the request with available context.');
 setBuildState('hierarchical-retrieval','pending','Waiting for source discovery.');
}
function applyBuildEvent(event){
 if(event.type==='tree'){setBuildState(event.id,event.state,event.detail);if(event.state==='active')$('build-caption').textContent=event.detail;return}
 if(event.type==='start'){$('build-caption').textContent='Context tree started · discovering and relating relevant information.';return}
 if(event.type!=='phase')return;
 if(event.phase==='generating'||event.phase==='repairing'){
  setBuildState('associative-context-engine','complete');
  setBuildState('design-build','active',event.phase==='repairing'?'Refining the experience after inspection.':'Designing and building the experience.');
  $('formation-field').dataset.phase='design';$('build-heading').textContent=event.phase==='repairing'?'Refining what is taking shape':'Shaping the environment';
  $('build-caption').textContent=event.phase==='repairing'?'Refining the draft against inspection results.':'AI is building the experience from the retrieved context.';
 }else if(event.phase==='building'){
  setBuildState('design-build','complete');
  setBuildState('execute-inspect-refine','active','Compiling the generated experience.');
  $('formation-field').dataset.phase='build';$('build-heading').textContent='Bringing the pieces together';
  $('build-caption').textContent='Compiling the first working experience.';
 }else if(event.phase==='verifying'){
  setBuildState('execute-inspect-refine','active','Inspecting the experience in a browser and checking interactions.');
  $('formation-field').dataset.phase='verify';$('build-heading').textContent='Testing the experience';
  $('build-caption').textContent='Running browser inspection and refining if needed.';
 }
}
function controls(){for(const id of ['source','history','branch'])$(id).disabled=!current;$('generate').textContent=current?'Revise':'Create';$('name').textContent=current?.title||''}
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
function relativeTime(value){const seconds=Math.max(0,Math.round((Date.now()-Number(value))/1000));if(seconds<60)return'Just now';if(seconds<3600)return Math.floor(seconds/60)+'m ago';if(seconds<86400)return Math.floor(seconds/3600)+'h ago';if(seconds<604800)return Math.floor(seconds/86400)+'d ago';return new Date(Number(value)).toLocaleDateString()}
function renderSaved(){
 const query=$('experience-search').value.trim().toLowerCase(),items=savedItems.filter(item=>item.title.toLowerCase().includes(query));$('saved').replaceChildren();
 if(!items.length){const empty=document.createElement('div');empty.className='library-empty';empty.innerHTML=query?'<strong>No matching experiences</strong><span>Try a different name.</span>':'<strong>This workspace is ready</strong><span>Your first intention will become a persistent experience here.</span>';$('saved').append(empty);return}
 for(const item of items){const b=document.createElement('button');b.className='saved-item';b.dataset.experience=item.id;const copy=document.createElement('span');const title=document.createElement('strong');title.textContent=item.title;const meta=document.createElement('small');meta.textContent='Updated '+relativeTime(item.updated);copy.append(title,meta);const arrow=document.createElement('span');arrow.className='saved-arrow';arrow.textContent='Open';b.append(copy,arrow);b.onclick=()=>open(item.id).catch(e=>note(e.message));$('saved').append(b)}
}
async function list(){savedItems=await api('experiences');renderSaved()}
async function open(id){await queue;current=await api('experiences/'+id);draft=null;controls();document.body.classList.remove('is-building');$('build-progress').hidden=true;await runtime(current.html,current.state,id);$('panel').hidden=true;$('workspace-panel').hidden=true;note('Saved · '+relativeTime(current.updated))}
function showSource(){ $('panel').hidden=false;$('panel-title').textContent=draft?'Review candidate':'Source';$('editor').hidden=false;$('title').hidden=false;$('publish').hidden=false;$('revisions').classList.remove('connections');$('revisions').replaceChildren();$('title').value=draft?.title||current?.title||'Untitled';$('editor').value=draft?.html||current?.html||'';}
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

const closeAppMenu=()=>{$('app-menu').open=false};
const setChromeHidden=hidden=>{document.body.classList.toggle('ui-hidden',hidden);$('toggle-ui')?.setAttribute('aria-pressed',String(hidden));if($('show-ui'))$('show-ui').hidden=!hidden;if(hidden){$('panel').hidden=true;closeWorkspaces();closeAppMenu()}};$('toggle-ui').onclick=()=>setChromeHidden(true);$('show-ui').onclick=()=>setChromeHidden(false);document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.body.classList.contains('ui-hidden'))setChromeHidden(false)});$('source').onclick=()=>{closeAppMenu();showSource()};$('connectors').onclick=()=>showConnections().catch(e=>note(e.message));$('close').onclick=()=>{$('panel').hidden=true};$('review-candidate').onclick=showSource;
$('home').onclick=async()=>{await queue;generation?.abort();unload();current=null;draft=null;controls();document.body.classList.remove('is-building');$('panel').hidden=true;closeWorkspaces();$('build-progress').hidden=true;$('build-progress').classList.remove('is-ready','is-overlay');$('surface').hidden=true;$('welcome').hidden=false;await list();note('')};
$('publish').onclick=async()=>{try{await queue;const data=await api('experiences',{experience:current?.id,expectedRevision:current?.active,title:$('title').value,html:$('editor').value,prompt:draft?.prompt||current?.prompt||'',context:draft?.context||current?.context||{}});if(draft?.state)await api('experiences/'+data.id+'/state',draft.state);await open(data.id);await list();note('Revision saved. You can restore the previous version from history.')}catch(e){note(e.message)}};
$('history').onclick=async()=>{if(!current)return;closeAppMenu();current=await api('experiences/'+current.id);$('panel').hidden=false;$('panel-title').textContent='Revision history';$('revisions').classList.remove('connections');$('editor').hidden=true;$('title').hidden=true;$('publish').hidden=true;$('revisions').replaceChildren();for(const r of current.history){const b=document.createElement('button');b.className='revision-item';b.textContent=(r.id===current.active?'Current · ':'Restore · ')+new Date(r.created).toLocaleString();b.onclick=async()=>{await queue;await api('experiences/'+current.id+'/restore',{revision:r.id});await open(current.id)};$('revisions').append(b)}};
$('branch').onclick=async()=>{try{closeAppMenu();await queue;const result=await api('experiences/'+current.id+'/fork',{});await open(result.id);await list();note('Branch created. Changes here will not affect the original.')}catch(e){note(e.message)}};
$('cancel').onclick=()=>generation?.abort();
$('prompt-form').onsubmit=async e=>{e.preventDefault();if(generation)return;const prompt=$('prompt').value.trim();if(!prompt)return;const starting=current;generation=new AbortController();$('generate').disabled=true;$('cancel').hidden=false;startBuild(prompt);note(starting?'Adapting this experience in the background…':'Your environment is taking shape…');try{await queue;const result=await streamGenerate({prompt,experience:starting?.id,expectedRevision:starting?.active,sourceFiles:sourceFiles.map(({name,type,text,pdfBase64})=>({name,type,text,pdfBase64}))},generation.signal,applyBuildEvent);draft=result.candidate;draft.state=starting?(await api('experiences/'+starting.id)).state:{};setBuildState('persist-update-context','active','Saving the verified experience and its context.');$('build-heading').textContent='Making it yours';$('build-caption').textContent='The verified revision is being saved so you can return to it anytime.';const saved=await api('experiences',{experience:starting?.id,expectedRevision:starting?.active,title:draft.title,html:draft.html,prompt:draft.prompt||prompt,context:draft.context||{}});if(Object.keys(draft.state||{}).length)await api('experiences/'+saved.id+'/state',draft.state);setBuildState('persist-update-context','complete','Saved to this workspace.');$('prompt').value='';sourceFiles.splice(0);renderSourceFiles();await open(saved.id);await list();note((starting?'Revision saved':'Experience created')+' · '+result.model)}catch(e){document.body.classList.remove('is-building');$('build-progress').classList.remove('is-overlay');$('build-progress').setAttribute('aria-busy','false');for(const [id,value] of Object.entries(buildState))if(value.state==='active')setBuildState(id,'error',e.name==='AbortError'?'Cancelled.':e.message);$('build-caption').textContent=e.name==='AbortError'?'Generation cancelled.':'The build stopped before a verified experience was ready.';if(starting){$('build-progress').hidden=true;$('surface').hidden=false}else $('build-progress').classList.add('is-ready');note(e.name==='AbortError'?'Cancelled':e.message)}finally{generation=null;$('generate').disabled=false;$('cancel').hidden=true}};
controls();Promise.all([list(),api('workspaces/current')]).then(([,workspace])=>{$('workspace-label').textContent=workspace.name}).catch(e=>note(e.message));api('status').then(s=>{if(!s.providerReady)note('Model provider not configured. You can still inspect and use saved experiences.')});

const sourceFiles=[];const sourceInput=$('source-files-input');function renderSourceFiles(){const list=$('source-files-list');list.replaceChildren();sourceFiles.forEach((file,index)=>{const chip=document.createElement('span');chip.className='source-file-chip';const name=document.createElement('span');name.textContent=file.name;const remove=document.createElement('button');remove.type='button';remove.setAttribute('aria-label','Remove '+file.name);remove.textContent='×';remove.onclick=()=>{sourceFiles.splice(index,1);renderSourceFiles()};chip.append(name,remove);list.append(chip)})}$('add-source-files').onclick=()=>sourceInput.click();function encodeBase64(buffer){const bytes=new Uint8Array(buffer);let binary='';for(let offset=0;offset<bytes.length;offset+=32768)binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));return btoa(binary)}async function loadSourceFile(file){const pdf=/\.pdf$/i.test(file.name),entry={name:file.name,type:pdf?'application/pdf':file.type||'text/plain',size:file.size};if(pdf)entry.pdfBase64=encodeBase64(await file.arrayBuffer());else entry.text=await file.text();return entry}sourceInput.onchange=async()=>{const files=[...sourceInput.files];sourceInput.value='';if(sourceFiles.length+files.length>10){note('Attach up to 10 source files.');return}const supported=/\.(txt|md|markdown|csv|tsv|log|jsonl|yaml|yml|xml|py|js|mjs|ts|tsx|jsx|sql|toml|ini|sh|ipynb|pdf)$/i;if(files.some(file=>!supported.test(file.name))){note('Choose text dumps, notes, CSV, logs, code, or searchable PDF files.');return}if([...sourceFiles,...files].reduce((size,file)=>size+file.size,0)>4*1024*1024){note('Keep source files under 4 MB total.');return}try{const loaded=await Promise.all(files.map(loadSourceFile));sourceFiles.push(...loaded);renderSourceFiles();note(loaded.length+' source file'+(loaded.length===1?'':'s')+' attached to this build.')}catch{note('Could not read the selected source files.')}};
