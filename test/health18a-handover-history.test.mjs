import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { verifyIssuedHistory } from '../base44/shared/issuedHistory.js';
import { storedReportHash } from '../base44/shared/reportRecordRecovery.js';
import { issuedReadRecovery } from '../src/components/library/issuedDocument/issuedReadRecovery.js';
import { resolveWorkflowStatus } from '../src/components/documentWorkflow/documentWorkflowStatus.js';

const fp = 'eng:v1:1111111111111111';
const scope = { project:{id:'p',account_id:'a'},
  version:{id:'v',project_id:'p',account_id:'a',published_fingerprint:'eng:v1:2222222222222222'} };
async function fixture() {
  const items = ['project','speaker_design','system_design_summary'].map((document_type,i)=>({
    id:'asset'+i,document_type,document_operation_id:'stamp'+i,project_id:'p',version_id:'v',account_id:'a',
    file_uri:'private:'+i,filename:'file'+i+'.pdf',title:'Issue '+i,selected_version_ids:['v'],
    source_record_id:i===2?'proposal':'snapshot',source_fingerprints:{engineeringFingerprint:fp},
    exported_at:'2026-12-15T21:00:00.000Z',exported_by:null,preview_status:'available',
    page_count:[40,1,10][i],superseded_by_id:null,source_status_at_export:'current',rendering:'page_raster',
  }));
  const ops = await Promise.all(items.map(async row=>({
    report_record:{state:'stored',asset_id:row.id,identity_hash:await storedReportHash(row)},
    report_upload:{state:'stored',size:6,file_uri:row.file_uri,sha256:createHash('sha256').update('%PDF-1').digest('hex')},
  })));
  let reads=0;
  const service={entities:{MonitoredOperation:{filter:async q=>{
    reads++;assert.deepEqual([q.project_id,q.version_id,q.account_id,q.operation_type],['p','v','a','report_export']);
    return ops.filter(op=>q['report_record.asset_id'].$in.includes(op.report_record.asset_id));
  }}}};
  const verify=()=>verifyIssuedHistory(service,scope,items);
  const status=(verifiedHistory,engineeringFingerprint=scope.version.published_fingerprint)=>resolveWorkflowStatus({
    versionId:'v',engineeringFingerprint,exports:items,verifiedHistory,
  });
  return {items,ops,verify,status,reads:()=>reads};
}

test('three earlier PDFs independently match one receipt batch without current authority',async()=>{
  const f=await fixture();const proofs=await f.verify();assert.equal(f.reads(),1);assert.equal(proofs.length,3);
  const result=f.status(proofs);
  for(const key of ['technicalReport','speakerDesign','clientProposal']){
    assert.equal(result[key].state,'previous');assert.equal(result[key].record.issuedReceipt.size,6);
  }
  assert.equal(result.proposalAvailable,false);
  assert.equal(f.status(proofs,fp).proposalAvailable,true);
  assert.equal(f.status([]).technicalReport.state,'verification_unavailable');
  assert.equal(f.status(proofs,null).speakerDesign.state,'verification_unavailable');
  assert.equal(f.status([{...proofs[0],source_record_id:'different'}]).technicalReport.state,'verification_unavailable');
});

test('a substituted or duplicate receipt, changed registration or wrong scope never qualifies',async()=>{
  for(const change of [f=>f.ops.push(f.ops[0]),f=>f.ops[0].report_upload.file_uri='other',
    f=>f.ops[0].report_upload.sha256='bad',f=>f.ops[0].report_record.state='writing',
    f=>f.items[0].filename='other',f=>f.items[0].source_record_id='other',f=>f.items[0].version_id='other',
    f=>f.items[0].account_id='other',f=>f.items[0].project_id='other',f=>f.items[0].page_count=41,
    f=>f.items[0].source_fingerprints.engineeringFingerprint='eng:v1:ffffffffffffffff']){
    const f=await fixture();change(f);
    assert.equal((await f.verify()).some(x=>x.id==='asset0'),false);
  }
});

