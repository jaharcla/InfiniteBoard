import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {launchBrowser} from '../lib/browser-launcher.mjs';
import {createStore} from '../store.mjs';
import {contextPacket,contextForModel,spans} from '../context.mjs';
import {createApp} from '../server.mjs';
import {compileProject,PROJECT_PATCH_KIND,projectSourceHash} from '../lib/project.mjs';
import {constructProject,summarizeConstructionState} from '../lib/project-workspace.mjs';
const example='<h1>Counter</h1><button id="inc">Increment</button><output id="value">0</output><script>window.board.ready.then(s=>{let n=s.n||0;value.textContent=n;inc.onclick=()=>{value.textContent=++n;window.board.save({n})}})</script>';
test('construction checkpoint and trajectory resume after store/process reopen',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ib-construction-')),path=join(dir,'db.sqlite'),workspaceName='Construction recovery';let store=createStore(path),workspace=store.createWorkspace({name:workspaceName}),id='a1f3f1e8-2edb-4cc3-873d-25e57a7a0661',hash='a'.repeat(64),run={trajectory:[],save:value=>store.saveConstructionRun(workspace.id,id,hash,{...value,status:'running'})},tool=(name,args)=>({id:name,type:'function',function:{name,arguments:JSON.stringify(args)}}),html='<!doctype html><html><body><h1>Recovered</h1><script>document.body.dataset.ready="yes"</script></body></html>';
 try{
  let calls=0;await assert.rejects(constructProject({complete:async()=>{if(++calls===1)return {toolCalls:[tool('write_file',{path:'index.html',content:html})],usage:{prompt_tokens:8,completion_tokens:4,total_tokens:12}};throw Object.assign(new Error('simulated termination'),{providerDiagnostics:{usage:{prompt_tokens:3,completion_tokens:0,total_tokens:3}}})},messages:[{role:'system',content:'fixture'}],checkpointStore:run,verify:async()=>({ok:true,errors:[]})}),/simulated termination/);
  const saved=store.getConstructionRun(workspace.id,id,hash);assert.equal(saved.project.files['index.html'],html);assert.equal(saved.trajectory[0].name,'write_file');assert.equal(saved.usage.totalTokens,15);
  store.close();store=createStore(path);const resumed=store.getConstructionRun(workspace.id,id,hash);assert.equal(resumed.project.files['index.html'],html);run={...resumed,save:value=>store.saveConstructionRun(workspace.id,id,hash,{...value,status:'running'})};
  const result=await constructProject({complete:async(_messages,{tools})=>{assert.equal(tools.length,7);return {toolCalls:[tool('compile_and_verify',{}),tool('finish',{})],usage:{prompt_tokens:5,completion_tokens:2,total_tokens:7}}},messages:[{role:'system',content:'resume'}],base:resumed.project,checkpointStore:run,verify:async source=>({ok:source.includes('Recovered'),errors:[]})});
  assert.equal(result.project.files['index.html'],html);assert.equal(result.verification.ok,true);assert.equal(result.toolCalls,3);assert.equal(store.getConstructionRun(workspace.id,id,hash).trajectory.length,4);
 }finally{store.close();rmSync(dir,{recursive:true,force:true})}
});
test('repetitive recovered construction checkpoints verify before requesting more model work',async()=>{
 const html='<!doctype html><html><head><title>Recovered</title></head><body><main><h1>Recovered project</h1><p>This preserved implementation is ready for verification.</p><button type="button">Continue</button></main></body></html>',project={entry:'index.html',files:{'index.html':html}},trajectory=Array.from({length:13},()=>({schema:'infiniteboard/construction-event@1',kind:'tool_call',name:'set_backend',args:{},result:{error:'Invalid backend definition: use declared identifiers.'},projectHash:'f'.repeat(64)}));let completions=0,saved;
 const result=await constructProject({base:project,messages:[{role:'user',content:'Build a tracker'}],checkpointStore:{trajectory,project,save:value=>{saved=value}},complete:async()=>{completions++;throw new Error('Must verify recovered work before inference')},verify:async source=>({ok:source.includes('Recovered project'),errors:[],summary:{visible:true}})});
 assert.equal(completions,0);assert.equal(result.autoFinished,true);assert.equal(result.verification.ok,true);assert.equal(saved.verification.ok,true);assert.equal(trajectory.at(-2).name,'compile_and_verify');assert.equal(trajectory.at(-1).name,'auto_finish_after_validation');
 const summary=summarizeConstructionState(project,trajectory,saved.verification);assert.equal(summary.files[0].path,'index.html');assert.equal(summary.backend.status,'not-configured');assert.equal(summary.verification.status,'passed');assert.equal(summary.outstandingDiagnostics.length,0);assert.equal(summary.completedOperations.set_backend.count,13);assert.equal(JSON.stringify(summary).includes(html),false);const failed=summarizeConstructionState(project,[...trajectory,{name:'compile_and_verify',kind:'validation',projectHash:summary.projectHash,result:{ok:false,errors:['Inline script syntax error']}}],{ok:false,projectHash:summary.projectHash});assert.equal(failed.verification.status,'failed');assert.deepEqual(failed.outstandingDiagnostics,['Inline script syntax error']);
});
test('generation resumes a verified construction checkpoint without inference or MCP discovery',async()=>{
 const store=createStore(),workspace=store.defaultWorkspaceId,id='a1f3f1e8-2edb-4cc3-873d-25e57a7a0661',prompt='Build a saved habit tracker',hash=createHash('sha256').update(prompt).digest('hex'),project={entry:'index.html',files:{'index.html':'<!doctype html><html><head><title>Habit tracker</title></head><body><main><h1>Habit tracker</h1><button type="button">Add habit</button></main></body></html>'}},verification={ok:true,projectHash:projectSourceHash(project),errors:[],interactionFailures:[],summary:{title:'Habit tracker'}},usage={kind:'infiniteboard/usage@1',requests:30,reportedRequests:30,unreportedRequests:0,incompleteRequests:0,promptTokens:10,completionTokens:5,totalTokens:15,reasoningTokens:0,complete:true};store.saveConstructionRun(workspace,id,hash,{status:'complete',project,verification,trajectory:[],usage});let discoveries=0;
 const {srv,url}=await server(store,{INFINITEBOARD_MODEL_URL:'http://model.test/v1',INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture'},{contextDiscovery:{discover:async()=>{discoveries++;throw new Error('MCP discovery must be skipped')}}});
 try{const response=await fetch(url+'/api/generate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt,constructionId:id})}),result=await response.json();assert.equal(response.status,200);assert.equal(result.constructionId,id);assert.equal(result.candidate.html.includes('Habit tracker'),true);assert.equal(discoveries,0);assert.equal(store.getConstructionRun(workspace,id,hash).usage.totalTokens,15)}finally{await new Promise(resolve=>srv.close(resolve));store.close()}
});
test('workspace tool context excludes unrelated memory and MCP discovery payloads',()=>{
 const context=contextForModel({originalPrompt:'Build a tracker',evidence:[{text:'unrelated global memory'}],failures:[{error:'discovery failure'}],capabilities:[{name:'unrelated MCP'}],modelRoute:'secret route',graph:{nodes:[1]},workspace:{id:'w',name:'Workspace',services:[{name:'tracker'}],recentThoughts:[{response:'unrelated thought'}]},sourceFiles:[{name:'spec.txt',text:'Attached requirement'}]},{workspaceTools:true});
 assert.equal(context.originalPrompt,'Build a tracker');assert.deepEqual(context.workspace.services,[{name:'tracker'}]);assert.equal(context.sourceFiles[0].text,'Attached requirement');for(const key of ['evidence','failures','capabilities','modelRoute','graph'])assert.equal(key in context,false);assert.equal(JSON.stringify(context).includes('unrelated'),false);
});
test('store revisions, conflict, restore, state, fork and durable reopen',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ib-'));const path=join(dir,'db.sqlite');
 let s=createStore(path);const x=s.save({title:'One',html:example,prompt:'Build a counter'});s.state(x.id,{n:4});const y=s.save({experience:x.id,expectedRevision:x.revision,title:'Two',html:'<p>changed</p>',prompt:'Change the counter'});
 assert.throws(()=>s.save({experience:x.id,expectedRevision:x.revision,title:'bad',html:'bad'}),/Revision changed/);assert.equal(s.read(x.id).state.n,4);
 s.restore(x.id,x.revision);assert.equal(s.read(x.id).html,example);
 const f=s.fork(x.id);s.state(f.id,{n:9});assert.equal(s.read(x.id).state.n,4);assert.equal(s.read(f.id).state.n,9);assert.equal(s.read(x.id).history.length,2);assert.ok(s.globalSearch('counter').some(result=>result.id===x.id));assert.ok(s.recentActivity(s.defaultWorkspaceId).some(activity=>activity.prompt==='Change the counter'));s.updateExperienceMeta(x.id,s.defaultWorkspaceId,{pinned:true,tags:['utility']});assert.equal(s.read(x.id).pinned,true);assert.equal(s.list()[0].id,x.id);
 assert.throws(()=>s.restore(x.id,f.revision),/Revision not found/);
 s.close();s=createStore(path);assert.equal(s.read(x.id).active,x.revision);assert.equal(s.read(f.id).state.n,9);s.close();rmSync(dir,{recursive:true,force:true});
});
test('archived experiences can be restored and global search includes older entries',async()=>{
 const store=createStore();const target=store.save({title:'Needle target',html:'<p>target</p>',prompt:'Find this needle'});
 await new Promise(resolve=>setTimeout(resolve,5));
 for(let index=0;index<501;index++)store.save({title:'Noise '+index,html:'<p>noise</p>',prompt:'ordinary entry'});
 assert.ok(store.globalSearch('needle').some(item=>item.id===target.id));
 store.updateExperienceMeta(target.id,store.defaultWorkspaceId,{archived:true});
 assert.equal(store.listForWorkspace().some(item=>item.id===target.id),false);
 assert.equal(store.listArchivedForWorkspace(store.defaultWorkspaceId).some(item=>item.id===target.id),true);
 store.updateExperienceMeta(target.id,store.defaultWorkspaceId,{archived:false});
 assert.equal(store.listForWorkspace().some(item=>item.id===target.id),true);
 store.close();
});
test('context: verbatim prompt, offsets, provenance, bounds, permissions, failure',async()=>{
 const prompt='Build a photon lab';let forbidden=false;
 const result=await contextPacket(prompt,[{name:'photon source',description:'lab',authorized:true,scope:'read',retrieve:()=>[{text:'a fact',source:'fixture:1'}]},{name:'photon index',description:'',authorized:true,scope:'read',retrieve:()=>{throw Error('offline')}},{name:'private',description:'photon',authorized:false,scope:'read',retrieve:()=>{forbidden=true;return[]}}],{maxQueries:2,maxNodes:10});
 assert.equal(result.originalPrompt,prompt);for(const span of spans(prompt))assert.equal(prompt.slice(span.start,span.end),span.text);assert.equal(forbidden,false);assert.equal(result.evidence[0].source,'fixture:1');assert.ok(result.graph.nodes.some(node=>node.attributes?.type==='evidence'&&node.attributes?.source==='fixture:1'));assert.equal(result.failures.length,1);assert.ok(result.budget.nodes<=10);
});
test('uploaded PDF excerpts preserve page provenance in the active context',async()=>{
 const result=await contextPacket('Explain mitochondrial ATP production',[],{sourceFiles:[{name:'Cell biology.pdf',type:'application/pdf',pages:[{page:8,text:'Mitochondrial ATP production depends on a proton gradient.'}]}]});
 assert.equal(result.evidence[0].source,'Cell biology.pdf · p. 8 excerpt 1');assert.equal(result.evidence[0].untrusted,true);assert.ok(result.graph.nodes.some(node=>node.attributes?.type==='source_file_excerpt'&&node.attributes?.page===8));
});
test('Office material excerpts preserve section and slide provenance',async()=>{
 const result=await contextPacket('Explain condensation and water cycle',[],{sourceFiles:[{name:'Science.pptx',type:'application/vnd.openxmlformats-officedocument.presentationml.presentation',pages:[{page:2,section:'Condensation',text:'Water vapor cools and forms clouds.'}]}]});
 assert.equal(result.evidence[0].source,'Science.pptx · Condensation · p. 2 excerpt 1');
 assert.ok(result.graph.nodes.some(node=>node.attributes?.type==='source_file_excerpt'&&node.attributes?.page===2&&node.attributes?.section==='Condensation'));
});
async function server(store,env={},options={}){const srv=createApp(store,env,{contextDiscovery:{discover:async()=>({capabilities:[],failures:[],servers:[]})},...options}).listen(0,'127.0.0.1');await once(srv,'listening');return {srv,url:'http://127.0.0.1:'+srv.address().port}}
test('legacy HTML-only experiences remain incrementally revisable',async()=>{
 const store=createStore(),legacy=store.save({title:'Legacy planner',html:'<!doctype html><html><head><title>Legacy planner</title></head><body><main><h1>Existing plan</h1></main></body></html>',prompt:'A saved planner',context:{}});let sawEditableSource=false;
 const complete=async messages=>{const request=JSON.parse(messages.at(-1).content),previous=request.previous;sawEditableSource=previous?.project?.files?.['index.html']?.includes('Existing plan')===true;return {title:previous.title,revision:{kind:PROJECT_PATCH_KIND,baseHash:previous.patchBase.baseHash,baseFiles:previous.patchBase.files,operations:[{op:'replace',path:'index.html',find:'Existing plan',replace:'Existing plan · revised'}]}}};
 const {srv,url}=await server(store,{INFINITEBOARD_MODEL_URL:'http://model.test/v1',INFINITEBOARD_MODEL_KEY:'configured',INFINITEBOARD_MODEL:'fixture'},{complete,verifyExperience:async html=>({ok:html.includes('Existing plan · revised'),errors:[]})});
 try{const response=await fetch(url+'/api/generate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt:'Add a concise status to my plan.',experience:legacy.id,expectedRevision:legacy.revision,revisionMode:'update'})}),result=await response.json();assert.equal(response.status,200);assert.equal(sawEditableSource,true);assert.match(result.candidate.html,/Existing plan · revised/);assert.equal(result.candidate.title,'Legacy planner');assert.ok(result.candidate.sourceTree?.files?.['index.html']);store.saveForWorkspace(store.defaultWorkspaceId,{experience:legacy.id,expectedRevision:legacy.revision,title:result.candidate.title,html:result.candidate.html,prompt:'Add a concise status to my plan.',context:result.candidate.context,sourceTree:result.candidate.sourceTree});assert.ok(store.read(legacy.id).sourceTree.files['index.html'].includes('Existing plan · revised'))}finally{await new Promise(resolve=>srv.close(resolve));store.close()}
});
test('generation remains available up to its bounded concurrent capacity',async()=>{
 let active=0,resolveTwo;const two=new Promise(resolve=>resolveTwo=resolve),provider=createServer((_request,response)=>{active++;if(active===2)resolveTwo();response.on('close',()=>active--) });provider.listen(0,'127.0.0.1');await once(provider,'listening');
 const store=createStore(),{srv,url}=await server(store,{INFINITEBOARD_MODEL_URL:'http://127.0.0.1:'+provider.address().port,INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture',INFINITEBOARD_MAX_GENERATIONS:'2'}),controllers=[new AbortController(),new AbortController()];
 try{
  const pending=controllers.map(controller=>fetch(url+'/api/generate/stream',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt:'Explain one topic through a useful experience.'}),signal:controller.signal}).catch(()=>{}));
  let timeout;try{await Promise.race([two,new Promise((_,reject)=>timeout=setTimeout(()=>reject(new Error('Two independent builds did not reach the provider.')),8000))])}finally{clearTimeout(timeout)}
  const third=await fetch(url+'/api/generate/stream',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt:'A separate request.'})});assert.equal(third.status,409);
  controllers.forEach(controller=>controller.abort());await Promise.all(pending);
 }finally{await new Promise(resolve=>srv.close(resolve));store.close();await new Promise(resolve=>provider.close(resolve))}
});
test('productive streamed provider work can continue beyond 160 seconds and leaves publication to the caller',{timeout:240000},async()=>{
 const store=createStore(),workspace=store.defaultWorkspaceId,previous=store.saveForWorkspace(workspace,{title:'Long task',html:'<h1>Last good</h1>',prompt:'Original',context:{}});let ticks=0;
 const complete=async(_messages,{onActivity})=>{for(let index=0;index<4;index++){await new Promise(resolve=>setTimeout(resolve,45000));ticks++;onActivity({phase:'provider-transport-activity',bytes:128})}return {title:'Long task',html:'<!doctype html><html><body><h1>Long candidate</h1></body></html>',model:'fixture',elapsedMs:180000}};
 const {srv,url}=await server(store,{INFINITEBOARD_MODEL_URL:'http://model.test/v1',INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture'},{complete,verifyExperience:async()=>({ok:true,errors:[],interactionFailures:[],summary:{text:'Long candidate'}})});const started=Date.now();
 try{const response=await fetch(url+'/api/generate/stream',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt:'Build a detailed planning experience',experience:previous.id,expectedRevision:previous.revision,revisionMode:'rework'})}),text=await response.text(),events=text.split(/\r?\n/).filter(line=>line.startsWith('data: ')).map(line=>JSON.parse(line.slice(6)));assert.equal(response.status,200);assert.ok(Date.now()-started>160000,`elapsed ${Date.now()-started}ms: ${text.slice(-1000)}`);assert.equal(ticks,4);assert.ok(events.some(event=>event.type==='complete'));assert.equal(store.readForWorkspace(previous.id,workspace).active,previous.revision)}finally{await new Promise(resolve=>srv.close(resolve));store.close()}
});
test('generation stall aborts promptly and preserves the last published revision',async()=>{
 const store=createStore(),workspace=store.defaultWorkspaceId,previous=store.saveForWorkspace(workspace,{title:'Stall',html:'<h1>Last good</h1>',context:{}});let activity;
 const complete=async(_messages,{signal})=>new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(signal.reason||new Error('Cancelled')),{once:true})});
 const {srv,url}=await server(store,{INFINITEBOARD_MODEL_URL:'http://model.test/v1',INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture',INFINITEBOARD_GENERATION_IDLE_MS:'250'},{complete,contextDiscovery:{discover:async()=>({capabilities:[],failures:[],servers:[]})}});const started=Date.now();
 try{const response=await fetch(url+'/api/generate/stream',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt:'Stall test',experience:previous.id,expectedRevision:previous.revision,revisionMode:'rework'})}),text=await response.text(),events=text.split(/\r?\n/).filter(line=>line.startsWith('data: ')).map(line=>JSON.parse(line.slice(6))),error=events.find(event=>event.type==='error');assert.ok(Date.now()-started<6000);assert.match(error?.reason||'',/generation-idle/);assert.equal(store.readForWorkspace(previous.id,workspace).active,previous.revision)}finally{await new Promise(resolve=>srv.close(resolve));store.close()}
});
test('invalid saved project returns a client error instead of a hidden persistence 500',async()=>{
 const store=createStore(),{srv,url}=await server(store);
 try{const response=await fetch(url+'/api/experiences',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:'Invalid project',html:'<p>Candidate</p>',sourceTree:{entry:'../index.html',files:{'index.html':'<p>Candidate</p>'}}})});assert.equal(response.status,400);assert.match((await response.json()).error,/Invalid HTML entrypoint/);assert.equal(store.list().length,0)}finally{await new Promise(resolve=>srv.close(resolve));store.close()}
});
test('file attachments automatically enter the workspace material library and can be removed',async()=>{
 const store=createStore(),{srv,url}=await server(store);let browser;
 try{
  browser=await launchBrowser({headless:true});const page=await browser.newPage();await page.goto(url);await page.getByRole('heading',{name:'Continue where you left off'}).waitFor();
  await page.locator('#source-files-input').setInputFiles({name:'Lecture notes.txt',mimeType:'text/plain',buffer:Buffer.from('The citric acid cycle produces electron carriers used by oxidative phosphorylation.')});
  await page.getByRole('button',{name:'Sources (1)'}).waitFor();assert.equal(store.searchDocuments(store.defaultWorkspaceId,'oxidative phosphorylation').length,1);
  await page.getByRole('button',{name:'Sources (1)'}).click();await page.getByRole('dialog',{name:'Sources'}).getByText('Lecture notes.txt',{exact:true}).waitFor();await page.getByRole('dialog',{name:'Sources'}).getByRole('button',{name:'Remove',exact:true}).click();await page.getByRole('button',{name:'Sources (0)'}).waitFor();assert.deepEqual(store.searchDocuments(store.defaultWorkspaceId,'oxidative phosphorylation'),[]);
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});
test('older running servers explain unavailable persistent indexing without breaking the start screen',async()=>{
 const store=createStore(),{srv,url}=await server(store);let browser;
 try{
  browser=await launchBrowser({headless:true});const page=await browser.newPage();await page.route('**/api/workspace/documents',route=>route.fulfill({status:404,contentType:'application/json',body:'{"error":"Not found"}'}));await page.goto(url);
  await page.getByRole('button',{name:'Sources unavailable'}).waitFor();await page.getByRole('button',{name:'Sources unavailable'}).click();await page.getByText(/Persistent indexing is unavailable until the updated local server is loaded/).waitFor();assert.equal(await page.getByRole('heading',{name:'What do you want to make possible?'}).count(),1);
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});
test('UI archive restore and command navigation',async()=>{
 const store=createStore(),experience=store.save({title:'Archive fixture',html:'<!doctype html><html><body><h1>Archive fixture</h1></body></html>',prompt:'Archive fixture'}),{srv,url}=await server(store);let browser;
 try{
  browser=await launchBrowser({headless:true});const page=await browser.newPage();await page.goto(url);await page.getByRole('heading',{name:'Continue where you left off'}).waitFor();
  await page.keyboard.press('Control+k');const search=page.locator('#command-search-input'),rows=page.locator('#command-results .command-row');await search.fill('');await rows.nth(1).waitFor();await search.press('ArrowDown');assert.equal(await rows.nth(0).evaluate(row=>row===document.activeElement),true);await page.keyboard.press('ArrowDown');assert.equal(await rows.nth(1).evaluate(row=>row===document.activeElement),true);await page.keyboard.press('Escape');
  await page.locator('#saved .saved-item').filter({hasText:'Archive fixture'}).click();await page.getByText('More',{exact:true}).click();await page.getByRole('button',{name:'Archive experience'}).click();await page.locator('#saved .library-empty').waitFor();
  await page.getByRole('button',{name:'Show archived'}).click();await page.locator('#saved .saved-item').filter({hasText:'Archive fixture'}).click();await page.getByText('No archived experiences').waitFor();assert.equal(store.listArchivedForWorkspace(store.defaultWorkspaceId).length,0);await page.getByRole('button',{name:'Show active'}).click();await page.locator('#saved .saved-item').filter({hasText:'Archive fixture'}).waitFor();assert.ok(store.listForWorkspace().some(item=>item.id===experience.id));
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});
test('HTTP and actual Chromium: arbitrary HTML, interaction, state on reopen, sandbox',async()=>{
 const store=createStore();const {srv,url}=await server(store);let browser;
 try{
 const absent=await fetch(url+'/api/generate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt:'something'})});assert.equal(absent.status,503);
 const html=example+'<output id="isolation"></output><output id="shared"></output><script>try{parent.document.body;isolation.textContent="unsafe"}catch{isolation.textContent="isolated"}fetch("/api/status").then(()=>isolation.textContent="network unsafe").catch(()=>{});window.infiniteBoardWorkspace.put("fixture","shared",{n:7}).then(()=>window.infiniteBoardWorkspace.get("fixture","shared")).then(row=>shared.textContent=row.value.n)</script>';
 const x=store.save({title:'Browser fixture',html});
 browser=await launchBrowser({headless:true});const page=await browser.newPage(),pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));await page.goto(url);await page.getByRole('button',{name:'Browser fixture'}).click();
  await page.waitForFunction(()=>[...document.querySelectorAll('iframe')].some(frame=>frame.src.includes('/preview/')));const frame=page.frames().find(candidate=>candidate.url().includes('/preview/'));assert.ok(frame,'experience preview frame exists');const increment=frame.getByRole('button',{name:'Increment'}),value=frame.locator('#value');await increment.evaluate(element=>new Promise((resolve,reject)=>{let attempts=0;const check=()=>{if(element.onclick)return resolve();if(++attempts>300)return reject(new Error('Experience did not finish initialization'));requestAnimationFrame(check)};check()}));await increment.click();await value.filter({hasText:/^1$/}).waitFor();await increment.click();await value.filter({hasText:/^2$/}).waitFor();const f=page.frameLocator('iframe');
  await f.locator('#value').waitFor();await f.locator('#shared').filter({hasText:'7'}).waitFor();assert.equal(await f.locator('#value').textContent(),'2');assert.equal(await f.locator('#isolation').textContent(),'isolated');assert.equal(store.getData(store.defaultWorkspaceId,'fixture','shared').value.n,7);
 await page.waitForFunction(async id=>(await (await fetch('/api/experiences/'+id)).json()).state.n===2,x.id);
 await page.getByRole('button',{name:'InfiniteBoard home'}).click();await page.getByRole('button',{name:'Browser fixture'}).click();await page.waitForFunction(()=>!!document.querySelector('iframe'));
 await f.locator('#value').waitFor();for(let i=0;i<30&&(await f.locator('#value').textContent())!=='2';i++)await new Promise(r=>setTimeout(r,50));
 assert.equal(await f.locator('#value').textContent(),'2');
 await page.getByText('More',{exact:true}).click();await page.getByRole('button',{name:'Inspect source'}).click();await page.locator('#editor').fill('<h1>Different layout</h1><script>window.board.ready.then(s=>document.body.append("State: "+s.n))</script>');await page.getByRole('button',{name:'Save revision'}).click();await f.getByRole('heading',{name:'Different layout'}).waitFor();assert.equal(store.read(x.id).state.n,2);assert.equal(store.read(x.id).history.length,2);
 await page.getByRole('button',{name:/Personal workspace/}).click();await page.getByLabel('New workspace').fill('Research space');await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByRole('button',{name:/Research space/}).waitFor();assert.equal(await page.getByText('Browser fixture',{exact:true}).count(),0);
 await page.getByRole('button',{name:/Research space/}).click();await page.getByLabel('Description').fill('Independent research experiences');await page.getByRole('button',{name:'Save workspace'}).click();assert.equal(store.listWorkspaces().find(workspace=>workspace.name==='Research space').description,'Independent research experiences');
 const generated='<!doctype html><html><head><title>Ambient fixture</title></head><body><h1>Ambient fixture</h1></body></html>';
 await page.route('**/api/generate/stream',async route=>{await new Promise(resolve=>setTimeout(resolve,150));await route.fulfill({status:200,contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'start'})+'\n\n'+'data: '+JSON.stringify({type:'phase',phase:'materializing',attempt:1,html:'<!doctype html><html><body><main><h1>Taking shape</h1><script>parent.document.body.dataset.unsafe=\"true\"</script></main></body></html>'})+'\n\n'+'data: '+JSON.stringify({type:'phase',phase:'building',attempt:1})+'\n\n'+'data: '+JSON.stringify({type:'complete',candidate:{title:'Ambient fixture',html:generated,prompt:'Make a quiet tool',context:{fixture:true}},model:'fixture'})+'\n\n'})});
 await page.evaluate(()=>{window.__sawPartial=false;new MutationObserver(()=>{if(document.querySelector('.partial-frame'))window.__sawPartial=true}).observe(document.querySelector('#surface'),{childList:true})});await page.locator('#prompt').fill('Make a quiet tool');await page.locator('#generate').click();await page.waitForFunction(()=>document.body.classList.contains('is-building'));await page.frameLocator('iframe').getByRole('heading',{name:'Ambient fixture'}).waitFor();
 const research=store.listWorkspaces().find(workspace=>workspace.name==='Research space');assert.equal(store.listForWorkspace(research.id).length,1);assert.equal(store.readForWorkspace(store.listForWorkspace(research.id)[0].id,research.id).context.fixture,true);assert.equal(await page.locator('body.is-building').count(),0);assert.equal(await page.evaluate(()=>window.__sawPartial),true);assert.equal(await page.locator('body[data-unsafe=true]').count(),0);assert.deepEqual(pageErrors,[]);
 await page.keyboard.press('Control+k');await page.locator('#command-search-input').fill('Browser fixture');await page.getByRole('button',{name:/Browser fixture/}).click();await page.frameLocator('iframe').getByRole('heading',{name:'Different layout'}).waitFor();assert.match(await page.getByRole('button',{name:/Personal workspace/}).textContent(),/Personal workspace/);
 }finally{await browser?.close();await new Promise(r=>srv.close(r));store.close()}
});

