import test from 'node:test';
import assert from 'node:assert/strict';
import {createSourcesAPI,sourcesBootstrap} from '../d1-sources-api.mjs';
import {createStore} from '../store.mjs';
import {createApp} from '../server.mjs';
import {verifyExperience} from '../lib/browser-verifier.mjs';
import {launchBrowser} from '../lib/browser-launcher.mjs';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';

test('source API reads and aggregates complete quoted CSV, including late rows',async()=>{
 const rows=Array.from({length:1200},(_,i)=>`${i+1},"row ${i+1}",${i+1}`);rows.push('1201,"late, quoted record",9999');
 const api=createSourcesAPI([{name:'records.csv',type:'text/csv',text:'id,label,value\n'+rows.join('\n')}]);
 assert.equal((await api.csv('records.csv')).length,1201);assert.equal(await api.aggregate('records.csv','value','SUM'),(1200*1201)/2+9999);
 assert.deepEqual((await api.filter('records.csv',r=>r.id==='1201'))[0],{id:'1201',label:'late, quoted record',value:'9999'});
 assert.equal((await api.query('late, quoted')).length,1);assert.equal(await api.aggregate('records.csv','value','COUNT'),1201);
});
test('source API does not silently cap complete CSV access',async()=>{
 const count=50005,rows=Array.from({length:count},(_,i)=>String(i+1)),api=createSourcesAPI([{name:'all.csv',type:'text/csv',text:'id\n'+rows.join('\n')}]);
 assert.equal((await api.csv('all.csv')).length,count);assert.equal((await api.filter('all.csv',row=>row.id===String(count))).length,1);assert.equal(await api.aggregate('all.csv','id','SUM'),count*(count+1)/2);
});
test('source query returns every match unless explicitly limited',async()=>{
 const count=1205,api=createSourcesAPI([{name:'repeated.log',text:'token\n'.repeat(count)}]);
 assert.equal((await api.query('token')).length,count);assert.equal((await api.query(/token/i)).length,count);assert.equal((await api.query('token',{limit:7})).length,7);await assert.rejects(api.query(7),/string or RegExp/);
});
test('source bootstrap is executable and does not break existing board methods or escape script tags',()=>{
 const html='</script><script>alert(1)</script>',script=sourcesBootstrap([{name:'x.txt',text:html}]);assert.doesNotMatch(script,/<\/script/i);
 const window={board:Object.freeze({ready:Promise.resolve({x:1}),save:()=>1})};assert.equal(Object.isFrozen(createSourcesAPI([{name:'x.txt',text:html}])),true);
 assert.equal(typeof window.board.save,'function');assert.equal(typeof createSourcesAPI([{name:'x.txt',text:html}]).read,'function');
});
test('isolated browser verifier executes generated source queries inside the experience sandbox',async()=>{
 const sourceFiles=[{name:'records.csv',type:'text/csv',text:'id,value\n1,4\n2,9\n3,11'}];
 const html='<!doctype html><html><body><output id="result"></output><script>Promise.all([window.board.sources.aggregate("records.csv","value","SUM"),window.board.sources.filter("records.csv",row=>row.id==="3")]).then(([sum,rows])=>result.textContent=sum+" | "+rows[0]?.value)</script></body></html>';
 const result=await verifyExperience(html,{sourceFiles});
 assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.summary.text,'24 | 11');
});
test('preview binds full sources to the authorized experience and rejects cross-workspace identifiers',async()=>{
 const store=createStore(),workspace=store.defaultWorkspaceId,other=store.createWorkspace({name:'Private'}).id;
 const appHtml='<!doctype html><html><body><output id="source-result"></output><script>window.board.sources.read("records.csv").then(file=>document.querySelector("#source-result").textContent=file.text.trim().split("\\n").at(-1))</script></body></html>';
  const saved=store.saveForWorkspace(workspace,{title:'Source experience',html:appHtml,prompt:'Inspect source',state:{n:2},context:{sourceFiles:[{name:'records.csv',type:'text/csv',text:'id\nlate-record'}]}});
 const server=createApp(store,{}, {contextDiscovery:{discover:async()=>({capabilities:[],failures:[],servers:[]})}}).listen(0,'127.0.0.1');await once(server,'listening');const url='http://127.0.0.1:'+server.address().port;
 try{
    const response=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':workspace},body:JSON.stringify({html:appHtml,nonce:randomUUID(),experienceId:saved.id})});assert.equal(response.status,200);const preview=await response.json();const page=await fetch(url+preview.url);const content=await page.text();assert.equal(page.status,200);assert.match(content,/sources/);assert.doesNotMatch(content,/late-record/);assert.match(content,/storageKey/);
   const browser=await launchBrowser({headless:true});try{const tab=await browser.newPage();await tab.goto(url);const bootPreview=await tab.evaluate(async input=>{const response=await fetch('/api/preview',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)});if(!response.ok)throw new Error('Preview request failed '+response.status);return response.json()},{html:appHtml,nonce:randomUUID(),experienceId:saved.id});await tab.evaluate(path=>{const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts');frame.src=path;document.body.append(frame)},bootPreview.url);const sourceFrame=tab.frameLocator('iframe');await sourceFrame.locator('#source-result').waitFor({state:'visible'});await assert.doesNotReject(()=>sourceFrame.locator('#source-result').filter({hasText:'late-record'}).waitFor({timeout:5000}));assert.equal(await sourceFrame.locator('#source-result').textContent(),'late-record')}finally{await browser.close()}
    const revisionSources=[{name:'new.csv',type:'text/csv',text:'id\nnew-upload'}];const revised=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':workspace},body:JSON.stringify({html:'<h1>test</h1>',nonce:randomUUID(),experienceId:saved.id,sourceFiles:revisionSources})});const revisedPage=await fetch(url+(await revised.json()).url);const revisedHtml=await revisedPage.text();assert.doesNotMatch(revisedHtml,/new-upload/);assert.doesNotMatch(revisedHtml,/late-record/);
  const denied=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':other},body:JSON.stringify({html:'<h1>test</h1>',nonce:randomUUID(),experienceId:saved.id})});assert.equal(denied.status,404);
  const unscoped=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({html:'<h1>test</h1>',nonce:randomUUID(),sourceFiles:[{name:'x',text:'y'}]})});assert.equal(unscoped.status,200);const bare=await (await fetch(url+(await unscoped.json()).url)).text();assert.match(bare,/sources/);
 }finally{await new Promise(resolve=>server.close(resolve));store.close()}
});
test('generated candidates retain only source references in revision context and preserve complete runtime access',async()=>{
 const workspaceStore=createStore(),workspace=workspaceStore.defaultWorkspaceId,rows=Array.from({length:52000},(_,index)=>`${index+1},${index===51999?'late-row':`row-${index+1}`}`),file={name:'large.csv',type:'text/csv',size:Buffer.byteLength('id,label\n'+rows.join('\n')),text:'id,label\n'+rows.join('\n')};
 const server=createApp(workspaceStore,{INFINITEBOARD_MODEL_URL:'http://fixture.invalid/v1',INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture'},{contextDiscovery:{discover:async()=>({capabilities:[],failures:[],servers:[]})},complete:async(_messages,{onActivity})=>{onActivity({phase:'fixture-complete'});return {title:'Data explorer',html:'<!doctype html><html><body><output id="late"></output><script>window.board.sources.filter("large.csv",row=>row.label==="late-row").then(rows=>document.querySelector("#late").textContent=rows[0]?.id)</script></body></html>',model:'fixture',elapsedMs:1}},verifyExperience:async(html,{sourceFiles})=>{const api=createSourcesAPI(sourceFiles);assert.equal((await api.filter('large.csv',row=>row.label==='late-row'))[0].id,'52000');return {ok:true,errors:[],interactionFailures:[],summary:{text:'52000'}}}}).listen(0,'127.0.0.1');await once(server,'listening');const url='http://127.0.0.1:'+server.address().port;
 try{
   const response=await fetch(url+'/api/generate',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':workspace},body:JSON.stringify({prompt:'Explore every record',sourceFiles:[file]})}),result=await response.json();assert.equal(response.status,200);const refs=result.candidate.context.sourceFiles;assert.equal(refs.length,1);assert.equal(refs[0].name,'large.csv');assert.ok(refs[0].storageKey);assert.equal(Object.hasOwn(refs[0],'text'),false);assert.ok(Buffer.byteLength(JSON.stringify(refs))<1000);
  const saved=workspaceStore.saveForWorkspace(workspace,{title:result.candidate.title,html:result.candidate.html,prompt:'Explore every record',context:result.candidate.context}),previewResponse=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':workspace},body:JSON.stringify({html:'<h1>reference only</h1>',nonce:randomUUID(),experienceId:saved.id})}),preview=await previewResponse.json(),previewHtml=await fetch(url+preview.url).then(r=>r.text());assert.equal(previewResponse.status,200);assert.match(previewHtml,/storageKey/);assert.doesNotMatch(previewHtml,/"text":"id,label/);assert.ok(Buffer.byteLength(previewHtml)<100000);
 }finally{await new Promise(resolve=>server.close(resolve));workspaceStore.close()}
});