test('only an explicit missing historical publication is eligible, never an error or failed audit',async()=>{
  const src=readFileSync('src/components/engineering/readPublicationMap.js','utf8');
  for(const [state,expected] of [['missing',1],['denied',0],['incomplete',0],['wrong-version',0],['failed',0]]){
    const version=scope.version;
    const read=async(p,v,{engineeringFingerprint:key})=>key?{
      readState:state==='failed'?'failed':'success',status:'stale',evidenceState:state==='wrong-version'?'missing':state,
      version:state==='wrong-version'?{...version,id:'other'}:version,requestedEngineeringFingerprint:key,
    }:{readState:'success',version,publication:{engineering_fingerprint:version.published_fingerprint,
      report_snapshot:{report_project:{project_id:p,version_id:v}}},acknowledgement:{durably_published:true}};
    const fn=new Function('fetchDurablePublication',src.slice(src.indexOf('export async function')).replace('export ','')+';return readPublicationMap')(read);
    const misses=[];await fn('p','v',[version.published_fingerprint,fp,fp],{onMissingHistory:x=>misses.push(x)});
    assert.equal(misses.length,expected);
  }
});

test('concurrent document list and history have distinct identities, identical reads join',async()=>{
  let calls=0;const context={};const read=issuedReadRecovery(async(_,body)=>{calls++;return body.purpose||'list'},()=>context);
  const r={project_id:'p',version_id:'v'};const h={...r,purpose:'issued_history'};
  assert.deepEqual(await Promise.all([read(r),read(h),read(h)]),['list','issued_history','issued_history']);assert.equal(calls,2);
});

test('holder updates do not restart card checks, a new list still does',async()=>{
  let snapshot={epoch:1,status:'ok',projects:[{id:'p'}]},checks=0,root;
  const src=readFileSync('src/components/projects/useSharedListState.js','utf8');
  const useList=new Function('React','getSharedListState','loadSharedSummaries','subscribeSharedProjects','waitForDepartingEditingRelease',
    'const {useEffect,useState,useMemo,useSyncExternalStore}=React;'+src.slice(src.indexOf('export default function')).replace('export default ','')+';return useSharedListState;')(
      React,()=>snapshot,async()=>{},()=>()=>{},async()=>{});
  function Probe(){const list=useList(true);React.useEffect(()=>{if(!list.checking) checks++},[list]);return null;}
  await act(async()=>{root=Renderer.create(React.createElement(Probe))});
  for(let n=1;n<=9;n++)await act(async()=>{root.update(React.createElement(Probe,{n}))});
  assert.equal(checks,1);snapshot={...snapshot,projects:[...snapshot.projects]};
  await act(async()=>{root.update(React.createElement(Probe))});
  assert.equal(checks,2);root.unmount();
});

test('stale Open uses one fresh read and never overrides a lock, pending work or changed identity',async()=>{
  const {base44}=await import('../src/test/mocks/base44ClientMock.mjs');
  const {recheckEditingAvailable,resetProjectEditingStatus}=await import('../src/components/state/projectEditingStatusStore.js');
  const invoke=base44.functions.invoke;
  const clear={active:true,editing_enabled:true,holder:null,holder_role:null,pending:null,unresolved_save:false};
  const calls=[];
  try {
    let data=clear;
    base44.functions.invoke=async(name,payload)=>{calls.push([name,payload.action,payload.project_id]);return {data}};
    const read=()=>recheckEditingAvailable('p',()=>true);
    assert.equal(await read(),true);assert.deepEqual(calls,[['projectSharePilot','holder','p']]);
    for(const patch of [{holder:{}},{holder_role:'recipient'},{holder_role:'owner'},{active:false},
      {unresolved_save:true},{pending:{}},{editing_enabled:false},{holder:undefined}]){
      data={...clear,...patch};assert.equal(await read(),false);
    }
    data=clear;assert.equal(await recheckEditingAvailable('p',()=>false),false);
    base44.functions.invoke=async()=>{resetProjectEditingStatus();return {data}};
    assert.equal(await read(),false);
    base44.functions.invoke=async()=>{throw new Error('unavailable')};
    assert.equal(await read(),false);
  } finally {base44.functions.invoke=invoke;resetProjectEditingStatus()}
});
