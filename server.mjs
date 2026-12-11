import {parseGeneratedExperience} from './provider-parser.mjs';
export {parseGeneratedExperience} from './provider-parser.mjs';
import express from 'express';
import {createProvider} from './lib/provider.mjs';
import {verifyExperience} from './lib/browser-verifier.mjs';
import {buildExperience} from './lib/builder.mjs';
import {compileProject,supportedPackages} from './lib/project.mjs';
import {z} from 'zod';
import {chmodSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createStore} from './store.mjs';
import {contextPacket} from './context.mjs';
import {CONTEXT_PATH} from './public/context-path.js';
import {BUILTIN_MCP_SERVERS,createBroker} from './lib/capabilities.mjs';
import {createMcpOAuthManager} from './lib/mcp-oauth.mjs';
import {createMcpContextCapabilities} from './lib/context-capabilities.mjs';
import {getMarketplaceItem,listMarketplace} from './lib/marketplace.mjs';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';

const payload=z.object({experience:z.string().uuid().optional(),expectedRevision:z.string().uuid().optional(),title:z.string().trim().min(1).max(120),html:z.string().min(1).max(3500000),prompt:z.string().max(10000).default(''),context:z.record(z.string(),z.unknown()).default({})});
const sourceFile=z.object({name:z.string().min(1).max(180),type:z.string().max(120).optional(),text:z.string().min(1).max(4194304).optional(),pdfBase64:z.string().min(1).max(5592408).optional()}).refine(file=>(typeof file.text==='string')!==(typeof file.pdfBase64==='string'),'Each source file must contain text or PDF data.');
const goal=z.object({prompt:z.string().trim().min(1).max(10000),experience:z.string().uuid().optional(),expectedRevision:z.string().uuid().optional(),sourceFiles:z.array(sourceFile).max(10).optional().default([])});
const SOURCE_LIMIT=4*1024*1024;
async function parseGoal(value){
 const input=goal.parse(value),sourceFiles=[];let uploadBytes=0,textBytes=0;
 const reject=message=>{throw Object.assign(new Error(message),{status:400})};
 for(const file of input.sourceFiles){
  if(typeof file.text==='string'){
   const bytes=Buffer.byteLength(file.text,'utf8');uploadBytes+=bytes;textBytes+=bytes;
   if(uploadBytes>SOURCE_LIMIT||textBytes>SOURCE_LIMIT)reject('Source files must be at most 4 MB combined.');
   sourceFiles.push({name:file.name,type:file.type||'text/plain',text:file.text});continue;
  }
  const encoded=file.pdfBase64;
  if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))reject('PDF attachment data is invalid.');
  const bytes=Buffer.from(encoded,'base64');
  if(bytes.length>SOURCE_LIMIT||!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))reject('The selected PDF is invalid or exceeds 4 MB.');
  uploadBytes+=bytes.length;if(uploadBytes>SOURCE_LIMIT)reject('Source files must be at most 4 MB combined.');
  let loadingTask;
  try{
   loadingTask=getDocument({data:new Uint8Array(bytes)});
   const pdf=await loadingTask.promise;
   if(pdf.numPages>120)reject(file.name+' contains more than 120 pages. Split it into smaller PDFs.');
   let text='';
   for(let pageNumber=1;pageNumber<=pdf.numPages;pageNumber++){
    const page=await pdf.getPage(pageNumber),content=await page.getTextContent();
    text+=content.items.map(item=>typeof item.str==='string'?item.str:'').join(' ')+'\n\n';page.cleanup();
    if(Buffer.byteLength(text,'utf8')>SOURCE_LIMIT)reject('Extracted PDF text exceeds the 4 MB source limit.');
   }
   text=text.trim();
   if(!text)reject(file.name+' has no selectable text. Scanned PDFs need OCR first.');
   textBytes+=Buffer.byteLength(text,'utf8');if(textBytes>SOURCE_LIMIT)reject('Extracted source text exceeds the 4 MB combined limit.');
   sourceFiles.push({name:file.name,type:'application/pdf',text});
  }catch(error){
   if(error?.status===400)throw error;
   reject('Could not read '+file.name+'. Use an unlocked PDF with selectable text.');
  }finally{if(loadingTask)await loadingTask.destroy().catch(()=>{})}
 }
 return {...input,sourceFiles};
}
export function createApp(store,env=process.env){
 const app=express(); app.disable('x-powered-by');
 app.use(express.json({limit:'10mb'}));
 app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');if(!['GET','HEAD'].includes(req.method)&&(!req.is('application/json')||req.get('sec-fetch-site')==='cross-site'))return res.status(403).json({error:'Same-site JSON requests required'});next()});
 const workspacePreviewBridge="<script>(()=>{let next=0;const pending=new Map();const call=(method,args)=>new Promise((resolve,reject)=>{const requestId=++next;pending.set(requestId,{resolve,reject});parent.postMessage({infiniteBoardWorkspace:true,requestId,method,args},\"*\");setTimeout(()=>{const item=pending.get(requestId);if(item){pending.delete(requestId);item.reject(new Error(\"Workspace request timed out\"))}},10000)});addEventListener(\"message\",event=>{if(event.source!==parent||event.data?.infiniteBoardWorkspaceReply!==true)return;const item=pending.get(event.data.requestId);if(!item)return;pending.delete(event.data.requestId);event.data.error?item.reject(new Error(event.data.error)):item.resolve(event.data.result)});Object.defineProperty(window,\"infiniteBoardWorkspace\",{value:Object.freeze({manifest:()=>call(\"manifest\",{}),get:(namespace,key)=>call(\"get\",{namespace,key}),put:(namespace,key,value)=>call(\"put\",{namespace,key,value}),remove:(namespace,key)=>call(\"remove\",{namespace,key}),emit:(type,payload)=>call(\"emit\",{type,payload}),events:(cursor=0,limit=100)=>call(\"events\",{cursor,limit})})})})();</script>";const previews=new Map();
 const oauthInitiators=new Map();
 app.post('/api/preview',(req,res)=>{
   const input=z.object({html:z.string().min(1).max(3500000),nonce:z.string().uuid()}).parse(req.body);
   const id=randomUUID();for(const [k,v] of previews)if(v.expires<Date.now())previews.delete(k);
   while(previews.size>=32)previews.delete(previews.keys().next().value);
   previews.set(id,{...input,workspaceId:workspaceIdFor(req),expires:Date.now()+120000});
   res.json({url:'/preview/'+id});
 });
 app.get('/preview/:id',(req,res)=>{
   const p=previews.get(req.params.id);if(!p||p.expires<Date.now())return res.status(404).end();
   previews.delete(req.params.id);
   const boot="(()=>{let p,resolve;const ready=new Promise(r=>resolve=r);window.board=Object.freeze({ready,save(data){if(p)p.postMessage({type:'save',data})}});const init=e=>{if(e.source!==parent||e.data?.type!=='board-init'||e.data?.nonce!=="+JSON.stringify(p.nonce)+"||!e.ports[0])return;window.removeEventListener('message',init);p=e.ports[0];p.onmessage=m=>{if(m.data?.type==='state')resolve(m.data.data)};p.start();};window.addEventListener('message',init);parent.postMessage({type:'board-ready',nonce:"+JSON.stringify(p.nonce)+"},'*');})();";
   res.set({'Content-Security-Policy':"sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}).type('html').send('<!doctype html><script>'+boot+'</script>'+workspacePreviewBridge+p.html);
 });
 app.post('/api/compile',async(req,res)=>{try{const result=await compileProject(req.body);res.json(result)}catch(e){res.status(422).json({error:String(e.message).slice(0,600)})}});
 app.get('/api/status',(_,res)=>res.json({packages:supportedPackages,runtimeVersion:2,providerReady:!!(env.INFINITEBOARD_MODEL_URL&&env.INFINITEBOARD_MODEL_KEY&&env.INFINITEBOARD_MODEL),runtime:'html-css-js',provider:'OpenAI-compatible (explicit configuration only)',model:env.INFINITEBOARD_MODEL||null}));
  app.get('/api/marketplace',async(req,res)=>{
    try {
      const type=String(req.query.type||'mcp');
      const catalog=await listMarketplace(type);
      const connected=new Map(marketplaceStore.servers.map(server=>[server.marketplaceId,server]));
      res.json({source:'Cline Marketplace',type,updatedAt:catalog.updatedAt,total:catalog.items.length,items:catalog.items.map(item=>({id:item.id,kind:item.kind,name:item.name,description:item.description,author:item.author,tags:item.tags,homepage:item.homepage,listing:item.listing,verified:item.verified,featured:item.featured,compatible:item.compatible,compatibilityReason:item.compatibilityReason,requiredInputs:item.requiredInputs,connectionId:item.connectionId,connected:connected.has(item.id)}))});
    } catch {
      res.status(502).json({error:'Cline Marketplace is unavailable.'});
    }
  });
  app.post('/api/marketplace/connect',async(req,res)=>{
    try {
      const item=await getMarketplaceItem(String(req.body?.id||''));
      if(!item||item.kind!=='mcp'||!item.compatible)return res.status(400).json({error:'This marketplace entry cannot connect to InfiniteBoard.'});
      const credentials=req.body?.credentials&&typeof req.body.credentials==='object'&&!Array.isArray(req.body.credentials)?req.body.credentials:{};
      const field=item.requiredInputs[0];
      const value=field?String(credentials[field.name]??''):'';
      if(value.length>4096)return res.status(400).json({error:'Credential is too long.'});
      if(field?.required&&!value.trim())return res.status(400).json({error:'Enter '+field.name+'.'});
      const previous=marketplaceStore.servers.find(server=>server.marketplaceId===item.id);
      if(previous?.tokenEnv){delete process.env[previous.tokenEnv];delete marketplaceStore.secrets[previous.tokenEnv];}
      const tokenEnv=value?'INFINITEBOARD_MARKETPLACE_'+item.connectionId.toUpperCase().replace(/[^A-Z0-9]/g,'_')+'_TOKEN':'';
      const server={id:item.connectionId,marketplaceId:item.id,label:item.name,enabled:true,url:item.endpoint,source:'Cline Marketplace',readTools:[],readAll:true,publicOnly:false};
      if(tokenEnv){server.tokenEnv=tokenEnv;marketplaceStore.secrets[tokenEnv]=value;process.env[tokenEnv]=value;}
      marketplaceStore.servers=[...marketplaceStore.servers.filter(server=>server.marketplaceId!==item.id),server];
      saveMarketplaceStore();
      refreshContextDiscovery();
      res.status(201).json({provider:{id:server.id,label:server.label,authRequired:Boolean(tokenEnv),connected:true}});
    } catch {
      res.status(502).json({error:'The marketplace source could not be connected.'});
    }
  });
  app.post('/api/marketplace/disconnect',(req,res)=>{
    const id=String(req.body?.id||'');
    const previous=marketplaceStore.servers.find(server=>server.id===id);
    if(!previous)return res.status(404).json({error:'Marketplace connection not found.'});
    if(previous.tokenEnv){delete process.env[previous.tokenEnv];delete marketplaceStore.secrets[previous.tokenEnv];}
    marketplaceStore.servers=marketplaceStore.servers.filter(server=>server.id!==id);
    saveMarketplaceStore();
    refreshContextDiscovery();
    res.json({disconnected:id});
  });
  app.get('/api/mcp/providers',(_,res)=>res.json({providers:[...BUILTIN_MCP_SERVERS.map(server=>({id:server.id,label:server.label,authRequired:server.auth==='oauth',connected:server.auth==='oauth'?oauthManager.isConnected(server.id):false})),...marketplaceStore.servers.map(server=>({id:server.id,label:server.label,authRequired:Boolean(server.tokenEnv),connected:true,marketplace:true}))]}));
 function allowedOAuthOrigin(value){
  const url=new URL(value);
  const host=url.hostname.toLowerCase();
  const local=url.protocol==='http:'&&/^(localhost|127\.0\.0\.1)$/.test(host);
  const codespace=url.protocol==='https:'&&/^[a-z0-9-]+\.app\.github\.dev$/.test(host);
  if((!local&&!codespace)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw new Error('Unsupported OAuth origin');
  return url.origin;
 }
 function oauthUiOrigin(req){
  const raw=String(req.get('origin')||'');
  if(!raw)throw new Error('Missing UI origin');
  return allowedOAuthOrigin(raw);
 }
 function oauthCallbackOrigin(req){
  const configured=String(env.INFINITEBOARD_OAUTH_ORIGIN||'').trim();
  if(configured)return allowedOAuthOrigin(configured);
  const host=String(req.get('host')||'').toLowerCase();
  const port=String(env.PORT||5173);
  const expected=env.CODESPACE_NAME?String(env.CODESPACE_NAME).toLowerCase()+'-'+port+'.'+String(env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN||'app.github.dev').toLowerCase():'';
  if(expected&&host===expected)return allowedOAuthOrigin('https://'+host);
  if(/^[a-z0-9-]+\.app\.github\.dev$/.test(host))return allowedOAuthOrigin('https://'+host);
  if(/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)&&env.INFINITEBOARD_ALLOW_LOCAL_OAUTH==='true')return allowedOAuthOrigin('http://'+host);
  throw new Error('OAuth callback origin is not configured');
 }
 function oauthPopup(res,origin,id,ok){
  const nonce=randomUUID().replace(/-/g,'');
  const message=JSON.stringify({type:'infiniteboard-mcp-oauth',id,ok:Boolean(ok)});
  const html='<!doctype html><meta charset="utf-8"><title>InfiniteBoard connection</title><p>'+(ok?'Connection complete.':'Connection failed. Close this window and try again.')+'</p><script nonce="'+nonce+'">window.opener?.postMessage('+message+','+JSON.stringify(origin)+');window.close()</script>';
  res.set({'Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
  res.status(ok?200:400).type('html').send(html);
 }
 app.post('/api/mcp/:id/connect',async(req,res)=>{
  const server=BUILTIN_MCP_SERVERS.find(item=>item.id===req.params.id&&item.auth==='oauth');
  if(!server)return res.status(404).json({error:'OAuth provider not found'});
  try{
   const origin=oauthCallbackOrigin(req),initiator=oauthUiOrigin(req),redirectUri=origin+'/api/mcp/'+server.id+'/callback';
   const result=await oauthManager.start(server.id,server.url,redirectUri);
   if(result.state){
    for(const [key,value] of oauthInitiators)if(value.expires<Date.now())oauthInitiators.delete(key);
    oauthInitiators.set(result.state,{id:server.id,origin:initiator,expires:Date.now()+10*60*1000});
   }
   res.json({...result,callbackOrigin:origin});
  }catch{
   res.status(502).json({error:'Could not start provider authorization.'});
  }
 });
 app.get('/api/mcp/:id/callback',async(req,res)=>{
  const server=BUILTIN_MCP_SERVERS.find(item=>item.id===req.params.id&&item.auth==='oauth');
  if(!server)return res.status(404).end();
  let callbackOrigin;
  try{
   callbackOrigin=oauthCallbackOrigin(req);
  }catch{return res.status(400).type('text').send('Unsupported callback host.')}
  const state=String(req.query.state||'');
  const flow=oauthInitiators.get(state);
  if(flow)oauthInitiators.delete(state);
  const popupOrigin=flow?.id===server.id&&flow.expires>Date.now()?flow.origin:callbackOrigin;
  if(req.query.error){oauthManager.cancel(server.id,state);return oauthPopup(res,popupOrigin,server.id,false)}
  const code=String(req.query.code||'');
  if(!state||!code||state.length>256||code.length>4096){oauthManager.cancel(server.id,state);return oauthPopup(res,popupOrigin,server.id,false)}
  try{
   await oauthManager.finish(server.id,state,code,callbackOrigin+'/api/mcp/'+server.id+'/callback');
   oauthPopup(res,popupOrigin,server.id,true);
  }catch{
   oauthManager.cancel(server.id,state);
   oauthPopup(res,popupOrigin,server.id,false);
  }
 });
 const workspaceIdFor=req=>store.getWorkspace(String(req.get('x-infiniteboard-workspace')||store.defaultWorkspaceId)).id;
app.get('/api/workspaces',(_req,res)=>res.json(store.listWorkspaces()));
app.post('/api/workspaces',(req,res)=>res.status(201).json(store.createWorkspace(req.body||{})));
app.get('/api/workspaces/current',(req,res)=>res.json(store.getWorkspace(workspaceIdFor(req))));
app.get('/api/workspaces/:id/manifest',(req,res)=>res.json(store.manifest(req.params.id)));
app.patch('/api/workspaces/:id',(req,res)=>res.json(store.updateWorkspace(req.params.id,req.body||{})));
app.post('/api/workspaces/:id/archive',(req,res)=>res.json(store.archiveWorkspace(req.params.id)));
app.post('/api/workspaces/:id/restore',(req,res)=>res.json(store.restoreWorkspace(req.params.id)));
app.get('/api/workspace/manifest',(req,res)=>res.json(store.manifest(workspaceIdFor(req))));
app.get('/api/workspace/data',(req,res)=>res.json(store.getData(workspaceIdFor(req),req.query.namespace,req.query.key)));
app.put('/api/workspace/data',(req,res)=>res.json(store.putData(workspaceIdFor(req),req.body?.namespace,req.body?.key,req.body?.value)));
app.delete('/api/workspace/data',(req,res)=>res.json(store.deleteData(workspaceIdFor(req),req.body?.namespace,req.body?.key)));
app.get('/api/workspace/events',(req,res)=>res.json(store.listEvents(workspaceIdFor(req),req.query.cursor,req.query.limit)));
app.post('/api/workspace/events',(req,res)=>res.status(201).json(store.emitEvent(workspaceIdFor(req),req.body||{})));
app.get('/api/experiences',(req,res)=>res.json(store.listForWorkspace(workspaceIdFor(req))));
app.get('/api/experiences/archived',(req,res)=>res.json(store.listArchivedForWorkspace(workspaceIdFor(req))));
app.get('/api/search',(req,res)=>res.json(store.globalSearch(req.query.q,req.query.limit)));
app.get('/api/activity',(req,res)=>res.json(store.recentActivity(workspaceIdFor(req),req.query.limit)));
app.get('/api/experiences/:id',(req,res)=>res.json(store.readForWorkspace(req.params.id,workspaceIdFor(req))));
app.patch('/api/experiences/:id',(req,res)=>res.json(store.updateExperienceMeta(req.params.id,workspaceIdFor(req),z.object({pinned:z.boolean().optional(),archived:z.boolean().optional(),tags:z.array(z.string()).max(12).optional()}).parse(req.body))));
app.post('/api/experiences',(req,res)=>res.status(201).json(store.saveForWorkspace(workspaceIdFor(req),payload.parse(req.body))));
app.post('/api/experiences/:id/state',(req,res)=>res.json(store.stateForWorkspace(req.params.id,z.record(z.string(),z.unknown()).parse(req.body),workspaceIdFor(req))));
app.post('/api/experiences/:id/restore',(req,res)=>res.json(store.restoreForWorkspace(req.params.id,z.string().uuid().parse(req.body.revision),workspaceIdFor(req))));
app.post('/api/experiences/:id/fork',(req,res)=>res.status(201).json(store.forkForWorkspace(req.params.id,workspaceIdFor(req)))); const registry=[{name:'Saved experiences',description:'Find relevant previous projects and ideas',authorized:true,scope:'read',retrieve:({terms})=>store.list().filter(e=>terms.some(t=>e.title.toLowerCase().includes(t.toLowerCase()))).slice(0,5).map(e=>({text:e.title,source:'experience:'+e.id}))}];
 const oauthManager=createMcpOAuthManager(env);
 const marketplaceStorePath=resolve('.data/infiniteboard-app/marketplace.json');
function readMarketplaceStore(){
  try {
    const value=JSON.parse(readFileSync(marketplaceStorePath,'utf8'));
    return {servers:Array.isArray(value.servers)?value.servers:[],secrets:value.secrets&&typeof value.secrets==='object'&&!Array.isArray(value.secrets)?value.secrets:{}};
  } catch {
    return {servers:[],secrets:{}};
  }
}
let marketplaceStore=readMarketplaceStore();
for(const [key,value] of Object.entries(marketplaceStore.secrets))if(/^[A-Z0-9_]{1,120}$/.test(key)&&typeof value==='string')process.env[key]=value;
function saveMarketplaceStore(){
  mkdirSync(resolve('.data/infiniteboard-app'),{recursive:true});
  const temporary=marketplaceStorePath+'.'+process.pid+'.tmp';
  writeFileSync(temporary,JSON.stringify(marketplaceStore),{encoding:'utf8',mode:0o600});
  renameSync(temporary,marketplaceStorePath);
  chmodSync(marketplaceStorePath,0o600);
}
let contextDiscovery;
function refreshContextDiscovery(){
  try {
    contextDiscovery=createMcpContextCapabilities(createBroker(env,{oauth:oauthManager,extraServers:marketplaceStore.servers}));
  } catch {
    contextDiscovery={discover:async()=>({capabilities:[],failures:[{capability:'MCP configuration',error:'Invalid server configuration'}],servers:[]})};
  }
}
refreshContextDiscovery();
async function buildContext(prompt,signal,prior=null,onProgress=()=>{},sourceFiles=[],workspaceId=store.defaultWorkspaceId) {
  onProgress({type:'tree',id:'associative-context-engine',state:'active',detail:'Discovering available MCP and saved-experience sources.'});
  const discovered=await contextDiscovery.discover({signal});
  const scopedRegistry=registry.map(capability=>capability.name==='Saved experiences'?{...capability,retrieve:({terms})=>store.searchWorkspace(workspaceId,terms).map(item=>({text:item.title+': '+item.prompt,source:'experience:'+item.id}))}:capability);const workspaceCapability={name:'Workspace manifest',description:'Relevant apps, schemas, workspace instructions, and reusable capabilities. Generated apps can use window.infiniteBoardWorkspace.get(namespace,key), put(namespace,key,value), emit(type,payload), events(cursor,limit), and manifest() for deterministic shared state.',authorized:true,scope:'workspace',retrieve:({terms})=>[{text:JSON.stringify(store.workspaceContext(workspaceId,terms)),source:'workspace:'+workspaceId}]};return contextPacket(prompt,[...scopedRegistry,workspaceCapability,...discovered.capabilities],{signal,initialFailures:discovered.failures,onProgress,sourceFiles,modelRoute:env.INFINITEBOARD_MODEL,previous:prior?{id:prior.id,title:prior.title,active:prior.active,prompt:prior.prompt,history:prior.history,state:prior.state}:null});
 }
 app.post('/api/context',async(req,res)=>{
  const input=await parseGoal(req.body);input.workspaceId=workspaceIdFor(req);
  const controller=new AbortController();
  const abort=()=>{if(!res.writableEnded)controller.abort()};
  res.on('close',abort);
  const timer=setTimeout(()=>controller.abort(),20000);
  try {
   const packet=await buildContext(input.prompt,controller.signal,null,()=>{},[],input.workspaceId);
   if(!res.destroyed&&!res.writableEnded)res.json(packet);
  } catch {
   if(!res.destroyed&&!res.headersSent)res.status(502).json({error:'Context discovery failed'});
  } finally {
   clearTimeout(timer);
   res.off('close',abort);
  }
 });
 const complete=createProvider(env);
 let busy=false;
 async function buildCandidate(input,signal,onProgress=()=>{}){
  const workspaceId=input.workspaceId||store.defaultWorkspaceId;const prior=input.experience?store.readForWorkspace(input.experience,workspaceId):null;
  if(prior&&prior.active!==input.expectedRevision)throw Object.assign(new Error('Revision changed; reload first'),{status:409});
  onProgress({type:'tree',id:'intention',state:'complete',detail:'Request received.'});
  const packet=await buildContext(input.prompt,signal,prior,onProgress,input.sourceFiles,workspaceId);
  onProgress({type:'tree',id:'design-build',state:'active',detail:'Designing the experience from the retrieved context.'});
  const output=await buildExperience({prompt:input.prompt,context:packet,previous:prior?{html:prior.context?.project?undefined:prior.html,project:prior.context?.project,state:prior.state}:null,complete,verify:verifyExperience,signal,onProgress:event=>onProgress({type:'phase',...event})});
  const candidate=payload.parse({title:output.title,html:output.html,...input,context:{...packet,project:output.manifest,build:{model:output.model,route:output.route,usage:output.usage,attempts:output.attempts}}});
  if(signal.aborted)throw new Error('Cancelled');
  onProgress({type:'tree',id:'design-build',state:'complete',detail:'A candidate experience has been generated.'});
  onProgress({type:'tree',id:'execute-inspect-refine',state:'complete',detail:'Compiled and passed browser verification.'});
  onProgress({type:'tree',id:'persist-update-context',state:'ready',detail:'Candidate ready · save revision to persist the experience and its context tree.'});
  return {candidate,model:output.model,route:output.route,usage:output.usage,verification:output.verification,attempts:output.attempts};
 }
 app.post('/api/generate',async(req,res)=>{
  const input=await parseGoal(req.body);input.workspaceId=workspaceIdFor(req);
  if(!env.INFINITEBOARD_MODEL_URL||!env.INFINITEBOARD_MODEL_KEY||!env.INFINITEBOARD_MODEL)return res.status(503).json({error:'No model provider configured. Set INFINITEBOARD_MODEL_URL, INFINITEBOARD_MODEL_KEY, INFINITEBOARD_MODEL on the server. No fake generation or paid fallback.'});
  if(busy)return res.status(409).json({error:'A generation is already running'});
  busy=true;const controller=new AbortController();const abort=()=>{if(!res.writableEnded)controller.abort()};res.on('close',abort);
  const timer=setTimeout(()=>controller.abort(),160000);
  try{res.json(await buildCandidate(input,controller.signal))}catch(e){if(!res.headersSent&&!res.destroyed)res.status(e.status||502).json({error:'Generation failed; previous revision unchanged. '+String(e.message).slice(0,200)})}finally{busy=false;clearTimeout(timer);res.off('close',abort)}
 });
 app.post('/api/generate/stream',async(req,res)=>{
  const input=await parseGoal(req.body);input.workspaceId=workspaceIdFor(req);
  if(!env.INFINITEBOARD_MODEL_URL||!env.INFINITEBOARD_MODEL_KEY||!env.INFINITEBOARD_MODEL)return res.status(503).json({error:'No model provider configured. Set INFINITEBOARD_MODEL_URL, INFINITEBOARD_MODEL_KEY, INFINITEBOARD_MODEL on the server. No fake generation or paid fallback.'});
  if(busy)return res.status(409).json({error:'A generation is already running'});
  busy=true;const controller=new AbortController();const abort=()=>{if(!res.writableEnded)controller.abort()};res.on('close',abort);
  const timer=setTimeout(()=>controller.abort(),160000);
  res.status(200).set({'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.flushHeaders();
  const send=event=>{if(!res.destroyed&&!res.writableEnded)res.write('data: '+JSON.stringify(event)+'\n\n')};
  try{
   send({type:'start',path:CONTEXT_PATH});
   const result=await buildCandidate(input,controller.signal,send);
   send({type:'complete',...result});
  }catch(e){send({type:'error',message:'Generation failed; previous revision unchanged. '+String(e.message).slice(0,200)})}
  finally{if(!res.writableEnded)res.end();busy=false;clearTimeout(timer);res.off('close',abort)}
 });
 app.use(express.static(fileURLToPath(new URL('./public',import.meta.url)),{setHeaders(res){res.set('X-Content-Type-Options','nosniff');res.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'");}}));
 app.use((err,req,res,next)=>res.status(err.status|| (err instanceof z.ZodError?400:500)).json({error:err instanceof z.ZodError?'Invalid request':err.status?err.message:'Request failed'}));
 return app;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 mkdirSync('.data',{recursive:true,mode:0o700});
 const store=createStore('.data/board.sqlite');
 const host=process.env.FIGMA?'0.0.0.0':'127.0.0.1';
 createApp(store).listen(Number(process.env.PORT||5173),host,()=>console.log('InfiniteBoard listening on '+host+':'+(process.env.PORT||5173)));
}