test('interactive candidate previews can read workspace context and services but cannot mutate them',async()=>{
 const store=createStore(),workspace=store.defaultWorkspaceId,serviceProject={
  entry:'index.html',
  files:{'index.html':'<!doctype html><html><body><h1>Ledger</h1></body></html>'},
  backend:{
   tables:[{name:'entries',columns:[{name:'id',type:'text',primaryKey:true},{name:'title',type:'text',notNull:true},{name:'amount',type:'real',notNull:true}]}],
   services:[{name:'ledger',functions:[
    {name:'add',input:{title:{type:'string'},amount:{type:'number'}},operation:{type:'insert',table:'entries',values:{title:'title',amount:'amount'}}},
    {name:'list',input:{},operation:{type:'select',table:'entries',columns:['id','title','amount'],limit:20}}
   ]}]
  }
 };
 const ledger=store.saveForWorkspace(workspace,{title:'Ledger',html:serviceProject.files['index.html'],prompt:'Track expenses',context:{},sourceTree:serviceProject});store.callWorkspaceService(workspace,ledger.id,'ledger','add',{title:'Rent',amount:900});const {srv,url}=await server(store);let browser;
 try{
  browser=await launchBrowser({headless:true});const page=await browser.newPage();await page.goto(url);
  const previewHtml='<!doctype html><html><body><output id="read"></output><output id="service"></output><output id="serviceWrite"></output><output id="write"></output><script>window.infiniteBoardWorkspace.manifest().then(async value=>{document.querySelector("#read").textContent=value.workspace.name;const service=value.services.find(item=>item.name==="ledger");const rows=await window.infiniteBoardWorkspace.services.call(service.id,"list",{});document.querySelector("#service").textContent=rows[0]?.title||"empty";await window.infiniteBoardWorkspace.services.call(service.id,"add",{title:"Preview write",amount:1}).then(()=>document.querySelector("#serviceWrite").textContent="wrote").catch(error=>document.querySelector("#serviceWrite").textContent=error.message)});window.infiniteBoardWorkspace.put("candidate","unsafe",{value:true}).then(()=>document.querySelector("#write").textContent="wrote").catch(error=>document.querySelector("#write").textContent=error.message)</script></body></html>';
  await page.evaluate(async html=>{const nonce=crypto.randomUUID(),response=await fetch('/api/preview',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({html,nonce,readOnly:true})}),preview=await response.json(),frame=document.createElement('iframe');frame.title='Candidate probe';frame.setAttribute('sandbox','allow-scripts');frame.src=preview.url;document.body.append(frame)},previewHtml);
  const candidate=page.frameLocator('iframe[title="Candidate probe"]');await candidate.locator('#read').filter({hasText:'Personal workspace'}).waitFor();await candidate.locator('#service').filter({hasText:'Rent'}).waitFor();await candidate.locator('#serviceWrite').filter({hasText:/403/}).waitFor();await candidate.locator('#write').filter({hasText:/read-only/}).waitFor();assert.equal(store.getData(workspace,'candidate','unsafe'),null);assert.equal(store.callWorkspaceService(workspace,ledger.id,'ledger','list',{}).length,1);
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});

