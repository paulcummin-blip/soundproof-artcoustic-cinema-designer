import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { boundedExportRead } from '../src/components/library/issuedDocument/issuedExportDurability.js';
import { readWizardDraft, writeWizardDraft, clearWizardDraft } from '../src/components/proposal/wizard/proposalWizardDraft.js';
import { resolveWorkflowStatus } from '../src/components/documentWorkflow/documentWorkflowStatus.js';
import { monitorFailureFor } from '../src/components/report/client/reportFailureStage.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
async function loadModule(path, mocks, globals = {}) {
  const context = vm.createContext({ console, setTimeout, clearTimeout, ...globals });
  const source = new vm.SourceTextModule(read(path), { context });
  await source.link((specifier) => {
    assert.ok(specifier in mocks, 'Unmocked dependency: ' + specifier);
    const values = mocks[specifier];
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    }, { context });
  });
  await source.evaluate();
  return source.namespace;
}
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
async function exportFixture(store, snapshotFailure = false, retry = async () => ({ok:true})) {
  const values = [];
  let prints = 0, closes = 0;
  const mocks = {
    react: { useState: value => { const i = values.length; values.push(value); return [value, next => { values[i] = typeof next === 'function' ? next(values[i]) : next; }]; },
      useSyncExternalStore: (subscribe,getSnapshot) => getSnapshot(), useCallback: fn => fn, useRef: value => ({current:value}), useEffect() {} },
    '@/components/report/reportPdfTitle': { buildProjectReportTitle: () => 'Sound Proof Technical Report - Audit - Original Design' },
    '@/components/report/printDocumentTitle': { applyPrintDocumentTitle() {}, restorePrintDocumentTitle() {} },
    '@/components/report/reportPrintWindow': { findReportPrintNode: () => ({}), openReportPrintWindow: () => ({}),
      printReportInWindow: async () => { prints++; return { printed:true }; }, closeReportPrintWindow: () => { closes++; } },
    '@/components/report/printReadiness': { PRINT_NOT_READY_MESSAGE:'Not ready', describePrintReadinessFailure: () => 'Not ready', preparePrintDocument: async () => ({ready:true}) },
    '@/components/library/issuedDocument/recordIssuedExport': { snapshotIssuedComposition: () => { if(snapshotFailure) throw Error('Snapshot unavailable'); return {nodeHtml:'<div>Audit</div>'}; } },
    '@/components/report/projectReport/storeProjectReportPublication': { storeProjectReportPublication: store, retryPublicationDocument: retry, PUBLICATION_DOCUMENT: {PROJECT_REPORT:'project_report',SPEAKER_DESIGN:'speaker_design'} },
    // Dependencies the hook gained after this harness was written (REPORT-03B harness refresh).
    './verifyTechnicalAppendix': { verifyTechnicalAppendix() {} },
    '@/components/state/documentEditingAuthority': { documentEditingFields: () => ({}) },
    '@/components/report/printHeaderLogoSizing': { applyPrintHeaderLogoSizing() {} },
    './reportOperationRegistration': { ensureReportRegistration: async () => {} },
    './reportFailureStage': { monitorFailureFor },
    '@/api/base44Client': { base44: { functions: { invoke: async () => ({}) } } },
  };
  const mod = await loadModule('src/components/report/client/useClientReportPdfExport.js', mocks, {
    window: { addEventListener() {}, removeEventListener() {} }, document: {body:{classList:{remove(){},add(){}}}},
    crypto: { randomUUID: () => 'op-fictional-0001' },
    Image: class { set src(value) { queueMicrotask(() => this.onload()); } },
  });
  const flow = mod.useClientReportPdfExport({activePageCount:1, projectName:'Audit',logoUrl:'logo',issuedDocument:{projectId:'p1',versionId:'v1',documentType:'project',issueFingerprint:'fp1'}});
  return {flow, values, prints:()=>prints, closes:()=>closes};
}
test('Print/download cannot precede durable storage; exact project/version reaches storage', async () => {
  const pending = deferred(); let input;
  const f = await exportFixture(params => { input=params; return pending.promise; });
  const run=f.flow.handleExport(); let settled=false; run.then(()=>{settled=true;});
  await new Promise(r=>setImmediate(r));
  assert.equal(f.prints(),0); assert.equal(settled,false);
  assert.equal(f.values[2].status,'storing');
  assert.equal(input.projectId,'p1'); assert.equal(input.versionId,'v1');
  pending.resolve({complete:true,failed:[],stored:['project_report']});
  await run; assert.equal(f.prints(),1); assert.equal(f.values[2].status,'complete');
});
test('Storage rejection preserves actionable failure and never opens print', async () => {
  const f=await exportFixture(async()=>{throw new Error('Asset registration refused');});
  await f.flow.handleExport();
  assert.equal(f.prints(),0); assert.equal(f.closes(),1);
  assert.equal(f.values[2].status,'incomplete');
  assert.match(f.values[2].failed[0].error,/registration refused/);
  assert.equal(f.values[0],false);
});
test('Reported partial storage failure never counts as creation', async () => {
  const f=await exportFixture(async()=>({complete:false,stored:['speaker_design'],failed:[{key:'project_report',error:'Upload failed'}]}));
  await f.flow.handleExport(); assert.equal(f.prints(),0); assert.equal(f.values[2].status,'incomplete');
});
test('A companion without a Technical Report composition cannot complete publication', async () => {
  let calls=0;
  const mod=await loadModule('src/components/report/projectReport/storeProjectReportPublication.js', {
    '@/components/library/issuedDocument/issuedExportDurability':{boundedExportRead},
    '@/components/library/issuedDocument/recordIssuedExport':{storeIssuedDocument:async()=>{calls++;},retryIssuedExportStorage:async()=>({ok:true})},
    '@/components/library/issuedDocument/pendingIssuedExportStore':{clearPendingExport(){},pendingExportKey:()=>'',peekPendingExport:()=>null},
    '@/components/report/speakerDesign/ensureSpeakerDesignForVersion':{ensureSpeakerDesignForVersion:async()=>{calls++;return {status:'stored'};}},
    '@/components/library/issuedDocument/exportStorageFailure':{asExportStorageError:e=>e,buildExportStorageDiagnostic:x=>x},
    '@/components/library/issuedDocument/exportStorageDiagnosticLog':{writeExportStorageDiagnostic(){}},
    '@/components/proposal/sourceAuthority/reportSourceSignal':{notifyReportSourceStored(){}}
  });
  const result=await mod.storeProjectReportPublication({speakerDesignParams:{projectId:'p1',groups:[{}]}});
  assert.equal(result.complete,false); assert.equal(result.failed[0].key,'project_report'); assert.equal(calls,0);
});
test('A draft can only resume for its own explicitly requested project/version', () => {
  const memory=new Map(); globalThis.window={sessionStorage:{getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}};
  writeWizardDraft({projectId:'holborn',selectedVersionIds:['h1'],clientBrief:'Showroom',clarificationAnswers:{q1:{status:'answered',answer:'Holborn'}}});
  assert.equal(readWizardDraft({projectId:'doran',versionId:'d1'}),null);
  assert.equal(readWizardDraft({versionId:'d1'}),null);
  assert.equal(readWizardDraft({projectId:'holborn',versionId:'h2'}),null);
  assert.equal(readWizardDraft({projectId:'holborn',versionId:'h1'}).clientBrief,'Showroom');
  clearWizardDraft(); delete globalThis.window;
});
test('Duplicate/missing/wrong-version files cannot create false readiness; final deletion relocks proposal', () => {
  const file=(type,patch={})=>({document_type:type,version_id:'v1',file_uri:'stored.pdf',source_fingerprints:{engineeringFingerprint:'fp1'},...patch});
  const status=exports=>resolveWorkflowStatus({exports,versionId:'v1',engineeringFingerprint:'fp1'});
  const speaker=file('speaker_design'),report=file('project');
  assert.equal(status([speaker,report,report]).proposalAvailable,true);
  assert.equal(status([speaker,report]).proposalAvailable,true);
  assert.equal(status([speaker]).technicalReport.state,'not_created');
  assert.equal(status([speaker]).proposalAvailable,false);
  for(const patch of [{version_id:'v2'},{file_uri:null},{source_fingerprints:{engineeringFingerprint:'old'}}])
    assert.equal(status([speaker,file('project',patch),file('project',patch)]).proposalAvailable,false);
});

