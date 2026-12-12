import test from 'node:test';
import assert from 'node:assert/strict';
import {applyProjectPatch,projectFileHashes,projectSourceHash,PROJECT_PATCH_KIND} from '../lib/project.mjs';
import {buildExperience,selectRevisionSource} from '../lib/builder.mjs';
import {parseGeneratedExperience} from '../provider-parser.mjs';

const project={entry:'index.html',files:{'index.html':'<!doctype html><html><head><title>Model Lab</title></head><body><main><button id="train">Train</button><output id="steps">0</output></main><script src="app.js"></script></body></html>','app.js':'const train=document.querySelector("#train");const steps=document.querySelector("#steps");train.addEventListener("click",()=>steps.value=Number(steps.value)+1);','style.css':'main{max-width:48rem;margin:auto}button{padding:1rem}','training-data.json':JSON.stringify({weights:Array(600).fill(0.123456)})}};

test('patch protocol parses and applies a small source edit while preserving untouched files and state',async()=>{
 const patch={kind:PROJECT_PATCH_KIND,strategy:'extend',baseHash:projectSourceHash(project),baseFiles:projectFileHashes(project),operations:[{op:'replace',path:'index.html',find:'<output id="steps">0</output>',replace:'<output id="steps">0</output><output id="loss" aria-label="Training loss">1.0</output>'}]};
 assert.equal(parseGeneratedExperience(JSON.stringify({title:'Model Lab',revision:patch})).revision.kind,PROJECT_PATCH_KIND);
 let received,verifiedState;
 const result=await buildExperience({prompt:'Add a training-loss readout.',context:{},previous:{title:'Model Lab',project,state:{weights:[0.2,0.8],steps:1000},history:[{prompt:'Create model'}]},complete:async messages=>{received=JSON.parse(messages[1].content);return {title:'Model Lab',revision:patch,model:'fixture',usage:{prompt_tokens:500,completion_tokens:80}}},verify:async(html,{state})=>{verifiedState=state;return {ok:true,errors:[],htmlLength:html.length}}});
 assert.equal(verifiedState.steps,1000);
 assert.match(result.html,/aria-label="Training loss"/);
 assert.equal(result.source.files['app.js'],project.files['app.js']);
 assert.equal(result.source.files['style.css'],project.files['style.css']);
 assert.equal(result.revision.mode,'patch');
 assert.deepEqual(result.revision.changedFiles,['index.html']);
 assert.ok(result.revision.patchBytes<Buffer.byteLength(JSON.stringify(project)));
 assert.equal(received.previous.patchBase.baseHash,projectSourceHash(project));
});

test('targeted updates refuse wholesale replacement and progressively reveal the compiled candidate',async()=>{
 const focused={kind:PROJECT_PATCH_KIND,strategy:'extend',baseHash:projectSourceHash(project),baseFiles:projectFileHashes(project),operations:[{op:'replace',path:'index.html',find:'</main>',replace:'<p id="hint">New focused feature</p></main>'}]},events=[];
 const result=await buildExperience({prompt:'Add a focused hint.',context:{},previous:{title:'Model Lab',project,state:{}},complete:async()=>({title:'Model Lab',revision:focused}),verify:async()=>({ok:true,errors:[]}),onProgress:event=>events.push(event)});
 assert.match(result.html,/New focused feature/);
 assert.ok(events.some(event=>event.phase==='materializing'&&event.complete===true&&event.html.includes('New focused feature')));
 const wholesale={...focused,operations:[{op:'replace',path:'index.html',find:project.files['index.html'],replace:'<!doctype html><html><body><h1>Different app</h1></body></html>'}]};
 await assert.rejects(buildExperience({prompt:'Add one small item.',context:{},previous:{title:'Model Lab',project,state:{}},maxAttempts:1,complete:async()=>({title:'Different app',revision:wholesale}),verify:async()=>({ok:true,errors:[]})}),/focused edits/);
});

