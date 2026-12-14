import {randomUUID} from 'node:crypto';
import {Script} from 'node:vm';
import {launchBrowser} from './browser-launcher.mjs';
import {sourcesBootstrap} from '../d1-sources-api.mjs';
// Browser-only execution: a separate opaque origin, no account data or network.
// This is an interaction smoke test, not a proof of safety or correctness.
export async function verifyExperience(html,{state={},workspace=null,sourceFiles=[],serviceCall=null,signal,timeoutMs=60000}={}){
 const errors=[],blocked=[],saves=[],scriptSources=[...String(html).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].map(([,_attrs,source],index)=>'// inline script '+(index+1)+'\n'+source).join('\n').slice(0,30000);let browser,context,deadlineExpired=false;
  for(const [index,match] of [...String(html).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].entries()){
  if(/\btype\s*=\s*["'](?:application\/json|application\/ld\+json|importmap)["']/i.test(match[1]))continue;
   try{new Script(match[2],{filename:'experience-inline-'+(index+1)+'.js'})}catch(error){const location=String(error.stack||'').match(/experience-inline-\d+\.js:(\d+)/),line=location?match[2].split(/\r?\n/)[Number(location[1])-1]:null,excerpt=line?line.trim().slice(0,240):'';return {ok:false,errors:['Inline script '+(index+1)+' syntax error: '+String(error.message).slice(0,160)+(location?' (line '+location[1]+')':'')+(excerpt?' · '+excerpt:'')],failedSource:match[2].slice(0,12000),blocked,interactions:0,stateWrites:0}}
 }
 const check=()=>{if(signal?.aborted)throw new Error('Cancelled')};
 try{
  check();
  browser=await launchBrowser({headless:true,timeout:Math.min(timeoutMs,20000)});
   const cancel=()=>browser?.close().catch(()=>{});
  signal?.addEventListener('abort',cancel,{once:true});
   const deadline=setTimeout(()=>{deadlineExpired=true;cancel()},timeoutMs);
  try{
   context=await browser.newContext({serviceWorkers:'block',viewport:{width:1024,height:768}});
   const page=await context.newPage();page.setDefaultTimeout(3000);
   const nonce=randomUUID(), origin='http://verify.invalid',frameUrl=origin+'/frame/'+nonce;
   const workspaceManifest=workspace?{workspace:{id:workspace.id,name:workspace.name,description:workspace.description||'',instructions:workspace.instructions||''},applications:workspace.applications||[],dataSchemas:workspace.dataSchemas||[],relationalSchemas:workspace.relationalSchemas||[],services:workspace.services||[]}:null;
    const boot="window.board=Object.freeze({ready:Promise.resolve("+JSON.stringify(state).replace(/</g,'\\u003c')+"),save(data){parent.postMessage({id:"+JSON.stringify(nonce)+",data},'*')}});window.board=Object.freeze({...window.board,sources:"+sourcesBootstrap(sourceFiles)+"});let serviceCallId=0;const serviceCalls=new Map();window.addEventListener('message',event=>{if(event.source!==parent||event.data?.id!=="+JSON.stringify(nonce)+"||event.data?.kind!=='service-result')return;const call=serviceCalls.get(event.data.requestId);if(!call)return;serviceCalls.delete(event.data.requestId);event.data.error?call.reject(new Error(event.data.error)):call.resolve(event.data.value)});window.infiniteBoardWorkspace=Object.freeze({manifest:()=>Promise.resolve("+JSON.stringify(workspaceManifest).replace(/</g,'\\u003c')+"),get:()=>Promise.resolve(null),put:()=>Promise.reject(new Error('Verification workspace is read-only')),remove:()=>Promise.reject(new Error('Verification workspace is read-only')),emit:()=>Promise.reject(new Error('Verification workspace is read-only')),events:()=>Promise.resolve([]),files:Object.freeze({list:()=>Promise.resolve([]),get:()=>Promise.reject(new Error('No verification file fixture')),put:()=>Promise.reject(new Error('Verification workspace is read-only')),remove:()=>Promise.reject(new Error('Verification workspace is read-only'))}),services:Object.freeze({call:(service,func,input={})=>new Promise((resolve,reject)=>{const requestId=++serviceCallId;serviceCalls.set(requestId,{resolve,reject});parent.postMessage({id:"+JSON.stringify(nonce)+",kind:'service',requestId,service,func,input},'*')})})});";
    page.on('pageerror',e=>{if(errors.length<12)errors.push(String(e.stack||e.message).slice(0,1200))});
    page.on('console',message=>{if(message.type()==='error'&&errors.length<12){const location=message.location();errors.push((message.text()+' '+(location.url?location.url+':'+location.lineNumber+':'+location.columnNumber:'')).slice(0,1200))}});
    page.on('requestfailed',request=>{if(blocked.length<12)blocked.push(request.url().slice(0,200)+' · '+String(request.failure()?.errorText||'failed').slice(0,100))});
   await page.exposeFunction('recordState',value=>{if(saves.length<10&&value&&typeof value==='object')saves.push(value)});
   await page.exposeFunction('callWorkspaceService',(service,func,input)=>serviceCall?serviceCall(service,func,input):Promise.reject(new Error('Verification workspace has no service runtime')));
   await page.route('**/*',async route=>{
     const url=route.request().url();
     if(url===origin+'/'){
       return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><iframe title="experience" sandbox="allow-scripts" src="'+frameUrl+'" style="width:100%;height:96vh;border:0"></iframe><script>addEventListener("message",async e=>{const f=document.querySelector("iframe");if(e.source!==f.contentWindow||e.data?.id!=="'+nonce+'")return;if(e.data.kind==="service"){try{const value=await callWorkspaceService(e.data.service,e.data.func,e.data.input);f.contentWindow.postMessage({id:"'+nonce+'",kind:"service-result",requestId:e.data.requestId,value},"*")}catch(error){f.contentWindow.postMessage({id:"'+nonce+'",kind:"service-result",requestId:e.data.requestId,error:String(error.message||error).slice(0,240)},"*")}return}recordState(e.data.data)})</script>'});
     }
      if(url===frameUrl)return route.fulfill({status:200,contentType:'text/html',headers:{'Content-Security-Policy':"sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"},body:'<!doctype html><script>'+boot+'</script>'+html});
     if(blocked.length<12)blocked.push(url.slice(0,200));await route.abort();
   });
   await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:10000});
   const loc=page.frameLocator('iframe');
   await loc.locator('body').waitFor({state:'attached',timeout:18000});
   await page.waitForTimeout(250);check();
   const frame=page.frames().find(f=>f.url()===frameUrl);
   if(!frame)throw new Error('Preview frame unavailable');
   const summary=await frame.evaluate(()=>({
      title:document.title,
      text:(document.body?.innerText||'').slice(0,1000),
      controls:[...document.querySelectorAll('button,input,select,textarea,[role=button]')].slice(0,20).map(el=>({tag:el.tagName.toLowerCase(),type:el.getAttribute('type'),label:(el.getAttribute('aria-label')||el.innerText||el.getAttribute('placeholder')||el.id||'').slice(0,80)})),
      forms:document.querySelectorAll('form').length,
      canvas:document.querySelectorAll('canvas').length,
      width:document.body?.scrollWidth||0
   }));
   const rangeControls=frame.locator('input[type="range"]:not([disabled])');const interactionFailures=[];if(summary.forms)interactionFailures.push('Native form elements cannot submit in the sandbox; use accessible groups with explicit type="button" handlers.');if(await rangeControls.count()){const range=rangeControls.first();const visual=frame.locator('canvas,svg,img,[role="img"],[data-visualization],.visualization,.chart,.graph,[class*="visual"],[class*="chart"],[class*="graph"],[class*="moon"],[class*="simulation"],[class*="diagram"]');const snapshots=async()=>{const images=[];for(let i=0,n=Math.min(await visual.count(),8);i<n;i++){const item=visual.nth(i);if(await item.isVisible().catch(()=>false))images.push(await item.screenshot({animations:'disabled',caret:'hide'}).catch(()=>null))}return images.filter(Boolean)};const before=await snapshots();if(before.length){const original=await range.evaluate(el=>el.value);const target=await range.evaluate(el=>{const min=Number(el.min||0),max=Number(el.max||100),current=Number(el.value);return String(current>=max?min:max)});const setRange=value=>range.evaluate((el,next)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,next);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))},value);await setRange(target);await page.waitForTimeout(120);const after=await snapshots();if(before.length===after.length&&!before.some((image,index)=>!image.equals(after[index])))interactionFailures.push('Range control did not visibly update its visualization.');await setRange(original)}}let interactions=0;
   const buttons=frame.locator('button:not([disabled]):not([type=submit]),[role=button]:not([aria-disabled=true])');for(let index=0,count=Math.min(await buttons.count(),3);index<count;index++){const button=buttons.nth(index);if(await button.isVisible().catch(()=>false))await button.click({timeout:5000}).then(()=>interactions++).catch(()=>{});await page.waitForTimeout(80)}
   const checkbox=frame.locator('input[type=checkbox]:not([disabled])').first();if(await checkbox.count()&&await checkbox.isVisible().catch(()=>false))await checkbox.click().then(()=>interactions++).catch(()=>{});
   const select=frame.locator('select:not([disabled])').first();if(await select.count()&&await select.isVisible().catch(()=>false)){const options=await select.locator('option').count();if(options>1)await select.selectOption({index:1}).then(()=>interactions++).catch(()=>{})}
   const textInput=frame.locator('input:not([type]),input[type=text],textarea').first();if(await textInput.count()&&await textInput.isVisible().catch(()=>false))await textInput.fill('Test input').then(()=>interactions++).catch(()=>{});
   await page.waitForTimeout(160);
   check();
   const visibleText=(summary.text||'').replace(/\\[nrt]/g,' ').replace(/\s+/g,' ').trim();
    return {ok:errors.length===0&&interactionFailures.length===0&&!!(visibleText||summary.controls.length||summary.canvas),errors,...(errors.length?{failedSource:String(html).slice(0,30000)}:{}),blocked,summary,interactions,interactionFailures,stateWrites:saves.length};
  }finally{clearTimeout(deadline);signal?.removeEventListener('abort',cancel)}
  }catch(e){return {ok:false,errors:[...errors,(deadlineExpired?'Browser verification exceeded its deadline: ':'')+String(e.message).slice(0,250)],failedSource:html.slice(0,30000),blocked,interactions:0,stateWrites:0}}
 finally{await context?.close().catch(()=>{});await browser?.close().catch(()=>{});await Promise.resolve(serviceCall?.close?.()).catch(()=>{})}
}
