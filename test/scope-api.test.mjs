import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server.mjs';
import {createStore} from '../store.mjs';

test('workspace scope can answer an inspection request without saving an experience',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ib-scope-')),oldCwd=process.cwd(),store=createStore(join(dir,'board.sqlite'));
 let plannerSystem='';const model=createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;const parsed=JSON.parse(body);plannerSystem=parsed.messages[0].content;res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({model:'fixture',choices:[{message:{content:JSON.stringify({actions:[],response:'Grid publishes the expense totals used by Slidecraft.'})},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:18}}))});
 let appServer;
 try{
  process.chdir(dir);model.listen(0,'127.0.0.1');await once(model,'listening');
  const app=createApp(store,{INFINITEBOARD_MODEL_URL:'http://127.0.0.1:'+model.address().port+'/v1',INFINITEBOARD_MODEL_KEY:'fixture',INFINITEBOARD_MODEL:'fixture'});
  appServer=app.listen(0,'127.0.0.1');await once(appServer,'listening');
  const response=await fetch('http://127.0.0.1:'+appServer.address().port+'/api/generate/stream',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt:'Look through this workspace and tell me what shares information.',scope:'workspace'})});
  assert.equal(response.status,200);
  const frames=(await response.text()).split(/\n\n/).filter(frame=>frame.startsWith('data:')).map(frame=>JSON.parse(frame.slice(5).trim()));
  const complete=frames.find(event=>event.type==='complete');
  assert.match(plannerSystem,/scope and integration-contract planner/);
  assert.equal(complete.operation.items.length,0);
  assert.equal(complete.operation.response,'Grid publishes the expense totals used by Slidecraft.');
  assert.equal(store.listForWorkspace(store.defaultWorkspaceId).length,0);
 }finally{
  if(appServer)await new Promise(resolve=>appServer.close(resolve));
  await new Promise(resolve=>model.close(resolve));store.close();process.chdir(oldCwd);rmSync(dir,{recursive:true,force:true});
 }
});
