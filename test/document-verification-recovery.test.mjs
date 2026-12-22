import { register } from 'node:module';
import assert from 'node:assert/strict';
register('./_mount-loader.mjs', import.meta.url);
const {installBrowserGlobals}=await import('../src/test/mocks/browserGlobals.mjs');
installBrowserGlobals();
globalThis.document.documentElement ??= { dataset: {} };
const {base44}=await import('../src/test/mocks/base44ClientMock.mjs');
const React=await import('react');
const {default:Renderer,act}=await import('react-test-renderer');
const {useDocumentWorkflowStatus}=await import('../src/components/documentWorkflow/useDocumentWorkflowStatus.js');
const {default:DocumentCard}=await import('../src/components/documentWorkflow/DocumentCard.jsx');
const records=['project','speaker_design','system_design_summary'].map(document_type=>({
 document_type,version_id:'v1',selected_version_ids:['v1'],file_uri:'private/saved.pdf',
 source_fingerprints:{engineeringFingerprint:'saved'},
}));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const pub=(fingerprint,width=5)=>({
 engineering_fingerprint:fingerprint,
 report_snapshot:{report_project:{project_id:'p1',version_id:'v1',roomDims:{widthM:width,lengthM:6,heightM:2.5}}},
});
let pending, calls=0, mode='delay';
base44.entities={
 ProjectAssetExport:{filter:async()=>({items:records})},
 ProjectVersion:{filter:async()=>({items:[{id:'v1',published_fingerprint:'current'}]})},
};
base44.functions.invoke=async(name,payload)=>{
 if(name!=='readPublishedEngineering')return {data:{}};
 assert.equal(payload.project_id,'p1');
 assert.equal(payload.version_id,'v1');
 const historical=payload.engineering_fingerprint==='saved';
 if(!historical) {
  calls++;
  if(mode==='delay')return new Promise((resolve,reject)=>{pending={resolve,reject}});
  if(mode==='error')throw Object.assign(new Error('unavailable'),{status:503});
 }
 const publication=historical?(mode==='missing-history'?null:pub('saved')):mode==='missing'?null:pub('current',mode==='changed'?6:5);
 return {data:{version:{id:'v1',published_fingerprint:'current'},publication,
  status:publication?'published':'stale',acknowledgement:{durably_published:!!publication}}};
};
const observedReads=[];
let api;function Host({versionId='v1'}){api=useDocumentWorkflowStatus({projectId:'p1',versionId});observedReads.push(api.loading);return null}
let tree;await act(async()=>{tree=Renderer.create(React.createElement(Host))});
assert.equal(api.loading,true);const started=calls;
await act(async()=>{api.retry();api.retry()});assert.equal(calls,started,'retry cannot discard pending source read');
let card;await act(async()=>{card=Renderer.create(React.createElement(DocumentCard,{number:'1',label:'Technical Report',state:'verification_unavailable',verifying:api.loading,canAct:true,actLabel:'Retry verification',onAct:api.retry}))});
assert.match(JSON.stringify(card.toJSON()),/Checking results/);
assert.doesNotMatch(JSON.stringify(card.toJSON()),/Retry verification/);
const first = pending;
await act(async()=>first.reject(Object.assign(new Error('offline'),{status:503})));
assert.equal(api.loading,true,'one passive retry is pending');
await act(async()=>{
  const deadline = Date.now() + 2500;
  while(first===pending && Date.now()<deadline) await new Promise(resolve=>setTimeout(resolve,25));
  assert.notEqual(first,pending,'the one coordinated retry must have started');
  pending.reject(Object.assign(new Error('offline'),{status:503}));
});
assert.equal(api.loading,false);assert.match(api.verificationError,/503/);
assert.equal(api.technicalReport.state,'verification_unavailable');
mode='ok';await act(async()=>api.retry());
assert.equal(calls,started+2);assert.equal(api.verificationError,null);
for(const key of ['technicalReport','speakerDesign','clientProposal'])assert.equal(api[key].state,'ready');
mode='missing-history';await act(async()=>api.retry());
assert.equal(api.technicalReport.state,'verification_unavailable');
assert.equal(api.currentIssueFingerprint,'current','the existing issued PDF remains unverified but the fresh source is valid');
assert.equal(api.proposalAvailable,false);
mode='missing';await act(async()=>api.retry());assert.equal(api.technicalReport.state,'verification_unavailable');
assert.equal(api.currentIssueFingerprint,null,'missing current evidence cannot enable fresh issuance');
for(const record of records) record.source_fingerprints.engineeringFingerprint='current';
mode='error';await act(async()=>api.retry());
for(const name of ['technicalReport','speakerDesign','clientProposal']) assert.equal(api[name].state,'verification_unavailable');
for(const record of records) record.source_fingerprints.engineeringFingerprint='saved';
mode='changed';await act(async()=>api.retry());assert.equal(api.technicalReport.state,'outdated');
mode='ok';await act(async()=>api.retry());assert.equal(api.technicalReport.state,'ready');
observedReads.length=0;
await act(async()=>tree.update(React.createElement(Host,{versionId:'v2'})));
assert.equal(observedReads[0],true,'a changed version cannot show the prior count before its effect');
assert.equal(api.loading,false,'a genuinely empty version settles');
assert.equal(api.currentIssueFingerprint,null);
act(()=>{tree.unmount();card.unmount()});
await act(async()=>{tree=Renderer.create(React.createElement(Host))});
assert.equal(api.clientProposal.state,'ready','remount resolves stored equivalent sources');
act(()=>tree.unmount());
console.log('PASS: pending read, repeated retry guard, explicit failure, fresh retry recovery, missing evidence, material change and remount.');

