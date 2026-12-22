import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
register('./_mount-loader.mjs', import.meta.url);
const {installBrowserGlobals}=await import('../src/test/mocks/browserGlobals.mjs');
installBrowserGlobals();
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=await import('react');
const {default:Renderer,act}=await import('react-test-renderer');
const {missingSelection,useMissingSelectionRecovery}=await import('../src/components/documentWorkflow/useMissingSelectionRecovery.js');
const {registerEngineeringPublishTrigger}=await import('../src/components/engineering/engineeringPublishTrigger.js');
const durable={readState:'success',status:'not_calculated',version:{id:'v2',published_fingerprint:null}};
const bass={hydrationSettled:true,authorityStatus:'AUTHORITATIVE',currentFingerprint:'112',contract:{job:{resultFingerprint:'112'}}};
test('only current completed bass and verified absence on the requested version qualify',()=>{
 const select=(d={},b={})=>missingSelection({durable:{...durable,...d},completedBassAuthority:{...bass,...b}},'v2');
 assert.equal(select(),'112');
 for(const d of [{readState:'failed'},{status:'stale'},{version:{id:'v1'}},{version:{id:'v2',published_fingerprint:'selected'}},{publication:{}}]) assert.equal(select(d),null);
 for(const b of [{hydrationSettled:false},{currentFingerprint:'115'},{authorityStatus:'STALE'}]) assert.equal(select({},b),null);
});
test('one fresh request for a new version, no busy or disabled writes, manual recovery after refusal',async()=>{
 const requests=[];
 const unregister=registerEngineeringPublishTrigger('p','v2',request=>{requests.push(request);return false});
 let view, tree;
 function Host({enabled,status}){view=useMissingSelectionRecovery('p','v2','112',enabled,status);return null}
 const render=(enabled,status)=>act(async()=>{
   const el=React.createElement(Host,{enabled,status});
   if(tree) tree.update(el);else tree=Renderer.create(el);
 });
 const original=globalThis.setTimeout;
 const callbacks=[];
 globalThis.setTimeout=(fn,ms,...args)=>ms===3000 ? callbacks.push(fn) : original(fn,ms,...args);
 try {
   await render(false,'failed');assert.equal(view,null);
   await render(true,'publishing');assert.equal(callbacks.length,0);
   await render(true,'failed');assert.equal(callbacks.length,1);
   await act(async()=>callbacks.shift()());
   assert.deepEqual(requests,[{passive:true,missingOnly:true,bassFingerprint:'112'}]);
   await render(true,'queued');await render(true,'failed');
   assert.equal(callbacks.length,0);
   await act(async()=>view.retry());assert.equal(requests.length,2);
   await render(false,'acknowledged');assert.equal(view,null);
 } finally {globalThis.setTimeout=original;unregister();await act(async()=>tree?.unmount())}
});

