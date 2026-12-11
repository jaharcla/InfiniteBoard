import {ProxyAgent} from 'undici';
import {parseGeneratedExperience} from '../provider-parser.mjs';
export function createProvider(env){
 const dispatcher=env.INFINITEBOARD_MODEL_PROXY?new ProxyAgent(env.INFINITEBOARD_MODEL_PROXY):undefined;
 return async function complete(messages,{signal,maxTokens=8192,onDelta=()=>{}}={}){
   const start=Date.now();
   const r=await fetch(env.INFINITEBOARD_MODEL_URL.replace(/\/$/,'')+'/chat/completions',{
     dispatcher,method:'POST',headers:{Authorization:'Bearer '+env.INFINITEBOARD_MODEL_KEY,'Content-Type':'application/json'},
     signal,body:JSON.stringify({model:env.INFINITEBOARD_MODEL,messages,max_tokens:maxTokens,temperature:0.4,stream:true})
   });
   if(!r.ok)throw new Error('Provider HTTP '+r.status);
   const type=String(r.headers.get('content-type')||'');
   if(type.includes('application/json')){
    const j=await r.json(),choice=j.choices?.[0];
    if(!choice)throw new Error('Provider returned no choice');
    if(['length','max_tokens','content_filter'].includes(choice.finish_reason))throw new Error('Provider output incomplete: '+choice.finish_reason);
    const message=choice.message||{};if(typeof message.content==='string')onDelta(message.content);
    return normalize(message,choice,j,start,env);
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
     const index=call.index??0,prior=tools.get(index)||{function:{name:'',arguments:''}},fn=call.function||{};
     prior.function.name+=fn.name||'';prior.function.arguments+=fn.arguments||'';tools.set(index,prior);onDelta(prior.function.arguments);
    }
   };
   try{
    while(true){
     const {value,done}=await reader.read();buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});
     let boundary;while((boundary=buffer.indexOf('\n'))>=0){consume(buffer.slice(0,boundary).trimEnd());buffer=buffer.slice(boundary+1)}
     if(done)break;
    }
    if(buffer.trim())consume(buffer.trim());
   }finally{reader.releaseLock()}
   if(['length','max_tokens','content_filter'].includes(finishReason))throw new Error('Provider output incomplete: '+finishReason);
   const message={content,tool_calls:[...tools.values()]};const choice={message,text,finish_reason:finishReason};
   return normalize(message,choice,{model,usage},start,env);
 };
}
function normalize(message,choice,response,start,env){
   const candidates=[];
   for(const value of [message.content,choice.text]){
     if(value!==undefined&&value!==null&&!(typeof value==='string'&&!value.trim()))candidates.push(value);
   }
   for(const call of message.tool_calls||[]){
     const args=call?.function?.arguments;
     if(typeof args==='string'&&args.trim())candidates.push(args);
     else if(args&&typeof args==='object')candidates.push(args);
   }
   let output=null;
   for(const candidate of candidates){
     try{output=parseGeneratedExperience(candidate);break}catch{}
   }
   if(!output)throw new Error('Provider returned no parseable complete experience');
   return {...output,model:response.model||env.INFINITEBOARD_MODEL,route:env.INFINITEBOARD_MODEL,usage:response.usage??null,elapsedMs:Date.now()-start};
}
