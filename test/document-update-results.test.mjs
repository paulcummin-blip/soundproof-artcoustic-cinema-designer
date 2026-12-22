import {register} from 'node:module';
import assert from 'node:assert/strict';
register('./_mount-loader.mjs', import.meta.url);
const {installBrowserGlobals}=await import('../src/test/mocks/browserGlobals.mjs');
installBrowserGlobals();
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createElement:h}=await import('react');
const {default:Renderer,act}=await import('react-test-renderer');
const {useResultsRecovery}=await import('../src/components/documentWorkflow/useResultsRecovery.js');
const {registerEngineeringPublishTrigger}=await import('../src/components/engineering/engineeringPublishTrigger.js');
const {recordPublicationAttempt}=await import('../src/components/engineering/publicationAcknowledgementStore.js');
const {BassResultsProvider}=await import('../src/components/room/bass/bassResultsStore.js');
const {default:Card}=await import('../src/components/documentWorkflow/DocumentCard.jsx');
let api, tree, reads=0, publishes=0, assessments=0, accept=false;
const retry=()=>{reads++};
const stop=registerEngineeringPublishTrigger('p','v', options=>{
  if(!options?.passive) publishes++;
  return accept;
});
function Host({error,versionId}) {
  api=useResultsRecovery({projectId:'p',versionId,workflowStatus:{
    verificationError:error, designChanged:error==='DESIGN_CHANGED', retry, checked:true,
    currentIssueFingerprint:error?null:'verified',
  }});
  return null;
}
async function render(error,versionId='v',canCalculate=false){
  const element=h(BassResultsProvider,{value:{scopeId:'p',versionId:'v',canCalculate,onCalculate:args=>{
    assert.deepEqual(args,{assessmentOnly:true}); assessments++;
  }}},h(Host,{error,versionId}));
  await act(async()=>{if(tree)tree.update(element);else tree=Renderer.create(element)});
}
await render('HTTP 403');
assert.equal(api.notice.action,'Check again');
await act(async()=>api.onUpdateResults());
assert.deepEqual([reads,publishes,assessments],[1,0,0]);
await render(null);
assert.equal(api.notice.kind,'current');
await render('DESIGN_CHANGED');
await act(async()=>api.onUpdateResults());
assert.match(api.notice.message,/couldn’t start/);
assert.equal(reads,1);
await render('DESIGN_CHANGED','v',true);
await act(async()=>api.onUpdateResults());
assert.equal(assessments,1);
assert.equal(api.notice.kind,'updating');
await act(async()=>recordPublicationAttempt('p','v',{status:'failed'}));
assert.match(api.notice.message,/couldn’t be saved/);
accept=true;
await act(async()=>api.onUpdateResults());
await act(async()=>api.onUpdateResults());
assert.equal(publishes,3);
assert.equal(reads,1);
await act(async()=>recordPublicationAttempt('p','other',{status:'acknowledged'}));
assert.equal(reads,1);
await act(async()=>recordPublicationAttempt('p','v',{status:'acknowledged'}));
assert.equal(reads,2);
assert.notEqual(api.notice.kind,'current');
await render(null);
assert.equal(api.notice.kind,'current');
await render('DESIGN_CHANGED','v2',true);
await act(async()=>api.onUpdateResults());
assert.equal(assessments,1);
await act(async()=>tree.unmount());
stop();
for(const verifying of [true,false]){
  let card;
  await act(async()=>{card=Renderer.create(h(Card,{state:'verification_unavailable',label:'Technical Report',groupNotice:true,verifying,onOpen:()=>{}}))});
  assert.match(JSON.stringify(card.toJSON()),/Open/);
  assert.doesNotMatch(JSON.stringify(card.toJSON()),/Results need updating|Checking results/);
  await act(async()=>card.unmount());
}
console.log('PASS: read-only retry, refusal, recalculation, failure, acknowledgement, version isolation, saved PDFs');
