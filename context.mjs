import Graph from 'graphology';
import {createHash} from 'node:crypto';
const id=(type,value)=>createHash('sha256').update(type+'\0'+value.toLowerCase()).digest('hex').slice(0,24);
const STOP=new Set('a an the i me my to of for and or in on is it be with this that need want help make build create please can you'.split(' '));
export function spans(prompt){
  return [...prompt.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu)].filter(m=>!STOP.has(m[0].toLowerCase())).slice(0,12).map(m=>({text:m[0],start:m.index,end:m.index+m[0].length}));
}
export async function contextPacket(prompt, capabilities=[], {signal, maxQueries=6, maxNodes=64, timeoutMs=1800}={}){
  const g=new Graph({type:'directed',multi:false});
  const add=(type,value,extra={})=>{const key=id(type,value);if(!g.hasNode(key)&&g.order<maxNodes)g.addNode(key,{type,value,...extra});return g.hasNode(key)?key:null};
  const edge=(a,b,kind,origin)=>{if(a&&b&&a!==b&&!g.hasEdge(a,b))g.addDirectedEdge(a,b,{kind,origin,timestamp:new Date().toISOString(),scope:'session',inferred:kind!=='mentions',confidence:kind==='mentions'?1:0.5})};
  const root=add('intent',prompt);
  const seeds=spans(prompt);
  for(const s of seeds) edge(root,add('span',s.text,{offset:[s.start,s.end]}),'mentions','user');
  const score=c=>seeds.reduce((n,s)=>n+Number((c.name+' '+c.description).toLowerCase().includes(s.text.toLowerCase())),0);
  const eligible=capabilities.filter(c=>c.authorized===true&&c.scope==='read');
  const ranked=eligible.sort((a,b)=>score(b)-score(a)).slice(0,maxQueries);
  const results=await Promise.all(ranked.map(async c=>{
    const cap=add('capability',c.name,{description:c.description});edge(root,cap,'useful_for','registry');
    let timer;
    try {
      const controller=new AbortController(); const abort=()=>controller.abort();
      signal?.addEventListener('abort',abort,{once:true});
      if(signal?.aborted)abort();
      const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{abort();reject(new Error('timeout'))},timeoutMs)});
      const data=await Promise.race([Promise.resolve().then(()=>c.retrieve({terms:seeds.map(s=>s.text),signal:controller.signal})),timeout]);
      signal?.removeEventListener('abort',abort);
      return {c,cap,data:Array.isArray(data)?data.slice(0,6):[]};
    }catch(e){return {c,cap,error:String(e.message).slice(0,120)}}finally{clearTimeout(timer)}
  }));
  const evidence=[], failures=[];
  for(const {c,cap,data,error} of results){
    if(error){failures.push({capability:c.name,error});continue}
    for(const item of data){
      if(typeof item?.text!=='string'||typeof item?.source!=='string')continue;
      const entry={text:item.text.slice(0,900),source:item.source.slice(0,300),capability:c.name};
      const n=add('observation',entry.text,{source:entry.source});
      if(n){edge(cap,n,'retrieved_from',c.name);if(evidence.length<12&&!evidence.some(e=>e.source===entry.source&&e.text===entry.text))evidence.push(entry)}
    }
  }
  return {originalPrompt:prompt,spans:seeds,evidence,failures,capabilities:ranked.map(c=>({name:c.name,scope:c.scope})),exploratoryQuestions:['What interaction would best serve the goal?','What alternative framing or reusable implementation would improve it?'],budget:{queries:ranked.length,nodes:g.order},graph:g.export()};
}
