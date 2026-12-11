import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compileProject} from '../lib/project.mjs';
import {buildExperience} from '../lib/builder.mjs';
import {parseGeneratedExperience} from '../provider-parser.mjs';
import {createStore} from '../store.mjs';
import {createApp} from '../server.mjs';
import {createWorkspaceBackendRuntime} from '../lib/backend.mjs';

const backend={tables:[{name:'entries',columns:[{name:'id',type:'text',primaryKey:true},{name:'title',type:'text',notNull:true},{name:'amount',type:'real',notNull:true}]}],services:[{name:'ledger',description:'Persistent income and expense entries',functions:[{name:'add',input:{title:{type:'string',maxLength:100},amount:{type:'number'}},operation:{type:'insert',table:'entries',values:{title:'title',amount:'amount'}}},{name:'list',input:{},operation:{type:'select',table:'entries',columns:['id','title','amount'],orderBy:[{column:'title'}],limit:20}},{name:'search',input:{query:{type:'string',maxLength:100}},operation:{type:'select',table:'entries',columns:['id','title','amount'],where:[{column:'title',param:'query',operator:'contains'}],limit:20}},{name:'raise',input:{threshold:{type:'number'},amount:{type:'number'}},operation:{type:'update',table:'entries',values:{amount:'amount'},where:[{column:'amount',param:'threshold',operator:'gt'}],limit:100}},{name:'count',input:{},operation:{type:'aggregate',table:'entries',aggregates:[{fn:'count',column:'id',as:'total'}]}}]}]};
const project=(html,definition)=>({entry:'index.html',files:{'index.html':html},...(definition?{backend:definition}:{})});
async function start(store){const server=createApp(store,{}).listen(0,'127.0.0.1');await once(server,'listening');return {server,url:'http://127.0.0.1:'+server.address().port}}

