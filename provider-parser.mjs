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
function decodeEscapedText(text){
 if(typeof text!=='string'||text.length>300000||!/\\["\\/bfnrt]|\\u[0-9a-fA-F]{4}/.test(text))return null;
 const escaped=text.replace(/[\u0000-\u001f]/g,char=>'\\u'+char.codePointAt(0).toString(16).padStart(4,'0')).replace(/\\u(?![0-9a-fA-F]{4})/gi,'\\\\u').replace(/\\(?!["\\/bfnrtu])/g,'\\\\');
 try{const decoded=JSON.parse('"'+escaped+'"');return typeof decoded==='string'&&decoded!==text?decoded:null}catch{return null}
}
function decodeEscapedDocument(text){
 const decoded=decodeEscapedText(text);
 return decoded&&/<html[\s>]/i.test(decoded)?decoded:null;
}
function normalizeEscapedHtmlFragment(text){
 if(typeof text!=='string'||!(/<[a-z][^>]*\\["']/i.test(text)||/\\n\s*</i.test(text)))return text;
 return decodeEscapedText(text)||text;
}
function normalizeScriptEscapes(html){
 return html.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script\s*>)/gi,(_,open,source,close)=>{
   let output='',state='code',escaped=false,regexAllowed=true,templateStack=[];
    for(let index=0;index<source.length;index++){
    const char=source[index],next=source[index+1];
    if(state==='single'||state==='double'||state==='template'){
     if(state==='template'&&char==='$'&&next==='{'){output+='${';index++;templateStack[templateStack.length-1]=1;state='code';regexAllowed=true;continue}
     output+=char;
    if(escaped){escaped=false;continue}
    if(char==='\\'){escaped=true;continue}
     if(state==='single'&&char==="'"||state==='double'&&char==='"'){state='code';regexAllowed=false}
     else if(state==='template'&&char==='`'&&templateStack.at(-1)===0){state='code';templateStack.pop();regexAllowed=false}
    continue;
   }
   if(state==='line-comment'){output+=char;if(char==='\n')state='code';continue}
   if(state==='block-comment'){output+=char;if(char==='*'&&next==='/'){output+='/';index++;state='code'}continue}
    if(char==='\\'&&next==='"'){
     let end=index+2;while(/[A-Za-z0-9_$]/.test(source[end]||''))end++;
     const identifier=source.slice(index+2,end),following=source.slice(end+2).trimStart()[0]||'';
     if(/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(identifier)&&source[end]==='\\'&&source[end+1]==='"'&&/[,)]/.test(following)){output+='"'+identifier+'"';index=end+1;regexAllowed=false;continue}
    }
    if(char==="'"){state='single';regexAllowed=false;output+=char;continue}
    if(char==='"'){state='double';regexAllowed=false;output+=char;continue}
    if(char==='`'){state='template';templateStack.push(0);regexAllowed=false;output+=char;continue}
    if(char==='/'&&next==='/'){state='line-comment';output+='//';index++;continue}
    if(char==='/'&&next==='*'){state='block-comment';output+='/*';index++;continue}
    if(char==='\\'&&next==='"'&&source[index+2]==="'"&&source[index+3]==='\\'&&source[index+4]==='"'&&source[index+5]===':'&&/[,{]/.test(source.slice(0,index).trimEnd().slice(-1))){output+='"\'"';index+=4;regexAllowed=false;continue}
    if(char==='/'&&regexAllowed){output+=char;let inClass=false,regexEscaped=false;for(index++;index<source.length;index++){const item=source[index];output+=item;if(regexEscaped){regexEscaped=false;continue}if(item==='\\'){regexEscaped=true;continue}if(item==='[')inClass=true;else if(item===']')inClass=false;else if(item==='/'&&!inClass)break}regexAllowed=false;continue}
    if(char==='\\'&&next==='\\'&&source[index+2]==='\\'&&source[index+3]==='"'){output+='"';index+=3;regexAllowed=false;continue}
    if(char==='\\'&&next==='\\'&&source[index+2]==='"'){output+='"';index+=2;regexAllowed=false;continue}
    if(char==='\\'&&next==='\\'&&source[index+2]==='n'){output+=state==='template'?'\\n':'\n';index+=2;regexAllowed=true;continue}
    if(char==='\\'&&next==='\\'&&source[index+2]==='u'&&/^[0-9a-fA-F]{4}$/.test(source.slice(index+3,index+7))){const code=String.fromCharCode(parseInt(source.slice(index+3,index+7),16));output+=state==='template'?'\\u'+source.slice(index+3,index+7):code;index+=6;regexAllowed=false;continue}
    if(char==='\\'&&next==='n'){output+=state==='template'?'\\n':'\n';index++;regexAllowed=true;continue}
    if(char==='\\'&&next==='u'&&/^[0-9a-fA-F]{4}$/.test(source.slice(index+2,index+6))){const code=String.fromCharCode(parseInt(source.slice(index+2,index+6),16));output+=state==='template'?'\\u'+source.slice(index+2,index+6):code;index+=5;regexAllowed=false;continue}
    if(state==='template'&&char==='$'&&next==='{'){output+='${';index++;templateStack[templateStack.length-1]=1;state='code';regexAllowed=true;continue}
    output+=char;
    if(templateStack.length&&templateStack.at(-1)>0){if(char==='{')templateStack[templateStack.length-1]++;else if(char==='}'&&--templateStack[templateStack.length-1]===0)state='template'}
    if(!/\s/.test(char))regexAllowed=/[({[=,:;!?&|+*%~<>-]/.test(char);
  }
  return open+output+close;
 });
}
function normalizeProjectFiles(files){
 return Object.fromEntries(Object.entries(files).map(([path,content])=>{
  if(typeof content!=='string'||!/[.]html?$/i.test(path))return [path,content];
  return [path,normalizeScriptEscapes(decodeEscapedDocument(content)||normalizeEscapedHtmlFragment(content))];
 }));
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
  if(revision){const normalized={...revision,operations:revision.operations.map(operation=>{
   if(!operation||typeof operation.path!=='string'||!/[.]html?$/i.test(operation.path))return operation;
   if(operation.op==='replace'&&typeof operation.replace==='string')return {...operation,replace:normalizeScriptEscapes(normalizeEscapedHtmlFragment(operation.replace))};
   if(operation.op==='create'&&typeof operation.content==='string')return {...operation,content:normalizeScriptEscapes(normalizeEscapedHtmlFragment(operation.content))};
   return operation;
  })};return {title:typeof value.title==='string'&&value.title.trim()?value.title.trim().slice(0,120):'Generated experience',revision:normalized,...meta}}
   if(value.files&&typeof value.files==='object'&&!Array.isArray(value.files)){
      return {title:typeof value.title==='string'&&value.title.trim()?value.title.trim().slice(0,120):'Generated experience',project:{entry:value.entry||'index.html',files:normalizeProjectFiles(value.files),...(value.backend?{backend:value.backend}:{})},...meta};
   }
   if(value.project&&typeof value.project==='object'&&!Array.isArray(value.project)&&value.project.files&&typeof value.project.files==='object'&&!Array.isArray(value.project.files)){
      return {title:typeof value.title==='string'&&value.title.trim()?value.title.trim().slice(0,120):'Generated experience',project:{entry:value.project.entry||'index.html',files:normalizeProjectFiles(value.project.files),...(value.project.backend?{backend:value.project.backend}:value.backend?{backend:value.backend}:{})},...meta};
   }
    if(typeof value.html==='string'){
      const source=decodeEscapedDocument(value.html)||value.html,html=normalizeScriptEscapes(source),doc=extract(html,depth+1);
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
    const html=normalizeScriptEscapes(body.slice(start,end+7));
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
