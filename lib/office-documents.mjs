import {inflateRawSync} from 'node:zlib';

const MAX_INPUT=4*1024*1024,MAX_ENTRIES=6000,MAX_EXPANDED=24*1024*1024,MAX_XML=4*1024*1024;
const invalid=()=>Object.assign(new Error('Unsupported or malformed Office document.'),{status:400});
function unzipSelected(input,selected){
 const bytes=Buffer.from(input);if(bytes.length<22||bytes.length>MAX_INPUT)throw invalid();
 let end=-1;for(let offset=bytes.length-22;offset>=Math.max(0,bytes.length-65557);offset--)if(bytes.readUInt32LE(offset)===0x06054b50){end=offset;break}
 if(end<0)throw invalid();
 const disk=bytes.readUInt16LE(end+4),directoryDisk=bytes.readUInt16LE(end+6),diskCount=bytes.readUInt16LE(end+8),count=bytes.readUInt16LE(end+10),directorySize=bytes.readUInt32LE(end+12),directoryOffset=bytes.readUInt32LE(end+16),commentLength=bytes.readUInt16LE(end+20);
 if(disk||directoryDisk||diskCount!==count||count===0xffff||count>MAX_ENTRIES||directoryOffset+directorySize>end||end+22+commentLength>bytes.length)throw invalid();
 const result=new Map();let offset=directoryOffset,expanded=0;
 for(let index=0;index<count;index++){
  if(offset+46>directoryOffset+directorySize||bytes.readUInt32LE(offset)!==0x02014b50)throw invalid();
  const flags=bytes.readUInt16LE(offset+8),method=bytes.readUInt16LE(offset+10),compressed=bytes.readUInt32LE(offset+20),size=bytes.readUInt32LE(offset+24),nameLength=bytes.readUInt16LE(offset+28),extraLength=bytes.readUInt16LE(offset+30),comment=bytes.readUInt16LE(offset+32),localOffset=bytes.readUInt32LE(offset+42),recordEnd=offset+46+nameLength+extraLength+comment;
  if(recordEnd>directoryOffset+directorySize||compressed===0xffffffff||size===0xffffffff)throw invalid();
  const name=bytes.toString('utf8',offset+46,offset+46+nameLength);expanded+=size;if(expanded>MAX_EXPANDED)throw invalid();
  if(typeof selected==='function'?selected(name):selected.has(name)){
   if(flags&1||!(method===0||method===8)||size>MAX_XML||localOffset+30>directoryOffset||bytes.readUInt32LE(localOffset)!==0x04034b50)throw invalid();
   const localName=bytes.readUInt16LE(localOffset+26),localExtra=bytes.readUInt16LE(localOffset+28),start=localOffset+30+localName+localExtra,finish=start+compressed;
   if(finish>directoryOffset||start>finish)throw invalid();
   let value;try{const raw=bytes.subarray(start,finish);value=method===0?Buffer.from(raw):inflateRawSync(raw,{maxOutputLength:Math.max(1,Math.min(MAX_XML,size||1))})}catch{throw invalid()}
   if(value.length!==size)throw invalid();result.set(name,value.toString('utf8'));
  }
  offset=recordEnd;
 }
 if(offset!==directoryOffset+directorySize)throw invalid();
 return result;
}
function decodeXml(value){
 return value.replace(/&#(?:x([0-9a-f]+)|(\d+));|&(amp|lt|gt|quot|apos);/gi,(_,hex,decimal,name)=>{
  if(hex||decimal){try{return String.fromCodePoint(parseInt(hex||decimal,hex?16:10))}catch{return ''}}
  return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[name.toLowerCase()];
 });
}
function xmlText(xml,prefix){return [...String(xml||'').matchAll(new RegExp('<'+prefix+':t\\b[^>]*>([\\s\\S]*?)<\\/'+prefix+':t\\s*>','g'))].map(match=>decodeXml(match[1])).join('')}
function xmlAttr(tag,name){for(const match of String(tag||'').matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))if(match[1]===name)return match[2]??match[3]??'';return ''}
function buildText(pages){
 const text=pages.map(item=>[(item.section?'[Section: '+item.section+']':null),(item.page?'[Page '+item.page+']':null),item.text].filter(Boolean).join('\n')).join('\n\n').trim();
 if(!text||Buffer.byteLength(text,'utf8')>MAX_XML)throw invalid();
 return text;
}
function parseDocx(bytes){
 const files=unzipSelected(bytes,new Set(['word/document.xml'])),xml=files.get('word/document.xml');if(!xml)throw invalid();
 const paragraphs=[];for(const match of xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p\s*>/g)){
  const body=match[1],style=body.match(/<w:pStyle\b[^>]*w:val=["']([^"']+)["']/i)?.[1]||'',text=xmlText(body,'w').replace(/\s+/g,' ').trim();
  const heading=style.match(/heading\s*([1-6])/i);if(text||heading)paragraphs.push({text,level:heading?Number(heading[1]):0,pageBreak:/<w:lastRenderedPageBreak\b|<w:br\b[^>]*w:type=["']page["']/i.test(body)});
 }
 const hasPageBreak=paragraphs.some(item=>item.pageBreak),stack=[],pages=[];let current=[],page=1;
 const flush=()=>{const text=current.join('\n').trim();if(text)pages.push({page:hasPageBreak?page:null,section:stack.join(' > ')||undefined,text});current=[]};
 for(const item of paragraphs){
  if(item.level){flush();stack.length=item.level-1;stack[item.level-1]=item.text||'Section';continue}
  if(item.text)current.push(item.text);
  if(item.pageBreak){flush();page++}
 }
 flush();if(!pages.length)throw invalid();
 return {mediaType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',pages,text:buildText(pages)};
}
function parsePptx(bytes){
 const files=unzipSelected(bytes,name=>name==='ppt/presentation.xml'||name==='ppt/_rels/presentation.xml.rels'||/^ppt\/(?:slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/i.test(name)),presentation=files.get('ppt/presentation.xml');
 if(!presentation)throw invalid();
 const relationships=new Map();for(const match of (files.get('ppt/_rels/presentation.xml.rels')||'').matchAll(/<Relationship\b([^>]*)\/?\s*>/gi)){const id=xmlAttr(match[1],'Id'),target=xmlAttr(match[1],'Target');if(id&&target){const relative=target.replace(/^(?:\.\.\/)+/,'').replace(/^\//,'');relationships.set(id,relative.startsWith('ppt/')?relative:'ppt/'+relative)}}
 const ordered=[...presentation.matchAll(/<p:sldId\b([^>]*)\/?\s*>/gi)].map(match=>relationships.get(xmlAttr(match[1],'r:id'))).filter(path=>path&&files.has(path));
 const slides=ordered.length?ordered:[...files.keys()].filter(path=>/^ppt\/slides\/slide\d+\.xml$/i.test(path)).sort((a,b)=>Number(a.match(/slide(\d+)/i)?.[1]||0)-Number(b.match(/slide(\d+)/i)?.[1]||0));
 const pages=[];
 for(let index=0;index<slides.length;index++){
  const path=slides[index],xml=files.get(path)||'',blocks=[...xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p\s*>/gi)].map(match=>xmlText(match[1],'a').replace(/\s+/g,' ').trim()).filter(Boolean),text=blocks.join('\n').trim();
  if(text){const slide=index+1;pages.push({page:slide,section:'Slide '+slide+(blocks[0]?' · '+blocks[0].slice(0,160):''),text})}
 }
 for(const [path,xml] of files){const match=path.match(/^ppt\/notesSlides\/notesSlide(\d+)\.xml$/i);if(!match)continue;const blocks=[...xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p\s*>/gi)].map(item=>xmlText(item[1],'a').replace(/\s+/g,' ').trim()).filter(Boolean),text=blocks.join('\n').trim();if(text)pages.push({page:Number(match[1]),section:'Slide '+match[1]+' speaker notes',text})}
 if(!pages.length)throw invalid();
 return {mediaType:'application/vnd.openxmlformats-officedocument.presentationml.presentation',pages,text:buildText(pages)};
}
export function parseOfficeDocument(bytes,name){
 const extension=String(name||'').toLowerCase().split('.').pop();
 if(extension==='docx')return parseDocx(bytes);
 if(extension==='pptx')return parsePptx(bytes);
 throw invalid();
}