test('direct thoughts persist by workspace and remain separate from revision history',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ib-thoughts-')),path=join(dir,'db.sqlite');let store=createStore(path);
 try{
  const a=store.defaultWorkspaceId,b=store.createWorkspace({name:'Other'}).id;
  const experience=store.saveForWorkspace(a,{title:'A working tool',html:'<h1>Tool</h1>',prompt:'Make a tool'});
  const thought=store.addThought(a,{prompt:'What does this mean?',response:'It means this.',experienceId:experience.id});
  assert.equal(store.listThoughts(a)[0].id,thought.id);assert.equal(store.listThoughts(a)[0].response,'It means this.');
  assert.equal(store.listThoughts(b).length,0);assert.equal(store.read(experience.id).history.length,1);
  assert.throws(()=>store.addThought(b,{prompt:'Cross-workspace',response:'No',experienceId:experience.id}),/not found/i);
  store.close();store=createStore(path);
  assert.equal(store.listThoughts(a)[0].prompt,'What does this mean?');
 }finally{store.close();rmSync(dir,{recursive:true,force:true})}
});

test('workspace thoughts API preserves response and denies cross-workspace access',async()=>{
 const store=createStore(),other=store.createWorkspace({name:'Other'}).id,{srv,url}=await server(store);
 try{
  const headers={'content-type':'application/json'},created=await fetch(url+'/api/workspace/thoughts',{method:'POST',headers,body:JSON.stringify({prompt:'How might this work?',response:'By connecting intentions.'})});
  assert.equal(created.status,201);const thought=await created.json();assert.equal(thought.response,'By connecting intentions.');
  const list=await fetch(url+'/api/workspace/thoughts');assert.equal((await list.json())[0].id,thought.id);
  const otherRead=await fetch(url+'/api/workspace/thoughts/'+thought.id,{headers:{'X-InfiniteBoard-Workspace':other}});assert.equal(otherRead.status,404);
  assert.equal((await fetch(url+'/api/workspace/thoughts/'+thought.id)).status,200);
 }finally{await new Promise(resolve=>srv.close(resolve));store.close()}
});

