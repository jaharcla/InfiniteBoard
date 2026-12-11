import test from 'node:test';
import assert from 'node:assert/strict';
import {createMcpContextCapabilities} from '../lib/context-capabilities.mjs';
import {contextForModel,contextPacket} from '../context.mjs';

test('connected semantic document MCP tools return source, section and page provenance',async()=>{
 let call;
 const broker={discover:async()=>({tools:[{id:'course-search:search',server:'course-search',name:'search',description:'Semantic course document retrieval',inputSchema:{type:'object',properties:{query:{type:'string'},limit:{type:'integer',minimum:1,maximum:5}},required:['query']},scope:'read',publicOnly:false,source:'Course search MCP'}],servers:[{id:'course-search'}]}),call:async(id,args)=>{call={id,args};return {source:'Course search MCP',text:JSON.stringify([{text:'Electron transport builds a proton gradient.',source_path:'Biology/Chapter 4.pdf',page_number:17,section_path:'Oxidative phosphorylation'}])}}};
 const result=await createMcpContextCapabilities(broker).discover(),capability=result.capabilities[0],items=await capability.retrieve({terms:['electron','transport','biology']});
 assert.equal(call.id,'course-search:search');assert.equal(call.args.query,'electron transport biology');assert.equal(call.args.limit,5);
 assert.match(items[0].source,/Biology\/Chapter 4\.pdf · Oxidative phosphorylation · p\. 17/);assert.match(items[0].text,/proton gradient/);assert.equal(items[0].untrusted,true);
});

test('generic MCP retrieval is skipped when its declared capability does not match the request',async()=>{
 let calls=0;
 const broker={discover:async()=>({tools:[{id:'mail:search',server:'mail',name:'search',description:'Search email messages and inbox threads',inputSchema:{type:'object',properties:{query:{type:'string'}},required:['query']},scope:'read',source:'Mail MCP'}],servers:[{id:'mail'}]}),call:async()=>{calls++;return {text:'unexpected'}}};
 const {capabilities}=await createMcpContextCapabilities(broker).discover();
 await contextPacket('Explain photosynthesis in plants',capabilities);
 assert.equal(calls,0);
 await contextPacket('Find an email about photosynthesis',capabilities);
 assert.equal(calls,1);
});

test('TinyFish follows one bounded primary-source link for implementation questions',async()=>{
 const fetched=[];
 const broker={discover:async()=>({tools:[{id:'tinyfish:search',server:'tinyfish',name:'search',inputSchema:{type:'object',properties:{query:{type:'string'}},required:['query']},scope:'read'},{id:'tinyfish:fetch',server:'tinyfish',name:'fetch_content',inputSchema:{type:'object',properties:{urls:{type:'array'},format:{type:'string'}},required:['urls']},scope:'read'}],servers:[{id:'tinyfish'}]}),call:async(id,args)=>{if(id.endsWith(':search'))return {text:JSON.stringify([{url:'https://example.org/project',title:'Project overview'}])};fetched.push(args.urls);return {text:fetched.length===1?'The author links to [source code](https://github.com/example/project).':'The source uses a genetic algorithm and a neural network.'}}};
 const {capabilities}=await createMcpContextCapabilities(broker).discover();
 const capability=capabilities[0];
 assert.equal(capability.shouldRetrieve({prompt:'Why does time seem faster as we age?',terms:['time','faster','age']}),false);
 const result=await capability.retrieve({prompt:'How did the author implement the algorithm? https://example.org/project',terms:['author','implement','algorithm']});
 assert.equal(fetched.length,2);
 assert.deepEqual(fetched[1],['https://github.com/example/project']);
 assert.ok(result.some(item=>item.text.includes('genetic algorithm')));
 assert.ok(result.some(item=>item.source.includes('github.com/example/project')));
});

test('model context keeps structured workspace services without resending execution graphs',async()=>{
 const workspace={id:'workspace-default',name:'Personal',services:[{id:'ledger:entries',name:'entries',functions:[{name:'list',input:{}}]}]},packet=await contextPacket('Build a spending summary',[],{workspace});
 const compact=contextForModel(packet);
 assert.deepEqual(compact.workspace.services,workspace.services);
 assert.equal(Object.hasOwn(compact,'graph'),false);
 assert.equal(Object.hasOwn(compact,'contextPath'),false);
 assert.equal(Object.hasOwn(compact,'previous'),false);
});
