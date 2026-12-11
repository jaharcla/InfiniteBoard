import {createBroker} from './capabilities.mjs';

const QUERY_FIELDS=new Set(['q','query','search','search_query','search_term','search_terms','term','text','keywords','prompt']);
const LIMIT_FIELDS=new Set(['limit','count','max_results','maxresults','page_size','pagesize']);

function queryField(schema){
  const properties=schema?.properties;
  if(!properties||typeof properties!=='object'||Array.isArray(properties))return null;
  const required=Array.isArray(schema.required)?schema.required:[];
  for(const [name,spec] of Object.entries(properties)){
    const type=spec?.type;
    const supportsText=type==='string'||(Array.isArray(type)&&type.includes('string'));
    if(!QUERY_FIELDS.has(name.toLowerCase())||!supportsText)continue;
    if(required.some(field=>field!==name))return null;
    return {name,properties};
  }
  return null;
}

function queryArguments(schema,terms){
  const match=queryField(schema);
  const query=terms.filter(x=>typeof x==='string'&&x.trim()).slice(0,12).join(' ').slice(0,500);
  if(!match||!query)return null;
  const args={[match.name]:query};
  for(const [name,spec] of Object.entries(match.properties)){
    if(!LIMIT_FIELDS.has(name.toLowerCase())||!['number','integer'].includes(spec?.type))continue;
    const maximum=Number.isFinite(spec.maximum)?Math.floor(spec.maximum):8;
    const minimum=Number.isFinite(spec.minimum)?Math.ceil(spec.minimum):1;
    if(minimum>Math.min(8,maximum))continue;
    args[name]=Math.max(minimum,Math.min(8,maximum));
  }
  return args;
}

function safeFailure(error){
  const message=String(error?.message||error||'').toLowerCase();
  if(/401|unauthori[sz]ed|authentication|oauth connection required/.test(message))return 'Connect this provider from Context';
  if(/403|forbidden/.test(message))return 'The provider denied access';
  if(/timeout|timed out|abort/.test(message))return 'The provider timed out or the request was cancelled';
  if(/connect|fetch|network|socket|dns/.test(message))return 'The provider endpoint is unavailable';
  return 'The provider request failed';
}

