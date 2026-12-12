import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server.mjs';
import {createStore} from '../store.mjs';
import {PROJECT_PATCH_KIND} from '../lib/project.mjs';

const page=title=>'<!doctype html><html><head><title>'+title+'</title></head><body><main>'+title+'</main></body></html>';

function planFor(ids){
 const resource='ms365-artifacts';
 return {actions:ids.map((experienceId,index)=>({type:'modify',experienceId,request:'Implement the shared artifact contract for this application.',reason:'Read and write the shared artifact.'})),coordination:{mode:'shared-contract',contract:{kind:'infiniteboard/shared-integration@1',summary:'All selected apps read and update stable shared artifacts.',resources:[{name:resource,api:'workspace-files',keyPrefix:'ms365/artifacts/',format:'infiniteboard/ms365-artifact@1',schemaVersion:1,fields:[{name:'id',type:'string',required:true},{name:'kind',type:'string',required:true},{name:'title',type:'string',required:true},{name:'text',type:'string',required:true},{name:'revision',type:'integer',required:true}]}],targets:ids.map((_,actionIndex)=>({actionIndex,reads:[resource],writes:[resource]})),flows:ids.flatMap((_,fromAction)=>ids.map((__,toAction)=>fromAction===toAction?null:{fromAction,toAction,resource,behavior:'The receiver renders and can update the shared artifact.'}).filter(Boolean)),invariants:['Preserve each app store and unrelated behavior.','Do not replace existing user data.']}},response:'Candidates are ready for review.'};
}

async function withServer(app,run){
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 try{return await run('http://127.0.0.1:'+server.address().port)}
 finally{await new Promise(resolve=>server.close(resolve))}
}