test('updates without an editable project source fall back to a full rework instead of failing',async()=>{
 let receivedMode;
 const result=await buildExperience({prompt:'Add a panel.',context:{},previous:{title:'Legacy',html:'<!doctype html><html><body>Legacy</body></html>',state:{notes:'keep me'}},complete:async messages=>{receivedMode=JSON.parse(messages[1].content).revisionMode;return {html:'<!doctype html><html><body>Legacy<p>New panel</p></body></html>',title:'Legacy',model:'fixture'}},verify:async(html,{state})=>{assert.equal(state.notes,'keep me');return {ok:true,errors:[],htmlLength:html.length}}});
 assert.equal(receivedMode,'rework');
 assert.equal(result.revision.mode,'full');
 assert.match(result.html,/New panel/);
});

test('large revisions send relevant source and hashes without duplicating the whole project',()=>{
 const large={entry:'index.html',files:{'index.html':'<!doctype html><html><body><script src="app.js"></script></body></html>','app.js':'import "./core.js";\\nconst calendarFeature=true;','core.js':'export const core=true;',...Object.fromEntries(Array.from({length:8},(_,index)=>['archive-'+index+'.js','export const archive'+index+'="'+('x'.repeat(18000))+'";']))}};
 const selected=selectRevisionSource(large,'Add a calendar feature',{maxBytes:50000});
 assert.deepEqual(Object.keys(selected.files).sort(),['app.js','core.js','index.html']);
 assert.equal(selected.omittedFiles.length,8);
 assert.ok(selected.omittedFiles.every(item=>!Object.hasOwn(item,'content')));
});

test('patches reject stale bases, missing or ambiguous anchors and unsafe changes',()=>{
 const patch=(operations,base=project)=>({kind:PROJECT_PATCH_KIND,baseHash:projectSourceHash(base),baseFiles:projectFileHashes(base),operations});
 assert.throws(()=>applyProjectPatch(project,{...patch([{op:'replace',path:'index.html',find:'Train',replace:'Learn'}]),baseHash:'stale'}),error=>error.code==='STALE_PATCH');
 const ambiguous={...project,files:{...project.files,'index.html':project.files['index.html'].replace('</main>','<div></div><div></div></main>')}};
 assert.throws(()=>applyProjectPatch(ambiguous,patch([{op:'replace',path:'index.html',find:'<div>',replace:'<section>'}],ambiguous)),/exactly once/);
 assert.throws(()=>applyProjectPatch(project,patch([{op:'delete',path:'index.html'}])),/entrypoint/);
 const updated=applyProjectPatch(project,patch([{op:'create',path:'notes.md',content:'Retained source notes.'},{op:'delete',path:'style.css'}]));
 assert.equal(updated.files['notes.md'],'Retained source notes.');
 assert.equal(Object.hasOwn(updated.files,'style.css'),false);
 assert.equal(updated.files['app.js'],project.files['app.js']);
});

test('incremental patches cannot swap the app entry or replace it through many small edits',()=>{
 const replacement={kind:PROJECT_PATCH_KIND,baseHash:projectSourceHash(project),baseFiles:projectFileHashes(project),entry:'replacement.html',operations:[{op:'create',path:'replacement.html',content:'<!doctype html><html><body><h1>Different app</h1></body></html>'}]};
 assert.throws(()=>applyProjectPatch(project,replacement),/cannot change the project entrypoint/);
 const names=Array.from({length:20},(_,index)=>'feature'+String(index).padStart(2,'0')+'tail'),base={entry:'index.html',files:{'index.html':'<!doctype html><html><body><script src="app.js"></script></body></html>','app.js':'const tools={'+names.map(name=>name+':()=>0').join(',')+'};document.body.textContent=Object.keys(tools).join(",");'}};
 const patch={kind:PROJECT_PATCH_KIND,baseHash:projectSourceHash(base),baseFiles:projectFileHashes(base),operations:names.map((name,index)=>({op:'replace',path:'app.js',find:name,replace:'newCapability'+index}))};
 assert.throws(()=>applyProjectPatch(base,patch),/too much existing source/);
});

