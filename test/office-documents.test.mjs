import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {once} from 'node:events';
import {parseOfficeDocument} from '../lib/office-documents.mjs';
import {createApp,parseGoal} from '../server.mjs';
import {createStore} from '../store.mjs';

function zip(files){
 const local=[],central=[];let offset=0;
 for(const [name,text] of Object.entries(files)){
  const path=Buffer.from(name),source=Buffer.from(text),data=deflateRawSync(source),head=Buffer.alloc(30);head.writeUInt32LE(0x04034b50);head.writeUInt16LE(20,4);head.writeUInt16LE(8,8);head.writeUInt32LE(data.length,18);head.writeUInt32LE(source.length,22);head.writeUInt16LE(path.length,26);local.push(head,path,data);
  const directory=Buffer.alloc(46);directory.writeUInt32LE(0x02014b50);directory.writeUInt16LE(20,4);directory.writeUInt16LE(20,6);directory.writeUInt16LE(8,10);directory.writeUInt32LE(data.length,20);directory.writeUInt32LE(source.length,24);directory.writeUInt16LE(path.length,28);directory.writeUInt32LE(offset,42);central.push(directory,path);offset+=head.length+path.length+data.length;
 }
 const directorySize=central.reduce((sum,value)=>sum+value.length,0),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(directorySize,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,...central,end]);
}

test('DOCX text indexing preserves heading and explicit page provenance',async()=>{
 const document=zip({'word/document.xml':'<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Cell membrane</w:t></w:r></w:p><w:p><w:r><w:t>Phospholipid bilayers control transport.</w:t></w:r><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:r><w:t>Transport proteins support selective exchange.</w:t></w:r></w:p></w:body></w:document>'});
 const parsed=parseOfficeDocument(document,'Biology.docx');assert.match(parsed.text,/Cell membrane/);assert.deepEqual(parsed.pages.map(item=>item.page),[1,2]);assert.equal(parsed.pages[0].section,'Cell membrane');
 const goal=await parseGoal({prompt:'Explain transport',sourceFiles:[{name:'Biology.docx',size:document.length,officeBase64:document.toString('base64')}]});assert.match(goal.sourceFiles[0].text,/Transport proteins/);assert.equal(goal.sourceFiles[0].pages[1].page,2);
});

test('PPTX extraction follows presentation order and attributes slide headings',()=>{
 const presentation='<p:presentation><p:sldIdLst><p:sldId r:id="rId2"/><p:sldId r:id="rId1"/></p:sldIdLst></p:presentation>';
 const relationships='<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/><Relationship Id="rId2" Target="slides/slide2.xml"/></Relationships>';
 const slide=(title,body)=>'<p:sld><a:p><a:r><a:t>'+title+'</a:t></a:r></a:p><a:p><a:r><a:t>'+body+'</a:t></a:r></a:p></p:sld>';
 const parsed=parseOfficeDocument(zip({'ppt/presentation.xml':presentation,'ppt/_rels/presentation.xml.rels':relationships,'ppt/slides/slide1.xml':slide('Water cycle','Evaporation moves water upward.'),'ppt/slides/slide2.xml':slide('Condensation','Vapor forms clouds.')}),'Science.pptx');
 assert.match(parsed.text,/Condensation[\s\S]*Water cycle/);assert.equal(parsed.pages[0].page,1);assert.equal(parsed.pages[0].section,'Slide 1 · Condensation');assert.match(parsed.pages[1].section,/Water cycle/);
});

test('uploaded DOCX content is indexed into its isolated workspace with section provenance',async()=>{
 const bytes=zip({'word/document.xml':'<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Neural signaling</w:t></w:r></w:p><w:p><w:r><w:t>Synapses transmit neural signals.</w:t></w:r></w:p></w:body></w:document>'}),store=createStore(),srv=createApp(store,{}).listen(0,'127.0.0.1');await once(srv,'listening');
 try{
  const response=await fetch('http://127.0.0.1:'+srv.address().port+'/api/workspace/documents',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({file:{name:'Neuroscience.docx',type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',size:bytes.length,officeBase64:bytes.toString('base64')}})});
  assert.equal(response.status,201);assert.equal(store.searchDocuments(store.defaultWorkspaceId,'synapses neural signals')[0].source,'Neuroscience.docx · Neural signaling');
 }finally{await new Promise(resolve=>srv.close(resolve));store.close()}
});

test('Office parser rejects malformed and unsupported archive payloads',()=>{
 assert.throws(()=>parseOfficeDocument(Buffer.from('not a zip'),'fake.docx'),/malformed/);
 assert.throws(()=>parseOfficeDocument(zip({'word/document.xml':'<w:document/>'}),'fake.pptx'),/malformed/);
});