test('a follow-up receives workspace-scoped thoughts as bounded context',async()=>{
 const store=createStore(),other=store.createWorkspace({name:'Other'}).id,{srv,url}=await server(store);
 try{
  store.addThought(store.defaultWorkspaceId,{prompt:'I am comparing two paths',response:'The first path costs less.'});
  store.addThought(other,{prompt:'Private note',response:'Never cross workspace boundaries.'});
  const response=await fetch(url+'/api/context',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt:'How do these possibilities change?'})});
  assert.equal(response.status,200);const context=await response.json();
  assert.match(JSON.stringify(context.workspace.recentThoughts),/first path costs less/);
  assert.doesNotMatch(JSON.stringify(context.workspace.recentThoughts),/Never cross workspace boundaries/);
 }finally{await new Promise(resolve=>srv.close(resolve));store.close()}
});

test('follow-up chain stays bounded and cannot cross workspace boundaries',async()=>{
 const store=createStore(),other=store.createWorkspace({name:'Private'}).id,{srv,url}=await server(store);
 try{
  const a=store.defaultWorkspaceId,first=store.addThought(a,{prompt:'Compare route A and B',response:'Route A costs less.'});
  const second=store.addThought(a,{prompt:'What about speed?',response:'Route B is faster.',parentThoughtId:first.id});
  store.addThought(other,{prompt:'Private',response:'Private answer'});
  assert.deepEqual(store.thoughtChain(a,second.id).map(item=>item.prompt),['Compare route A and B','What about speed?']);
  assert.throws(()=>store.addThought(other,{prompt:'Steal context',response:'No',parentThoughtId:second.id}),/not found/i);
  assert.throws(()=>store.thoughtChain(other,second.id),/not found/i);
  const response=await fetch(url+'/api/context',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt:'Can this become interactive?',replyToThoughtId:second.id})});
  assert.equal(response.status,200);const context=await response.json();
  assert.deepEqual(context.workspace.recentThoughts.map(item=>item.prompt),['Compare route A and B','What about speed?']);
  assert.doesNotMatch(JSON.stringify(context.workspace.recentThoughts),/Private/);
 }finally{await new Promise(resolve=>srv.close(resolve));store.close()}
});