test('generated workspace services persist, compose across apps and remain workspace-isolated',async()=>{
 assert.deepEqual(parseGeneratedExperience(JSON.stringify({title:'Ledger',project:project('<h1>Ledger</h1>',backend)})).project.backend,backend);
 const built=await buildExperience({prompt:'Track my expenses',context:{},complete:async()=>({title:'Ledger',project:project('<!doctype html><html><body><h1>Ledger</h1></body></html>',backend)}),verify:async html=>({ok:true,errors:[],htmlLength:html.length})});
 assert.equal(built.source.backend.services[0].name,'ledger');
 const dir=mkdtempSync(join(tmpdir(),'ib-backend-')),path=join(dir,'board.sqlite');let store=createStore(path),server,url;
 try{
  const ledgerProject=await compileProject(project('<!doctype html><html><body><h1>Ledger service</h1></body></html>',backend));
  const ledger=store.saveForWorkspace(store.defaultWorkspaceId,{title:'Ledger',html:ledgerProject.html,prompt:'Track simple transactions',context:{},sourceTree:ledgerProject.source});
  const consumerHtml='<!doctype html><html><body><h1>Monthly summary</h1><output id="result">Loading</output><script>window.infiniteBoardWorkspace.manifest().then(async manifest=>{const service=manifest.services.find(item=>item.name==="ledger");if(!service)throw Error("ledger service missing");await window.infiniteBoardWorkspace.services.call(service.id,"add",{title:"March rent",amount:1250});const rows=await window.infiniteBoardWorkspace.services.call(service.id,"list",{});document.querySelector("#result").textContent=rows.map(row=>row.title+" $"+row.amount).join(", ")})</script></body></html>';
  const consumerProject=await compileProject(project(consumerHtml));
  const consumer=store.saveForWorkspace(store.defaultWorkspaceId,{title:'Monthly summary',html:consumerProject.html,prompt:'Summarize my recurring costs',context:{},sourceTree:consumerProject.source});
  assert.equal(store.readForWorkspace(ledger.id,store.defaultWorkspaceId).sourceTree.backend.services[0].name,'ledger');
  assert.equal(store.callWorkspaceService(store.defaultWorkspaceId,consumer.id,ledger.id+':ledger','add',{title:'Books',amount:40}).changes,1);
  assert.equal(store.callWorkspaceService(store.defaultWorkspaceId,ledger.id,'ledger','list',{}).length,1);
  assert.equal(store.callWorkspaceService(store.defaultWorkspaceId,consumer.id,ledger.id+':ledger','search',{query:"' OR 1=1 --"}).length,0);
  for(let index=0;index<101;index++)store.callWorkspaceService(store.defaultWorkspaceId,ledger.id,'ledger','add',{title:'Bulk '+index,amount:index+1});
  assert.equal(store.callWorkspaceService(store.defaultWorkspaceId,ledger.id,'ledger','raise',{threshold:-1,amount:777}).changes,100);
  assert.equal(store.callWorkspaceService(store.defaultWorkspaceId,ledger.id,'ledger','count',{})[0].total,102);
  const nextBackend=structuredClone(backend);nextBackend.tables[0].columns.push({name:'category',type:'text',notNull:true,default:'other'});
  const nextProject=await compileProject(project('<!doctype html><html><body><h1>Ledger service v2</h1></body></html>',nextBackend));
  store.saveForWorkspace(store.defaultWorkspaceId,{experience:ledger.id,expectedRevision:ledger.revision,title:'Ledger',html:nextProject.html,prompt:'Add categories',context:{},sourceTree:nextProject.source});
  assert.equal(store.callWorkspaceService(store.defaultWorkspaceId,consumer.id,ledger.id+':ledger','list',{})[0].title,'Books');
  const fork=store.forkForWorkspace(ledger.id,store.defaultWorkspaceId);assert.equal(store.callWorkspaceService(store.defaultWorkspaceId,fork.id,'ledger','count',{})[0].total,102);store.callWorkspaceService(store.defaultWorkspaceId,fork.id,'ledger','add',{title:'Fork only',amount:1});assert.equal(store.callWorkspaceService(store.defaultWorkspaceId,fork.id,'ledger','count',{})[0].total,103);assert.equal(store.callWorkspaceService(store.defaultWorkspaceId,ledger.id,'ledger','count',{})[0].total,102);
  store.restoreForWorkspace(ledger.id,ledger.revision,store.defaultWorkspaceId);
  assert.equal(store.readForWorkspace(ledger.id,store.defaultWorkspaceId).sourceTree.backend.tables[0].columns.length,3);
  store.close();store=createStore(path);
  assert.equal(store.readForWorkspace(ledger.id,store.defaultWorkspaceId).sourceTree.files['index.html'].includes('Ledger service'),true);
  assert.equal(store.callWorkspaceService(store.defaultWorkspaceId,consumer.id,ledger.id+':ledger','list',{})[0].title,'Books');
  const isolated=store.createWorkspace({name:'Separate'}),isolatedProject=await compileProject(project('<!doctype html><html><body><h1>Private</h1></body></html>',backend)),other=store.saveForWorkspace(isolated.id,{title:'Private ledger',html:isolatedProject.html,prompt:'Private ledger',context:{},sourceTree:isolatedProject.source});
  assert.equal(store.callWorkspaceService(isolated.id,other.id,'ledger','list',{}).length,0);
  assert.throws(()=>store.callWorkspaceService(isolated.id,other.id,ledger.id+':ledger','list',{}),/Workspace service not found/);
  ({server,url}=await start(store));
  const workspace=store.defaultWorkspaceId,preview=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':workspace},body:JSON.stringify({html:'<p>capability probe</p>',nonce:randomUUID(),experienceId:consumer.id})}).then(response=>response.json());
  const called=await fetch(url+'/api/workspace/services/call',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({session:preview.serviceSession,service:ledger.id+':ledger',func:'list',input:{}})});
  assert.equal(called.status,200);assert.equal((await called.json())[0].title,'Books');
  const candidatePreview=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':workspace},body:JSON.stringify({html:'<p>candidate</p>',nonce:randomUUID(),readOnly:true})}).then(response=>response.json());
  const candidateRead=await fetch(url+'/api/workspace/services/call',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({session:candidatePreview.serviceSession,service:ledger.id+':ledger',func:'list',input:{}})});
  assert.equal(candidateRead.status,200);assert.equal((await candidateRead.json())[0].title,'Books');
  const candidateWrite=await fetch(url+'/api/workspace/services/call',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({session:candidatePreview.serviceSession,service:ledger.id+':ledger',func:'add',input:{title:'Preview must not save',amount:1}})});
  assert.equal(candidateWrite.status,403);assert.equal(store.callWorkspaceService(workspace,consumer.id,ledger.id+':ledger','count',{})[0].total,102);
  const foreign=await fetch(url+'/api/workspace/services/call',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({session:randomUUID(),service:ledger.id+':ledger',func:'list',input:{}})});assert.equal(foreign.status,401);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));store.close();rmSync(dir,{recursive:true,force:true})}
});

