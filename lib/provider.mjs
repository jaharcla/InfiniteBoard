import {ProxyAgent} from 'undici';
import {parseGeneratedExperience} from '../provider-parser.mjs';
export function createProvider(env){
 const dispatcher=env.INFINITEBOARD_MODEL_PROXY?new ProxyAgent(env.INFINITEBOARD_MODEL_PROXY):undefined;
 return async function complete(messages,{signal,maxTokens=8192}={}){
   const start=Date.now();
   const r=await fetch(env.INFINITEBOARD_MODEL_URL.replace(/\/$/,'')+'/chat/completions',{
     dispatcher,method:'POST',headers:{Authorization:'Bearer '+env.INFINITEBOARD_MODEL_KEY,'Content-Type':'application/json'},
     signal,body:JSON.stringify({model:env.INFINITEBOARD_MODEL,messages,max_tokens:maxTokens,temperature:0.4,stream:false})
   });
   if(!r.ok)throw new Error('Provider HTTP '+r.status);
   const j=await r.json();
   const choice=j.choices?.[0];
   if(!choice)throw new Error('Provider returned no choice');
   if(['length','max_tokens','content_filter'].includes(choice.finish_reason))throw new Error('Provider output incomplete: '+choice.finish_reason);
   const message=choice.message||{};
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
   return {...output,model:j.model||env.INFINITEBOARD_MODEL,route:env.INFINITEBOARD_MODEL,usage:j.usage??null,elapsedMs:Date.now()-start};
 };
}
