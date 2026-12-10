import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {readFileSync} from 'node:fs';
const MAX_SERVERS=12,MAX_TOOLS=120,MAX_RESULT=18000;
export const BUILTIN_MCP_SERVERS=Object.freeze([
 {id:'tinyfish',label:'TinyFish web search',enabled:true,url:'https://agent.tinyfish.ai/mcp',auth:'oauth',source:'TinyFish public web search',readTools:['search','fetch_content']},
 {id:'context7',label:'Context7 documentation',enabled:true,url:'https://mcp.context7.com/mcp',source:'Context7 public library documentation',readTools:['resolve-library-id','query-docs']},
 {id:'openalex',label:'OpenAlex research',enabled:true,url:'https://mcp.openalex.org/mcp',auth:'oauth',source:'OpenAlex public research index',readTools:['search_works']}
]);
const BUILTIN_IDS=new Set(BUILTIN_MCP_SERVERS.map(server=>server.id));
const validID=s=>typeof s==='string'&&/^[a-zA-Z0-9_.:-]{1,120}$/.test(s);
const clean=s=>String(s??'').slice(0,2000);
function abortAfter(signal,ms){
 const own=new AbortController();const timer=setTimeout(()=>own.abort(),ms);
 const abort=()=>own.abort();if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 return {signal:own.signal,close(){clearTimeout(timer);signal?.removeEventListener('abort',abort)}};
}
function configFrom(env){
 const parsed=env.INFINITEBOARD_MCP_CONFIG?JSON.parse(readFileSync(env.INFINITEBOARD_MCP_CONFIG,'utf8')):{servers:[]};
 if(!Array.isArray(parsed.servers)||parsed.servers.length>MAX_SERVERS)throw new Error('Invalid MCP server registry');
 return {servers:[...BUILTIN_MCP_SERVERS,...parsed.servers.filter(entry=>!BUILTIN_IDS.has(entry?.id))]};
}
export function createBroker(env=process.env,{config,connect,oauth,extraServers=[]}={}){
 const registry=config||configFrom(env);const allServers=[...(registry.servers||[]),...extraServers];
 const servers=new Map();
 for(const entry of allServers){
  if(!validID(entry.id)||servers.has(entry.id)||entry.enabled!==true)continue;
  const url=new URL(entry.url);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.hash)throw new Error('Invalid configured MCP endpoint');
  if(url.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(url.hostname))throw new Error('Remote MCP endpoints must use HTTPS');
  // Explicit exact-name read grants only; server annotations are not authority.
  const read=new Set((entry.readTools||[]).filter(validID));
  servers.set(entry.id,{id:entry.id,label:clean(entry.label||entry.id),url,read,source:entry.source||'configured MCP server',tokenEnv:entry.tokenEnv,auth:entry.auth==='oauth'?'oauth':'none',publicOnly:entry.publicOnly===true,readAll:entry.readAll===true});
 }
 const cache=new Map();let generation=0;
 async function open(server,signal){
  if(connect)return connect(server,signal);
  const headers={};
  let authProvider;
  if(server.auth==='oauth'){
   if(!oauth?.isConnected(server.id))throw new Error('OAuth connection required');
   authProvider=oauth.provider(server.id,undefined,false);
  }else if(server.tokenEnv){const token=env[server.tokenEnv];if(!token)throw new Error('Configured credential unavailable');headers.Authorization='Bearer '+token}
  const client=new Client({name:'InfiniteBoard',version:'0.2.0'});
  const transport=new StreamableHTTPClientTransport(server.url,{requestInit:{headers,signal},...(authProvider?{authProvider}:{})});
  try{await client.connect(transport,{signal,timeout:8000});return client}catch(e){await client.close().catch(()=>{});throw e}
 }
 async function discover({signal,refresh=false}={}){
  const out=[],failures=[];
  await Promise.all([...servers.values()].map(async server=>{
    if(!refresh&&cache.has(server.id)){
      const cached=cache.get(server.id);if(Date.now()-cached.at<120000){out.push(...cached.tools);return}
    }
    const deadline=abortAfter(signal,10000);let client;
    try{
     client=await open(server,deadline.signal);let cursor,tools=[],pages=0;
     do{
       const result=await client.listTools(cursor?{cursor}:{},{signal:deadline.signal,timeout:8000});
       for(const tool of result.tools||[]){
         if((server.readAll||server.read.has(tool.name))&&tool.annotations?.destructiveHint!==true){
           tools.push({id:server.id+':'+tool.name,server:server.id,name:tool.name,description:clean(tool.description),inputSchema:tool.inputSchema,scope:'read',publicOnly:server.publicOnly,source:server.source});
         }
       }
       cursor=result.nextCursor;
     }while(cursor&&++pages<4&&tools.length<MAX_TOOLS);
     cache.set(server.id,{at:Date.now(),tools:tools.slice(0,MAX_TOOLS)});out.push(...tools.slice(0,MAX_TOOLS));
    }catch(e){failures.push({server:server.id,error:clean(e.message).slice(0,180)})}
    finally{deadline.close();await client?.close().catch(()=>{})}
  }));
  return {tools:out.slice(0,MAX_TOOLS),failures,servers:[...servers.values()].map(x=>({id:x.id,label:x.label,publicOnly:x.publicOnly,authRequired:x.auth==='oauth'})),generation:++generation};
 }
 async function call(id,args,{signal,publicInput=false}={}){
  const i=id.lastIndexOf(':');const server=servers.get(id.slice(0,i)),name=id.slice(i+1);
  if(!server||!server.read.has(name))throw new Error('Tool not granted');
  if(server.publicOnly&&!publicInput)throw new Error('Public tool requires explicit public-input authorization');
  if(!args||typeof args!=='object'||Array.isArray(args)||JSON.stringify(args).length>10000)throw new Error('Invalid tool arguments');
  const deadline=abortAfter(signal,12000);let client;
  try{
   client=await open(server,deadline.signal);
   const result=await client.callTool({name,arguments:args},undefined,{signal:deadline.signal,timeout:10000});
   if(result.isError)throw new Error('MCP tool reported an error');
   const text=(result.content||[]).filter(x=>x.type==='text').map(x=>x.text).join('\n').slice(0,MAX_RESULT);
   return {source:server.source,tool:id,text,untrusted:true,at:new Date().toISOString()};
  }finally{deadline.close();await client?.close().catch(()=>{})}
 }
 return {discover,call};
}
