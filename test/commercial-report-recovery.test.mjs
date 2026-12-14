import test from 'node:test';
import assert from 'node:assert/strict';
import {startReportAssembly} from '../src/components/library/reportAssembly.js';
import {beginReportRetry} from '../src/components/library/reportRetry.js';
import {reconcileIntentTimeout} from '../src/components/report/projectReport/reconcileIntentTimeout.js';
import {withCaptureDeadline} from '../src/components/library/captureTiming.js';
import {inlineSvgCaptureImages} from '../src/components/library/inlineSvgCaptureImages.js';

const pages=[1,2,3].map(n=>({dataUrl:'PNG'+n,width:100,height:150}));
test('compressed pages are submitted once, in page order including recovered sheets',async()=>{
 const sent=[];const worker={postMessage:m=>sent.push(m),terminate(){this.ended=true}};
 const assembly=startReportAssembly({},new AbortController().signal,()=>worker);
 assembly.push(1,pages[1]);assembly.push(0,pages[0]);
 const done=assembly.finish(pages);
 assert.deepEqual(sent.map(x=>x.index),[0,1,2,3]);assert.ok(sent.at(-1).end);
 worker.onmessage({data:{count:3,buffer:new TextEncoder().encode('%PDF-1.7').buffer}});
 assert.equal((await done).type,'application/pdf');assert.ok(worker.ended);
});
test('worker refusal, short output and abort never produce a partial PDF',async()=>{
 for(const mode of ['abort','badCount','badBytes','workerError']){
  const worker={postMessage(){},terminate(){this.ended=true}};
  const c=new AbortController(),a=startReportAssembly({},c.signal,()=>worker);
  const done=a.finish(pages);
  if(mode==='abort')c.abort();
  else if(mode==='workerError')worker.onerror();
  else worker.onmessage({data:{count:mode==='badCount'?2:3,buffer:new ArrayBuffer(30)}});
  assert.equal(await done,null);assert.ok(worker.ended);
 }
});
test('only matching completed pages of the same frozen attempt survive a stall',()=>{
 const snapshot={bodyClass:'client-report-printing',nodeHtml:'report',styles:'A'};
 const c=new AbortController(), first=beginReportRetry(snapshot,pages,c.signal);
 first.put(0,'a',pages[0]);c.abort();first.put(1,'b',pages[1]);
 const next=()=>beginReportRetry(snapshot,pages,new AbortController().signal);
 const second=next();assert.equal(second.get(0,'a'),pages[0]);assert.equal(second.get(1,'b'),null);
 assert.equal(second.get(0,'changed markup'),null);
 assert.equal(beginReportRetry({...snapshot},pages,c.signal).get(0,'a'),null);
 second.complete();assert.equal(next().get(0,'a'),null);
 next().put(0,'a',pages[0]);snapshot.styles='B';assert.equal(next().get(0,'a'),null);
});
test('a progressing long report completes during grace. Stalled work still aborts and cannot store late bytes',async()=>{
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const ok=await withCaptureDeadline(async (_,page)=>{page(39);await sleep(15);return 39},5,90);
 assert.equal(ok,39);
 let cancelled=false;
 await assert.rejects(withCaptureDeadline(async (s,page)=>{s.onabort=()=>{cancelled=true};page(39);await new Promise(()=>{})},8,12),/timed out/);
 assert.ok(cancelled);
});
test('pre-capture 504 may reconcile only this accepted generation, never an unrelated or forced narrative',async()=>{
 const data={project_id:'p',version_id:'v',generated_at:'g',source_fingerprints:{engineeringFingerprint:'k'},
  payload:{design_intent:{status:'accepted',evidence_fingerprints:{engineeringFingerprint:'k'}}}};
 const attempt=(snapshot,forced=false)=>reconcileIntentTimeout({read:async()=>snapshot,error:{response:{status:504}},projectId:'p',versionId:'v',generation:'g',forced});
 assert.ok((await attempt(data)).verified);
 for(const alt of [null,{...data,generated_at:'old'},{...data,version_id:'other'},{...data,payload:{}},{...data,source_fingerprints:{engineeringFingerprint:'changed'}}]){
   const result=await attempt(alt);assert.equal(result.verified,false);assert.match(result.reason,/Retry/);
 }
 assert.equal((await attempt(data,true)).verified,false);
 const noReply=await reconcileIntentTimeout({read:()=>new Promise(()=>{}),error:{status:504},timeoutMs:5});
 assert.equal(noReply.verified,false);
});
test('independent image reads overlap. Repeated references are fetched once, without changing the bytes',async t=>{
 let count=0,active=0,peak=0;
 t.mock.method(globalThis,'fetch',async url=>{
  count++;peak=Math.max(peak,++active);await new Promise(r=>setTimeout(r,8));active--;
  return {ok:true,blob:async()=>new Blob([url],{type:'image/png'})};
 });
 const prev=globalThis.FileReader;
 try{
  globalThis.FileReader=class {async readAsDataURL(b){this.result='data:'+await b.text();this.onload()}};
  const images=['a','b','a','c','d','b'].map(href=>({tagName:'image',getAttribute:()=>href,setAttribute(k,v){this.src=v},hasAttribute:()=>false}));
  await inlineSvgCaptureImages({querySelectorAll:()=>images,baseURI:'https://example.invalid/'},new AbortController().signal,{includeHtmlImages:true});
  assert.equal(count,4);assert.equal(peak,3);assert.equal(images[0].src,images[2].src);assert.equal(images[1].src,'data:https://example.invalid/b');
 }finally{if(prev)globalThis.FileReader=prev;else delete globalThis.FileReader}
});