test('coordinated candidates use one contract, cap parallel builds at two, and leave source apps untouched',async()=>{
 const store=createStore(':memory:');let active=0,maxActive=0,verified=0,plan;
 try{
  const workspace=store.createWorkspace({name:'Isolated MS365 test'}),titles=['Wordspace','Grid','Slidecraft'];
  const saved=titles.map(title=>store.saveForWorkspace(workspace.id,{title,html:page(title),prompt:'Synthetic app fixture',context:{},sourceTree:{entry:'index.html',files:{'index.html':page(title)}}}));
  for(const [index,item] of saved.entries())store.stateForWorkspace(item.id,{fixtureState:index+1},workspace.id);
  const originals=saved.map(item=>store.readForWorkspace(item.id,workspace.id));plan=planFor(saved.map(item=>item.id));
  const complete=async(messages,{rawText,maxTokens}={})=>{
   if(rawText)return {text:JSON.stringify(plan),model:'fixture',route:'fixture',usage:{prompt_tokens:40,completion_tokens:80},finishReason:'stop',requestedMaxTokens:maxTokens};
   const input=JSON.parse(messages[1].content),base=input.previous.patchBase,target=input.context.operation.target.id;
   active++;maxActive=Math.max(maxActive,active);await new Promise(resolve=>setTimeout(resolve,30));active--;
   return {title:input.previous.title,revision:{kind:PROJECT_PATCH_KIND,baseHash:base.baseHash,baseFiles:base.files,operations:[{op:'replace',path:'index.html',find:'</body>',replace:'<p data-shared="'+target+'">Shared artifact ready</p></body>'}]},model:'fixture',route:'fixture',usage:{prompt_tokens:120,completion_tokens:70},finishReason:'stop',requestedMaxTokens:maxTokens,responseCharacters:120};
  };
  const app=createApp(store,{INFINITEBOARD_MODEL_URL:'http://model.test/v1',INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture'},{complete,verifyExperience:async html=>{verified++;return {ok:html.includes('Shared artifact ready'),errors:[],summary:{text:'fixture'}}},contextDiscovery:{discover:async()=>({capabilities:[],failures:[],servers:[]})}});
  await withServer(app,async base=>{
   const response=await fetch(base+'/api/generate',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':workspace.id},body:JSON.stringify({prompt:'Interconnect my apps',scope:'selection',targetExperiences:saved.map(item=>item.id)})});
   assert.equal(response.status,200,await response.clone().text());
   const result=await response.json(),items=result.operation.items;
   assert.equal(items.length,3);
   assert.equal(result.operation.coordination.contract.kind,'infiniteboard/shared-integration@1');
   assert.equal(verified,3);
   assert.equal(maxActive,2);
   for(const [index,item] of items.entries()){
    assert.equal(item.experience,saved[index].id);
    assert.equal(item.context.operation.coordination.assignment.actionIndex,index);
    assert.equal(item.context.operation.coordination.contract.kind,'infiniteboard/shared-integration@1');
    assert.match(item.html,/Shared artifact ready/);
   }
  });
  for(const [index,before] of originals.entries()){
   const after=store.readForWorkspace(before.id,workspace.id);
   assert.equal(after.active,before.active);
   assert.equal(after.html,before.html);
   assert.deepEqual(after.state,{fixtureState:index+1});
  }
 }finally{store.close()}
});

test('one failed target prevents coordinated candidates from being returned or saved',async()=>{
 const store=createStore(':memory:');
 try{
  const workspace=store.createWorkspace({name:'Isolated failed operation'}),ids=['Wordspace','Grid','Slidecraft'].map(title=>store.saveForWorkspace(workspace.id,{title,html:page(title),prompt:'Synthetic fixture',context:{},sourceTree:{entry:'index.html',files:{'index.html':page(title)}}})),originals=ids.map(item=>store.readForWorkspace(item.id,workspace.id)),plan=planFor(ids.map(item=>item.id));
  const complete=async(messages,{rawText}={})=>{
   if(rawText)return {text:JSON.stringify(plan),model:'fixture',usage:{},finishReason:'stop'};
   const input=JSON.parse(messages[1].content);
    if(input.context.operation.target.id===ids[1].id){const error=new Error('fixture parse failure');error.providerDiagnostics={model:'fixture',finishReason:'stop',requestedMaxTokens:8192,responseCharacters:17,usage:{prompt_tokens:11,completion_tokens:4},parseErrors:['schema mismatch'],responseText:'private provider payload'};throw error}
   const base=input.previous.patchBase;
   return {title:input.previous.title,revision:{kind:PROJECT_PATCH_KIND,baseHash:base.baseHash,baseFiles:base.files,operations:[{op:'replace',path:'index.html',find:'</body>',replace:'<p>Shared artifact ready</p></body>'}]},model:'fixture',usage:{},finishReason:'stop'};
  };
  const app=createApp(store,{INFINITEBOARD_MODEL_URL:'http://model.test/v1',INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture'},{complete,verifyExperience:async()=>({ok:true,errors:[]}),contextDiscovery:{discover:async()=>({capabilities:[],failures:[],servers:[]})}});
  await withServer(app,async base=>{
   const response=await fetch(base+'/api/generate',{method:'POST',headers:{'content-type':'application/json','x-infiniteboard-workspace':workspace.id},body:JSON.stringify({prompt:'Interconnect my apps',scope:'selection',targetExperiences:ids.map(item=>item.id)})});
   assert.equal(response.status,502);
   const body=await response.json();
   assert.match(body.error,/every existing application remains unchanged/);
   assert.equal(body.attempts[0].provider.finishReason,'stop');
   assert.equal(body.attempts[0].provider.requestedMaxTokens,8192);
   assert.deepEqual(body.attempts[0].provider.usage,{prompt_tokens:11,completion_tokens:4});
   assert.equal('responseText' in body.attempts[0].provider,false);
   assert.equal(JSON.stringify(body).includes('private provider payload'),false);
  });
  for(const before of originals)assert.equal(store.readForWorkspace(before.id,workspace.id).active,before.active);
 }finally{store.close()}
});
