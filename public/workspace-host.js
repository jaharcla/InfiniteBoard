const key="infiniteboard.workspace";
let active=localStorage.getItem(key)||"workspace-default";
const nativeFetch=window.fetch.bind(window);
const previewWorkspaces=new Map();
window.infiniteBoardRegisterPreview=(previewUrl,workspaceId,serviceSession,readOnly)=>{const id=String(previewUrl||'').match(/\/preview\/([^/?#]+)/)?.[1];if(!id)return;while(previewWorkspaces.size>=128)previewWorkspaces.delete(previewWorkspaces.keys().next().value);previewWorkspaces.set(id,{workspaceId,serviceSession:serviceSession||null,readOnly:readOnly===true})};
const request=async(path,workspaceId,init={})=>{const headers=new Headers(init.headers||{});headers.set("X-InfiniteBoard-Workspace",workspaceId);return nativeFetch(path,{...init,headers})};
window.fetch=(resource,init={})=>{
  const url=new URL(typeof resource==="string"?resource:resource.url,location.href);
  const method=(init.method||(resource instanceof Request?resource.method:"GET")).toUpperCase();
  const headers=new Headers(resource instanceof Request?resource.headers:undefined);
  new Headers(init.headers||{}).forEach((value,name)=>headers.set(name,value));
  if(url.origin===location.origin&&url.pathname.startsWith("/api/"))headers.set("X-InfiniteBoard-Workspace",active);
  return nativeFetch(resource,{...init,headers}).then(async response=>{
    if(url.pathname==="/api/preview"&&method==="POST")try{const result=await response.clone().json();window.infiniteBoardRegisterPreview(result?.url,active,result?.serviceSession,result?.readOnly)}catch{}
    return response;
  });
};
const api=async(path,workspaceId,init)=>{const response=await request(path,workspaceId,init);if(!response.ok)throw new Error("Workspace request failed ("+response.status+")");return response.json()};
const fileRequest=async(method,args,workspaceId,session)=>{if(!session)throw new Error("This experience has no persistent file capability");const headers=new Headers({"X-InfiniteBoard-Capability":session});let body;let params;if(method==="file-list")params=new URLSearchParams({prefix:args.prefix||"",limit:String(args.limit||200)});else params=new URLSearchParams({key:args.key});if(method==="file-put"){const value=args.blob;if(value instanceof Blob){body=value;if(value.type)headers.set("X-InfiniteBoard-Media-Type",value.type)}else if(value instanceof ArrayBuffer||ArrayBuffer.isView(value))body=new Blob([value]);else throw new TypeError("files.put expects a Blob or binary data");headers.set("Content-Type","application/octet-stream")}const verb=method==="file-put"?"PUT":method==="file-remove"?"DELETE":"GET",response=await request("/api/workspace/files?"+params,workspaceId,{method:verb,headers,body});if(!response.ok){let data={};try{data=await response.json()}catch{}throw new Error(data.error||"Workspace file request failed ("+response.status+")")}return method==="file-get"?response.blob():response.json()};
const readSource=async(key,workspaceId,session)=>{if(!session)throw new Error("This experience has no source capability");const response=await request("/api/workspace/sources?"+new URLSearchParams({key}),workspaceId,{headers:{"X-InfiniteBoard-Capability":session}});if(!response.ok){let data={};try{data=await response.json()}catch{}throw new Error(data.error||"Workspace source request failed ("+response.status+")")}return response.json()};
window.addEventListener("message",async event=>{
  const message=event.data;
  if(!message?.infiniteBoardWorkspace||!Number.isInteger(message.requestId))return;
  const frame=[...document.querySelectorAll("iframe")].find(item=>item.contentWindow===event.source);if(!frame)return;
  const match=frame?.src.match(/\/preview\/([^/?#]+)/);
   const grant=match&&previewWorkspaces.get(match[1]),workspaceId=grant?.workspaceId;
  if(!workspaceId){event.source.postMessage({infiniteBoardWorkspaceReply:true,requestId:message.requestId,error:"This preview has no registered workspace capability."},"*");return;}
  try{
     const args=message.args||{};let result;
    if(grant.readOnly&&["put","remove","emit","file-put","file-remove"].includes(message.method))throw new Error("Candidate previews are read-only until verification and publication complete.");
    if(message.method==="manifest")result=await api("/api/workspace/manifest",workspaceId);
    else if(message.method==="get")result=await api("/api/workspace/data?"+new URLSearchParams({namespace:args.namespace,key:args.key}),workspaceId);
    else if(message.method==="put")result=await api("/api/workspace/data",workspaceId,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(args)});
    else if(message.method==="remove")result=await api("/api/workspace/data",workspaceId,{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify(args)});
    else if(message.method==="emit")result=await api("/api/workspace/events",workspaceId,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type:args.type,payload:args.payload})});
    else if(message.method==="events")result=await api("/api/workspace/events?"+new URLSearchParams({cursor:args.cursor||0,limit:args.limit||100}),workspaceId);
     else if(message.method==="source-get")result=await readSource(args.key,workspaceId,grant.serviceSession);
     else if(["file-list","file-get","file-put","file-remove"].includes(message.method))result=await fileRequest(message.method,args,workspaceId,grant.serviceSession);
    else if(message.method==="service-call"){if(!grant.serviceSession)throw new Error("This experience has no persistent service capability");result=await api("/api/workspace/services/call",workspaceId,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({session:grant.serviceSession,service:args.service,func:args.func,input:args.input||{}})})}
    else throw new Error("Unsupported workspace operation");
    event.source.postMessage({infiniteBoardWorkspaceReply:true,requestId:message.requestId,result},"*");
  }catch(error){event.source.postMessage({infiniteBoardWorkspaceReply:true,requestId:message.requestId,error:String(error.message||error)},"*")}
});
const promptField=()=>document.querySelector("#prompt")||document.querySelector("textarea");
const savedDraft=sessionStorage.getItem("infiniteboard.promptDraft");
if(savedDraft!==null){const field=promptField();if(field){field.value=savedDraft;field.dispatchEvent(new Event("input",{bubbles:true}))}sessionStorage.removeItem("infiniteboard.promptDraft")}
window.infiniteBoardWorkspaceHost=Object.freeze({
  get active(){return active},
  switchTo(workspaceId){
    if(!workspaceId||workspaceId===active)return;
    const field=promptField();if(field)sessionStorage.setItem("infiniteboard.promptDraft",field.value);
    active=workspaceId;localStorage.setItem(key,active);location.reload();
  }
});
