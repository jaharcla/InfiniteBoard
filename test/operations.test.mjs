import test from 'node:test';
import assert from 'node:assert/strict';
import {mentionedExperiences,parseOperationPlan} from '../lib/operations.mjs';

const apps=[{id:'11111111-1111-4111-8111-111111111111',title:'Grid'},{id:'22222222-2222-4222-8222-222222222222',title:'Wordspace — your writing desk'},{id:'33333333-3333-4333-8333-333333333333',title:'Slidecraft'}];

test('operation plans are limited to authorized existing experiences and bounded creates',()=>{
 const plan=parseOperationPlan(JSON.stringify({actions:[{type:'modify',experienceId:apps[1].id,request:'Add a document data source.',reason:'It publishes the shared collection.'},{type:'create',title:'Research notes',request:'Create a small shared notes app.'}],coordination:{mode:'independent'}}),[apps[0].id,apps[1].id]);
 assert.equal(plan.actions.length,2);
 assert.throws(()=>parseOperationPlan(JSON.stringify({actions:[{type:'modify',experienceId:apps[2].id,request:'Change it.'}]}),[apps[0].id]),/outside the authorized scope/);
 assert.throws(()=>parseOperationPlan(JSON.stringify({actions:Array(9).fill({type:'create',title:'New app',request:'Create it.'})}),[]),/Too big|too many|maximum|actions/i);
});

test('natural mention resolution finds named peer experiences but ignores the current one',()=>{
 assert.deepEqual(mentionedExperiences('Connect this with Wordspace and Slidecraft.',apps,apps[0].id).map(app=>app.id),[apps[1].id,apps[2].id]);
 assert.deepEqual(mentionedExperiences('Add a chart grid to this report.',apps,apps[0].id),[]);
});

const sharedContract={kind:'infiniteboard/shared-integration@1',summary:'Share one stable artifact across the selected apps.',resources:[{name:'ms365-artifacts',api:'workspace-files',keyPrefix:'ms365/artifacts/',format:'infiniteboard/ms365-artifact@1',schemaVersion:1,fields:[{name:'id',type:'string',required:true},{name:'title',type:'string',required:true},{name:'text',type:'string',required:true},{name:'revision',type:'integer',required:true}]}],targets:[{actionIndex:0,reads:['ms365-artifacts'],writes:['ms365-artifacts']},{actionIndex:1,reads:['ms365-artifacts'],writes:['ms365-artifacts']}],flows:[{fromAction:0,toAction:1,resource:'ms365-artifacts',behavior:'The second app displays the first app text.'},{fromAction:1,toAction:0,resource:'ms365-artifacts',behavior:'The first app reads edits saved by the second app.'}],invariants:['Keep app-specific stores and user data intact.']};
const coordinatedActions=apps.slice(0,2).map(app=>({type:'modify',experienceId:app.id,request:'Add the shared artifact panel.',reason:'It participates in the shared workspace flow.'}));

test('multi-app plans validate and retain a shared integration contract',()=>{
 const plan=parseOperationPlan(JSON.stringify({actions:coordinatedActions,coordination:{mode:'shared-contract',contract:sharedContract}}),apps.map(app=>app.id));
 assert.equal(plan.coordination.contract.kind,'infiniteboard/shared-integration@1');
 assert.equal(plan.coordination.contract.flows.length,2);
});

test('shared contracts reject missing target assignments and unmatched flows',()=>{
 const missingTarget={...sharedContract,targets:sharedContract.targets.slice(0,1)};
 assert.throws(()=>parseOperationPlan(JSON.stringify({actions:coordinatedActions,coordination:{mode:'shared-contract',contract:missingTarget}}),apps.map(app=>app.id)),/assignment|target/i);
 const unmatchedFlow={...sharedContract,targets:[sharedContract.targets[0],{...sharedContract.targets[1],writes:[]}],flows:[{...sharedContract.flows[0],fromAction:1,toAction:0}]};
 assert.throws(()=>parseOperationPlan(JSON.stringify({actions:coordinatedActions,coordination:{mode:'shared-contract',contract:unmatchedFlow}}),apps.map(app=>app.id)),/write|read|direction/i);
});

test('shared contracts accept numeric strings for versions and action indexes',()=>{
 const contract={...sharedContract,resources:[{...sharedContract.resources[0],schemaVersion:'1'}],targets:sharedContract.targets.map(target=>({...target,actionIndex:String(target.actionIndex)})),flows:sharedContract.flows.map(flow=>({...flow,fromAction:String(flow.fromAction),toAction:String(flow.toAction)}))};
 const plan=parseOperationPlan(JSON.stringify({actions:coordinatedActions,coordination:{mode:'shared-contract',contract}}),apps.map(app=>app.id));
 assert.equal(plan.coordination.contract.resources[0].schemaVersion,1);
 assert.equal(plan.coordination.contract.targets[0].actionIndex,0);
 assert.equal(plan.coordination.contract.flows[0].fromAction,0);
 assert.equal(plan.coordination.contract.flows[0].toAction,1);
});
