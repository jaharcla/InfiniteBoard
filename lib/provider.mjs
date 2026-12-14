import {ProxyAgent} from 'undici';
import {parseGeneratedExperience} from '../provider-parser.mjs';
export function createProvider(env,{onDiagnostic=()=>{},captureResponse=false}={}){
  const dispatcher=env.INFINITEBOARD_MODEL_PROXY?new ProxyAgent(env.INFINITEBOARD_MODEL_PROXY):undefined;
 const emit=trace=>{try{onDiagnostic(trace)}catch{}};
  return async function complete(messages,{signal,maxTokens=8192,onDelta=()=>{},onActivity=()=>{},rawText=false,tools:toolDefinitions,toolChoice}={}){
    const start=Date.now();
    const idleTimeoutMs=Math.max(50,Number(env.INFINITEBOARD_PROVIDER_IDLE_TIMEOUT_MS)||600000),requestController=new AbortController(),abortRequest=()=>requestController.abort(signal?.reason);
    signal?.addEventListener('abort',abortRequest,{once:true});let responseTimer;
    const responseDeadline=new Promise((_,reject)=>{responseTimer=setTimeout(()=>{requestController.abort();reject(new Error('Provider did not respond before the connection timeout.'))},idleTimeoutMs);requestController.signal.addEventListener('abort',()=>clearTimeout(responseTimer),{once:true})});
    const r=await Promise.race([fetch(env.INFINITEBOARD_MODEL_URL.replace(/\/$/,'')+'/chat/completions',{
      dispatcher,method:'POST',headers:{Authorization:'Bearer '+env.INFINITEBOARD_MODEL_KEY,'Content-Type':'application/json'},
      signal:requestController.signal,body:JSON.stringify({model:env.INFINITEBOARD_MODEL,messages,max_tokens:maxTokens,temperature:0.4,stream:true,...(toolDefinitions?{tools:toolDefinitions,tool_choice:toolChoice||'auto'}:{})})
     }),responseDeadline]).finally(()=>clearTimeout(responseTimer));
    onActivity({phase:'provider-response-headers',elapsedMs:Date.now()-start});
   if(!r.ok)throw new Error('Provider HTTP '+r.status);
   const type=String(r.headers.get('content-type')||'');
    if(type.includes('application/json')){
     const j=await r.json(),choice=j.choices?.[0];
      onActivity({phase:'provider-response-body',elapsedMs:Date.now()-start});
    if(!choice){const diagnostic=providerDiagnostic({model:j.model||env.INFINITEBOARD_MODEL,usage:j.usage,requestedMaxTokens:maxTokens,responseText:JSON.stringify(j),captureResponse});emit(diagnostic);throw providerError('Provider returned no choice',diagnostic)}
    const message=choice.message||{};if(typeof message.content==='string')onDelta(message.content);
    const text=typeof message.content==='string'?message.content:typeof choice.text==='string'?choice.text:'';
    if(['length','max_tokens','content_filter'].includes(choice.finish_reason)){const diagnostic=providerDiagnostic({model:j.model||env.INFINITEBOARD_MODEL,finishReason:choice.finish_reason,usage:j.usage,requestedMaxTokens:maxTokens,responseText:providerText(message,choice),captureResponse});emit(diagnostic);throw providerError('Provider output incomplete: '+choice.finish_reason,diagnostic)}
    if(toolDefinitions){const calls=message.tool_calls||[];if(!calls.length&&!text.trim())throw providerError('Provider returned neither text nor tool calls.',{model:j.model||env.INFINITEBOARD_MODEL,finishReason:choice.finish_reason});return {text,toolCalls:calls,model:j.model||env.INFINITEBOARD_MODEL,route:env.INFINITEBOARD_MODEL,usage:j.usage??null,finishReason:choice.finish_reason??null,requestedMaxTokens:maxTokens,responseCharacters:providerText(message,choice).length,elapsedMs:Date.now()-start}}
    if(rawText){if(!text.trim()){const diagnostic=providerDiagnostic({model:j.model||env.INFINITEBOARD_MODEL,finishReason:choice.finish_reason,usage:j.usage,requestedMaxTokens:maxTokens,responseText:providerText(message,choice),captureResponse});emit(diagnostic);throw providerError('Provider returned no text.',diagnostic)}const diagnostic=providerDiagnostic({model:j.model||env.INFINITEBOARD_MODEL,finishReason:choice.finish_reason,usage:j.usage,requestedMaxTokens:maxTokens,responseText:text,captureResponse});emit(diagnostic);return {text,model:j.model||env.INFINITEBOARD_MODEL,route:env.INFINITEBOARD_MODEL,usage:j.usage??null,finishReason:choice.finish_reason??null,requestedMaxTokens:maxTokens,responseCharacters:diagnostic.responseCharacters,elapsedMs:Date.now()-start}}
    return normalize(message,choice,j,start,env,{requestedMaxTokens:maxTokens,captureResponse,emit});
   }
   if(!r.body)throw new Error('Provider streaming response is unavailable');
  const reader=r.body.getReader(),decoder=new TextDecoder();let buffer='',content='',text='',model=env.INFINITEBOARD_MODEL,usage=null,finishReason=null;
   const tools=new Map();
   const consume=line=>{
    if(!line.startsWith('data:'))return;
    const payload=line.slice(5).trim();if(!payload||payload==='[DONE]')return;
    let event;try{event=JSON.parse(payload)}catch{return}
    model=event.model||model;usage=event.usage||usage;const choice=event.choices?.[0];if(!choice)return;
    finishReason=choice.finish_reason||finishReason;const delta=choice.delta||{};
    if(typeof delta.content==='string'){content+=delta.content;onDelta(content)}
    if(typeof choice.text==='string'){text+=choice.text;onDelta(text)}
    for(const call of delta.tool_calls||[]){
     const index=call.index??0,prior=tools.get(index)||{id:'',type:'function',function:{name:'',arguments:''}},fn=call.function||{};
     prior.id+=call.id||'';prior.function.name+=fn.name||'';prior.function.arguments+=fn.arguments||'';tools.set(index,prior);onDelta(prior.function.arguments);
    }
   };
   try{
     while(true){
      let idleTimer,abortListener;const idle=new Promise((_,reject)=>{idleTimer=setTimeout(()=>{const error=new Error('Provider stream stalled without receiving data for '+Math.round(idleTimeoutMs/1000)+' seconds.');requestController.abort(error);reject(error)},idleTimeoutMs)}),cancelled=new Promise((_,reject)=>{if(signal?.aborted)return reject(signal.reason||new Error('Cancelled'));abortListener=()=>reject(signal.reason||new Error('Cancelled'));signal?.addEventListener('abort',abortListener,{once:true})});
      let packet;try{packet=await Promise.race([reader.read(),idle,cancelled])}finally{clearTimeout(idleTimer);if(abortListener)signal?.removeEventListener('abort',abortListener)}
      const {value,done}=packet;if(value?.byteLength)onActivity({phase:'provider-transport-activity',bytes:value.byteLength,elapsedMs:Date.now()-start});buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});
     let boundary;while((boundary=buffer.indexOf('\n'))>=0){consume(buffer.slice(0,boundary).trimEnd());buffer=buffer.slice(boundary+1)}
     if(done)break;
    }
    if(buffer.trim())consume(buffer.trim());
    }finally{signal?.removeEventListener('abort',abortRequest);reader.releaseLock()}
   if(['length','max_tokens','content_filter'].includes(finishReason)){const diagnostic=providerDiagnostic({model,finishReason,usage,requestedMaxTokens:maxTokens,responseText:providerText({content,tool_calls:[...tools.values()]},{text}),captureResponse});emit(diagnostic);throw providerError('Provider output incomplete: '+finishReason,diagnostic)}
   if(toolDefinitions)return {text:content,toolCalls:[...tools.values()],model,route:env.INFINITEBOARD_MODEL,usage,finishReason,requestedMaxTokens:maxTokens,responseCharacters:providerText({content,tool_calls:[...tools.values()]},{text}).length,elapsedMs:Date.now()-start};
   if(rawText){if(!content.trim()){const diagnostic=providerDiagnostic({model,finishReason,usage,requestedMaxTokens:maxTokens,responseText:providerText({content,tool_calls:[...tools.values()]},{text}),captureResponse});emit(diagnostic);throw providerError('Provider returned no text.',diagnostic)}const diagnostic=providerDiagnostic({model,finishReason,usage,requestedMaxTokens:maxTokens,responseText:content,captureResponse});emit(diagnostic);return {text:content,model,route:env.INFINITEBOARD_MODEL,usage,finishReason,requestedMaxTokens,responseCharacters:diagnostic.responseCharacters,elapsedMs:Date.now()-start}}
   const message={content,tool_calls:[...tools.values()]};const choice={message,text,finish_reason:finishReason};
   return normalize(message,choice,{model,usage},start,env,{requestedMaxTokens:maxTokens,captureResponse,emit});
  };
}
function normalize(message,choice,response,start,env,{requestedMaxTokens,captureResponse,emit}){
   const candidates=[];
   for(const value of [message.content,choice.text]){
     if(value!==undefined&&value!==null&&!(typeof value==='string'&&!value.trim()))candidates.push(value);
   }
   for(const call of message.tool_calls||[]){
     const args=call?.function?.arguments;
     if(typeof args==='string'&&args.trim())candidates.push(args);
     else if(args&&typeof args==='object')candidates.push(args);
   }
   let output=null;const parseErrors=[];
   for(const candidate of candidates){
     try{output=parseGeneratedExperience(candidate);break}catch(error){parseErrors.push(String(error?.message||error).slice(0,200))}
   }
   const diagnostic=providerDiagnostic({model:response.model||env.INFINITEBOARD_MODEL,finishReason:choice.finish_reason,usage:response.usage,requestedMaxTokens,responseText:providerText(message,choice),captureResponse,candidates: candidates.map(candidate=>({type:Array.isArray(candidate)?'array':typeof candidate,characters:providerText({content:candidate},{}).length})),parseErrors});emit(diagnostic);
   if(!output)throw providerError('Provider returned no parseable complete experience',diagnostic);
   return {...output,model:response.model||env.INFINITEBOARD_MODEL,route:env.INFINITEBOARD_MODEL,usage:response.usage??null,finishReason:choice.finish_reason??null,requestedMaxTokens,responseCharacters:diagnostic.responseCharacters,elapsedMs:Date.now()-start};
}
function providerText(message,choice){
 const values=[message?.content,choice?.text,...(message?.tool_calls||[]).map(call=>call?.function?.arguments)];
 return values.map(value=>typeof value==='string'?value:Array.isArray(value)?value.map(part=>typeof part==='string'?part:typeof part?.text==='string'?part.text:'').join(''):value&&typeof value==='object'?JSON.stringify(value):'').filter(Boolean).join('\n');
}
function providerDiagnostic({model,finishReason,usage,requestedMaxTokens,responseText='',captureResponse=false,candidates,parseErrors}={}){
 return {model:model||null,finishReason:finishReason??null,requestedMaxTokens:requestedMaxTokens??null,usage:usage??null,responseCharacters:String(responseText||'').length,...(candidates?{candidates}:{}),...(parseErrors?.length?{parseErrors}:{}),...(captureResponse?{responseText:String(responseText||'')}: {})};
}
function providerError(message,diagnostics){const error=new Error(message);error.providerDiagnostics=diagnostics;return error}
