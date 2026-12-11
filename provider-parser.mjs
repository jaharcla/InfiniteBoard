function extract(value,depth=0){
 if(depth>6||value==null)return null;
 if(Array.isArray(value)){
   const text=value.map(v=>typeof v==='string'?v:typeof v?.text==='string'?v.text:'').join('');
   return text?extract(text,depth+1):null;
 }
 if(typeof value==='object'){
  if(value.kind==='infiniteboard/response@1'&&typeof value.response==='string'&&value.response.trim())return {kind:value.kind,response:value.response.trim().slice(0,12000)};
  const strategy=value.revisionStrategy||value.revision?.strategy;
  const meta=['extend','modify','refactor','rewrite','branch'].includes(strategy)?{revisionStrategy:strategy}:{};
  if(value.revision?.kind==='infiniteboard/project-patch@1')return {title:typeof value.title==='string'&&value.title.trim()?value.title.trim().slice(0,120):'Generated experience',revision:value.revision,...meta};
   if(value.files&&typeof value.files==='object'&&!Array.isArray(value.files)){
     return {title:typeof value.title==='string'&&value.title.trim()?value.title.trim().slice(0,120):'Generated experience',project:{entry:value.entry||'index.html',files:value.files,...(value.backend?{backend:value.backend}:{})},...meta};
   }
   if(value.project&&typeof value.project==='object'&&!Array.isArray(value.project)&&value.project.files&&typeof value.project.files==='object'&&!Array.isArray(value.project.files)){
     return {title:typeof value.title==='string'&&value.title.trim()?value.title.trim().slice(0,120):'Generated experience',project:{entry:value.project.entry||'index.html',files:value.project.files,...(value.project.backend?{backend:value.project.backend}:value.backend?{backend:value.backend}:{})},...meta};
   }
   if(typeof value.html==='string'){
     const doc=extract(value.html,depth+1);
     if(doc)return {...doc,...meta,title:typeof value.title==='string'&&value.title.trim()?value.title.trim().slice(0,120):doc.title};
   }
   for(const k of ['candidate','experience','artifact','result','output','content','document','code','body','text','message','data']){
     if(value[k]!==undefined){const candidate=extract(value[k],depth+1);if(candidate)return {...candidate,...meta}}
   }
   return null;
 }
 if(typeof value!=='string'||value.length>500000)return null;
 const t=value.trim();
 const fences=String.fromCharCode(96,96,96);
 let body=t;
 if(t.startsWith(fences)&&t.endsWith(fences)&&t.includes('\n'))body=t.slice(t.indexOf('\n')+1,-3).trim();
 try{const parsed=JSON.parse(body);if(parsed!==body){const doc=extract(parsed,depth+1);if(doc)return doc}}catch{}
 const start=body.search(/<!doctype\s+html|<html[\s>]/i);
 const end=body.toLowerCase().lastIndexOf('</html>');
 if(start>=0&&end>start){
   const html=body.slice(start,end+7);
   if(html.length>250000||!/<body[\s>]/i.test(html))return null;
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
