import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStore} from '../store.mjs';

test('workspace sources persist, return page provenance and remain isolated',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ib-documents-')),file=join(dir,'board.sqlite');let store=createStore(file);
 try{
  const workspace=store.createWorkspace({name:'Biology'}),other=store.createWorkspace({name:'Personal'});
  const saved=store.addDocument(workspace.id,{name:'Cell biology.pdf',mediaType:'application/pdf',text:'Mitochondrial ATP production depends on the proton gradient across the inner membrane.',pages:[{page:8,text:'Mitochondrial ATP production depends on the proton gradient across the inner membrane.'}],sourceBytes:84});
  const match=store.searchDocuments(workspace.id,'mitochondrial proton gradient');
  assert.equal(match.length,1);assert.equal(match[0].source,'Cell biology.pdf · p. 8');assert.equal(match[0].untrusted,true);
  store.addDocument(workspace.id,{name:'Lecture.docx',mediaType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',text:'Selective transport uses membrane proteins.',pages:[{page:3,section:'Membrane transport',text:'Selective transport uses membrane proteins.'}],sourceBytes:42});
  assert.equal(store.searchDocuments(workspace.id,'selective transport')[0].source,'Lecture.docx · Membrane transport · p. 3');
  assert.deepEqual(store.searchDocuments(other.id,'mitochondrial proton gradient'),[]);
  assert.equal(store.addDocument(workspace.id,{name:'duplicate.txt',text:'Mitochondrial ATP production depends on the proton gradient across the inner membrane.',sourceBytes:84}).id,saved.id);
  assert.equal(store.listDocuments(workspace.id).length,2);store.close();store=createStore(file);
  assert.equal(store.searchDocuments(workspace.id,'proton gradient')[0].source,'Cell biology.pdf · p. 8');
  assert.deepEqual(store.removeDocument(workspace.id,saved.id),{deleted:true});assert.deepEqual(store.searchDocuments(workspace.id,'proton gradient'),[]);
 }finally{store.close();rmSync(dir,{recursive:true,force:true})}
});
