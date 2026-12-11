import test from 'node:test';
import assert from 'node:assert/strict';
import {createProvider} from '../lib/provider.mjs';
import {parseGeneratedExperience} from '../provider-parser.mjs';

test('provider can return planner text without parsing it as an experience',async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({model:'fixture',choices:[{message:{content:'{"actions":[],"response":"No changes needed."}'},finish_reason:'stop'}],usage:{prompt_tokens:12,completion_tokens:8}}),{status:200,headers:{'content-type':'application/json'}});
  const complete=createProvider({INFINITEBOARD_MODEL_URL:'http://model.test/v1',INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture'});
  const result=await complete([{role:'user',content:'Inspect the workspace.'}],{rawText:true});
  assert.equal(result.text,'{"actions":[],"response":"No changes needed."}');
  assert.equal(result.model,'fixture');
  assert.deepEqual(parseGeneratedExperience('{"kind":"infiniteboard/response@1","response":"Read-only answer."}'),{kind:'infiniteboard/response@1',response:'Read-only answer.'});
 }finally{globalThis.fetch=original}
});

test('provider parse failures retain bounded request and response diagnostics for the caller',async()=>{
 const original=globalThis.fetch,traces=[];
 try{
  const usage={prompt_tokens:321,completion_tokens:12,total_tokens:333};
  globalThis.fetch=async()=>new Response(JSON.stringify({model:'fixture',choices:[{message:{content:'not parseable'},finish_reason:'stop'}],usage}),{status:200,headers:{'content-type':'application/json'}});
  const complete=createProvider({INFINITEBOARD_MODEL_URL:'http://model.test/v1',INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture'},{captureResponse:true,onDiagnostic:trace=>traces.push(trace)});
  await assert.rejects(complete([{role:'user',content:'build'}],{maxTokens:1234}),error=>{
   assert.equal(error.providerDiagnostics.finishReason,'stop');
   assert.equal(error.providerDiagnostics.requestedMaxTokens,1234);
   assert.deepEqual(error.providerDiagnostics.usage,usage);
   assert.equal(error.providerDiagnostics.responseText,'not parseable');
   return true;
  });
  assert.equal(traces.length,1);
  assert.equal(traces[0].responseCharacters,13);
 }finally{globalThis.fetch=original}
});
