import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {parseGeneratedExperience} from '../provider-parser.mjs';
import {buildExperience,progressiveDocument} from '../lib/builder.mjs';
import {projectFileHashes,projectSourceHash} from '../lib/project.mjs';
import {verifyExperience} from '../lib/browser-verifier.mjs';
import {createProvider} from '../lib/provider.mjs';
import {constructProject} from '../lib/project-workspace.mjs';
import {createUsageLedger,mergeUsageSummaries} from '../lib/usage-ledger.mjs';
const doc=(body,title='Lab')=>'<!doctype html><html><head><title>'+title+'</title></head><body>'+body+'</body></html>';
test('provider wrappers normalize without accepting arbitrary prose or truncated documents',()=>{
 const html=doc('<button>Run</button>');
 for(const value of [html,JSON.stringify({title:'x',html}),[{type:'text',text:html}]])assert.equal(parseGeneratedExperience(value).html,html);
 for(const value of [JSON.stringify({artifact:{name:'x',html}}),JSON.stringify({result:{content:html}}),JSON.stringify({candidate:{title:'x',html}})])assert.throws(()=>parseGeneratedExperience(value),/valid JSON/);
 assert.throws(()=>parseGeneratedExperience({html:'not an app'}),/valid JSON/);
 assert.throws(()=>parseGeneratedExperience('<html><body>unfinished'),/valid JSON/);
});
test('progressive documents emerge from raw, fenced and project JSON streams',()=>{
 const html='<!doctype html><html><body><main><h1>Taking shape</h1></main></body></html>';
 assert.equal(progressiveDocument(html),html);
 assert.equal(progressiveDocument('```html\n'+html),html);
 const encoded=JSON.stringify(html).slice(1,-1);assert.equal(progressiveDocument('{"title":"x","files":{"index.html":"'+encoded),html);
});
test('tool-driven project workspace preserves files across model turns and verifies before finish',async()=>{
 const script='<button id="run" type="button">Run</button><output id="out"></output><script>document.querySelector("#run").addEventListener("click",()=>document.querySelector("#out").textContent="ready")</script>',sequence=[['write_file',{path:'index.html',content:doc(script)}],['compile_and_verify',{}],['finish',{}]];let index=0;const histories=[];
 const complete=async(messages,options)=>{histories.push(structuredClone(messages));assert.ok(options.tools.some(item=>item.function.name==='patch_file'));const [name,args]=sequence[index++];return {toolCalls:[{id:'call-'+index,type:'function',function:{name,arguments:JSON.stringify(args)}}],model:'fixture',usage:{prompt_tokens:10,completion_tokens:5,total_tokens:15}}};
 const result=await constructProject({complete,messages:[{role:'system',content:'build'}],verify:async html=>({ok:html.includes('ready'),errors:[],summary:{text:'ready'}})});
 assert.equal(index,3);assert.equal(result.project.files['index.html'],doc(script));assert.equal(result.verification.ok,true);assert.equal(result.toolCalls,3);assert.equal(result.usage.totalTokens,45);assert.equal(result.usage.completionTokens,15);
 assert.equal(histories[1].some(message=>message.role==='tool'&&message.name==='write_file'),false);assert.match(histories[1].find(message=>message.role==='system'&&message.content.includes('AUTHORITATIVE CONSTRUCTION STATE')).content,/"write_file":\{"count":1/);assert.equal(histories[2].some(message=>message.role==='tool'&&message.name==='write_file'),false);assert.match(histories[2].find(message=>message.role==='system'&&message.content.includes('AUTHORITATIVE CONSTRUCTION STATE')).content,/"status":"passed"/);
});
test('workspace generation uses construction instructions and compact scoped context',async()=>{
 let captured;const fail=async messages=>{captured=messages;throw new Error('fixture interruption')};
 await assert.rejects(buildExperience({prompt:'Build a tracker',context:{originalPrompt:'Build a tracker',evidence:[{text:'unrelated global memory'}],failures:[{error:'unrelated MCP failure'}],capabilities:[{name:'unrelated MCP'}],graph:{nodes:[1]},workspace:{id:'w',name:'Workspace',services:[{name:'tracker'}],recentThoughts:[{response:'unrelated thought'}]}},complete:fail,toolComplete:fail,maxAttempts:1}));
 const system=captured.find(message=>message.role==='system').content,user=JSON.parse(captured.find(message=>message.role==='user').content),state=JSON.parse(captured.find(message=>message.content?.startsWith('AUTHORITATIVE CONSTRUCTION STATE')).content.slice('AUTHORITATIVE CONSTRUCTION STATE (infiniteboard/construction-state@1): '.length).split('\n')[0]);
 assert.equal(system.includes('return raw complete standalone HTML'),false);assert.match(system,/project-workspace tools/);assert.equal(JSON.stringify(user.context).includes('unrelated'),false);assert.deepEqual(user.context.workspace.services,[{name:'tracker'}]);assert.equal(state.files[0].path,'index.html');assert.equal(state.verification.status,'not-run');
});
test('workspace retry resumes checkpointed files and reports provider usage without estimates',async()=>{
 const html=doc('<h1>Checkpointed</h1>');let calls=0;
 const complete=async messages=>{calls++;if(calls===1)return {toolCalls:[{id:'1',type:'function',function:{name:'write_file',arguments:JSON.stringify({path:'index.html',content:html})}}],usage:{prompt_tokens:10,completion_tokens:2,total_tokens:12}};if(calls===2){const error=new Error('temporary provider interruption');error.providerDiagnostics={usage:{prompt_tokens:11,completion_tokens:0,total_tokens:11}};throw error}if(calls===3)return {toolCalls:[{id:'3',type:'function',function:{name:'read_file',arguments:JSON.stringify({path:'index.html'})}}],usage:{prompt_tokens:5,completion_tokens:2,total_tokens:7}};if(calls===4){const state=messages.find(message=>message.content?.startsWith('AUTHORITATIVE CONSTRUCTION STATE'));assert.ok(state?.content.includes('index.html'));assert.equal(messages.some(message=>message.role==='tool'&&message.name==='write_file'),false);return {toolCalls:[{id:'4',type:'function',function:{name:'compile_and_verify',arguments:'{}'}}],usage:{prompt_tokens:6,completion_tokens:2,total_tokens:8}}}return {toolCalls:[{id:String(calls),type:'function',function:{name:'finish',arguments:'{}'}}],usage:{prompt_tokens:6,completion_tokens:2,total_tokens:8}}};
 const result=await buildExperience({prompt:'Build it',context:{},complete,toolComplete:complete,verify:async()=>({ok:true,errors:[],summary:{text:'ok'}})});
 assert.equal(result.project.files['index.html'],html);assert.equal(calls,5);assert.equal(result.attempts.length,2);assert.equal(result.usage.totalTokens,46);assert.equal(result.usage.requests,5);assert.equal(result.usage.complete,true);
});
test('usage ledger distinguishes reported from missing provider consumption',()=>{
 const ledger=createUsageLedger();ledger.record({prompt_tokens:20,completion_tokens:7,total_tokens:27,completion_tokens_details:{reasoning_tokens:3}});ledger.record(null);
 const first=ledger.snapshot();assert.equal(first.totalTokens,27);assert.equal(first.reasoningTokens,3);assert.equal(first.requests,2);assert.equal(first.unreportedRequests,1);assert.equal(first.complete,false);
 assert.equal(mergeUsageSummaries(first,{kind:'infiniteboard/usage@1',requests:1,reportedRequests:1,unreportedRequests:0,promptTokens:2,completionTokens:3,totalTokens:5,reasoningTokens:0,complete:true}).totalTokens,32);
});
test('provider streams cumulative model output before parsing the final experience',async()=>{
 const html=doc('<main><h1>Streamed</h1></main>','Streamed'),server=createServer((request,response)=>{
  response.writeHead(200,{'content-type':'text/event-stream'});
  for(const part of [html.slice(0,45),html.slice(45)])response.write('data: '+JSON.stringify({model:'fixture',choices:[{delta:{content:part}}]})+'\n\n');
  response.end('data: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
 });server.listen(0,'127.0.0.1');await once(server,'listening');const deltas=[];
 try{const complete=createProvider({INFINITEBOARD_MODEL_URL:'http://127.0.0.1:'+server.address().port,INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture'});const result=await complete([],{onDelta:value=>deltas.push(value)});assert.equal(result.html,html);assert.ok(deltas.length>=2);assert.equal(deltas.at(-1),html)}
 finally{await new Promise(resolve=>server.close(resolve))}
});
test('provider exposes streamed structured tool calls without parsing them as full experiences',async()=>{
 let request;const server=createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;request=JSON.parse(body);res.writeHead(200,{'content-type':'text/event-stream'});res.end('data: '+JSON.stringify({choices:[{delta:{tool_calls:[{index:0,id:'call-1',type:'function',function:{name:'write_file',arguments:'{"path":"index.html",'}}]}}]})+'\n\n'+'data: '+JSON.stringify({choices:[{delta:{tool_calls:[{index:0,function:{arguments:'"content":"ok"}'}}]},finish_reason:'tool_calls'}]})+'\n\n'+'data: [DONE]\n\n')});server.listen(0,'127.0.0.1');await once(server,'listening');
 try{const complete=createProvider({INFINITEBOARD_MODEL_URL:'http://127.0.0.1:'+server.address().port+'/v1',INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture'});const result=await complete([{role:'user',content:'write'}],{tools:[{type:'function',function:{name:'write_file',parameters:{type:'object'}}}],toolChoice:'required'});assert.equal(request.tool_choice,'required');assert.equal(result.toolCalls[0].id,'call-1');assert.deepEqual(JSON.parse(result.toolCalls[0].function.arguments),{path:'index.html',content:'ok'})}finally{await new Promise(resolve=>server.close(resolve))}
});
test('builder repairs an actual failed verifier result and does not publish unverified output',async()=>{
 const bad=doc('<script>throw Error("broken")</script><p>bad</p>');
 const good=doc('<button>Works</button>');
 let calls=0,received;
 const complete=async(messages)=>{received=messages;return {html:++calls===1?bad:good,title:'Lab',model:'test-fixture',elapsedMs:1}};
 const verify=async html=>({ok:html===good,errors:html===good?[]:['broken'],summary:{text:'fixture'}});
 const result=await buildExperience({prompt:'original',context:{},complete,verify});
 assert.equal(calls,2);assert.equal(result.html,good);assert.equal(result.attempts.length,2);assert.match(received[1].content,/broken/);
 assert.match(received[0].content,/opaque-origin iframe sandbox/);assert.match(received[0].content,/await window\.board\.ready/);assert.match(received[0].content,/workspace files/);assert.match(received[0].content,/Separate API calls are not transactional/);assert.match(received[0].content,/Do not use localStorage or IndexedDB/);
 await assert.rejects(buildExperience({prompt:'no success',context:{},complete,verify:async()=>({ok:false,errors:['failed']})}),/No verified experience/);
});

test('builder can answer an inspection request without revising or verifying the experience',async()=>{
 const project={entry:'index.html',files:{'index.html':'<!doctype html><html><body><h1>Ledger</h1></body></html>'}};let verifierCalls=0,system='';
 const result=await buildExperience({prompt:'What does this app do?',context:{},previous:{id:'11111111-1111-4111-8111-111111111111',title:'Ledger',project,state:{entries:3}},complete:async messages=>{system=messages[0].content;return {kind:'infiniteboard/response@1',response:'It records and summarizes ledger entries.'}},verify:async()=>{verifierCalls++;return {ok:true,errors:[]}}});
 assert.equal(result.response,'It records and summarizes ledger entries.');
 assert.match(system,/does not request software to be created or changed/);
 assert.equal(verifierCalls,0);
 assert.equal(result.revision.mode,'response');
});
test('builder repair feedback includes the exact syntax-failing script source',async()=>{
 const bad=doc('<script>const = 1;</script><h1>Broken</h1>'),good=doc('<script>const value=1;</script><h1>Fixed</h1>');let calls=0,repair;
 const result=await buildExperience({prompt:'Create this tool',context:{},complete:async messages=>{calls++;if(calls===2)repair=JSON.parse(messages[1].content).repair;return {title:'Tool',html:calls===1?bad:good,model:'fixture'}},verify:async html=>html===bad?{ok:false,errors:['Inline script 1 syntax error: Unexpected token (line 1) · const = 1;'],failedSource:'const = 1;'}:{ok:true,errors:[],summary:{text:'Fixed'}}});
 assert.equal(calls,2);assert.match(repair.failedSource,/const = 1/);assert.match(result.html,/Fixed/);
});
test('builder repair feedback names the line and syntax location',async()=>{
 const bad=doc('<script>'+String.fromCharCode(10)+'const = 1;</script><h1>Broken</h1>');let calls=0,repair;
 const result=await buildExperience({prompt:'Create this tool',context:{},complete:async messages=>{if(++calls===2)repair=JSON.parse(messages[1].content).repair;return {title:'Tool',html:calls===1?bad:doc('<h1>Fixed</h1>'),model:'fixture'}},verify:async html=>html===bad?{ok:false,errors:["Inline script 1 syntax error: Unexpected token '=' (line 2) · const = 1;"],failedSource:bad}:{ok:true,errors:[],summary:{text:'Fixed'}},onProgress:()=>{}});
 assert.equal(result.verification.ok,true);assert.match(JSON.stringify(repair.errors),/line 2/);assert.match(repair.failedSource,/const = 1/);
});
test('builder sends a malformed project backend back with its validation error for repair',async()=>{
 const bad={title:'Reading log',project:{entry:'index.html',files:{'index.html':doc('<h1>Reading log</h1>')},backend:{tables:{books:{columns:{id:'text'}}}}}},good={title:'Reading log',html:doc('<h1>Reading log</h1>')};let calls=0,repair;
 const result=await buildExperience({prompt:'Build a persistent reading log',context:{},complete:async messages=>{calls++;if(calls===2)repair=JSON.parse(messages[1].content).repair;return calls===1?bad:good},verify:async()=>({ok:true,errors:[],summary:{text:'Reading log'}})});
 assert.equal(calls,2);assert.match(repair.error,/Invalid backend definition/);assert.match(repair.failedSource,/books/);assert.equal(result.verification.ok,true);
});
test('builder spends a bounded third attempt correcting a second backend-schema failure',async()=>{
 const outputs=[{title:'Garden',project:{entry:'index.html',files:{'index.html':doc('<h1>Garden</h1>')},backend:{tables:{plants:{columns:{id:'text'}}}}}},{title:'Garden',project:{entry:'index.html',files:{'index.html':doc('<h1>Garden</h1>')},backend:{tables:[],services:[{name:'invalid service name',functions:[]}]}}},{title:'Garden',html:doc('<h1>Garden</h1>')}];let calls=0;
 const result=await buildExperience({prompt:'Build a garden log',context:{},complete:async()=>outputs[calls++],verify:async()=>({ok:true,errors:[],summary:{text:'Garden'}})});
 assert.equal(calls,3);assert.equal(result.verification.ok,true);
});
test('builder keeps the failed single-file source through its repair attempt',async()=>{
 const broken=doc('<output id="status"></output><script>const esc=x=>x.replace(/</g,"&lt;");status.addEventListener("click",()=>{});</script>'),fixed=doc('<button id="status" type="button">Ready</button><script>document.querySelector("#status").addEventListener("click",()=>{})</script>');let calls=0,repair;
 const result=await buildExperience({prompt:'Create a useful tool',context:{},complete:async messages=>{calls++;if(calls===2)repair=JSON.parse(messages[1].content).repair;return {title:'Tool',html:calls===1?broken:fixed,model:'fixture'}},verify:async html=>html===broken?{ok:false,errors:["Cannot read properties of null (reading 'addEventListener')"],failedSource:broken}:{ok:true,errors:[],summary:{text:'Ready'}}});
 assert.equal(calls,2);assert.match(repair.failedSource,/id="status"/);assert.equal(result.verification.ok,true);
});
test('provider normalizes escaped code newlines and punctuation without changing string values',()=>{
 const escaped='<!doctype html><html><body><script>const text="a\\\\nb";\\\\nconst value=2\\u003e1;document.body.dataset.ok=String(value)</script></body></html>';
 const parsed=parseGeneratedExperience(JSON.stringify({title:'Escaped code',html:escaped}));
 assert.match(parsed.html,/const value=2>1/);assert.match(parsed.html,/"a\\\\nb"/);assert.doesNotMatch(parsed.html,/\\\\nconst value/);
 const escapedStart=String.raw`<!doctype html><html><body><script>\n(()=>{const ok=2\u003e1})()</script></body></html>`;
 assert.match(parseGeneratedExperience(JSON.stringify({html:escapedStart})).html,/<script>\n\(\(\)=>\{const ok=2>1\}\)\(\)<\/script>/);
 const twiceEscaped=String.raw`<!doctype html><html><body><script>\\n(()=>{const ok=2\\u003e1})()</script></body></html>`;
 assert.match(parseGeneratedExperience(JSON.stringify({html:twiceEscaped})).html,/<script>\n\(\(\)=>\{const ok=2>1\}\)\(\)<\/script>/);
 const twiceQuoted=String.raw`<!doctype html><html><body><script>const s=\\"ok\\";</script></body></html>`;
 assert.match(parseGeneratedExperience(JSON.stringify({html:twiceQuoted})).html,/const s="ok"/);
});
test('explicit rework mode accepts a complete replacement of an existing app',async()=>{
 const previous={id:'11111111-1111-4111-8111-111111111111',title:'Old',html:'<h1>Old</h1>',state:{kept:true}};let calls=0;
 const result=await buildExperience({prompt:'Rebuild this as a calendar',context:{},previous,revisionMode:'rework',complete:async()=>{calls++;return {title:'Calendar',html:'<!doctype html><html><body><h1>Calendar</h1></body></html>',model:'fixture'}},verify:async()=>({ok:true,errors:[],summary:{text:'Calendar'}})});
 assert.equal(calls,1);assert.match(result.html,/Calendar/);assert.equal(result.revision.mode,'full');
});
test('Chromium verification exercises real generated controls and observes persisted state',async()=>{
 const html=doc('<h1>Counter</h1><button id="click">Click</button><script>window.board.ready.then(s=>{click.onclick=()=>{window.board.save({n:(s.n||0)+1})}})</script>');
 const result=await verifyExperience(html,{state:{n:4}});
 assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.interactions,1);assert.equal(result.stateWrites,1);
});
test('Chromium verification routes workspace service calls through an isolated bridge',async()=>{
 const html=doc('<output id="result">Loading</output><script>window.infiniteBoardWorkspace.services.call("ledger-id:ledger","list",{}).then(rows=>document.querySelector("#result").textContent=rows[0].title)</script>');let calls=0;
 const serviceCall=async(service,func,input)=>{calls++;assert.equal(service,'ledger-id:ledger');assert.equal(func,'list');assert.deepEqual(input,{});return [{title:'Scratch row'}]};
 serviceCall.manifest=[{id:'ledger-id:ledger',experienceId:'ledger-id',application:'Ledger',name:'ledger',description:'Scratch ledger',functions:[{name:'list',input:{}}]}];
 const result=await verifyExperience(html,{workspace:{id:'verify',services:serviceCall.manifest},serviceCall});
 assert.equal(result.ok,true,JSON.stringify(result));assert.equal(calls,1);assert.match(result.summary.text,/Scratch row/);
});
test('Chromium detects script errors and rejects empty previews',async()=>{
  const result=await verifyExperience(doc('<h1>Oops</h1><script>throw new Error("fixture explosion")</script>'));
  assert.equal(result.ok,false);assert.match(result.errors.join(' '),/fixture explosion/);
  const empty=await verifyExperience(doc(''));assert.equal(empty.ok,false);
 });
test('runtime repair source includes the emitted DOM as well as scripts',async()=>{
 const html=doc('<button id="add">Add</button><script>document.querySelector("#missing").addEventListener("click",()=>{})</script>');
 const result=await verifyExperience(html);
 assert.equal(result.ok,false);assert.match(result.failedSource,/<button id="add">Add<\/button>/);assert.match(result.failedSource,/querySelector\("#missing"\)/);
});
test('verifier reports the line of an inline syntax error before launching Chromium',async()=>{
 const result=await verifyExperience('<!doctype html><script>const valid=1;'+String.fromCharCode(10)+'const = 2;</script>');
 assert.equal(result.ok,false);assert.match(result.errors[0],/Inline script 1 syntax error/);assert.match(result.errors[0],/line 2/);assert.match(result.errors[0],/const = 2/);
});
test('Chromium verifier rejects form controls blocked by the experience sandbox',async()=>{
 const result=await verifyExperience(doc('<form><label>Amount <input type="number"></label><button type="submit">Add</button></form>'));
 assert.equal(result.ok,false);assert.match(result.interactionFailures.join(' '),/Native form elements cannot submit in the sandbox/);
});
test('builder retries a transient browser timeout without spending a repair attempt',async()=>{
 const html=doc('<button>Stable</button>');let modelCalls=0,verifierCalls=0,progress=[];
 const complete=async()=>{modelCalls++;return {html,title:'Lab',model:'fixture'}};
 const verify=async()=>++verifierCalls===1?{ok:false,errors:["locator.waitFor: Timeout 18000ms exceeded.\nCall log:\n  - waiting for locator('iframe').contentFrame().locator('body')"]}:{ok:true,errors:[],interactionFailures:[],summary:{text:'Stable'}};
 const result=await buildExperience({prompt:'keep working',context:{},complete,verify,onProgress:event=>progress.push(event)});
 assert.equal(modelCalls,1);assert.equal(verifierCalls,2);assert.equal(result.verification.ok,true);
 assert.ok(progress.some(event=>event.phase==='verifying'&&event.retry));
});
test('builder repairs a failed patch against source files, never compiled output',async()=>{
 const project={entry:'index.html',files:{'index.html':doc('<button id="add">Add</button>')}};
 const patch={kind:'infiniteboard/project-patch@1',strategy:'extend',baseHash:projectSourceHash(project),baseFiles:projectFileHashes(project),operations:[{op:'replace',path:'index.html',find:'<button id="add">Add</button>',replace:'<button id="add">Add</button><button id="clear">Clear</button>'}]};
 let modelCalls=0,verifierCalls=0,repair;
 const complete=async messages=>{modelCalls++;if(modelCalls===2)repair=JSON.parse(messages[1].content).repair;return {revision:patch,title:'Ledger',model:'fixture'}};
 const verify=async()=>++verifierCalls===1?{ok:false,errors:['layout is broken'],summary:{text:'Ledger'}}:{ok:true,errors:[],interactionFailures:[],summary:{text:'Ledger'}};
 const result=await buildExperience({prompt:'add clear',context:{},previous:{id:'11111111-1111-4111-8111-111111111111',title:'Ledger',project,state:{n:2}},complete,verify,onProgress:()=>{}});
 assert.equal(modelCalls,2);assert.equal(verifierCalls,2);assert.equal(result.revision.mode,'patch');
 assert.deepEqual(repair.failedPatch,patch.operations);
 assert.equal(Object.hasOwn(repair,'failedSource'),false);
 assert.match(repair.repairNote,/Copy every find anchor verbatim/);
});
test('builder tells the model its exact failed patch and requires verbatim anchors',async()=>{
 const project={entry:'index.html',files:{'index.html':doc('<button id="add">Add</button>')}};
 const base={kind:'infiniteboard/project-patch@1',strategy:'extend',baseHash:projectSourceHash(project),baseFiles:projectFileHashes(project)};
 const badPatch={...base,operations:[{op:'replace',path:'index.html',find:'<button>Add</button>',replace:'<button>Add</button>'}]};
 const goodPatch={...base,operations:[{op:'replace',path:'index.html',find:'<button id="add">Add</button>',replace:'<button id="add">Add</button><button id="extra">Extra</button>'}]};
 let modelCalls=0,repair;
 const complete=async messages=>{modelCalls++;if(modelCalls===2)repair=JSON.parse(messages[1].content).repair;return {revision:modelCalls===1?badPatch:goodPatch,title:'Ledger',model:'fixture'}};
 const verify=async()=>({ok:true,errors:[],interactionFailures:[],summary:{text:'Ledger'}});
 const result=await buildExperience({prompt:'add extra',context:{},previous:{id:'11111111-1111-4111-8111-111111111111',title:'Ledger',project,state:{n:2}},complete,verify,onProgress:()=>{}});
 assert.equal(modelCalls,2);assert.equal(result.revision.mode,'patch');
 assert.match(repair.error,/anchor must match exactly once/i);
 assert.deepEqual(repair.failedPatch,badPatch.operations);
 assert.match(repair.repairNote,/copied verbatim/);
});
test('builder rejects a standalone document that references local files',async()=>{
 const html='<!doctype html><html><body><div id="root"></div><script type="module" src="./main.tsx"></script></body></html>';
 let calls=0,repair;
 const complete=async messages=>{calls++;if(calls===3)repair=JSON.parse(messages[1].content).repair;return {html,title:'Lab',model:'fixture'}};
 const verify=async()=>({ok:true,errors:[],interactionFailures:[],summary:{text:'root'}});
 await assert.rejects(buildExperience({prompt:'build it',context:{},complete,verify}),/Standalone HTML cannot load/);
 assert.equal(calls,3);
 assert.match(repair.error,/Standalone HTML cannot load/);
});
test('builder rejects standalone JSX that the runtime cannot execute',async()=>{
 const html='<!doctype html><html><body><div id="root"></div><script type="text/babel">ReactDOM.createRoot(root).render(<App/>)</script></body></html>';
 const complete=async()=>({html,title:'Lab',model:'fixture'});
 await assert.rejects(buildExperience({prompt:'build it',context:{},complete,verify:async()=>({ok:true,errors:[]})}),/text\/babel/);
});
test('Chromium verifier does not count escape artifacts as visible content',async()=>{
 const result=await verifyExperience(doc('<p>\\n\\n\\n</p>'));
 assert.equal(result.ok,false);
});
test('builder includes interaction failures in repair feedback',async()=>{
 const bad=doc('<form><button type="submit">Save</button></form>'),good=doc('<section role="group"><button type="button">Save</button></section>');let calls=0,repair='';
 const complete=async messages=>{if(++calls===1)return {html:bad,title:'Lab',model:'fixture'};repair=messages[1].content;return {html:good,title:'Lab',model:'fixture'}};
 const verify=async html=>html===bad?{ok:false,errors:[],interactionFailures:['Native form elements cannot submit in the sandbox.'],summary:{text:'Save'}}:{ok:true,errors:[],interactionFailures:[],summary:{text:'Save'}};
 const result=await buildExperience({prompt:'Make save work',context:{},complete,verify});
 assert.equal(calls,2);assert.equal(result.html,good);assert.match(repair,/Native form elements cannot submit in the sandbox/);
});