test('Storage retry registers the held PDF without recapturing or uploading it', async () => {
  let captures=0,retries=0;
  const mod=await loadModule('src/components/report/projectReport/storeProjectReportPublication.js', {
    '@/components/library/issuedDocument/issuedExportDurability':{boundedExportRead},
    '@/components/library/issuedDocument/recordIssuedExport':{
      storeIssuedDocument:async()=>{captures++;},
      retryIssuedExportStorage:async key=>{retries++;assert.equal(key,'p1|project|Audit.pdf');return {ok:true};}
    },
    '@/components/library/issuedDocument/pendingIssuedExportStore':{
      clearPendingExport(){},
      pendingExportKey:x=>[x.projectId,x.documentType,x.filename].join('|'),
      peekPendingExport:()=>({blob:{},issued:{versionId:'v1'},fileUri:'existing-private-pdf'})
    },
    '@/components/report/speakerDesign/ensureSpeakerDesignForVersion':{ensureSpeakerDesignForVersion:async()=>({status:'stored'})},
    '@/components/library/issuedDocument/exportStorageFailure':{asExportStorageError:e=>e,buildExportStorageDiagnostic:x=>x},
    '@/components/library/issuedDocument/exportStorageDiagnosticLog':{writeExportStorageDiagnostic(){}},
    '@/components/proposal/sourceAuthority/reportSourceSignal':{notifyReportSourceStored(){}}
  });
  const result=await mod.retryPublicationDocument({key:'project_report',reportIdentity:{projectId:'p1',versionId:'v1',documentType:'project',filename:'Audit'},reportSnapshot:{nodeHtml:'fixture'}});
  assert.equal(result.ok,true);assert.equal(captures,0);assert.equal(retries,1);
});
test('An old version-only entry resolves its actual project; mismatched links fail closed', async () => {
  for (const projectId of [null,'wrong-project']) {
    let resolved;
    const mod=await loadModule('src/components/proposal/wizard/useProposalEntryContext.js', {
      react:{useState:()=>[null,x=>{resolved=x;}],useEffect:fn=>fn()},
      '@/components/state/sharedProjectStore':{isSharedProject:()=>false},
      '@/components/library/issuedDocument/sharedIssuedDocuments':{readSharedDocumentDesign:async()=>null},
      '@/api/base44Client':{base44:{entities:{ProjectVersion:{filter:async()=>[{id:'v1',project_id:'doran'}]}}}}
    });
    mod.default(projectId,'v1');await new Promise(r=>setImmediate(r));
    if(projectId) assert.match(resolved.error,/does not belong/);
    else { assert.equal(resolved.projectId,'doran');assert.equal(resolved.versionId,'v1');}
  }
});