test('backend schema publication can be staged and rolled back with its source revision',()=>{
 const runtime=createWorkspaceBackendRuntime(':memory:');
 try{
  const staged=runtime.prepare('workspace-default',[{owner:'11111111-1111-4111-8111-111111111111',manifest:backend}]);
  assert.ok(staged.changes.get('11111111-1111-4111-8111-111111111111').some(change=>change.change==='create-table'));staged.rollback();
  const reapplied=runtime.apply('workspace-default','11111111-1111-4111-8111-111111111111',backend);
  assert.ok(reapplied.some(change=>change.change==='create-table'));
 }finally{runtime.close()}
});

test('persistent backend schema and source revisions share one atomic SQLite commit',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ib-publish-')),path=join(dir,'board.sqlite'),store=createStore(path),workspace=store.defaultWorkspaceId,owner='33333333-3333-4333-8333-333333333333',source=project('<!doctype html><html><body><h1>Atomic</h1></body></html>',backend);
 const backendPath=join(dir,'workspaces',createHash('sha256').update(workspace).digest('hex').slice(0,32)+'.sqlite');
 try{
  const runtime=createWorkspaceBackendRuntime(path),sourceDb=new DatabaseSync(path);
  try{
   assert.throws(()=>runtime.publish(workspace,[{owner,manifest:backend}],sourceDb,(connection,schema)=>{connection.prepare(`INSERT INTO ${schema}.experiences(id,title,active,updated) VALUES(?,?,NULL,?)`).run(owner,'Atomic failure',Date.now());throw new Error('injected source publication failure')}),/injected source publication failure/);
   assert.equal(store.listForWorkspace(workspace).some(item=>item.title==='Atomic failure'),false);
   const db=new DatabaseSync(backendPath);try{assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name GLOB 'ib_*'").get().n,0)}finally{db.close()}
  }finally{runtime.close();sourceDb.close()}
  const saved=store.saveForWorkspace(workspace,{title:'Atomic',html:source.files['index.html'],prompt:'Atomic save',context:{},sourceTree:source});
  assert.equal(store.readForWorkspace(saved.id,workspace).sourceTree.backend.services[0].name,'ledger');
 }finally{store.close();rmSync(dir,{recursive:true,force:true})}
});

test('candidate previews can read workspace services but cannot mutate through them',async()=>{
 const store=createStore(),workspace=store.defaultWorkspaceId,ledger=store.saveForWorkspace(workspace,{title:'Ledger',html:'<main>Ledger</main>',prompt:'Track spending',context:{},sourceTree:project('<main>Ledger</main>',backend)});let server;
 try{
  store.callWorkspaceService(workspace,ledger.id,'ledger','add',{title:'Rent',amount:900});
  ({server}=await start(store));
  const preview=await fetch('http://127.0.0.1:'+server.address().port+'/api/preview',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':workspace},body:JSON.stringify({html:'<p>candidate</p>',nonce:randomUUID(),readOnly:true})}).then(response=>response.json());
  const read=await fetch('http://127.0.0.1:'+server.address().port+'/api/workspace/services/call',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({session:preview.serviceSession,service:ledger.id+':ledger',func:'list',input:{}})});
  assert.equal(read.status,200);assert.equal((await read.json())[0].title,'Rent');
  const write=await fetch('http://127.0.0.1:'+server.address().port+'/api/workspace/services/call',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({session:preview.serviceSession,service:ledger.id+':ledger',func:'add',input:{title:'Preview write',amount:1}})});
  assert.equal(write.status,403);assert.equal(store.callWorkspaceService(workspace,ledger.id,'ledger','count',{})[0].total,1);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));store.close()}
});
