import test from 'node:test';
import assert from 'node:assert/strict';
import {mentionedExperiences,parseOperationPlan} from '../lib/operations.mjs';

const apps=[{id:'11111111-1111-4111-8111-111111111111',title:'Grid'},{id:'22222222-2222-4222-8222-222222222222',title:'Wordspace — your writing desk'},{id:'33333333-3333-4333-8333-333333333333',title:'Slidecraft'}];

test('operation plans are limited to authorized existing experiences and bounded creates',()=>{
 const plan=parseOperationPlan(JSON.stringify({actions:[{type:'modify',experienceId:apps[1].id,request:'Add a document data source.',reason:'It publishes the shared collection.'},{type:'create',title:'Research notes',request:'Create a small shared notes app.'}]}),[apps[0].id,apps[1].id]);
 assert.equal(plan.actions.length,2);
 assert.throws(()=>parseOperationPlan(JSON.stringify({actions:[{type:'modify',experienceId:apps[2].id,request:'Change it.'}]}),[apps[0].id]),/outside the authorized scope/);
 assert.throws(()=>parseOperationPlan(JSON.stringify({actions:Array(9).fill({type:'create',title:'New app',request:'Create it.'})}),[]),/Too big|too many|maximum|actions/i);
});

test('natural mention resolution finds named peer experiences but ignores the current one',()=>{
 assert.deepEqual(mentionedExperiences('Connect this with Wordspace and Slidecraft.',apps,apps[0].id).map(app=>app.id),[apps[1].id,apps[2].id]);
 assert.deepEqual(mentionedExperiences('Add a chart grid to this report.',apps,apps[0].id),[]);
});
