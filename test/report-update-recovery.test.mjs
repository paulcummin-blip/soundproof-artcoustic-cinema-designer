import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import { createSnapshotClient, loadSnapshotStore } from '../src/test/fixtures/reportSnapshotStoreHarness.mjs';
import { reportSaveNotice } from '../src/components/report/reportPreparationRecovery.js';
register('./_mount-loader.mjs',import.meta.url);
const old = {id:'row',project_id:'p',version_id:'v',account_id:'a',report_type:'project',
  status:'current',generated_at:'then',source_fingerprints:{engineeringFingerprint:'old'},payload:{}};
const {id, ...data} = old;
const record = {...data,generated_at:'now',source_fingerprints:{engineeringFingerprint:'new'},payload:{pages:[1,2]}};

for (const mode of ['lost reply','never arrived','different version','different payload','unverified read','forbidden','different generation','different engineering','other account']) {
  test('Report update with ' + mode, async()=>{
    const h=createSnapshotClient([old]);
    const api=h.client.entities.ReportSnapshot;
    const update=api.update;
    let notified=0,attempts=0;
    api.update=async(key,value)=>{
      attempts++;
      if(mode==='forbidden')throw Object.assign(new Error('denied'),{status:403});
      if(mode!=='never arrived')await update(key,value);
      const row=h.store.get(key);
      if(mode==='different version')row.version_id='v2';
      if(mode==='different generation')row.generated_at='later';
      if(mode==='different payload')row.payload.pages=[3];
      if(mode==='different engineering')row.source_fingerprints.engineeringFingerprint='other';
      if(mode==='other account')row.account_id='a2';
      if(mode==='unverified read')api.get=async()=>{throw new Error('offline')};
      throw Object.assign(new Error('Network Error'),{code:'ERR_NETWORK'});
    };
    const {saveReportSnapshot}=await loadSnapshotStore(h.client,()=>notified++);
    const save=()=>saveReportSnapshot({existing:old,record,currentFingerprint:'new'});
    if(mode==='lost reply')assert.equal((await save()).id,'row');
    else await assert.rejects(save);
    assert.equal(attempts,1);
    assert.equal(h.calls.filter(c=>c.op==='create').length,0);
    assert.equal(notified,mode==='lost reply'?1:0);
    if(mode==='forbidden')assert.equal(h.calls.filter(c=>c.op==='get').length,0);
    if(mode==='never arrived') {
      assert.deepEqual(h.read(id),old);
      api.update=update;
      assert.equal((await save()).generated_at,'now');
      assert.equal(notified,1);
    }
  });
}
test('Preparation stops on failure and restarts on a deliberate retry', async()=>{
  const {default: useGenerationScreen}=await import('../src/components/report/client/generation/useGenerationScreen.js');
  const progressStore={subscribe:()=>()=>{},getSnapshot:()=>null};
  let result, retries=0,complete=0;
  function Screen({paused,stored}) {
    result=useGenerationScreen({projectId:'p',progressStore,reportReady:true,
      publication:{status:stored?'complete':'idle',reportStored:stored},
      snapshotAttention:paused?reportSaveNotice('write',()=>retries++):null,
      onStored:()=>complete++});
    return null;
  }
  let tree;
  const show=async(paused,stored=false)=>act(async()=>{
    const el=React.createElement(Screen,{paused,stored});
    if(tree)tree.update(el);else tree=Renderer.create(el);
  });
  await show(false);
  assert.equal(result.clock.running,true);
  await show(true);
  assert.equal(result.clock.running,false);
  assert.equal(result.mode,'attention');
  assert.equal(result.notice.retryLabel,'Retry save');
  assert.equal(result.secondary,null);
  assert.equal(complete,0);
  assert.equal(retries,0);
  result.onRetryGeneric();
  await show(false);
  assert.equal(result.clock.running,true);
  assert.equal(retries,1);
  assert.equal(complete,0);
  await show(false,true);
  assert.equal(complete,1);
  await act(async()=>tree.unmount());
});
test('A paused screen replaces the working message, timer and progress list with recovery',async()=>{
  const stubs={'react-dom':'export const createPortal=element=>element',
    '@/components/branding/SoundProofBrandLockup':'export default ()=>null'};
  register('data:text/javascript,'+encodeURIComponent(`const map=${JSON.stringify(stubs)};
    export function resolve(s,c,next){return Object.hasOwn(map,s)?{url:'data:text/javascript,'+encodeURIComponent(map[s]),shortCircuit:true}:next(s,c)}`));
  const {default:Overlay}=await import('../src/components/report/client/generation/TechnicalReportGenerationOverlay.jsx');
  const original=globalThis.document;
  globalThis.document={body:{}};
  let tree;
  try {
    const {onRetry,...copy}=reportSaveNotice('write',()=>{});
    await act(async()=>{tree=Renderer.create(React.createElement(Overlay,{
      mode:'attention',steps:[{label:'Preparing report',state:'attention'}],
      notice:{...copy,items:[]},onRetryGeneric:onRetry,onBack:()=>{},
      clock:{running:false,getElapsedSeconds:()=>321,getStageSeconds:()=>321}
    }))});
    const ui=JSON.stringify(tree.toJSON());
    assert.doesNotMatch(ui,/coming together|Elapsed|5:21|Preparing report/);
    assert.match(ui,/Preparation paused/);
    assert.match(ui,/Retry save/);
    assert.match(ui,/Back to Project/);
  } finally {
    if(tree)await act(async()=>tree.unmount());
    globalThis.document=original;
  }
});
test('Unverified design, permissions and bass results never trigger blind retries',()=>{
  for(const kind of ['access','bass','assessment','conflict','changed','evidence']){
    assert.equal(reportSaveNotice(kind,()=>{}).onRetry,null);
  }
  assert.equal(reportSaveNotice('read',()=>{}).retryLabel,'Retry check');
});