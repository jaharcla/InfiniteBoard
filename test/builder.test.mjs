import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {parseGeneratedExperience} from '../provider-parser.mjs';
import {buildExperience,progressiveDocument} from '../lib/builder.mjs';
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
test('Chromium verifier rejects form controls blocked by the experience sandbox',async()=>{
 const result=await verifyExperience(doc('<form><label>Amount <input type="number"></label><button type="submit">Add</button></form>'));
 assert.equal(result.ok,false);assert.match(result.interactionFailures.join(' '),/Native form elements cannot submit in the sandbox/);
});
test('builder includes interaction failures in repair feedback',async()=>{
 const bad=doc('<form><button type="submit">Save</button></form>'),good=doc('<section role="group"><button type="button">Save</button></section>');let calls=0,repair='';
 const complete=async messages=>{if(++calls===1)return {html:bad,title:'Lab',model:'fixture'};repair=messages[1].content;return {html:good,title:'Lab',model:'fixture'}};
 const verify=async html=>html===bad?{ok:false,errors:[],interactionFailures:['Native form elements cannot submit in the sandbox.'],summary:{text:'Save'}}:{ok:true,errors:[],interactionFailures:[],summary:{text:'Save'}};
 const result=await buildExperience({prompt:'Make save work',context:{},complete,verify});
 assert.equal(calls,2);assert.equal(result.html,good);assert.match(repair,/Native form elements cannot submit in the sandbox/);
});