test('Snapshot exception releases preparing state and exposes a recoverable error', async () => {
  let writes=0;const f=await exportFixture(async()=>{writes++;},true);
  await f.flow.handleExport({storeOnly:true});
  assert.equal(writes,0);assert.equal(f.values[0],false);assert.equal(f.values[2].status,'incomplete');
  assert.match(f.values[1],/Snapshot unavailable/);
});
test('Retry exceptions leave storing state and successful retry clears old error',async()=>{
  let attempt=0;
  const f=await exportFixture(async()=>({complete:false,failed:[{key:'project_report',error:'lost ack'}]}),false,async()=>{if(attempt++===0)throw Error('read failed');return {ok:true};});
  await f.flow.handleExport({storeOnly:true});
  await f.flow.retryMissing('project_report');assert.equal(f.values[2].status,'incomplete');
  assert.match(f.values[2].failed[0].error,/read failed/);
  await f.flow.retryMissing('project_report');assert.equal(f.values[2].status,'complete');assert.equal(f.values[1],null);
});

test('A typed upload-ack-pending outcome is classified as storagePending, not a terminal failure', async () => {
  const mod=await loadModule('src/components/report/projectReport/storeProjectReportPublication.js', {
    '@/components/library/issuedDocument/issuedExportDurability':{boundedExportRead},
    '@/components/library/issuedDocument/recordIssuedExport':{
      storeIssuedDocument:async()=>{const e=Object.assign(new Error('PDF upload acknowledgement is still pending.'),{code:'UPLOAD_ACK_PENDING'});throw e;},
      retryIssuedExportStorage:async()=>({ok:false}),
    },
    '@/components/library/issuedDocument/pendingIssuedExportStore':{clearPendingExport(){},pendingExportKey:()=>'',peekPendingExport:()=>null},
    '@/components/report/speakerDesign/ensureSpeakerDesignForVersion':{ensureSpeakerDesignForVersion:async()=>({status:'stored'})},
    '@/components/library/issuedDocument/exportStorageFailure':{asExportStorageError:e=>e,buildExportStorageDiagnostic:x=>x,describeError:e=>e?.detail||e?.message||'failed'},
    '@/components/library/issuedDocument/exportStorageDiagnosticLog':{writeExportStorageDiagnostic(){}},
    '@/components/proposal/sourceAuthority/reportSourceSignal':{notifyReportSourceStored(){}},
    '@/components/state/sharedProjectStore':{isSharedProject:()=>false},
  });
  const result=await mod.storeProjectReportPublication({
    reportIdentity:{projectId:'p1',versionId:'v1',documentType:'project',filename:'Audit.pdf'},
    reportSnapshot:{nodeHtml:'fixture'},
  });
  assert.equal(result.complete,false);
  assert.equal(result.storagePending,true);
  assert.equal(result.failed.length,0);
  assert.equal(result.pending.length,1);
  assert.equal(result.pending[0].key,'project_report');
  assert.equal(result.pending[0].code,'UPLOAD_ACK_PENDING');
});

