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

test('parser extracts a fenced JSON reply that follows explanatory prose',()=>{
 const text='The app already has a decrement button, so no change is needed.\n\n```json\n{"kind":"infiniteboard/response@1","response":"Already present. The minus button is left of the count."}\n```';
 assert.deepEqual(parseGeneratedExperience(text),{kind:'infiniteboard/response@1',response:'Already present. The minus button is left of the count.'});
});

test('parser extracts a fenced project patch that follows explanatory prose',()=>{
 const patch={kind:'infiniteboard/project-patch@1',strategy:'extend',baseHash:'abc',baseFiles:{'index.html':'h'},operations:[{op:'create',path:'app.js',content:'export const ok=true;'}]};
 const text='Here is the focused change.\n\n```json\n'+JSON.stringify({title:'Model Lab',revision:patch})+'\n```';
 const parsed=parseGeneratedExperience(text);
 assert.equal(parsed.title,'Model Lab');
 assert.equal(parsed.revision.kind,'infiniteboard/project-patch@1');
 assert.equal(parsed.revision.operations[0].path,'app.js');
});

test('parser accepts a project patch returned as the top-level JSON object',()=>{
 const patch={kind:'infiniteboard/project-patch@1',strategy:'extend',baseHash:'abc',baseFiles:{'index.html':'h'},operations:[{op:'create',path:'app.js',content:'export const ok=true;'}]};
 const parsed=parseGeneratedExperience(JSON.stringify(patch));
 assert.equal(parsed.revision.kind,'infiniteboard/project-patch@1');
 assert.equal(parsed.revisionStrategy,'extend');
 assert.equal(parsed.revision.operations[0].path,'app.js');
});

test('parser recovers a bare JSON patch that follows explanatory prose',()=>{
 const patch={kind:'infiniteboard/project-patch@1',strategy:'extend',baseHash:'abc',baseFiles:{'index.html':'h'},operations:[{op:'create',path:'app.js',content:'export const ok=true;'}]};
 const parsed=parseGeneratedExperience('I corrected the anchor and re-emitted the patch.\n\n'+JSON.stringify({title:'Model Lab',revision:patch}));
 assert.equal(parsed.title,'Model Lab');
 assert.equal(parsed.revision.kind,'infiniteboard/project-patch@1');
 assert.equal(parsed.revision.operations[0].path,'app.js');
});

test('parser recovers JSON with raw newlines inside string values',()=>{
 const patch={kind:'infiniteboard/project-patch@1',strategy:'extend',baseHash:'abc',baseFiles:{'index.html':'h'},operations:[{op:'create',path:'app.js',content:'line one\nline two'}]};
 const text='Here is the patch.\n\n```json\n'+JSON.stringify({revision:patch}).replace(/\\n/g,'\n')+'\n```';
 const parsed=parseGeneratedExperience(text);
 assert.equal(parsed.revision.operations[0].content,'line one\nline two');
});

test('parser decodes a JSON-escaped HTML document without losing content',()=>{
 const html='<!doctype html><html><head><title>Lab</title></head><body><h1 class="hero">Visible</h1></body></html>';
 const escaped=JSON.stringify(html).slice(1,-1);
 const parsed=parseGeneratedExperience(escaped);
 assert.equal(parsed.html,html);
 assert.doesNotMatch(parsed.html,/\\n|\\"/);
});

test('parser repairs the invalid escaped apostrophe property key observed in live generation',()=>{
 const html=String.raw`<!doctype html><html><head><title>Lab</title></head><body><script>const labels = ({\"'\": 'apostrophe'});</script></body></html>`;
 const parsed=parseGeneratedExperience(html),start=parsed.html.indexOf('<script>')+8,end=parsed.html.indexOf('</script>',start),source=parsed.html.slice(start,end);
 assert.equal(source,`const labels = ({"'": 'apostrophe'});`);
 assert.doesNotThrow(()=>new Function(source));
});

test('parser repairs escaped identifier strings in live JavaScript',()=>{
 const html=String.raw`<!doctype html><html><head><title>Lab</title></head><body><script>function message(text,error){const el=$(\"message\");el.textContent=text;el.classList.toggle(\"error\",!!error)}</script></body></html>`;
 const parsed=parseGeneratedExperience(html),start=parsed.html.indexOf('<script>')+8,end=parsed.html.indexOf('</script>',start),source=parsed.html.slice(start,end);
 assert.equal(source,'function message(text,error){const el=$("message");el.textContent=text;el.classList.toggle("error",!!error)}');
 assert.doesNotThrow(()=>new Function(source));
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

test('provider reports transport activity when a response event has no content delta',async()=>{
 const original=globalThis.fetch,activity=[];
 try{
  globalThis.fetch=async()=>new Response('data: '+JSON.stringify({choices:[{delta:{reasoning:'thinking'}}]})+'\n\n'+'data: '+JSON.stringify({choices:[{delta:{content:'{"kind":"infiniteboard/response@1","response":"Done"}'}}]})+'\n\n'+'data: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n',{status:200,headers:{'content-type':'text/event-stream'}});
  const complete=createProvider({INFINITEBOARD_MODEL_URL:'http://model.test/v1',INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture'}),result=await complete([],{onActivity:event=>activity.push(event)});
  assert.equal(result.kind,'infiniteboard/response@1');assert.ok(activity.some(event=>event.phase==='provider-transport-activity'));
 }finally{globalThis.fetch=original}
});

test('provider idle watchdog permits long silent reasoning then aborts a real stream stall',async()=>{
 const originalFetch=globalThis.fetch,originalTimeout=process.env.INFINITEBOARD_PROVIDER_IDLE_TIMEOUT_MS;
 try{
  process.env.INFINITEBOARD_PROVIDER_IDLE_TIMEOUT_MS='80';
  globalThis.fetch=async()=>new Response(new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('data: '+JSON.stringify({choices:[{delta:{reasoning:'working'}}]})+'\n\n'))}}),{status:200,headers:{'content-type':'text/event-stream'}});
  const complete=createProvider({INFINITEBOARD_MODEL_URL:'http://model.test/v1',INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture',INFINITEBOARD_PROVIDER_IDLE_TIMEOUT_MS:'80'}),activity=[];
  await assert.rejects(complete([],{onActivity:event=>activity.push(event)}),/stream stalled/);assert.ok(activity.some(event=>event.phase==='provider-transport-activity'));
 }finally{globalThis.fetch=originalFetch;if(originalTimeout===undefined)delete process.env.INFINITEBOARD_PROVIDER_IDLE_TIMEOUT_MS;else process.env.INFINITEBOARD_PROVIDER_IDLE_TIMEOUT_MS=originalTimeout}
});