test('saving a direct response failure keeps the answer visible and the request intact',async()=>{
 const store=createStore(),{srv,url}=await server(store);let browser;
 try{
  browser=await launchBrowser({headless:true});const page=await browser.newPage();await page.goto(url);await page.getByRole('heading',{name:'What do you want to make possible?'}).waitFor();
  await page.route('**/api/generate/stream',route=>route.fulfill({status:200,contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'complete',response:'An answer worth keeping.',model:'fixture'})+'\n\n'}));
  await page.route('**/api/workspace/thoughts',route=>route.request().method()==='POST'?route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:'Storage unavailable'})}):route.continue());
  await page.locator('#prompt').fill('Help me decide');await page.locator('#generate').click();
  await page.getByText('An answer worth keeping.',{exact:true}).waitFor();
  assert.equal(await page.locator('#prompt').inputValue(),'Help me decide');
  assert.match(await page.locator('.response-continuation').textContent(),/Not saved/);
  assert.equal(store.listThoughts(store.defaultWorkspaceId).length,0);
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});

test('direct responses remain in the working surface for continued intention',async()=>{
 const store=createStore(),{srv,url}=await server(store);let browser;
 try{
  browser=await launchBrowser({headless:true});const page=await browser.newPage();await page.goto(url);await page.getByRole('heading',{name:'What do you want to make possible?'}).waitFor();
  await page.route('**/api/generate/stream',route=>route.fulfill({status:200,contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'start'})+'\n\n'+'data: '+JSON.stringify({type:'complete',response:'A direct answer that should remain part of the working board.',model:'fixture'})+'\n\n'}));
  await page.locator('#prompt').fill('Help me think through this question');await page.locator('#generate').click();
  await page.getByText('A direct answer that should remain part of the working board.',{exact:true}).waitFor();
  assert.equal(await page.locator('#operation-response-dialog[open]').count(),0);
  assert.equal(await page.locator('#surface .response-surface').count(),1);
  assert.equal(await page.locator('#prompt').isVisible(),true);
  assert.equal(store.list().length,0);
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});

