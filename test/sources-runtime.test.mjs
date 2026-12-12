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
   const response=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':workspace},body:JSON.stringify({html:appHtml,nonce:randomUUID(),experienceId:saved.id})});assert.equal(response.status,200);const preview=await response.json();const page=await fetch(url+preview.url);const content=await page.text();assert.equal(page.status,200);assert.match(content,/sources/);assert.match(content,/late-record/);
    const browserPreview=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':workspace},body:JSON.stringify({html:appHtml,nonce:randomUUID(),experienceId:saved.id})}).then(response=>response.json());const browser=await launchBrowser({headless:true});try{const tab=await browser.newPage();await tab.goto(url);await tab.evaluate(path=>{const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts');frame.src=path;document.body.append(frame)},browserPreview.url);const sourceFrame=tab.frameLocator('iframe');await sourceFrame.locator('#source-result').waitFor({state:'visible'});assert.equal(await sourceFrame.locator('#source-result').textContent(),'late-record')}finally{await browser.close()}
   const revisionSources=[{name:'new.csv',type:'text/csv',text:'id\nnew-upload'}];const revised=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':workspace},body:JSON.stringify({html:'<h1>test</h1>',nonce:randomUUID(),experienceId:saved.id,sourceFiles:revisionSources})});const revisedPage=await fetch(url+(await revised.json()).url);const revisedHtml=await revisedPage.text();assert.match(revisedHtml,/new-upload/);assert.doesNotMatch(revisedHtml,/late-record/);
  const denied=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':other},body:JSON.stringify({html:'<h1>test</h1>',nonce:randomUUID(),experienceId:saved.id})});assert.equal(denied.status,404);
  const unscoped=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({html:'<h1>test</h1>',nonce:randomUUID(),sourceFiles:[{name:'x',text:'y'}]})});assert.equal(unscoped.status,200);const bare=await (await fetch(url+(await unscoped.json()).url)).text();assert.match(bare,/sources/);
 }finally{await new Promise(resolve=>server.close(resolve));store.close()}
});
