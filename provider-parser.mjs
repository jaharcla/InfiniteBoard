function escapeControlCharacters(text){
 let out='',inString=false,escaped=false;
 for(const char of text){
  if(inString){
   if(escaped){out+=char;escaped=false;continue}
   if(char==='\\'){out+=char;escaped=true;continue}
   if(char==='"'){out+=char;inString=false;continue}
   const code=char.codePointAt(0);
   if(code<0x20){out+='\\u'+code.toString(16).padStart(4,'0');continue}
   out+=char;continue;
  }
  if(char==='"')inString=true;
  out+=char;
 }
 return out;
}
function decodeEscapedDocument(text){
 if(typeof text!=='string'||text.length>300000||/[\r\n]/.test(text))return null;
 if(!/\\["\\/nrt]|\\u[0-9a-fA-F]{4}/.test(text))return null;
 try{const decoded=JSON.parse('"'+text+'"');return typeof decoded==='string'&&decoded!==text&&/<html[\s>]/i.test(decoded)?decoded:null}catch{return null}
}
function parseJsonBody(body){
 const attempts=[body],first=body.indexOf('{'),last=body.lastIndexOf('}');
 if(first>=0&&last>first)attempts.push(body.slice(first,last+1));
 for(const attempt of attempts){
  try{const parsed=JSON.parse(attempt);if(parsed!==attempt)return parsed}catch{}
  const repaired=escapeControlCharacters(attempt);
  if(repaired!==attempt)try{const parsed=JSON.parse(repaired);if(parsed!==repaired)return parsed}catch{}
 }
 return null;
}
function extract(value,depth=0){
 if(depth>6||value==null)return null;
 if(Array.isArray(value)){
   const text=value.map(v=>typeof v==='string'?v:typeof v?.text==='string'?v.text:'').join('');
   return text?extract(text,depth+1):null;
 }
 if(typeof value==='object'){
  if(value.kind==='infiniteboard/response@1'&&typeof value.response==='string'&&value.response.trim())return {kind:value.kind,response:value.response.trim().slice(0,12000)};
  const revision=value.revision?.kind==='infiniteboard/project-patch@1'?value.revision:value.kind==='infiniteboard/project-patch@1'&&Array.isArray(value.operations)?value:null;
  const strategy=value.revisionStrategy||revision?.strategy||value.strategy;
  const meta=['extend','modify','refactor','rewrite','branch'].includes(strategy)?{revisionStrategy:strategy}:{};
  if(revision)return {title:typeof value.title==='string'&&value.title.trim()?value.title.trim().slice(0,120):'Generated experience',revision,...meta};
   if(value.files&&typeof value.files==='object'&&!Array.isArray(value.files)){
     return {title:typeof value.title==='string'&&value.title.trim()?value.title.trim().slice(0,120):'Generated experience',project:{entry:value.entry||'index.html',files:value.files,...(value.backend?{backend:value.backend}:{})},...meta};
   }
   if(value.project&&typeof value.project==='object'&&!Array.isArray(value.project)&&value.project.files&&typeof value.project.files==='object'&&!Array.isArray(value.project.files)){
     return {title:typeof value.title==='string'&&value.title.trim()?value.title.trim().slice(0,120):'Generated experience',project:{entry:value.project.entry||'index.html',files:value.project.files,...(value.project.backend?{backend:value.project.backend}:value.backend?{backend:value.backend}:{})},...meta};
   }
   if(typeof value.html==='string'){
     const doc=extract(decodeEscapedDocument(value.html)||value.html,depth+1);
     if(doc)return {...doc,...meta,title:typeof value.title==='string'&&value.title.trim()?value.title.trim().slice(0,120):doc.title};
   }
   return null;
 }
  if(typeof value!=='string'||value.length>500000)return null;
  const t=value.trim();
  const fences=String.fromCharCode(96,96,96);
  const bodies=t.startsWith(fences)&&t.endsWith(fences)&&t.includes('\n')
   ?[t.slice(t.indexOf('\n')+1,-3).trim()]
   :[...[...t.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map(match=>match[1].trim()),t];
  for(const body of bodies){
   if(!body)continue;
   const decoded=decodeEscapedDocument(body);
   if(decoded){const doc=extract(decoded,depth+1);if(doc)return doc}
   const parsed=parseJsonBody(body);if(parsed!==null)return extract(parsed,depth+1);
   const end=body.toLowerCase().lastIndexOf('</html>');
   if(end<0)continue;
   const starts=[...body.slice(0,end).matchAll(/<!doctype\s+html[^>]*>\s*<html[\s>]|<!doctype\s+html[^>]*>|<html[\s>]/gi)];
   if(!starts.length)continue;
   const start=starts.at(-1).index;
   const html=body.slice(start,end+7);
   if(html.length>250000||!/<body[\s>]/i.test(html))continue;
   const title=html.match(/<title[^>]*>([^<]{1,120})<\/title>/i)?.[1]?.trim()||'Generated experience';
   return {title,html};
  }
  return null;
 }
export function parseGeneratedExperience(content){
 const output=extract(content);
 if(!output)throw new Error('Model did not return valid JSON or a complete HTML document');
 return output;
}