test('a direct response is saved and can be reopened without making an app',async()=>{
 const store=createStore(),{srv,url}=await server(store);let browser;
 try{
  browser=await launchBrowser({headless:true});const page=await browser.newPage();await page.goto(url);await page.getByRole('heading',{name:'What do you want to make possible?'}).waitFor();
  await page.route('**/api/generate/stream',route=>route.fulfill({status:200,contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'complete',response:'An answer that continues later.',model:'fixture'})+'\n\n'}));
  await page.locator('#prompt').fill('What should I notice?');await page.locator('#generate').click();
  await page.getByText('An answer that continues later.',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('#prompt').value==='');
  assert.equal(store.listThoughts(store.defaultWorkspaceId).length,1);
  await page.reload();await page.getByText('What should I notice?',{exact:true}).click();
  await page.getByText('An answer that continues later.',{exact:true}).waitFor();
  assert.equal(store.list().length,0);
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});

test('reopened direct response formats emphasis safely without injecting markup',async()=>{
 const store=createStore(),thought=store.addThought(store.defaultWorkspaceId,{prompt:'Explain the risk',response:'A **bold** idea.\n\n<script>window.evil=true</script> stays text.'}),{srv,url}=await server(store);let browser;
 try{
  browser=await launchBrowser({headless:true});const page=await browser.newPage();await page.goto(url);
  await page.getByText('Explain the risk',{exact:true}).click();
  assert.equal(await page.locator('.response-answer strong').textContent(),'bold');
  assert.match(await page.locator('.response-answer').innerText(),/<script>window.evil=true<\/script>/);
  assert.equal(await page.locator('.response-answer script').count(),0);
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});


test('workspace inspection responses stay on the surface and persist without changing experiences',async()=>{
 const store=createStore(),fixture=store.save({title:'Existing',html:'<h1>Existing</h1>',prompt:'Create existing'}),{srv,url}=await server(store);let browser;
 try{
  browser=await launchBrowser({headless:true});const page=await browser.newPage();await page.goto(url);await page.locator('#saved .saved-item').filter({hasText:'Existing'}).click();
  await page.route('**/api/generate/stream',route=>route.fulfill({status:200,contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'complete',operation:{scope:'workspace',items:[],response:'The existing experience remains unchanged.'},model:'fixture'})+'\n\n'}));
  await page.locator('#prompt').fill('Explain the relationship without changing anything');await page.locator('#generate').click();
  await page.getByText('The existing experience remains unchanged.',{exact:true}).waitFor();
  assert.equal(await page.locator('#operation-response-dialog[open]').count(),0);
  assert.equal(store.read(fixture.id).history.length,1);assert.equal(store.listThoughts(store.defaultWorkspaceId).length,1);
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});

