import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStore} from '../store.mjs';
import {createApp} from '../server.mjs';

async function listen(store,port=0){const srv=createApp(store).listen(port,'127.0.0.1');await once(srv,'listening');return {srv,url:'http://127.0.0.1:'+srv.address().port,port:srv.address().port}}
async function closeServer(srv){await new Promise(resolve=>srv.close(resolve))}
async function capability(url,experienceId,workspaceId){const response=await fetch(url+'/api/preview',{method:'POST',headers:{'content-type':'application/json','X-InfiniteBoard-Workspace':workspaceId},body:JSON.stringify({html:'<!doctype html><html><body><h1>Persistence fixture</h1></body></html>',nonce:crypto.randomUUID(),experienceId})});assert.equal(response.status,200);return (await response.json()).serviceSession}
const capabilityHeaders=(token,workspaceId)=>({'X-InfiniteBoard-Capability':token,'X-InfiniteBoard-Workspace':workspaceId});

test('experience files persist across revisions and server restarts with workspace-scoped access',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ib-persistence-')),dbPath=join(dir,'infiniteboard.sqlite');let store=createStore(dbPath),srv,activeUrl;
 const workspaceA=store.defaultWorkspaceId,workspaceB=store.createWorkspace({name:'Private workspace'}),appA=store.saveForWorkspace(workspaceA,{title:'Document library',html:'<h1>Library</h1>',prompt:'Maintain my documents'}),appB=store.saveForWorkspace(workspaceB.id,{title:'Private library',html:'<h1>Private</h1>',prompt:'Maintain private records'});
 const docs=[{id:'doc-1',title:'Field notes',body:'Entered through the generated application.'},{id:'doc-2',title:'Project plan',body:'Persistent user-created content.'}];
 try{
  ({srv,url:activeUrl}=await listen(store));let tokenA=await capability(activeUrl,appA.id,workspaceA),tokenB=await capability(activeUrl,appB.id,workspaceB.id);const write=async(token,workspace,key,value)=>fetch(activeUrl+'/api/workspace/files?key='+encodeURIComponent(key),{method:'PUT',headers:{...capabilityHeaders(token,workspace),'content-type':'application/octet-stream','x-infiniteboard-media-type':'application/json'},body:Buffer.from(JSON.stringify(value))});
  for(const doc of docs){const response=await write(tokenA,workspaceA,'documents/'+doc.id+'.json',doc);assert.equal(response.status,201);assert.equal((await response.json()).key,'documents/'+doc.id+'.json')}
  const privateDoc={id:'doc-1',title:'Private record',body:'Isolated workspace data.'};assert.equal((await write(tokenB,workspaceB.id,'documents/doc-1.json',privateDoc)).status,201);
  const list=await fetch(activeUrl+'/api/workspace/files?prefix=documents%2F',{headers:capabilityHeaders(tokenA,workspaceB.id)});assert.equal(list.status,200);assert.deepEqual((await list.json()).map(file=>file.key).sort(),['documents/doc-1.json','documents/doc-2.json']);
  const read=await fetch(activeUrl+'/api/workspace/files?key=documents%2Fdoc-1.json',{headers:capabilityHeaders(tokenA,workspaceB.id)});assert.equal(read.status,200);assert.deepEqual(JSON.parse(await read.text()),docs[0]);
  const otherRead=await fetch(activeUrl+'/api/workspace/files?key=documents%2Fprivate.json',{headers:capabilityHeaders(tokenA,workspaceB.id)});assert.equal(otherRead.status,404);
  const original=store.readForWorkspace(appA.id,workspaceA),revision=store.saveForWorkspace(workspaceA,{experience:appA.id,expectedRevision:original.active,title:'Document library revised',html:'<h1>Revised library</h1>',prompt:'Add a document search'});assert.ok(revision.revision);store.stateForWorkspace(appA.id,{lastOpened:'doc-2'},workspaceA);
  await closeServer(srv);srv=null;store.close();store=createStore(dbPath);({srv,url:activeUrl}=await listen(store));tokenA=await capability(activeUrl,appA.id,workspaceA);tokenB=await capability(activeUrl,appB.id,workspaceB.id);
  const restored=await fetch(activeUrl+'/api/workspace/files?prefix=documents%2F',{headers:capabilityHeaders(tokenA,workspaceA)});assert.equal(restored.status,200);assert.deepEqual((await restored.json()).map(file=>file.key).sort(),['documents/doc-1.json','documents/doc-2.json']);
  const reopened=store.readForWorkspace(appA.id,workspaceA);assert.equal(reopened.title,'Document library revised');assert.deepEqual(reopened.state,{lastOpened:'doc-2'});assert.equal((await fetch(activeUrl+'/api/workspace/files?key=documents%2Fdoc-1.json',{headers:capabilityHeaders(tokenA,workspaceA)})).status,200);
  const privateRead=await fetch(activeUrl+'/api/workspace/files?key=documents%2Fdoc-1.json',{headers:capabilityHeaders(tokenB,workspaceB.id)});assert.equal(privateRead.status,200);assert.deepEqual(JSON.parse(await privateRead.text()),privateDoc);
  const removed=await fetch(activeUrl+'/api/workspace/files?key=documents%2Fdoc-2.json',{method:'DELETE',headers:capabilityHeaders(tokenA,workspaceA)});assert.equal(removed.status,200);assert.deepEqual(await removed.json(),{deleted:true});
  const blocked=await fetch(activeUrl+'/api/workspace/files?key=documents%2Fdoc-1.json',{method:'DELETE',headers:{...capabilityHeaders(tokenA,workspaceA),'sec-fetch-site':'cross-site'}});assert.equal(blocked.status,403);assert.equal(store.listWorkspaceFiles(workspaceA,'documents/').length,1);
 }finally{if(srv)await closeServer(srv);store.close();rmSync(dir,{recursive:true,force:true})}
});
test('workspace file store preserves arbitrary binary content across database reopen',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ib-binary-files-')),dbPath=join(dir,'infiniteboard.sqlite');let store=createStore(dbPath);const first=store.defaultWorkspaceId,second=store.createWorkspace({name:'Separate files'}),bytes=Buffer.from([0,1,2,127,128,254,255]);
 try{
  store.putWorkspaceFile(first,'models/weights.bin','application/octet-stream',bytes);store.putWorkspaceFile(second.id,'models/weights.bin','application/octet-stream',Buffer.from([9,8]));assert.deepEqual(store.getWorkspaceFile(first,'models/weights.bin').content,bytes);assert.equal(store.listWorkspaceFiles(second.id,'models/')[0].size,2);
  store.close();store=createStore(dbPath);assert.deepEqual(store.getWorkspaceFile(first,'models/weights.bin').content,bytes);assert.deepEqual(store.getWorkspaceFile(second.id,'models/weights.bin').content,Buffer.from([9,8]));assert.deepEqual(store.removeWorkspaceFile(first,'models/weights.bin'),{deleted:true});assert.equal(store.listWorkspaceFiles(first,'models/').length,0);
 }finally{store.close();rmSync(dir,{recursive:true,force:true})}
});
