import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../store.mjs';

const page=title=>'<!doctype html><html><head><title>'+title+'</title></head><body><main>'+title+'</main></body></html>';

test('coordinated revisions publish together and preserve app state',()=>{
 const store=createStore();
 try{
  const workspace=store.defaultWorkspaceId;
  const grid=store.saveForWorkspace(workspace,{title:'Grid',html:page('Grid'),prompt:'Track project data',context:{}});
  const slides=store.saveForWorkspace(workspace,{title:'Slidecraft',html:page('Slidecraft'),prompt:'Present project results',context:{}});
  store.stateForWorkspace(grid.id,{rows:[{amount:42}]},workspace);
  const beforeGrid=store.readForWorkspace(grid.id,workspace),beforeSlides=store.readForWorkspace(slides.id,workspace);
  const saved=store.saveManyForWorkspace(workspace,[
   {experience:grid.id,expectedRevision:grid.revision,title:'Grid',html:page('Grid shared data'),prompt:'Connect project records',context:{operation:true}},
   {experience:slides.id,expectedRevision:slides.revision,title:'Slidecraft',html:page('Slidecraft shared data'),prompt:'Connect project records',context:{operation:true}}
  ]);
  assert.deepEqual(saved.map(item=>item.id),[grid.id,slides.id]);
  assert.notEqual(store.readForWorkspace(grid.id,workspace).active,beforeGrid.active);
  assert.notEqual(store.readForWorkspace(slides.id,workspace).active,beforeSlides.active);
  assert.deepEqual(store.readForWorkspace(grid.id,workspace).state,{rows:[{amount:42}]});
 }finally{store.close()}
});

test('a stale or cross-workspace target prevents every coordinated revision from publishing',()=>{
 const store=createStore();
 try{
  const first=store.saveForWorkspace(store.defaultWorkspaceId,{title:'First',html:page('First'),prompt:'first',context:{}});
  const secondWorkspace=store.createWorkspace({name:'Private'});
  const privateApp=store.saveForWorkspace(secondWorkspace.id,{title:'Private app',html:page('Private'),prompt:'private',context:{}});
  assert.throws(()=>store.saveManyForWorkspace(store.defaultWorkspaceId,[
   {experience:first.id,expectedRevision:first.revision,title:'First',html:page('Changed'),prompt:'change',context:{}},
   {experience:privateApp.id,expectedRevision:privateApp.revision,title:'Private app',html:page('Changed'),prompt:'change',context:{}}
  ]),/not found in this workspace/);
  assert.equal(store.readForWorkspace(first.id,store.defaultWorkspaceId).active,first.revision);
  assert.throws(()=>store.saveManyForWorkspace(store.defaultWorkspaceId,[
   {experience:first.id,expectedRevision:first.revision,title:'First',html:page('Changed'),prompt:'change',context:{}},
   {experience:store.saveForWorkspace(store.defaultWorkspaceId,{title:'Second',html:page('Second'),prompt:'second',context:{}}).id,expectedRevision:'stale',title:'Second',html:page('Changed'),prompt:'change',context:{}}
  ]),/Revision changed/);
  assert.equal(store.readForWorkspace(first.id,store.defaultWorkspaceId).active,first.revision);
 }finally{store.close()}
});

test('workspace operation manifests expose compact app summaries, not source code',()=>{
 const store=createStore();
 try{
  const app=store.saveForWorkspace(store.defaultWorkspaceId,{title:'Ledger',html:page('secret source body'),prompt:'Manage expenses',context:{}});
  const [summary]=store.describeWorkspaceApps(store.defaultWorkspaceId);
  assert.equal(summary.id,app.id);
  assert.equal(summary.prompt,'Manage expenses');
  assert.equal(Object.hasOwn(summary,'html'),false);
  assert.equal(Object.hasOwn(summary,'sourceTree'),false);
 }finally{store.close()}
});
