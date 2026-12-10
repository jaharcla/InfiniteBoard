import {randomBytes,randomUUID} from 'node:crypto';
import {chmodSync,existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {auth} from '@modelcontextprotocol/sdk/client/auth.js';

function readState(file){
 if(!existsSync(file))return {};
 const value=JSON.parse(readFileSync(file,'utf8'));
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid MCP OAuth state');
 return value;
}

export function createMcpOAuthManager(env=process.env){
 const file=resolve(env.INFINITEBOARD_MCP_OAUTH_FILE||'.data/infiniteboard-app/oauth.json');
 const data=readState(file),pending=new Map();
 function persist(){
  const directory=dirname(file);
  mkdirSync(directory,{recursive:true,mode:0o700});
  if(process.platform!=='win32')chmodSync(directory,0o700);
  const temporary=file+'.'+randomUUID()+'.tmp';
  writeFileSync(temporary,JSON.stringify(data),{encoding:'utf8',mode:0o600});
  if(process.platform!=='win32')chmodSync(temporary,0o600);
  renameSync(temporary,file);
  if(process.platform!=='win32')chmodSync(file,0o600);
 }
 function row(id){return data[id]||{}}
 function update(id,patch){
  const next={...row(id)};
  for(const [key,value] of Object.entries(patch)){
   if(value===undefined)delete next[key];
   else next[key]=value;
  }
  data[id]=next;
  persist();
 }
 function provider(id,redirectUri,interactive){
  const saved=row(id);
  if(redirectUri&&saved.redirectUri&&saved.redirectUri!==redirectUri)update(id,{redirectUri,tokens:undefined,clientInformation:undefined,codeVerifier:undefined,discoveryState:undefined});
  else if(redirectUri)update(id,{redirectUri});
  let authorizationUrl=null,flowState=null;
  const current=()=>row(id);
  return {
   get redirectUrl(){return current().redirectUri},
   get clientMetadata(){
    const uri=current().redirectUri;
    return {client_name:'InfiniteBoard',redirect_uris:uri?[uri]:[],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'};
   },
   state(){flowState=randomBytes(32).toString('base64url');return flowState},
   clientInformation(){return current().clientInformation},
   saveClientInformation(value){update(id,{clientInformation:value})},
   tokens(){return current().tokens},
   saveTokens(value){update(id,{tokens:value})},
   saveCodeVerifier(value){update(id,{codeVerifier:value})},
   codeVerifier(){const value=current().codeVerifier;if(!value)throw new Error('OAuth verifier unavailable');return value},
   discoveryState(){return current().discoveryState},
   saveDiscoveryState(value){update(id,{discoveryState:value})},
   invalidateCredentials(scope){
    const patch={};
    if(scope==='all'||scope==='tokens')patch.tokens=undefined;
    if(scope==='all'||scope==='client')patch.clientInformation=undefined;
    if(scope==='all'||scope==='discovery')patch.discoveryState=undefined;
    if(scope==='all'||scope==='verifier')patch.codeVerifier=undefined;
    update(id,patch);
   },
   redirectToAuthorization(value){
    if(!interactive)throw new Error('OAuth authorization is required');
    authorizationUrl=String(value);
   },
   get authorizationUrl(){return authorizationUrl},
   get flowState(){return flowState}
  };
 }
 async function start(id,serverUrl,redirectUri){
  const endpoint=new URL(serverUrl),callback=new URL(redirectUri);
  if(endpoint.protocol!=='https:'||!['https:','http:'].includes(callback.protocol)||callback.username||callback.password||callback.hash)throw new Error('Invalid OAuth endpoint');
  const client=provider(id,callback.href,true);
  const result=await auth(client,{serverUrl:endpoint});
  if(result==='AUTHORIZED')return {connected:true};
  if(!client.authorizationUrl||!client.flowState)throw new Error('OAuth authorization URL was not returned');
  pending.set(client.flowState,{id,serverUrl:endpoint.href,client,redirectUri:client.redirectUrl,expires:Date.now()+10*60*1000});
  return {authorizationUrl:client.authorizationUrl,state:client.flowState};
 }
 async function finish(id,state,code,redirectUri){
  const flow=pending.get(state);
  if(!flow||flow.id!==id||flow.expires<Date.now()||redirectUri&&flow.redirectUri!==redirectUri)throw new Error('OAuth session expired; reconnect from InfiniteBoard');
  pending.delete(state);
  const transport=new StreamableHTTPClientTransport(new URL(flow.serverUrl),{authProvider:flow.client});
  try{
   await transport.finishAuth(code);
   return {connected:true};
  }finally{
   await transport.close().catch(()=>{});
   update(id,{codeVerifier:undefined});
  }
 }
 function cancel(id,state){
  const flow=pending.get(state);
  if(flow?.id===id)pending.delete(state);
  if(flow?.id===id)update(id,{codeVerifier:undefined});
 }
 function isConnected(id){return typeof row(id).tokens?.access_token==='string'||typeof row(id).tokens?.refresh_token==='string'}
 function connected(id){return isConnected(id)}
 return {start,finish,cancel,isConnected,connected,provider};
}