test('backend patches keep existing tables, data columns and services additive',()=>{
 const base={...project,backend:{tables:[{name:'records',columns:[{name:'id',type:'text',primaryKey:true},{name:'value',type:'text'}]}],services:[{name:'recordsApi',functions:[{name:'list',input:{},operation:{type:'select',table:'records',limit:20}}]}]}};
 const patch={kind:PROJECT_PATCH_KIND,baseHash:projectSourceHash(base),baseFiles:projectFileHashes(base),operations:[{op:'replace',path:'index.html',find:'Model Lab',replace:'Model Lab v2'}],backend:{tables:[{name:'records',columns:[{name:'id',type:'text',primaryKey:true},{name:'value',type:'text'},{name:'category',type:'text',default:'other'}]}]}};
 const updated=applyProjectPatch(base,patch);
 assert.deepEqual(updated.backend.tables[0].columns.map(column=>column.name),['id','value','category']);
 assert.equal(updated.backend.services[0].functions[0].name,'list');
 const dropped=applyProjectPatch(updated,{kind:PROJECT_PATCH_KIND,baseHash:projectSourceHash(updated),baseFiles:projectFileHashes(updated),operations:[{op:'replace',path:'index.html',find:'Model Lab v2',replace:'Model Lab v3'}],backend:{tables:[],services:[]}});
 assert.equal(dropped.backend.tables.length,1);assert.equal(dropped.backend.services.length,1);
 const breaking={kind:PROJECT_PATCH_KIND,baseHash:projectSourceHash(updated),baseFiles:projectFileHashes(updated),operations:[{op:'replace',path:'index.html',find:'Model Lab v2',replace:'Model Lab v4'}],backend:{tables:updated.backend.tables,services:[{name:'recordsApi',functions:[{name:'list',input:{requiredFilter:{type:'string'}},operation:{type:'select',table:'records',limit:20}}]}]}};
 assert.throws(()=>applyProjectPatch(updated,breaking),/optional for compatibility/);
});

test('backend service revisions cannot narrow previously accepted inputs',()=>{
 const base={entry:'index.html',files:{'index.html':'<html><body><h1>Records</h1></body></html>'},backend:{tables:[{name:'records',columns:[{name:'id',type:'text',primaryKey:true},{name:'value',type:'text'},{name:'amount',type:'real'}]}],services:[{name:'recordsApi',functions:[
  {name:'search',input:{query:{type:'string'}},operation:{type:'select',table:'records',columns:['id','value'],where:[{column:'value',param:'query',operator:'contains'}],limit:20}},
  {name:'filter',input:{minimum:{type:'number'},maximum:{type:'number'}},operation:{type:'select',table:'records',where:[{column:'amount',param:'minimum',operator:'gte'},{column:'amount',param:'maximum',operator:'lte'}],limit:20}},
  {name:'label',input:{value:{type:'string',enum:['a','b','long']}},operation:{type:'select',table:'records',limit:20}}
 ]}]}};
 const revise=(fnName,input)=>{const next=structuredClone(base.backend);next.services[0].functions.find(fn=>fn.name===fnName).input=input;return applyProjectPatch(base,{kind:PROJECT_PATCH_KIND,baseHash:projectSourceHash(base),baseFiles:projectFileHashes(base),operations:[{op:'replace',path:'index.html',find:'Records',replace:'Records v2'}],backend:next})};
 assert.throws(()=>revise('search',{query:{type:'string',enum:['rent']}}),/cannot narrow service input/);
 assert.throws(()=>revise('search',{query:{type:'string',maxLength:80}}),/cannot narrow service input/);
 assert.throws(()=>revise('filter',{minimum:{type:'number',min:0},maximum:{type:'number'}}),/cannot narrow service input/);
 assert.throws(()=>revise('filter',{minimum:{type:'number'},maximum:{type:'number',max:100}}),/cannot narrow service input/);
 assert.throws(()=>revise('label',{value:{type:'string',enum:['a','b'],maxLength:1}}),/cannot narrow service input/);
 assert.doesNotThrow(()=>revise('label',{value:{type:'string',enum:['a','b','long'],maxLength:4}}));
});
