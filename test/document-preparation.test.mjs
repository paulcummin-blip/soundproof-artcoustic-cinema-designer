import {register} from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
register('./_mount-loader.mjs',import.meta.url);
const stubs={
  'react-router-dom':'export const useNavigate=()=>url=>globalThis.fixture.urls.push(url)',
  '@/components/state/sharedProjectStore':'export const isSharedProject=()=>false',
  '@/components/library/libraryNavigation':'export const imageLibraryPath=()=>""',
  '@/components/report/speakerDesign/ensureSpeakerDesignForVersion':'export const ensureSpeakerDesignForVersion=x=>globalThis.fixture.schedule.push(x)',
  '@/components/library/issuedDocument/issuedDocumentActions':'export const openIssuedDocument=x=>globalThis.fixture.opened.push(x);export const downloadIssuedDocument=()=>{}',
  '@/components/adi/designContext/resolveSavedDesignContext':'export const resolveSavedDesignContext=async()=>({skippedQuestionIds:[],contextRevision:"ctx"})',
  '@/lib/AuthContext':'export const useAuth=()=>({})',
  './useProjectImageCount':'export const useProjectImageCount=()=>({count:0})',
  './useDocumentCreationReadiness':'export const useDocumentCreationReadiness=()=>globalThis.fixture.creation',
  './useDocumentDownloadStatus':'export const useDocumentDownloadStatus=()=>({})',
  './ReportPhotoPicker':'export default ()=>null',
  '@/components/proposal/proposalRoutes':'export const createProposalPath=()=>""',
};
register('data:text/javascript,'+encodeURIComponent(`const map=${JSON.stringify(stubs)};
export function resolve(s,c,next){return Object.hasOwn(map,s)?{url:'data:text/javascript,'+encodeURIComponent(map[s]),shortCircuit:true}:next(s,c)}`));
const {installBrowserGlobals}=await import('../src/test/mocks/browserGlobals.mjs');
installBrowserGlobals();
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {default:Panel}=await import('../src/components/documentWorkflow/DocumentWorkflowPanel.jsx');
const {registerEngineeringPublishTrigger}=await import('../src/components/engineering/engineeringPublishTrigger.js');
const {BassResultsProvider}=await import('../src/components/room/bass/bassResultsStore.js');
let seq=0;
async function setup(t,overrides={}){
  const f=globalThis.fixture={urls:[],schedule:[],opened:[],requests:0,reads:0,checks:0,calculations:0};
  const projectId='p'+(++seq),versionId='v';
  const doc={state:'outdated',record:{id:'previous'},freshnessReason:'Speaker positions changed.'};
  const workflowStatus={technicalReport:doc,speakerDesign:doc,clientProposal:doc,currentIssueFingerprint:'a',retry:()=>f.reads++};
  f.creation={canCreate:false,status:'blocked',assessmentBlocked:true,assessment:{active:true,changed:true,retry:()=>f.checks++}};
  f.props={projectId,versionId,workflowStatus,...overrides};
  f.bass={scopeId:projectId,versionId,canCalculate:true,onCalculate:()=>{f.calculations++}};
  const stop=registerEngineeringPublishTrigger(projectId,versionId,()=>{f.requests++;return !f.refuse});
  f.render=async()=>act(async()=>{
    const h=React.createElement(BassResultsProvider,{value:{...f.bass}},React.createElement(Panel,f.props));
    if(f.tree) f.tree.update(h);else f.tree=Renderer.create(h);
  });
  t.after(async()=>{stop();await act(async()=>f.tree.unmount())});
  f.json=()=>JSON.stringify(f.tree.toJSON());
  f.button=label=>f.tree.root.findAllByType('button').find(b=>b.children.includes(label));
  f.click=label=>act(async()=>{const btn=f.button(label);assert.ok(btn && !btn.props.disabled,label);await btn.props.onClick()});
  f.ready=async()=>{
    f.creation={...f.creation,canCreate:true,status:'ready',assessmentBlocked:false,assessment:{...f.creation.assessment,fingerprint:'b'}};
    f.props.workflowStatus={...workflowStatus,currentIssueFingerprint:'b'};
    await f.render();
  };
  await f.render();return f;
}
test('outdated PDFs, current comparison and stale seating: one click continues only after fresh evidence',async t=>{
 const f=await setup(t);
 assert.doesNotMatch(f.json(),/Performance Current|Document creation is available once/);
 assert.match(f.json(),/Technical Report and Speaker Design/);
 assert.ok(!f.button('Update Client Proposal'));
 await f.click('Open previous PDF');assert.equal(f.opened.length,1);assert.equal(f.requests,0);
 await f.click('Update Technical Report');assert.equal(f.requests,1);assert.equal(f.urls.length,0);
 assert.ok(f.button('Cancel'));assert.ok(!f.button('Update Technical Report'));
 f.creation.publicationStatus='acknowledged';f.props.workflowStatus.loading=true;await f.render();
 assert.equal(f.urls.length,0);
 f.props.workflowStatus.loading=false;await f.ready();await f.render();
 assert.equal(f.urls.length,1);assert.match(f.urls[0],/updateReport=1/);assert.match(f.urls[0],/versionId=v/);
 assert.equal(f.schedule.length,0);
});
test('an unsuccessful read retries verification only',async t=>{
 const f=await setup(t);f.creation.assessment.readFailed=true;await f.render();
 await f.click('Update Technical Report');assert.equal(f.checks,1);
 assert.equal(f.requests,0);assert.equal(f.urls.length,0);assert.match(f.json(),/connection/);
});
for(const reason of ['cancel','version','failure','pricing','ownership'])test(reason+' stops a pending request',async t=>{
 const f=await setup(t);await f.click('Update Technical Report');
 if(reason==='cancel') await f.click('Cancel');
 if(reason==='version')f.props.versionId='other';
 if(reason==='failure')f.creation.publicationStatus='failed';
 if(reason==='pricing'){f.creation.assessmentBlocked=false;f.creation.message='Complete product pricing';}
 if(reason==='ownership')f.props.workflowStatus.verificationError='ownership_conflict';
 await f.render();await f.ready();assert.equal(f.urls.length,0);
});
test('speaker design reuses the approved route after checking current results',async t=>{
 const f=await setup(t);f.creation.assessment.changed=false;f.props.workflowStatus.loading=false;await f.render();
 await f.click('Update Speaker Design');assert.equal(f.checks,1);
 await f.ready();assert.equal(f.schedule.length,1);assert.equal(f.schedule[0].engineeringFingerprint,'b');assert.equal(f.urls.length,0);
});
test('no repeated assessment when bass needs updating',async t=>{
 const f=await setup(t);f.refuse=true;
 await f.click('Update Technical Report');await f.render();assert.equal(f.calculations,1);
 f.bass.calculationInProgress=true;await f.render();assert.equal(f.urls.length,0);
 f.bass.calculationInProgress=false;f.bass.hasCurrentResult=true;f.refuse=false;await f.render();
 await f.ready();assert.equal(f.calculations,1);assert.equal(f.urls.length,1);
});
test('read-only never offers a working update',async t=>{
 const f=await setup(t,{disabled:true});assert.ok(f.button('Update Technical Report').props.disabled);
 assert.equal(f.requests,0);
});