const EXTERNAL_SERVERS=new Set(['tinyfish','context7','openalex']);
const QUERY_STOP=new Set(['a','an','the','i','me','my','to','of','for','and','or','in','on','is','it','be','with','this','that','help','understand','please','create','build','make','design','experience','app','using','use','want','need','show','tell','about','what','how','why','where','when']);
const PRIVATE_PROMPT=/\b(?:password|passcode|secret|api[ _-]?key|access token|bearer token|private key|ssn|social security|credit card|bank account|medical record|diagnosis|phone number|email address|home address|confidential|private)\b|\bmy\s+(?:account|bank|health|medical|address|phone|email|password|key|card)\b/i;
const PUBLIC_CAPS=new Set(['ai','api','css','html','http','https','js','mcp','ui','ux']);
const LIBRARIES=[
  {name:'React',pattern:/\breact(?:\.js)?\b/i},
  {name:'Next.js',pattern:/\bnext(?:\.js)?\b/i},
  {name:'Express',pattern:/\bexpress(?:\.js)?\b/i},
  {name:'Vite',pattern:/\bvite\b/i},
  {name:'Node.js',pattern:/\bnode(?:\.js)?\b/i},
  {name:'TypeScript',pattern:/\btypescript\b/i},
  {name:'Tailwind CSS',pattern:/\btailwind(?:\s+css)?\b/i},
  {name:'Playwright',pattern:/\bplaywright\b/i},
  {name:'Zod',pattern:/\bzod\b/i},
  {name:'Model Context Protocol',pattern:/\bMCP\b|model context protocol/i},
  {name:'Python',pattern:/\bpython\b/i},
  {name:'FastAPI',pattern:/\bfastapi\b/i},
  {name:'Vue',pattern:/\bvue(?:\.js)?\b/i},
  {name:'Angular',pattern:/\bangular\b/i},
  {name:'Svelte',pattern:/\bsvelte\b/i},
  {name:'Astro',pattern:/\bastro\b/i},
  {name:'Remix',pattern:/\bremix\b/i},
  {name:'Fastify',pattern:/\bfastify\b/i},
  {name:'NestJS',pattern:/\bnestjs\b/i},
  {name:'D3',pattern:/\bd3(?:\.js)?\b/i},
  {name:'Three.js',pattern:/\bthree(?:\.js)?\b/i},
  {name:'Prisma',pattern:/\bprisma\b/i},
  {name:'Supabase',pattern:/\bsupabase\b/i},
  {name:'Firebase',pattern:/\bfirebase\b/i},
  {name:'MongoDB',pattern:/\bmongodb\b/i},
  {name:'Redis',pattern:/\bredis\b/i},
  {name:'Django',pattern:/\bdjango\b/i},
  {name:'Flask',pattern:/\bflask\b/i},
  {name:'TensorFlow',pattern:/\btensorflow\b/i},
  {name:'PyTorch',pattern:/\bpytorch\b/i}
];
function publicQuery(prompt,terms){
  const value=String(prompt||'');
  if(PRIVATE_PROMPT.test(value)||/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(value)||/(?:\+?1[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}/.test(value))return '';
  return [...new Set((terms||[])
    .filter(term=>typeof term==='string'&&/^[\p{L}][\p{L}\p{N}+-]{1,40}$/u.test(term))
    .filter(term=>!QUERY_STOP.has(term.toLowerCase()))
    .filter(term=>term===term.toLowerCase()||PUBLIC_CAPS.has(term.toLowerCase()))
    .map(term=>term.toLowerCase()))].slice(0,8).join(' ').slice(0,240);
}
function needsWebEvidence(prompt){return /https?:\/\//i.test(String(prompt||''))||/\b(research|citation|citations|sources?|reference|current|latest|recent|today|documentation|repository|github|source code|implementation details|how does .* work internally|verify|evidence|academic paper)\b/i.test(String(prompt||''))}
function needsImplementationSources(prompt){return /\b(algorithm|code|source|implementation|implement|repository|repo|github|technical|internals|how .*set up|how .*built|architecture|mechanism)\b/i.test(String(prompt||''))}
function linkedSources(text,baseUrls,terms){
 const candidates=[];
 for(const match of String(text||'').matchAll(/\[([^\]]{1,120})\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\)/g))candidates.push({label:match[1],href:match[2]});
 for(const match of String(text||'').matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi))candidates.push({label:'',href:match[1]});
 for(const match of String(text||'').matchAll(/https:\/\/[^\s"'<>\\)]+/g))candidates.push({label:'',href:match[0]});
 const seen=new Set();
 return candidates.map(item=>{let href=item.href;try{href=new URL(href,baseUrls[0]?.url).href}catch{}const url=safeExternalUrl(href);if(!url||baseUrls.some(base=>base.url===url)||seen.has(url))return null;seen.add(url);const label=String(item.label||'');const text=(label+' '+url).toLowerCase();const score=(/github|gitlab|source|repository|repo|code|documentation|docs|technical/.test(text)?5:0)+(terms||[]).reduce((sum,term)=>sum+Number(text.includes(String(term).toLowerCase())),0);return {url,label,score}}).filter(item=>item&&item.score>0).sort((a,b)=>b.score-a.score).slice(0,2);
}
function relevantTool(tool,terms){
 const schema=tool.inputSchema?.properties||{};
 const description=[tool.id,tool.server,tool.source,tool.name,tool.description,...Object.entries(schema).flatMap(([name,spec])=>[name,spec?.description])].filter(Boolean).join(' ').toLowerCase();
 const noise=new Set(['search','query','find','get','list','read','tool','tools','mcp','public','data','information','result','results','content','text','documents','document']);
 return (terms||[]).some(term=>{const word=String(term).toLowerCase();return word.length>=4&&!noise.has(word)&&description.includes(word)});
}
function isPrivatePrompt(prompt){const value=String(prompt||'');return PRIVATE_PROMPT.test(value)||/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(value)||/(?:\+?1[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}/.test(value)}
function parseStructured(text){
  try{return JSON.parse(text)}catch{return null}
}
function visitObjects(value,out=[]){
  if(Array.isArray(value)){for(const item of value)visitObjects(item,out);return out}
  if(value&&typeof value==='object'){out.push(value);for(const item of Object.values(value))visitObjects(item,out);return out}
  if(typeof value==='string'){
    const parsed=parseStructured(value);
    if(parsed!==null)visitObjects(parsed,out);
  }
  return out;
}
function safeExternalUrl(value){
  try{
    const url=new URL(value);
    const host=url.hostname.toLowerCase();
    if(url.protocol!=='https:'||url.username||url.password||!host||host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local')||host.endsWith('.internal'))return null;
    if(host==='[::1]'||host==='::1'||host.startsWith('fc')||host.startsWith('fd')||host.startsWith('fe80:'))return null;
    if(/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)){
      const n=host.split('.').map(Number);
      if(n[0]===0||n[0]===10||n[0]===127||n[0]>=224||n[0]===169&&n[1]===254||n[0]===172&&n[1]>=16&&n[1]<=31||n[0]===192&&n[1]===168)return null;
    }
    url.hash='';
    return url.href;
  }catch{return null}
}
function tinyfishUrls(text){
  const root=parseStructured(text),found=[];
  if(root!==null)for(const item of visitObjects(root)){
    const url=safeExternalUrl(item.url||item.link);
    if(url)found.push({url,title:String(item.title||''),snippet:String(item.snippet||item.description||item.text||'')});
  }
  if(!found.length)for(const match of String(text||'').matchAll(/https:\/\/[^\s"'<>\\]+/g)){
    const url=safeExternalUrl(match[0]);
    if(url)found.push({url,title:'',snippet:''});
  }
  return [...new Map(found.map(item=>[item.url,item])).values()].slice(0,2);
}
function pageItems(text,urls,source){
  const root=parseStructured(text),items=[];
  if(root!==null)for(const item of visitObjects(root)){
    const body=item.text||item.content||item.markdown||item.body;
    if(typeof body!=='string'||!body.trim())continue;
    const url=safeExternalUrl(item.url||item.sourceUrl||'')||urls[items.length]?.url||'';
    const document=String(item.source_path||item.file_path||item.filename||item.path||item.source||'').slice(0,240);
    const page=item.page_number??item.page,section=String(item.section_path||item.section||'').slice(0,160);
    const provenance=[document||url,section,page!==undefined&&page!==null?'p. '+String(page).slice(0,20):''].filter(Boolean).join(' · ');
    items.push({text:String(item.title||'')+'\n'+body,source:source+(provenance?' · '+provenance:''),untrusted:true});
  }
  if(!items.length&&String(text||'').trim())items.push({text:String(text),source:source+(urls[0]?.url?' · '+urls[0].url:''),untrusted:true});
  return items.slice(0,2);
}
function researchIntent(prompt){return /\b(research|academic|literature|studies|study|papers?|citations?|evidence|scholarly)\b/i.test(String(prompt||''))}
function libraryFor(prompt){return LIBRARIES.find(item=>item.pattern.test(String(prompt||'')))||null}
function makeTinyFish(tools,broker){
  const search=tools.find(tool=>tool.name==='search'),fetch=tools.find(tool=>tool.name==='fetch_content');
  if(!search||!fetch)return null;
  return {
    name:'TinyFish',description:'Public web search and page retrieval',authorized:true,scope:'read',timeoutMs:14000,
    shouldRetrieve:({prompt,terms})=>needsWebEvidence(prompt)&&!!publicQuery(prompt,terms),
    retrieve:async({terms,prompt,signal})=>{
      const query=publicQuery(prompt,terms);
      if(!query)return [];
      const found=await broker.call(search.id,{query},{signal,publicInput:true});
      const urls=tinyfishUrls(found.text);
      if(!urls.length)return pageItems(found.text,[], 'TinyFish search');
      const fetched=await broker.call(fetch.id,{urls:urls.map(item=>item.url),format:'markdown'},{signal,publicInput:true});
      const pages=pageItems(fetched.text,urls,'TinyFish');
      if(needsImplementationSources(prompt)){
        const followups=linkedSources(fetched.text,urls,terms);
        if(followups.length){
          try{const deeper=await broker.call(fetch.id,{urls:followups.map(item=>item.url),format:'markdown'},{signal,publicInput:true});pages.push(...pageItems(deeper.text,followups,'TinyFish primary source'))}catch{}
        }
      }
      return pages.length?pages:[{text:found.text,source:'TinyFish search',untrusted:true}];
    }
  };
}
function makeContext7(tools,broker){
  const resolveTool=tools.find(tool=>tool.name==='resolve-library-id'),queryTool=tools.find(tool=>tool.name==='query-docs');
  if(!resolveTool||!queryTool)return null;
  return {
    name:'Context7',description:'Public documentation for named libraries and frameworks',authorized:true,scope:'read',
    shouldRetrieve:({prompt})=>!!libraryFor(prompt)&&!isPrivatePrompt(prompt),
    retrieve:async({terms,prompt,signal})=>{
      const library=libraryFor(prompt),query=library&&!isPrivatePrompt(prompt)?[library.name.toLowerCase(),publicQuery(prompt,terms)].filter(Boolean).join(' ').slice(0,240):'';
      if(!library||!query)return [];
      const resolved=await broker.call(resolveTool.id,{libraryName:library.name,query},{signal,publicInput:true});
      let libraryId='';
      for(const item of visitObjects(parseStructured(resolved.text)||{})){
        for(const key of ['libraryId','library_id','id'])if(typeof item[key]==='string'&&/^\/[\w./-]+$/.test(item[key])){libraryId=item[key];break}
        if(libraryId)break;
      }
      if(!libraryId){
        const match=resolved.text.match(/(?:context7-compatible\s+library\s+id|libraryId|library_id)\s*[:=]\s*(\/[\w./-]+)/i);
        libraryId=match?.[1]||'';
      }
      if(!libraryId)return [];
      const docs=await broker.call(queryTool.id,{libraryId,query},{signal,publicInput:true});
      return pageItems(docs.text,[], 'Context7 '+libraryId);
    }
  };
}
function makeOpenAlex(tools,broker){
  const search=tools.find(tool=>tool.name==='search_works');
  if(!search)return null;
  return {
    name:'OpenAlex',description:'Read-only academic literature search',authorized:true,scope:'read',
    shouldRetrieve:({prompt,terms})=>researchIntent(prompt)&&!!publicQuery(prompt,terms),
    retrieve:async({terms,prompt,signal})=>{
      const query=publicQuery(prompt,terms);
      if(!query)return [];
      const args=queryArguments(search.inputSchema,query.split(' '));
      if(!args)throw new Error('OpenAlex search schema has no supported text query');
      const result=await broker.call(search.id,args,{signal,publicInput:true});
      return pageItems(result.text,[], 'OpenAlex search');
    }
  };
}

export function createMcpContextCapabilities(broker=createBroker()){
  return {
    async discover({signal}={}){
      let result;
      try{result=await broker.discover({signal})}
      catch(error){return {capabilities:[],failures:[{capability:'MCP discovery',error:safeFailure(error)}],servers:[]}}
      const failures=(result.failures||[]).map(item=>({capability:'mcp:'+String(item.server||'provider').slice(0,100),error:safeFailure(item.error)}));
      const capabilities=[],byServer=new Map();
      for(const tool of result.tools||[]){
        if(tool.scope!=='read')continue;
        const list=byServer.get(tool.server)||[];
        list.push(tool);byServer.set(tool.server,list);
      }
      for(const [server,tools] of byServer){
        const composite=server==='tinyfish'?makeTinyFish(tools,broker):server==='context7'?makeContext7(tools,broker):server==='openalex'?makeOpenAlex(tools,broker):null;
        if(composite)capabilities.push(composite);
      }
      for(const tool of result.tools||[]){
        if(tool.scope!=='read'||EXTERNAL_SERVERS.has(tool.server))continue;
        if(tool.publicOnly){failures.push({capability:tool.id,error:'Skipped public-only tool because prompts may contain private context'});continue}
        if(!queryField(tool.inputSchema)){failures.push({capability:tool.id,error:'No supported text-query field; tool was not called'});continue}
        capabilities.push({
          name:tool.id,description:String(tool.source||tool.server)+': '+String(tool.description||tool.name),authorized:true,scope:'read',
          shouldRetrieve:({terms})=>relevantTool(tool,terms),
          retrieve:async({terms,signal:callSignal})=>{
            const args=queryArguments(tool.inputSchema,terms);
            if(!args)throw new Error('No supported text-query input');
            try{
              const result=await broker.call(tool.id,args,{signal:callSignal,publicInput:false});
              return result.text?pageItems(result.text,[],String(result.source||tool.source||tool.server)+' · '+String(tool.name)).map(item=>({...item,at:result.at})):[];
            }catch(error){throw new Error(safeFailure(error))}
          }
        });
      }
      for(const server of result.servers||[]){
        const found=(result.tools||[]).some(tool=>tool.server===server.id);
        const unavailable=failures.some(item=>item.capability==='mcp:'+server.id);
        if(!found&&!unavailable)failures.push({capability:'mcp:'+server.id,error:'No explicitly granted read tools were discovered'});
      }
      return {capabilities,failures,servers:result.servers||[]};
    }
  };
}
