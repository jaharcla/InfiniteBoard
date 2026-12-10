import test from 'node:test';
import assert from 'node:assert/strict';
import {parseGeneratedExperience} from '../provider-parser.mjs';
import {buildExperience} from '../lib/builder.mjs';
import {verifyExperience} from '../lib/browser-verifier.mjs';
const doc=(body,title='Lab')=>'<!doctype html><html><head><title>'+title+'</title></head><body>'+body+'</body></html>';
test('provider wrappers normalize without accepting arbitrary prose or truncated documents',()=>{
 const html=doc('<button>Run</button>');
 for(const value of [html,JSON.stringify({artifact:{name:'x',html}}),JSON.stringify({result:{content:html}}),[{type:'text',text:html}],JSON.stringify({candidate:{title:'x',html}})])assert.equal(parseGeneratedExperience(value).html,html);
 assert.throws(()=>parseGeneratedExperience({html:'not an app'}),/valid JSON/);
 assert.throws(()=>parseGeneratedExperience('<html><body>unfinished'),/valid JSON/);
});
test('builder repairs an actual failed verifier result and does not publish unverified output',async()=>{
 const bad=doc('<script>throw Error("broken")</script><p>bad</p>');
 const good=doc('<button>Works</button>');
 let calls=0,received;
 const complete=async(messages)=>{received=messages;return {html:++calls===1?bad:good,title:'Lab',model:'test-fixture',elapsedMs:1}};
 const verify=async html=>({ok:html===good,errors:html===good?[]:['broken'],summary:{text:'fixture'}});
 const result=await buildExperience({prompt:'original',context:{},complete,verify});
 assert.equal(calls,2);assert.equal(result.html,good);assert.equal(result.attempts.length,2);assert.match(received[1].content,/broken/);
 await assert.rejects(buildExperience({prompt:'no success',context:{},complete,verify:async()=>({ok:false,errors:['failed']})}),/No verified experience/);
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
