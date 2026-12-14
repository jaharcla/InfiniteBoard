import {normalizeProject,applyProjectPatch,projectFileHashes,projectSourceHash,compileProject,PROJECT_PATCH_KIND} from './project.mjs';
import {createUsageLedger} from './usage-ledger.mjs';

export function summarizeConstructionState(project,trajectory=[],verification=null){
 const hash=projectSourceHash(project),hashes=projectFileHashes(project),files=Object.entries(project.files||{}).map(([path,content])=>({path,bytes:Buffer.byteLength(content),hash:hashes[path]}));
 const counts={};
 for(const event of trajectory){if(event.name){counts[event.name]||={count:0,completed:0,failed:0};counts[event.name].count++;if(event.result?.error)counts[event.name].failed++;else counts[event.name].completed++}}
 const backend=project.backend?{status:'configured',tables:(project.backend.tables||[]).map(item=>item.name),services:(project.backend.services||[]).map(item=>item.name)}:{status:'not-configured',tables:[],services:[]};
 const latestValidation=[...trajectory].reverse().find(event=>event.name==='compile_and_verify');
 const validationIsCurrent=latestValidation?.projectHash===hash;
 const diagnostics=validationIsCurrent&&latestValidation.result?.ok?[]:trajectory.filter(event=>event.projectHash===hash).flatMap(event=>[event.result?.error,...(event.result?.errors||[]),...(event.result?.interactionFailures||[])]).filter(Boolean).map(message=>String(message).slice(0,400));
 return {schema:'infiniteboard/construction-state@1',projectHash:hash,files,backend,completedOperations:counts,outstandingDiagnostics:[...new Set(diagnostics)].slice(-8),verification:{status:validationIsCurrent?(latestValidation.result?.ok?'passed':'failed'):'not-run',projectHash:validationIsCurrent?hash:null,summary:validationIsCurrent?latestValidation.result?.summary||null:null}};
}

export function shouldAdvanceToVerification(project,trajectory=[],verification=null){
 const hash=projectSourceHash(project);if(verification?.projectHash===hash)return false;
 const entry=project.files?.[project.entry||'index.html'];if(typeof entry!=='string'||Buffer.byteLength(entry)<150||!/<(?:main|h1|button|section|article)\b/i.test(entry))return false;
 const count=name=>trajectory.reduce((total,event)=>total+(event.name===name?1:0),0);
 return count('set_backend')>=3||count('write_file')>=3||count('list_files')>=3||count('read_file')>=3;
}

const tool=(name,description,properties,required=[])=>({type:'function',function:{name,description,parameters:{type:'object',properties,required,additionalProperties:false}}});
const text=v=>JSON.stringify(v);
const definitions=[
 tool('list_files','List editable project paths and byte sizes.',{}),
 tool('read_file','Read one complete project file.',{path:{type:'string'}},['path']),
 tool('write_file','Create or replace one project file; write index.html first.',{path:{type:'string'},content:{type:'string'}},['path','content']),
 tool('patch_file','Apply an exact unique text replacement within one file.',{path:{type:'string'},find:{type:'string'},replace:{type:'string'}},['path','find','replace']),
 tool('set_backend','Create or revise the declarative project backend manifest.',{backend:{type:'object'}},['backend']),
 tool('compile_and_verify','Compile current files and run isolated browser verification. Returns exact diagnostics; edits remain available after failure.',{}),
 tool('finish','Finish only after compile_and_verify succeeded for the current workspace revision.',{})
];

