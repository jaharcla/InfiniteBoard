import {build,transform} from 'esbuild';
import {parse,serialize} from 'parse5';
import {posix as path} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const ALLOWED=['react','react-dom','lucide-react','d3','mathjs','three'];
const ext=['.js','.jsx','.ts','.tsx','.mjs','.css','.json'];
const validName=n=>typeof n==='string'&&n.length<=180&&/^[a-zA-Z0-9_./-]+$/.test(n)&&!n.startsWith('/')&&!n.split('/').some(x=>!x||x==='.'||x==='..')&&path.normalize(n)===n;
const fail=message=>{throw new Error(message)};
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
 return {entry,files:clean};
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
 const {entry,files}=normalizeProject(input);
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
 const hash=createHash('sha256').update(JSON.stringify({entry,files})).digest('hex');
 return {html,manifest:{entry,files,hash,bundles,allowedPackages:ALLOWED}};
}
export const supportedPackages=ALLOWED;
