import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {parseGeneratedExperience} from '../provider-parser.mjs';
import {buildExperience,progressiveDocument} from '../lib/builder.mjs';
import {projectFileHashes,projectSourceHash} from '../lib/project.mjs';
import {verifyExperience} from '../lib/browser-verifier.mjs';
import {createProvider} from '../lib/provider.mjs';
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
test('provider streams cumulative model output before parsing the final experience',async()=>{
 const html=doc('<main><h1>Streamed</h1></main>','Streamed'),server=createServer((request,response)=>{
  response.writeHead(200,{'content-type':'text/event-stream'});
  for(const part of [html.slice(0,45),html.slice(45)])response.write('data: '+JSON.stringify({model:'fixture',choices:[{delta:{content:part}}]})+'\n\n');
  response.end('data: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
 });server.listen(0,'127.0.0.1');await once(server,'listening');const deltas=[];
 try{const complete=createProvider({INFINITEBOARD_MODEL_URL:'http://127.0.0.1:'+server.address().port,INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture'});const result=await complete([],{onDelta:value=>deltas.push(value)});assert.equal(result.html,html);assert.ok(deltas.length>=2);assert.equal(deltas.at(-1),html)}
 finally{await new Promise(resolve=>server.close(resolve))}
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
test('Chromium detects script errors and rejects empty previews',async()=>{
 const result=await verifyExperience(doc('<h1>Oops</h1><script>throw new Error("fixture explosion")</script>'));
 assert.equal(result.ok,false);assert.match(result.errors.join(' '),/fixture explosion/);
 const empty=await verifyExperience(doc(''));assert.equal(empty.ok,false);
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
 const complete=async messages=>{calls++;if(calls===2)repair=JSON.parse(messages[1].content).repair;return {html,title:'Lab',model:'fixture'}};
 const verify=async()=>({ok:true,errors:[],interactionFailures:[],summary:{text:'root'}});
 await assert.rejects(buildExperience({prompt:'build it',context:{},complete,verify}),/Standalone HTML cannot load/);
 assert.equal(calls,2);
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