test('A genuine upload failure is classified as failed, not storagePending', async () => {
  const mod=await loadModule('src/components/report/projectReport/storeProjectReportPublication.js', {
    '@/components/library/issuedDocument/issuedExportDurability':{boundedExportRead},
    '@/components/library/issuedDocument/recordIssuedExport':{
      storeIssuedDocument:async()=>{throw Object.assign(new Error('Storage refused the PDF.'),{status:403});},
      retryIssuedExportStorage:async()=>({ok:false}),
    },
    '@/components/library/issuedDocument/pendingIssuedExportStore':{clearPendingExport(){},pendingExportKey:()=>'',peekPendingExport:()=>null},
    '@/components/report/speakerDesign/ensureSpeakerDesignForVersion':{ensureSpeakerDesignForVersion:async()=>({status:'stored'})},
    '@/components/library/issuedDocument/exportStorageFailure':{asExportStorageError:e=>e,buildExportStorageDiagnostic:x=>x,describeError:e=>e?.detail||e?.message||'failed'},
    '@/components/library/issuedDocument/exportStorageDiagnosticLog':{writeExportStorageDiagnostic(){}},
    '@/components/proposal/sourceAuthority/reportSourceSignal':{notifyReportSourceStored(){}},
    '@/components/state/sharedProjectStore':{isSharedProject:()=>false},
  });
  const result=await mod.storeProjectReportPublication({
    reportIdentity:{projectId:'p1',versionId:'v1',documentType:'project',filename:'Audit.pdf'},
    reportSnapshot:{nodeHtml:'fixture'},
  });
  assert.equal(result.complete,false);
  assert.equal(result.storagePending,false);
  assert.equal(result.failed.length,1);
  assert.equal(result.pending.length,0);
});

test('retryPublicationDocument preserves the pending flag from retryIssuedExportStorage', async () => {
  const mod=await loadModule('src/components/report/projectReport/storeProjectReportPublication.js', {
    '@/components/library/issuedDocument/issuedExportDurability':{boundedExportRead},
    '@/components/library/issuedDocument/recordIssuedExport':{
      storeIssuedDocument:async()=>{throw Object.assign(new Error('pending'),{code:'RECORD_ACK_PENDING'});},
      retryIssuedExportStorage:async()=>({ok:false,reason:'Asset save acknowledgement is still pending.',pending:true,code:'RECORD_ACK_PENDING'}),
    },
    '@/components/library/issuedDocument/pendingIssuedExportStore':{
      clearPendingExport(){},
      pendingExportKey:x=>[x.projectId,x.documentType,x.filename].join('|'),
      peekPendingExport:()=>({blob:{},issued:{versionId:'v1'},fileUri:'existing-private-pdf'}),
    },
    '@/components/report/speakerDesign/ensureSpeakerDesignForVersion':{ensureSpeakerDesignForVersion:async()=>({status:'stored'})},
    '@/components/library/issuedDocument/exportStorageFailure':{asExportStorageError:e=>e,buildExportStorageDiagnostic:x=>x,describeError:e=>e?.detail||e?.message||'failed'},
    '@/components/library/issuedDocument/exportStorageDiagnosticLog':{writeExportStorageDiagnostic(){}},
    '@/components/proposal/sourceAuthority/reportSourceSignal':{notifyReportSourceStored(){}},
    '@/components/state/sharedProjectStore':{isSharedProject:()=>false},
  });
  const result=await mod.retryPublicationDocument({
    key:'project_report',
    reportIdentity:{projectId:'p1',versionId:'v1',documentType:'project',filename:'Audit.pdf'},
    reportSnapshot:{nodeHtml:'fixture'},
  });
  assert.equal(result.ok,false);
  assert.equal(result.pending,true);
  assert.equal(result.code,'RECORD_ACK_PENDING');
});