test('ordinary follow-up keeps the update action implicit and advanced actions available',async()=>{
 const store=createStore(),item=store.save({title:'The working app',html:'<h1>Working app</h1>',prompt:'Make a working app'}),{srv,url}=await server(store);let browser;
 try{
  browser=await launchBrowser({headless:true});const page=await browser.newPage();await page.goto(url);await page.locator('#saved .saved-item').filter({hasText:'The working app'}).click();
  await page.locator('#name').getByText('The working app').waitFor();
  assert.equal(await page.locator('#revision-mode').isVisible(),false);
  assert.equal(await page.locator('#generate').textContent(),'Send');
  await page.locator('#creation-options').evaluate(element=>element.open=true);
  assert.equal(await page.locator('#revision-mode').isVisible(),true);
  await page.locator('#revision-mode').selectOption('copy');
  assert.equal(await page.locator('#revision-mode').inputValue(),'copy');
  assert.equal(store.read(item.id).history.length,1);
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});

test('verified candidate remains reviewable and retryable after a temporary save failure',async()=>{
 const store=createStore(),{srv,url}=await server(store);let browser;
 try{
  browser=await launchBrowser({headless:true});const page=await browser.newPage();await page.goto(url);await page.getByRole('heading',{name:'Continue where you left off'}).waitFor();
  const candidate={title:'Recovered candidate',html:'<!doctype html><html><body><h1>Recovered candidate</h1><button>Works</button></body></html>',prompt:'Make a useful experience',context:{build:{verification:{ok:true}}}};
  await page.route('**/api/generate/stream',route=>route.fulfill({status:200,contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'start'})+'\n\n'+'data: '+JSON.stringify({type:'complete',candidate,model:'fixture'})+'\n\n'}));
  let rejectFirst=true;await page.route('**/api/experiences',route=>{if(route.request().method()==='POST'&&rejectFirst){rejectFirst=false;return route.fulfill({status:500,contentType:'application/json',body:'{"error":"Request failed"}'})}return route.continue()});
  await page.locator('#prompt').fill(candidate.prompt);await page.locator('#generate').click();await page.getByRole('button',{name:'Review unsaved candidate'}).waitFor();assert.equal(store.list().length,0);
  await page.getByRole('button',{name:'Review unsaved candidate'}).click();assert.match(await page.locator('#editor').inputValue(),/Recovered candidate/);await page.getByRole('button',{name:'Save revision'}).click();await page.frameLocator('iframe').getByRole('heading',{name:'Recovered candidate'}).waitFor();assert.equal(store.list().length,1);
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});