export async function constructProject({complete,messages,base,signal,maxTurns=10,maxCalls=24,maxBytes=220000,verifyOptions={},verificationServiceCall,verify,onProgress=()=>{},onCheckpoint=()=>{},checkpointStore=null,maxTokens=8192}){
 let project=normalizeProject(base||{entry:'index.html',files:{'index.html':'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body></body></html>'}}),compiled=null,verification=checkpointStore?.verification||null,turn=0,bytes=()=>Object.values(project.files).reduce((n,v)=>n+Buffer.byteLength(v),0);
 const history=[...messages],rootLength=history.length,seen=new Map(),usage=createUsageLedger(),trajectory=checkpointStore?.trajectory||[];let calls=trajectory.filter(event=>event.kind==='tool_call'||event.kind==='repair').length,lastModel=null,lastUsage=null;
 const currentHash=()=>projectSourceHash(project),checkpoint=()=>{onCheckpoint({project,verification});checkpointStore?.save({project,verification:verification?{...verification,projectHash:currentHash()}:null,trajectory,usage:usage.snapshot()})};checkpoint();
 const fail=error=>{error.workspaceUsage=usage.snapshot();checkpoint();return error};
 const verifyCurrent=async()=>{compiled=await compileProject(project);const serviceCall=verificationServiceCall?.(project.backend);verification={...(await verify(compiled.html,{...verifyOptions,workspace:{...verifyOptions.workspace,services:[...(verifyOptions.workspace?.services||[]),...(serviceCall?.manifest||[])]},serviceCall,signal})),projectHash:currentHash()};await Promise.resolve(serviceCall?.close?.()).catch(()=>{});const result={ok:verification.ok,errors:verification.errors||[],interactionFailures:verification.interactionFailures||[],summary:verification.summary};trajectory.push({schema:'infiniteboard/construction-event@1',kind:'validation',name:'compile_and_verify',args:{},result,projectHash:currentHash(),at:Date.now()});checkpoint();return result};
 const autoFinish=()=>{trajectory.push({schema:'infiniteboard/construction-event@1',kind:'construction_guard',name:'auto_finish_after_validation',args:{reason:'repetitive-operations'},result:{ok:true},projectHash:currentHash(),at:Date.now()});checkpoint();return {project,compiled,verification,turns:turn+1,toolCalls:calls,model:lastModel||'resumed-checkpoint',usage:usage.snapshot(),lastUsage,autoFinished:true}};
 if(verification?.ok&&verification.projectHash===currentHash()){compiled=await compileProject(project);return {project,compiled,verification,turns:0,toolCalls:0,model:'resumed-checkpoint',usage:{kind:'infiniteboard/usage@1',requests:0,reportedRequests:0,unreportedRequests:0,incompleteRequests:0,promptTokens:0,completionTokens:0,totalTokens:0,reasoningTokens:0,complete:true},lastUsage:null}}
 if(shouldAdvanceToVerification(project,trajectory,verification)){const result=await verifyCurrent();if(result.ok)return autoFinish()}
 for(;turn<maxTurns;turn++){
  if(signal?.aborted)throw fail(new Error('Cancelled'));
  history.splice(rootLength);history.push({role:'system',content:'AUTHORITATIVE CONSTRUCTION STATE (infiniteboard/construction-state@1): '+text(summarizeConstructionState(project,trajectory,verification))+'\nContinue from these existing files and validated operations. Do not repeat successful operations or reread unchanged files. Correct the listed diagnostics with targeted edits. Once prerequisites exist, compile and verify before making further speculative changes.'});const exchangeStart=history.length;let response;
  try{response=await complete(history,{signal,maxTokens,tools:definitions,toolChoice:'required'})}
  catch(error){usage.record(error.providerDiagnostics?.usage);trajectory.push({schema:'infiniteboard/construction-event@1',kind:'provider_failure',usage:error.providerDiagnostics?.usage??null,error:String(error.message||error).slice(0,300),at:Date.now()});error.workspaceUsage=usage.snapshot();checkpoint();throw error}
  usage.record(response.usage);
  lastModel=response.model;lastUsage=response.usage;
  const toolCalls=response.toolCalls||[];if(!toolCalls.length)throw fail(new Error('Construction model returned no workspace tool call.'));
  history.push({role:'assistant',content:response.text||null,tool_calls:toolCalls});
  for(const call of toolCalls){
   if(signal?.aborted)throw fail(new Error('Cancelled'));if(++calls>maxCalls)throw fail(new Error('Project workspace call budget exceeded.'));
   let result,args={},toolName=call.function.name;const beforeFiles=projectFileHashes(project);
   try{
    args=JSON.parse(call.function.arguments||'{}');const name=toolName;
    if(name==='list_files')result=Object.entries(project.files).map(([path,content])=>({path,bytes:Buffer.byteLength(content)}));
    else if(name==='read_file'){if(!Object.hasOwn(project.files,args.path))throw new Error('File not found: '+args.path);result={path:args.path,content:project.files[args.path]}}
    else if(name==='write_file'){
     if(!Object.hasOwn(project.files,args.path)&&Object.keys(project.files).length>=48)throw new Error('Project file limit reached.');
     const next=normalizeProject({...project,files:{...project.files,[args.path]:args.content}});if(Object.values(next.files).reduce((n,v)=>n+Buffer.byteLength(v),0)>maxBytes)throw new Error('Project workspace source budget exceeded.');project=next;compiled=null;verification=null;checkpoint();result={written:args.path,bytes:Buffer.byteLength(args.content)};
    }else if(name==='patch_file'){
     const current=project.files[args.path];if(typeof current!=='string')throw new Error('File not found: '+args.path);project=applyProjectPatch(project,{kind:PROJECT_PATCH_KIND,baseHash:projectSourceHash(project),baseFiles:{[args.path]:projectFileHashes(project)[args.path]},operations:[{op:'replace',path:args.path,find:args.find,replace:args.replace}]});compiled=null;verification=null;checkpoint();result={patched:args.path};
    }else if(name==='set_backend'){project=normalizeProject({...project,backend:args.backend});compiled=null;verification=null;checkpoint();result={backend:'updated'};
    }else if(name==='compile_and_verify'){
     result=await verifyCurrent();
    }else if(name==='finish'){
     if(!compiled||!verification?.ok)throw new Error('Run compile_and_verify after the last project edit and correct all failures before finish.');
     return {project,compiled,verification,turns:turn+1,toolCalls:calls,model:lastModel,usage:usage.snapshot(),lastUsage};
    }else throw new Error('Unknown project workspace tool: '+name);
   }catch(error){result={error:String(error.message||error).slice(0,500)}}
   const signature=call.function.name+'\0'+call.function.arguments+'\0'+JSON.stringify(result),repeat=(seen.get(signature)||0)+1;seen.set(signature,repeat);if(repeat>=3)throw fail(new Error('Construction loop repeated the same tool call and result three times.'));
   const afterFiles=projectFileHashes(project),fileChanges=Array.from(new Set([...Object.keys(beforeFiles),...Object.keys(afterFiles)])).filter(path=>beforeFiles[path]!==afterFiles[path]).map(path=>({path,before:beforeFiles[path]||null,after:afterFiles[path]||null}));
   trajectory.push({schema:'infiniteboard/construction-event@1',kind:toolName==='compile_and_verify'?'validation':toolName==='patch_file'?'repair':'tool_call',name:toolName,args:sanitize(args),result:sanitize(result),fileChanges,projectHash:projectSourceHash(project),at:Date.now()});history.push({role:'tool',tool_call_id:call.id,name:toolName,content:text(result)});onProgress({phase:'workspace-tool',tool:toolName,turn:turn+1,calls});checkpoint();
  }
   const latestExchange=history.slice(exchangeStart);history.splice(rootLength,history.length-rootLength,...latestExchange);
   if(shouldAdvanceToVerification(project,trajectory,verification)){const result=await verifyCurrent();if(result.ok)return autoFinish()}
 }
 throw fail(new Error('Project workspace turn budget exceeded.'));
}
function sanitize(value,key=''){if(/(api.?key|authorization|credential|password|secret|token)/i.test(key))return '[redacted]';if(typeof value==='string')return value.length>50000?value.slice(0,50000):value;if(Array.isArray(value))return value.slice(0,100).map(item=>sanitize(item));if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).slice(0,200).map(([name,item])=>[name,sanitize(item,name)]));return value}
