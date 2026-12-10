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
    if(url.pathname==="/api/preview"&&method==="POST")response.clone().json().then(result=>{if(result?.id)previewWorkspaces.set(result.id,active)}).catch(()=>{});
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
const mount=async()=>{
  const anchor=document.querySelector("#home");if(!anchor||document.querySelector("#infiniteboard-workspace-switcher"))return;
  let workspaces=await api("/api/workspaces",active).catch(()=>[]);
  if(!Array.isArray(workspaces)||!workspaces.length)return;
  if(!workspaces.some(item=>item.id===active))active=workspaces[0].id;
  localStorage.setItem(key,active);
  const root=document.createElement("span");root.id="infiniteboard-workspace-switcher";root.style.cssText="display:inline-flex;align-items:center;gap:6px;margin-left:12px;vertical-align:middle";
  const select=document.createElement("select");select.setAttribute("aria-label","Workspace");select.style.cssText="max-width:180px;padding:5px 8px;border:1px solid #7775;border-radius:8px;background:transparent;color:inherit";
  const fill=()=>{select.replaceChildren(...workspaces.map(item=>{const option=document.createElement("option");option.value=item.id;option.textContent=item.name;return option}));select.value=active};fill();
  select.addEventListener("change",()=>{const field=promptField();if(field)sessionStorage.setItem("infiniteboard.promptDraft",field.value);active=select.value;localStorage.setItem(key,active);location.reload()});
  const create=document.createElement("button");create.type="button";create.textContent="+";create.title="Create workspace";create.setAttribute("aria-label","Create workspace");create.style.cssText="padding:4px 9px;border:1px solid #7775;border-radius:8px;background:transparent;color:inherit;cursor:pointer";
  create.addEventListener("click",async()=>{const name=prompt("Workspace name");if(!name?.trim())return;const response=await nativeFetch("/api/workspaces",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:name.trim()})});if(!response.ok)return;const created=await response.json();workspaces=[...workspaces,created];active=created.id;localStorage.setItem(key,active);location.reload()});
  root.append(select,create);anchor.insertAdjacentElement("afterend",root);
};
mount();