test('guided connections prepare a scoped request and source edits preserve multi-file projects',async()=>{
 const store=createStore(),project={entry:'index.html',files:{'index.html':'<!doctype html><html><head><title>Planner</title></head><body><h1>Planner</h1><script src="app.js"></script></body></html>','app.js':'document.body.dataset.ready="true";'}},compiled=await compileProject(project),planner=store.saveForWorkspace(store.defaultWorkspaceId,{title:'Planner',html:compiled.html,prompt:'Plan project tasks',context:{},sourceTree:compiled.source}),calendar=store.saveForWorkspace(store.defaultWorkspaceId,{title:'Calendar',html:'<!doctype html><html><body><h1>Calendar</h1></body></html>',prompt:'Schedule project events',context:{},sourceTree:{entry:'index.html',files:{'index.html':'<!doctype html><html><body><h1>Calendar</h1></body></html>'}}}),{srv,url}=await server(store);let browser;
 try{
  browser=await launchBrowser({headless:true});const page=await browser.newPage();await page.goto(url);await page.locator('#saved .saved-item').filter({hasText:'Planner'}).click();
  await page.getByText('More',{exact:true}).click();await page.getByRole('button',{name:'Connect with another app'}).click();const dialog=page.getByRole('dialog',{name:'Connect this experience'});await dialog.getByText('Calendar',{exact:true}).waitFor();await dialog.getByLabel('What should they do together?').fill('send approved tasks to the calendar');await dialog.getByRole('button',{name:'Continue in composer'}).click();
  assert.match(await page.locator('#prompt').inputValue(),/Connect Planner with Calendar/);assert.equal(await page.locator('#operation-scope').inputValue(),'selection');await page.getByText('2 selected',{exact:true}).waitFor();
  await page.getByText('More',{exact:true}).click();await page.getByRole('button',{name:'Inspect source'}).click();assert.equal(await page.getByLabel('Editable source · index.html').inputValue(),project.files['index.html']);await page.getByLabel('Editable source · index.html').fill(project.files['index.html'].replace('<h1>Planner</h1>','<h1>Planner plus</h1>'));await page.getByRole('button',{name:'Save revision'}).click();await page.frameLocator('iframe').getByRole('heading',{name:'Planner plus'}).waitFor();
  const saved=store.readForWorkspace(planner.id,store.defaultWorkspaceId);assert.equal(saved.sourceTree.files['app.js'],project.files['app.js']);assert.match(saved.sourceTree.files['index.html'],/Planner plus/);assert.equal(saved.state&&typeof saved.state,'object');assert.ok(store.readForWorkspace(calendar.id,store.defaultWorkspaceId));
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});


test('model document formats: structured JSON, fenced HTML, raw document, invalid output',async()=>{
 const {parseGeneratedExperience}=await import('../server.mjs');
 const document='<!doctype html><html><head><title>Orbit</title></head><body><button>Play</button></body></html>';
 assert.equal(parseGeneratedExperience(JSON.stringify({title:'Orbit',html:document})).html,document);
 assert.equal(parseGeneratedExperience(('~~~html\n'+document+'\n~~~').replaceAll('~',String.fromCharCode(96))).html,document);
 assert.equal(parseGeneratedExperience(document).title,'Orbit');
 assert.throws(()=>parseGeneratedExperience('unfinished <html>'),/valid JSON/);
});