// Exercise the observed shared-project incident. A Cloudflare origin error
// is unavailable verification; a subsequent authorised HTTP 200 is an empty list.
const { setSharedSummaries } = await import('../src/components/state/sharedProjectStore.js');
const { readPublicationMap } = await import('../src/components/engineering/readPublicationMap.js');
setSharedSummaries([{ id: 'shared-project', active_version_id: 'shared-version' }]);
let issuedCalls = 0, sourceCalls = 0, resolveSource;
base44.functions.invoke = async (name, payload) => {
  if (name === 'readIssuedProjectDocuments') {
    assert.deepEqual(payload, { project_id: 'shared-project', version_id: 'shared-version' });
    issuedCalls++;
    if (issuedCalls === 1) throw Object.assign(new Error('unknown origin error'), { response: { status: 520 } });
    return { data: { items: [], published_fingerprint: 'current' } };
  }
  if (name !== 'readPublishedEngineering') return { data: {} };
  assert.deepEqual(payload, { project_id: 'shared-project', version_id: 'shared-version' });
  sourceCalls++;
  return new Promise(resolve => { resolveSource = resolve; });
};
function SharedHost() {
  api = useDocumentWorkflowStatus({ projectId: 'shared-project', versionId: 'shared-version' });
  return null;
}
await act(async () => { tree = Renderer.create(React.createElement(SharedHost)); });
assert.match(api.verificationError, /HTTP 520/);
assert.equal(api.technicalReport.state, 'verification_unavailable');
assert.equal(sourceCalls, 0, 'an unavailable document list did not start redundant publication verification');
await act(async () => api.retry());
assert.equal(issuedCalls, 2);
assert.equal(sourceCalls, 1);
const overlapping = readPublicationMap('shared-project', 'shared-version', ['current'], { force: true });
assert.equal(sourceCalls, 1, 'overlapping verification shares the exact in-flight publication read');
const sharedPublication = {
  engineering_fingerprint: 'current', report_snapshot: { report_project: { project_id: 'shared-project', version_id: 'shared-version' } },
};
await act(async () => {
  resolveSource({ data: { publication: sharedPublication, status: 'published',
    version: { id: 'shared-version', published_fingerprint: 'current' }, acknowledgement: { durably_published: true } } });
  await overlapping;
});
assert.equal(api.verificationError, null);
assert.ok(!api.technicalReport.record);
assert.notEqual(api.technicalReport.state, 'verification_unavailable');
assert.equal(api.proposalAvailable, false);
act(() => tree.unmount());
setSharedSummaries([]);
console.log('PASS: shared HTTP 520, verified empty list and exact-version publication read coalescing.');


const { useProjectLibraryAssets } = await import('../src/components/library/useProjectLibraryAssets.js');
const { resolveIssuedDocumentUrl } = await import('../src/components/library/issuedDocument/issuedDocumentActions.js');
const fixtureId = 'shared-library-project';
const original = { id:'original', project_id:fixtureId, version_name:'Original Design', version_number:1, controlled_save:true };
const option = { id:'option', project_id:fixtureId, version_name:'New Design Option', version_number:2, controlled_save:false };
const fixed = { id:'issued-pdf', project_id:fixtureId, version_id:original.id, document_type:'speaker_design',
  file_uri:'private/fixture-schedule.pdf', exported_at:'2026-12-10T12:00:00Z' };
let active = true;
const opened = [];
base44.functions.invoke = async (name, body) => {
  if (!active) throw Object.assign(new Error('Project access withdrawn'), { status:403 });
  if (name === 'projectSharePilot') {
    assert.deepEqual(body, { action:'read_project_report', project_id:fixtureId, library:true });
    return { data:{ project_id:fixtureId, versions:[original, option], items:[], controlled_save:true } };
  }
  assert.equal(name, 'readIssuedProjectDocuments');
  assert.equal(body.project_id, fixtureId);
  assert.equal(body.version_id, original.id);
  if (body.record_id) {
    opened.push(body.record_id);
    return { data:{signed_url:'https://storage.invalid/verified-asset'} };
  }
  return { data:{items:[fixed]} };
};
setSharedSummaries([{ id:fixtureId, active_version_id:original.id, versions:[original,option] }]);
function LibraryHost() { api=useProjectLibraryAssets({projectId:fixtureId,activeVersionId:original.id,recipient:true});return null; }
await act(async () => { tree=Renderer.create(React.createElement(LibraryHost)); });
assert.deepEqual(api.versions.map(v => v.id),[original.id,option.id]);
assert.equal(api.error,null);
const issued=api.reportExports[0].record;
assert.equal(issued.id,fixed.id);
assert.equal(await resolveIssuedDocumentUrl(issued),'https://storage.invalid/verified-asset');
assert.deepEqual(opened,[fixed.id]);
active=false;
await act(async()=>api.reload());
assert.ok(api.error);
assert.equal(api.versions.length,0);
assert.equal(api.reportExports.length,0);
setSharedSummaries([]);
await assert.rejects(resolveIssuedDocumentUrl(issued), e=>e.status===403);
act(()=>tree.unmount());
console.log('Shared Library lists both authoritative versions, signs the original issued asset and drops stale data on revocation.');