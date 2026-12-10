const key="infiniteboard.workspace";
let active=localStorage.getItem(key)||"workspace-default";
const nativeFetch=window.fetch.bind(window);
const previewWorkspaces=new Map();
const request=async(path,workspaceId,init={})=>{const headers=new Headers(init.headers||{});headers.set("X-InfiniteBoard-Workspace",workspaceId);return nativeFetch(path,{...init,headers})};
window.fetch=(resource,init={})=>{
  const url=new URL(typeof resource==="string"?resource:resource.url,location.href);
  const method=(init.method||(resource instanceof Request?resource.method:"GET")).toUpperCase();
  const headers=new Headers(resource instanceof Request?resource.headers:undefined);
  new Headers(init.headers||{}).forEach((value,name)=>headers.set(name,value));
  if(url.origin===location.origin&&url.pathname.startsWith("/api/"))headers.set("X-InfiniteBoard-Workspace",active);
  return nativeFetch(resource,{...init,headers}).then(response=>{
    if(url.pathname==="/api/preview"&&method==="POST")response.clone().json().then(result=>{const id=String(result?.url||"").match(/\/preview\/([^/?#]+)/)?.[1];if(id)previewWorkspaces.set(id,active)}).catch(()=>{});
    return response;
  });
};
const api=async(path,workspaceId,init)=>{const response=await request(path,workspaceId,init);if(!response.ok)throw new Error("Workspace request failed ("+response.status+")");return response.json()};
window.addEventListener("message",async event=>{
  const message=event.data;
  if(!message?.infiniteBoardWorkspace||!Number.isInteger(message.requestId))return;
  const frame=[...document.querySelectorAll("iframe")].find(item=>item.contentWindow===event.source);
  const match=frame?.src.match(/\/preview\/([^/?#]+)/);
  const workspaceId=match&&previewWorkspaces.get(match[1]);
  if(!workspaceId)return;
  try{
    const args=message.args||{};let result;
    if(message.method==="manifest")result=await api("/api/workspace/manifest",workspaceId);
    else if(message.method==="get")result=await api("/api/workspace/data?"+new URLSearchParams({namespace:args.namespace,key:args.key}),workspaceId);
    else if(message.method==="put")result=await api("/api/workspace/data",workspaceId,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(args)});
    else if(message.method==="remove")result=await api("/api/workspace/data",workspaceId,{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify(args)});
    else if(message.method==="emit")result=await api("/api/workspace/events",workspaceId,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type:args.type,payload:args.payload})});
    else if(message.method==="events")result=await api("/api/workspace/events?"+new URLSearchParams({cursor:args.cursor||0,limit:args.limit||100}),workspaceId);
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
