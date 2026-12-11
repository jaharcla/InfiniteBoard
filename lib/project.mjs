import {build,transform} from 'esbuild';
import {parse,serialize} from 'parse5';
import {posix as path} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {normalizeBackend} from './backend.mjs';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const ALLOWED=['react','react-dom','lucide-react','d3','mathjs','three'];
const ext=['.js','.jsx','.ts','.tsx','.mjs','.css','.json'];
const validName=n=>typeof n==='string'&&n.length<=180&&/^[a-zA-Z0-9_./-]+$/.test(n)&&!n.startsWith('/')&&!n.split('/').some(x=>!x||x==='.'||x==='..')&&path.normalize(n)===n;
const fail=message=>{throw Object.assign(new Error(message),{status:400,code:'INVALID_PROJECT'})};
export function normalizeProject(input){
 if(!input||typeof input!=='object'||Array.isArray(input))fail('Project object required');
 const entry=input.entry||'index.html';
 if(!validName(entry)||!entry.endsWith('.html'))fail('Invalid HTML entrypoint');
 const files=input.files;
 if(!files||typeof files!=='object'||Array.isArray(files))fail('Project needs a source file map');
 const names=Object.keys(files);
 if(names.length<1||names.length>48)fail('Use 1–48 files');
 let size=0;const clean=Object.create(null);
 for(const name of names){
   if(!validName(name)||!['.html',...ext,'.md','.txt','.svg'].includes(path.extname(name)))fail('Unsupported source path: '+name);
   const value=files[name];if(typeof value!=='string')fail('Source must be text');
   size+=Buffer.byteLength(value);if(size>220000)fail('Project source exceeds 220 KB');
   clean[name]=value;
 }
 if(typeof clean[entry]!=='string')fail('Entrypoint does not exist');
 const backend=normalizeBackend(input.backend);
 return {entry,files:clean,...(backend?{backend}:{})};
}
export const PROJECT_PATCH_KIND='infiniteboard/project-patch@1';
const hashText=value=>createHash('sha256').update(value).digest('hex');
export function projectSourceHash(input){return hashText(JSON.stringify(normalizeProject(input)))}
export function projectFileHashes(input){return Object.fromEntries(Object.entries(normalizeProject(input).files).map(([name,value])=>[name,hashText(value)]))}
function mergeBackend(previous,next){
 if(!previous)return next;
 if(!next)return previous;
 const combined={tables:[],services:[]};
 const tables=new Map((previous.tables||[]).map(item=>[item.name.toLowerCase(),structuredClone(item)]));
 for(const item of next.tables||[]){
  const key=item.name.toLowerCase(),old=tables.get(key);
  if(!old){tables.set(key,structuredClone(item));continue}
  const columns=new Map(old.columns.map(column=>[column.name.toLowerCase(),column]));
  for(const column of item.columns){const existing=columns.get(column.name.toLowerCase());if(!existing){old.columns.push(column);continue}if(JSON.stringify(existing)!==JSON.stringify(column))fail('Backend revision cannot change existing column '+item.name+'.'+column.name)}
  for(const [field,values] of [['foreignKeys',item.foreignKeys||[]],['indexes',item.indexes||[]]]){old[field]??=[];for(const value of values)if(!old[field].some(existing=>JSON.stringify(existing)===JSON.stringify(value)))old[field].push(value)}
 }
 combined.tables=[...tables.values()];
 const services=new Map((previous.services||[]).map(item=>[item.name.toLowerCase(),structuredClone(item)]));
 const inputNarrows=(oldField,field)=>{
  if(oldField.type==='string'){
   if(oldField.enum){
    const accepted=oldField.enum.filter(value=>oldField.maxLength===undefined||value.length<=oldField.maxLength);
    return accepted.some(value=>(field.enum&&!field.enum.includes(value))||(field.maxLength!==undefined&&value.length>field.maxLength));
   }
   if(field.enum)return true;
   return field.maxLength!==undefined&&(oldField.maxLength===undefined||field.maxLength<oldField.maxLength);
  }
  if(['integer','number'].includes(oldField.type))return field.min!==undefined&&(oldField.min===undefined||field.min>oldField.min)||field.max!==undefined&&(oldField.max===undefined||field.max<oldField.max);
  return false;
 };
 const compatibleInput=(service,oldFn,nextFn)=>{
  for(const [name,oldField] of Object.entries(oldFn.input||{})){
   const field=nextFn.input?.[name];if(!field)fail('Backend revision cannot remove service input '+service+'.'+oldFn.name+'.'+name);
   if(field.type!==oldField.type||oldField.required===false&&field.required!==false)fail('Backend revision cannot narrow service input '+service+'.'+oldFn.name+'.'+name);
   if(inputNarrows(oldField,field))fail('Backend revision cannot narrow service input '+service+'.'+oldFn.name+'.'+name);
  }
  for(const [name,field] of Object.entries(nextFn.input||{}))if(!Object.hasOwn(oldFn.input||{},name)&&field.required!==false)fail('New service input must be optional for compatibility: '+service+'.'+nextFn.name+'.'+name);
 };
 for(const item of next.services||[]){const key=item.name.toLowerCase(),old=services.get(key);if(!old){services.set(key,structuredClone(item));continue}const functions=new Map(old.functions.map(fn=>[fn.name.toLowerCase(),fn]));for(const fn of item.functions){const prior=functions.get(fn.name.toLowerCase());if(prior)compatibleInput(item.name,prior,fn);functions.set(fn.name.toLowerCase(),fn)}old.functions=[...functions.values()];old.description=item.description||old.description}
 combined.services=[...services.values()];
 return normalizeBackend(combined);
}
const sourceTokens=value=>String(value||'').match(/[\p{L}\p{N}_$-]{3,}/gu)||[];
function sourceRetention(before,after){
 const previous=sourceTokens(before),next=new Map();for(const token of sourceTokens(after))next.set(token,(next.get(token)||0)+1);
 let weight=0,retained=0;for(const token of previous){weight+=token.length;const count=next.get(token)||0;if(count){retained+=token.length;next.set(token,count-1)}}
 return {weight,ratio:weight?retained/weight:1};
}
function assertIncrementalRetention(project,files){
 const sourceExtensions=/\.(?:html|js|jsx|ts|tsx|mjs|css)$/i;let total=0,retained=0;
 for(const [name,before] of Object.entries(project.files)){
  if(!sourceExtensions.test(name))continue;
  const old=sourceRetention(before,files[name]??'');
  total+=old.weight;retained+=old.weight*old.ratio;
  if(files[name]!==undefined&&files[name]!==before&&old.ratio<0.2)fail('Incremental patch rewrites too much existing source; choose Rework this app for a broad redesign.');
 }
 if(total&&retained/total<0.45)fail('Incremental patch rewrites too much existing source; choose Rework this app for a broad redesign.');
}
export function applyProjectPatch(base,patch){
 const project=normalizeProject(base);
 if(!patch||patch.kind!==PROJECT_PATCH_KIND||!Array.isArray(patch.operations)||patch.operations.length<1||patch.operations.length>48)fail('Invalid project patch');
 if(typeof patch.baseHash!=='string'||patch.baseHash!==projectSourceHash(project))throw Object.assign(new Error('Project patch base is stale; regenerate against the latest revision.'),{status:409,code:'STALE_PATCH'});
 const files=Object.assign(Object.create(null),project.files),baseFiles=patch.baseFiles;
 for(const operation of patch.operations){
  if(!operation||typeof operation!=='object'||Array.isArray(operation)||typeof operation.path!=='string'||!validName(operation.path))fail('Invalid patch operation path');
  const name=operation.path,exists=Object.hasOwn(files,name),kind=operation.op;
  if(kind==='create'){
   if(exists||typeof operation.content!=='string')fail('Patch create requires a new path and text content');
   files[name]=operation.content;continue;
  }
  if(!exists)fail('Patch target does not exist: '+name);
  if(!baseFiles||!Object.hasOwn(baseFiles,name)||typeof baseFiles[name]!=='string'||baseFiles[name]!==hashText(project.files[name]))throw Object.assign(new Error('Project patch file base is stale: '+name),{status:409,code:'STALE_PATCH'});
  if(kind==='delete'){
   if(name===project.entry)fail('Patch cannot delete the project entrypoint');
   delete files[name];continue;
  }
  if(kind==='replace_file'){
   if(typeof operation.content!=='string')fail('Patch replacement needs text content');
   files[name]=operation.content;continue;
  }
  if(kind==='replace'){
   if(typeof operation.find!=='string'||!operation.find||operation.find.length>20000||typeof operation.replace!=='string')fail('Patch replacement needs an exact non-empty anchor and replacement text');
   const text=files[name],first=text.indexOf(operation.find);if(first<0||text.indexOf(operation.find,first+operation.find.length)>=0)fail('Patch anchor must match exactly once in '+name);
   files[name]=text.slice(0,first)+operation.replace+text.slice(first+operation.find.length);continue;
  }
  fail('Unsupported project patch operation');
 }
 if(patch.entry!==undefined&&patch.entry!==project.entry)fail('Incremental patches cannot change the project entrypoint');
 const entry=project.entry;
 if(!validName(entry)||!entry.endsWith('.html')||!Object.hasOwn(files,entry))fail('Patch must retain a valid HTML entrypoint');
 assertIncrementalRetention(project,files);
 const backend=mergeBackend(project.backend,patch.backend?normalizeBackend(patch.backend):null);
 return normalizeProject({entry,files,...(backend?{backend}:{})});
}
const resolveRelative=(from,ref,files)=>{
 if(typeof ref!=='string'||!ref||ref.startsWith('/')||ref.includes(':')||ref.includes('?')||ref.includes('#'))fail('Only relative project asset paths are supported');
 const n=path.normalize(path.join(path.dirname(from),ref));
 if(!validName(n))fail('Import escapes project');
 for(const candidate of [n,...ext.map(e=>n+e),...ext.map(e=>n+'/index'+e)])if(Object.hasOwn(files,candidate))return candidate;
 fail('Missing project file: '+n);
};
const loader=name=>({'.tsx':'tsx','.ts':'ts','.jsx':'jsx','.js':'js','.mjs':'js','.css':'css','.json':'json','.svg':'dataurl'})[path.extname(name)]||'text';
export async function compileProject(input){
 const source=normalizeProject(input),{entry,files}=source;
 const allowed=(s)=>ALLOWED.some(p=>s===p||s.startsWith(p+'/'));
 const plugin={name:'infiniteboard-virtual-source',setup(b){
  b.onResolve({filter:/.*/},async args=>{
    if(args.pluginData?.resolved)return;
    if(args.kind==='entry-point')return {path:args.path,namespace:'board'};
    if(args.namespace!=='board')return;
    if(args.path.startsWith('.')){
      try{return {path:resolveRelative(args.importer,args.path,files),namespace:'board'}}catch(e){return {errors:[{text:e.message}]}}
    }
    if(allowed(args.path))return b.resolve(args.path,{resolveDir:ROOT,kind:args.kind,pluginData:{resolved:true}});
    return {errors:[{text:'Unapproved package or URL: '+args.path}]};
  });
  b.onLoad({filter:/.*/,namespace:'board'},args=>{
    if(!Object.hasOwn(files,args.path))return {errors:[{text:'Missing virtual file'}]};
    return {contents:files[args.path],loader:loader(args.path),resolveDir:ROOT};
  });
 }};
 const tree=parse(files[entry]);
 const nodes=[];function visit(node){if(node.tagName)nodes.push(node);for(const child of node.childNodes||[])visit(child)}
 visit(tree);
 const bundles=[];
 const cssEscape=s=>s.replace(/<\/style/gi,'<\\/style');
 const jsEscape=s=>s.replace(/<\/script/gi,'<\\/script');
 function textNode(text,parentNode){return {nodeName:'#text',value:text,parentNode}}
 function replaceContent(node,tag,text){node.nodeName=node.tagName=tag;node.attrs=[];node.childNodes=[textNode(text,node)]}
 function insertStyleBefore(node,css){const parent=node.parentNode;if(!parent)return;const style={nodeName:'style',tagName:'style',attrs:[],namespaceURI:'http://www.w3.org/1999/xhtml',childNodes:[],parentNode:parent};style.childNodes=[textNode(cssEscape(css),style)];parent.childNodes.splice(parent.childNodes.indexOf(node),0,style)}
 for(const node of nodes){
   const attrs=Object.fromEntries((node.attrs||[]).map(a=>[a.name,a.value]));
   if(node.tagName==='script'&&attrs.src){
     const file=resolveRelative(entry,attrs.src,files);
     const result=await build({entryPoints:[file],bundle:true,write:false,outdir:'out',format:'iife',platform:'browser',target:'es2022',minify:true,jsx:'automatic',plugins:[plugin],logLevel:'silent'});
     const js=result.outputFiles.find(x=>x.path.endsWith('.js'))?.text;
     if(!js)fail('No compiled JavaScript');
     const css=result.outputFiles.find(x=>x.path.endsWith('.css'))?.text;
     if(css)insertStyleBefore(node,css);
     replaceContent(node,'script',jsEscape(js));bundles.push({entry:file,bytes:Buffer.byteLength(js)});
   }else if(node.tagName==='link'&&attrs.rel?.toLowerCase()==='stylesheet'&&attrs.href){
     const file=resolveRelative(entry,attrs.href,files);
     const result=await build({entryPoints:[file],bundle:true,write:false,outdir:'out',plugins:[plugin],minify:true,logLevel:'silent'});
     const css=result.outputFiles.find(x=>x.path.endsWith('.css'))?.text;
     if(css===undefined)fail('No compiled stylesheet');
     replaceContent(node,'style',cssEscape(css));bundles.push({entry:file,bytes:Buffer.byteLength(css)});
   }else if(node.tagName==='script'&&attrs.type==='module'){
     const inline=node.childNodes?.map(x=>x.value||'').join('')||'';
     // Inline modules are allowed only without imports. Use a source file for bundled dependencies.
     if(/\b(?:import|export)\s/.test(inline))fail('Put module imports in a project source file');
     const output=await transform(inline,{loader:'js',target:'es2022',format:'iife',minify:true});
     replaceContent(node,'script',jsEscape(output.code));
   }
 }
 const html=serialize(tree);
 if(Buffer.byteLength(html)>3500000)fail('Compiled experience exceeds 3.5 MB');
 const hash=createHash('sha256').update(JSON.stringify(source)).digest('hex');
 return {html,manifest:{entry,files,hash,bundles,allowedPackages:ALLOWED,...(source.backend?{backend:source.backend}:{})},source};
}
export const supportedPackages=ALLOWED;
