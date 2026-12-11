import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from '@playwright/test';
import {createStore} from '../store.mjs';
import {contextPacket,spans} from '../context.mjs';
import {createApp} from '../server.mjs';
const example='<h1>Counter</h1><button id="inc">Increment</button><output id="value">0</output><script>window.board.ready.then(s=>{let n=s.n||0;value.textContent=n;inc.onclick=()=>{value.textContent=++n;window.board.save({n})}})</script>';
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
 const result=await contextPacket(prompt,[{name:'photon source',description:'lab',authorized:true,scope:'read',retrieve:()=>[{text:'a fact',source:'fixture:1'}]},{name:'other',description:'',authorized:true,scope:'read',retrieve:()=>{throw Error('offline')}},{name:'private',description:'photon',authorized:false,scope:'read',retrieve:()=>{forbidden=true;return[]}}],{maxQueries:2,maxNodes:10});
 assert.equal(result.originalPrompt,prompt);for(const span of spans(prompt))assert.equal(prompt.slice(span.start,span.end),span.text);assert.equal(forbidden,false);assert.equal(result.evidence[0].source,'fixture:1');assert.ok(result.graph.nodes.some(node=>node.attributes?.type==='evidence'&&node.attributes?.source==='fixture:1'));assert.equal(result.failures.length,1);assert.ok(result.budget.nodes<=10);
});
async function server(store,env={}){const srv=createApp(store,env).listen(0,'127.0.0.1');await once(srv,'listening');return {srv,url:'http://127.0.0.1:'+srv.address().port}}
test('UI archive restore and command navigation',async()=>{
 const store=createStore(),experience=store.save({title:'Archive fixture',html:'<!doctype html><html><body><h1>Archive fixture</h1></body></html>',prompt:'Archive fixture'}),{srv,url}=await server(store);let browser;
 try{
  browser=await chromium.launch({headless:true});const page=await browser.newPage();await page.goto(url);await page.getByRole('heading',{name:'Continue where you left off'}).waitFor();
  await page.keyboard.press('Control+k');const search=page.locator('#command-search-input'),rows=page.locator('#command-results .command-row');await search.fill('');await rows.nth(1).waitFor();await search.press('ArrowDown');assert.equal(await rows.nth(0).evaluate(row=>row===document.activeElement),true);await page.keyboard.press('ArrowDown');assert.equal(await rows.nth(1).evaluate(row=>row===document.activeElement),true);await page.keyboard.press('Escape');
  await page.getByRole('button',{name:/Archive fixture/}).click();await page.getByText('Controls',{exact:true}).click();await page.getByRole('button',{name:'Archive experience'}).click();await page.locator('#saved .library-empty').waitFor();
  await page.getByRole('button',{name:'Show archived'}).click();await page.getByRole('button',{name:/Archive fixture/}).click();await page.getByText('No archived experiences').waitFor();assert.equal(store.listArchivedForWorkspace(store.defaultWorkspaceId).length,0);await page.getByRole('button',{name:'Show active'}).click();await page.getByRole('button',{name:/Archive fixture/}).waitFor();assert.ok(store.listForWorkspace().some(item=>item.id===experience.id));
 }finally{await browser?.close();await new Promise(resolve=>srv.close(resolve));store.close()}
});
test('HTTP and actual Chromium: arbitrary HTML, interaction, state on reopen, sandbox',async()=>{
 const store=createStore();const {srv,url}=await server(store);let browser;
 try{
 const absent=await fetch(url+'/api/generate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt:'something'})});assert.equal(absent.status,503);
 const html=example+'<output id="isolation"></output><output id="shared"></output><script>try{parent.document.body;isolation.textContent="unsafe"}catch{isolation.textContent="isolated"}fetch("/api/status").then(()=>isolation.textContent="network unsafe").catch(()=>{});window.infiniteBoardWorkspace.put("fixture","shared",{n:7}).then(()=>window.infiniteBoardWorkspace.get("fixture","shared")).then(row=>shared.textContent=row.value.n)</script>';
 const x=store.save({title:'Browser fixture',html});
 browser=await chromium.launch({headless:true});const page=await browser.newPage(),pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));await page.goto(url);await page.getByRole('button',{name:'Browser fixture'}).click();
 const f=page.frameLocator('iframe'),increment=f.getByRole('button',{name:'Increment'}),value=f.locator('#value');await increment.evaluate(element=>new Promise(resolve=>{const check=()=>element.onclick?resolve():requestAnimationFrame(check);check()}));await increment.click();await value.filter({hasText:/^1$/}).waitFor();await increment.click();await value.filter({hasText:/^2$/}).waitFor();
  await f.locator('#value').waitFor();await f.locator('#shared').filter({hasText:'7'}).waitFor();assert.equal(await f.locator('#value').textContent(),'2');assert.equal(await f.locator('#isolation').textContent(),'isolated');assert.equal(store.getData(store.defaultWorkspaceId,'fixture','shared').value.n,7);
 await page.waitForFunction(async id=>(await (await fetch('/api/experiences/'+id)).json()).state.n===2,x.id);
 await page.getByRole('button',{name:'InfiniteBoard home'}).click();await page.getByRole('button',{name:'Browser fixture'}).click();await page.waitForFunction(()=>!!document.querySelector('iframe'));
 await f.locator('#value').waitFor();for(let i=0;i<30&&(await f.locator('#value').textContent())!=='2';i++)await new Promise(r=>setTimeout(r,50));
 assert.equal(await f.locator('#value').textContent(),'2');
 await page.getByText('Controls',{exact:true}).click();await page.getByRole('button',{name:'Inspect source'}).click();await page.locator('#editor').fill('<h1>Different layout</h1><script>window.board.ready.then(s=>document.body.append("State: "+s.n))</script>');await page.getByRole('button',{name:'Save revision'}).click();await f.getByRole('heading',{name:'Different layout'}).waitFor();assert.equal(store.read(x.id).state.n,2);assert.equal(store.read(x.id).history.length,2);
 await page.getByRole('button',{name:/Personal workspace/}).click();await page.getByLabel('New workspace').fill('Research space');await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByRole('button',{name:/Research space/}).waitFor();assert.equal(await page.getByText('Browser fixture',{exact:true}).count(),0);
 await page.getByRole('button',{name:/Research space/}).click();await page.getByLabel('Description').fill('Independent research experiences');await page.getByRole('button',{name:'Save workspace'}).click();assert.equal(store.listWorkspaces().find(workspace=>workspace.name==='Research space').description,'Independent research experiences');
 const generated='<!doctype html><html><head><title>Ambient fixture</title></head><body><h1>Ambient fixture</h1></body></html>';
 await page.route('**/api/generate/stream',async route=>{await new Promise(resolve=>setTimeout(resolve,150));await route.fulfill({status:200,contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'start'})+'\n\n'+'data: '+JSON.stringify({type:'phase',phase:'materializing',attempt:1,html:'<!doctype html><html><body><main><h1>Taking shape</h1><script>parent.document.body.dataset.unsafe=\"true\"</script></main></body></html>'})+'\n\n'+'data: '+JSON.stringify({type:'phase',phase:'building',attempt:1})+'\n\n'+'data: '+JSON.stringify({type:'complete',candidate:{title:'Ambient fixture',html:generated,prompt:'Make a quiet tool',context:{fixture:true}},model:'fixture'})+'\n\n'})});
 await page.evaluate(()=>{window.__sawPartial=false;new MutationObserver(()=>{if(document.querySelector('.partial-frame'))window.__sawPartial=true}).observe(document.querySelector('#surface'),{childList:true})});await page.locator('#prompt').fill('Make a quiet tool');await page.locator('#generate').click();await page.waitForFunction(()=>document.body.classList.contains('is-building'));await page.frameLocator('iframe').getByRole('heading',{name:'Ambient fixture'}).waitFor();
 const research=store.listWorkspaces().find(workspace=>workspace.name==='Research space');assert.equal(store.listForWorkspace(research.id).length,1);assert.equal(store.readForWorkspace(store.listForWorkspace(research.id)[0].id,research.id).context.fixture,true);assert.equal(await page.locator('body.is-building').count(),0);assert.equal(await page.evaluate(()=>window.__sawPartial),true);assert.equal(await page.locator('body[data-unsafe=true]').count(),0);assert.deepEqual(pageErrors,[]);
 await page.keyboard.press('Control+k');await page.locator('#command-search-input').fill('Browser fixture');await page.getByRole('button',{name:/Browser fixture/}).click();await page.frameLocator('iframe').getByRole('heading',{name:'Different layout'}).waitFor();assert.match(await page.getByRole('button',{name:/Personal workspace/}).textContent(),/Personal workspace/);
 }finally{await browser?.close();await new Promise(r=>srv.close(r));store.close()}
});


test('model document formats: structured JSON, fenced HTML, raw document, invalid output',async()=>{
 const {parseGeneratedExperience}=await import('../server.mjs');
 const document='<!doctype html><html><head><title>Orbit</title></head><body><button>Play</button></body></html>';
 assert.equal(parseGeneratedExperience(JSON.stringify({title:'Orbit',html:document})).html,document);
 assert.equal(parseGeneratedExperience(('~~~html\n'+document+'\n~~~').replaceAll('~',String.fromCharCode(96))).html,document);
 assert.equal(parseGeneratedExperience(document).title,'Orbit');
 assert.throws(()=>parseGeneratedExperience('unfinished <html>'),/valid JSON/);
});
