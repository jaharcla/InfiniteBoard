import Graph from 'graphology';
import {CONTEXT_PATH} from './public/context-path.js';
import {createHash} from 'node:crypto';
const id=(type,value)=>createHash('sha256').update(type+'\0'+value.toLowerCase()).digest('hex').slice(0,24);
const STOP=new Set('a an the i me my to of for and or in on is it be with this that need want help make build create please can you'.split(' '));
const stateShape=value=>Object.fromEntries(Object.entries(value&&typeof value==='object'&&!Array.isArray(value)?value:{}).slice(0,80).map(([key,item])=>[key,{type:Array.isArray(item)?'array':item===null?'null':typeof item,...(Array.isArray(item)?{items:item.length}:{})}]));
export function spans(prompt){
  return [...prompt.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu)].filter(m=>!STOP.has(m[0].toLowerCase())).slice(0,12).map(m=>({text:m[0],start:m.index,end:m.index+m[0].length}));
}
export function contextForModel(packet,{includePrevious=false,workspaceTools=false}={}){
  if(!packet||typeof packet!=='object')return {};
  if(workspaceTools){
    const workspace=packet.workspace;
    return {originalPrompt:packet.originalPrompt,sourceFiles:(packet.sourceFiles||[]).map(({name,type,sourceBytes,text,pages})=>({name,type,sourceBytes,text,pages})),...(workspace?{workspace:Object.fromEntries(['id','name','description','instructions','applications','dataSchemas','relationalSchemas','services'].filter(key=>workspace[key]!==undefined).map(key=>[key,workspace[key]]))}:{}),...(packet.operation?{operation:packet.operation}:{})};
  }
  return {
    originalPrompt:packet.originalPrompt,
    intentTerms:(packet.spans||[]).map(item=>item.text).slice(0,12),
    evidence:(packet.evidence||[]).slice(0,12),
    failures:(packet.failures||[]).slice(0,12),
    capabilities:(packet.capabilities||[]).slice(0,12),
    workspace:packet.workspace||null,
    ...(packet.operation?{operation:packet.operation}:{}),
    modelRoute:packet.modelRoute||null,
    ...(includePrevious&&packet.previous?{previous:packet.previous}:{})
  };
}
export async function contextPacket(prompt,capabilities=[],{signal,maxQueries=6,maxNodes=64,timeoutMs=6500,initialFailures=[],onProgress=()=>{},previous=null,modelRoute=null,sourceFiles=[],workspace=null}={}){
  const g=new Graph({type:'directed',multi:false});
  const evidenceReserve=Math.min(Math.max(0,maxQueries),Math.max(0,maxNodes-1));const add=(type,value,extra={})=>{const key=id(type,value);const limit=type==='evidence'?maxNodes:maxNodes-evidenceReserve;if(!g.hasNode(key)&&g.order<limit)g.addNode(key,{type,value,...extra});return g.hasNode(key)?key:null};
  const edge=(a,b,kind,origin)=>{if(a&&b&&a!==b&&!g.hasEdge(a,b))g.addDirectedEdge(a,b,{kind,origin,timestamp:new Date().toISOString(),scope:'session',inferred:origin==='association',confidence:kind==='mentions'?1:0.5})};
  const pathNodes=new Map();
  const addPath=(item,parent=null,parentId=null)=>{
    const type=item.id==='intention'?'intent':item.children?.length?'stage':'context';
    const node=add(type,item.id==='intention'?prompt:item.label,{pathId:item.id,label:item.label});
    pathNodes.set(item.id,node);
    if(parent)edge(parent,node,parentId==='hierarchical-retrieval'?'contains':'flows_to','context-tree');
    for(const child of item.children||[])addPath(child,node,item.id);
  };
  for(const item of CONTEXT_PATH)addPath(item);
  const root=pathNodes.get('intention');
  const seeds=spans(prompt),sourceCandidates=[],sourceEvidence=[],sourceFileNodes=[];
  for(const [fileIndex,file] of sourceFiles.entries()){
    const fileNode=add('source_file',file.name+' ('+(fileIndex+1)+')',{name:file.name,mediaType:file.type||'text/plain',untrusted:true});
    sourceFileNodes[fileIndex]=fileNode;
    if(fileNode)edge(pathNodes.get('user-provided-source-files'),fileNode,'contains','user-file');
    const blocks=Array.isArray(file.pages)&&file.pages.length?file.pages.map(item=>({page:item.page??null,section:item.section||null,text:item.text||''})):[{page:null,section:null,text:file.text||''}];
    for(const block of blocks)for(let offset=0,chunk=0;offset<block.text.length;offset+=3850,chunk++){
      const text=block.text.slice(offset,offset+4200).trim();if(!text)continue;
      const lower=text.toLowerCase(),score=seeds.reduce((total,seed)=>total+Number(lower.includes(seed.text.toLowerCase())),0);
      sourceCandidates.push({fileIndex,file,page:block.page,section:block.section,chunk,text,score});
    }
  }
  sourceCandidates.sort((a,b)=>b.score-a.score||a.fileIndex-b.fileIndex||(a.page||0)-(b.page||0)||a.chunk-b.chunk);
  const excerptLimit=sourceFiles.length===1?Math.min(sourceCandidates.length,32):8;
  for(const item of sourceCandidates.slice(0,excerptLimit)){
    const fileNode=sourceFileNodes[item.fileIndex];if(!fileNode)continue;
    const source=item.file.name+(item.section?' · '+item.section:'')+(item.page?' · p. '+item.page:'')+' excerpt '+(item.chunk+1);
    const label=item.file.name+' ('+(item.fileIndex+1)+')'+(item.section?' · '+item.section:'')+(item.page?' · page '+item.page:'')+' excerpt '+(item.chunk+1);
    const excerptNode=add('source_file_excerpt',label,{text:item.text,source:item.file.name,page:item.page||undefined,section:item.section||undefined,untrusted:true});
    if(!excerptNode)continue;
    edge(fileNode,excerptNode,'contains','user-file');edge(excerptNode,pathNodes.get('relevant-knowledge-data'),'supports','context-tree');
    sourceEvidence.push({text:item.text,source,capability:'User-provided source files',untrusted:true});
  }
  for(const s of seeds){
    const node=add('span',s.text,{offset:[s.start,s.end]});
    edge(root,node,'mentions','user');
    edge(pathNodes.get('user-intent-preferences'),node,'uses','context-tree');
  }
  if(modelRoute){const model=add('model',modelRoute,{route:modelRoute});edge(pathNodes.get('available-tools-apis-models'),model,'offers','configuration')}
  onProgress({type:'tree',id:'intention',state:'complete',detail:'Request captured.'});
  onProgress({type:'tree',id:'associative-context-engine',state:'active',detail:'Associating the request with available context.'});
  onProgress({type:'tree',id:'hierarchical-retrieval',state:'active',detail:'Retrieving context and discovering relationships.'});onProgress({type:'tree',id:'user-provided-source-files',state:'active',detail:sourceFiles.length?'Selecting relevant excerpts from '+sourceFiles.length+' attached files.':'Checking for attached source files.'});onProgress({type:'tree',id:'user-provided-source-files',state:'complete',detail:sourceFiles.length?sourceEvidence.length+' relevant excerpts selected from '+sourceFiles.length+' attached files.':'No source files attached.'});
  onProgress({type:'tree',id:'user-intent-preferences',state:'complete',detail:seeds.length+' intent cues extracted from the prompt.'});
  for(const id of ['existing-experiences-state','relevant-knowledge-data','available-tools-apis-models','potentially-useful-associations']){
    onProgress({type:'tree',id,state:'active',detail:'Checking available context.'});
  }
  onProgress({type:'tree',id:'previous-actions-outcomes',state:previous?'active':'complete',detail:previous?'Reading the selected experience history and state.':'No previous experience selected.'});
  if(previous){
    const summary={title:previous.title,prompt:String(previous.prompt||'').slice(0,500),active:previous.active,history:(previous.history||[]).slice(0,5).map(item=>({prompt:item.prompt,created:item.created,hash:item.hash})),stateShape:stateShape(previous.state)};
    const node=add('observation',JSON.stringify(summary),{source:'experience:'+previous.id,untrusted:true});
    edge(pathNodes.get('previous-actions-outcomes'),node,'retrieved_from','store');
  }
  const score=c=>typeof c.relevanceScore==='function'?Number(c.relevanceScore({prompt,terms:seeds.map(s=>s.text)}))||0:seeds.reduce((n,s)=>n+Number((c.name+' '+c.description).toLowerCase().includes(s.text.toLowerCase())),0);
  const eligible=capabilities.filter(c=>c.authorized===true&&c.scope==='read'&&(c.shouldRetrieve?c.shouldRetrieve({prompt,terms:seeds.map(s=>s.text)}):score(c)>0));
  const ranked=eligible.sort((a,b)=>score(b)-score(a)).slice(0,maxQueries);
  onProgress({type:'tree',id:'available-tools-apis-models',state:'active',detail:ranked.length+' read-only context sources selected.'});
  const results=await Promise.all(ranked.map(async c=>{
    const cap=add('capability',c.name,{description:c.description});
    edge(pathNodes.get('available-tools-apis-models'),cap,'offers','registry');
    if(score(c)>0)edge(pathNodes.get('potentially-useful-associations'),cap,'associated_with','association');
    const category=c.name==='Saved experiences'?'existing-experiences-state':'relevant-knowledge-data';
    onProgress({type:'tree',id:category,state:'active',detail:'Searching '+c.name+'.'});
    let timer;const started=Date.now();let count=0,failed=false;
    onProgress({type:'capability',name:c.name,state:'active'});
    try {
      const controller=new AbortController(); const abort=()=>controller.abort();
      signal?.addEventListener('abort',abort,{once:true});
      if(signal?.aborted)abort();
      const sourceTimeoutMs=Number(c.timeoutMs)||timeoutMs;
      const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{abort();reject(new Error('timeout'))},sourceTimeoutMs)});
      const data=await Promise.race([Promise.resolve().then(()=>c.retrieve({terms:seeds.map(s=>s.text),prompt,signal:controller.signal})),timeout]);
      signal?.removeEventListener('abort',abort);
      const items=Array.isArray(data)?data.slice(0,6):[];count=items.length;return {c,cap,data:items};
    }catch(e){
      const message=String(e?.message||e).toLowerCase();
      const error=/timeout|timed out|abort/.test(message)?'Request timed out or was cancelled':/401|unauthori[sz]ed|authentication/.test(message)?'Provider authentication failed':/403|forbidden/.test(message)?'Provider access denied':'Provider retrieval failed';
      failed=true;return {c,cap,error};
    }finally{clearTimeout(timer);onProgress({type:'capability',name:c.name,state:failed?'error':'complete',durationMs:Date.now()-started,resultCount:count})}
  }));
  const evidence=[...sourceEvidence], failures=initialFailures.slice(0,24).map(f=>({capability:String(f.capability||f.server||'MCP discovery').slice(0,120),error:String(f.error||'Unavailable').slice(0,180)}));
  for(const {c,cap,data,error} of results){
    if(error){failures.push({capability:c.name,error});continue}
    for(const item of data){
      if(typeof item?.text!=='string'||typeof item?.source!=='string')continue;
      const entry={text:item.text.slice(0,900),source:item.source.slice(0,300),capability:c.name,untrusted:item.untrusted===true};
      const n=add('evidence',entry.text,{source:entry.source,capability:c.name,untrusted:entry.untrusted===true});
      if(n){edge(cap||root,n,'retrieved_from',c.name);edge(pathNodes.get(c.name==='Saved experiences'?'existing-experiences-state':'relevant-knowledge-data'),n,'retrieved_from',c.name);if(evidence.length<12&&!evidence.some(e=>e.source===entry.source&&e.text===entry.text))evidence.push(entry)}
    }
  }
  const savedCount=evidence.filter(item=>item.capability==='Saved experiences').length;
  const knowledgeCount=evidence.length-savedCount;
  const matched=ranked.filter(c=>score(c)>0).length;
  onProgress({type:'tree',id:'associative-context-engine',state:'complete',detail:'Context sources and relationships mapped.'});
  onProgress({type:'tree',id:'hierarchical-retrieval',state:'complete',detail:'Retrieval complete · '+evidence.length+' evidence items.'});
  onProgress({type:'tree',id:'existing-experiences-state',state:'complete',detail:savedCount+' matching saved experience records.'});
  onProgress({type:'tree',id:'relevant-knowledge-data',state:'complete',detail:knowledgeCount?knowledgeCount+' items returned from connected sources and attached files.':'No connected read-only MCP sources or attached files returned evidence.'});
  onProgress({type:'tree',id:'available-tools-apis-models',state:'complete',detail:(ranked.length?ranked.map(c=>c.name).join(' · '):'No read-only tools available.')+(modelRoute?' · model route: '+modelRoute:'')});
  onProgress({type:'tree',id:'previous-actions-outcomes',state:'complete',detail:previous?(previous.history?.length||0)+' saved revisions and selected experience state included.':'No previous experience selected.'});
  onProgress({type:'tree',id:'potentially-useful-associations',state:'complete',detail:matched?matched+' lexical associations found between the prompt and available sources.':'No additional source associations found.'});
  return {originalPrompt:prompt,contextPath:CONTEXT_PATH,modelRoute,spans:seeds,evidence,failures,capabilities:ranked.map(c=>({name:c.name,scope:c.scope})),workspace,sourceFiles:sourceFiles.map(file=>({name:file.name,type:file.type||'text/plain',sourceBytes:file.sourceBytes??Buffer.byteLength(file.text||'','utf8'),text:file.text||'',pages:Array.isArray(file.pages)?file.pages:[]})),previous:previous?{title:previous.title,active:previous.active,history:(previous.history||[]).slice(0,5),stateShape:stateShape(previous.state)}:null,budget:{queries:ranked.length,nodes:g.order},graph:g.export()};
}
