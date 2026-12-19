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
  // Sentinels: the Technical Report workflow must never open a window or a print dialogue.
  let prints = 0, opens = 0, snapshots = 0;
  const mocks = {
    react: { useState: value => { const i = values.length; values.push(value); return [value, next => { values[i] = typeof next === 'function' ? next(values[i]) : next; }]; },
      useSyncExternalStore: (subscribe,getSnapshot) => getSnapshot(), useCallback: fn => fn, useRef: value => ({current:value}) },
    '@/components/report/reportPdfTitle': { buildProjectReportTitle: () => 'Sound Proof Technical Report - Audit - Original Design' },
    '@/components/report/reportPrintWindow': { findReportPrintNode: () => ({}) },
    '@/components/library/issuedDocument/recordIssuedExport': { snapshotIssuedComposition: () => { snapshots++; if(snapshotFailure) throw Error('Snapshot unavailable'); return {nodeHtml:'<div>Audit</div>', n:snapshots}; } },
    '@/components/report/projectReport/storeProjectReportPublication': { storeProjectReportPublication: store, retryPublicationDocument: retry, PUBLICATION_DOCUMENT: {PROJECT_REPORT:'project_report',SPEAKER_DESIGN:'speaker_design'} },
    './verifyTechnicalAppendix': { verifyTechnicalAppendix() {} },
    '@/components/state/documentEditingAuthority': { documentEditingFields: () => ({}) },
    './reportOperationRegistration': { ensureReportRegistration: async () => {} },
    './reportFailureStage': { monitorFailureFor },
    '@/api/base44Client': { base44: { functions: { invoke: async () => ({}) } } },
    // REPORT-04B timing diagnostics: pass-through, so the export's own behaviour is what is tested.
    '@/components/library/exportDiagnostics': {
      beginExportDiagnostics: () => null,
      diag: { span: async (_name, fn) => fn(), spanSync: (_name, fn) => fn() },
    },
    '@/components/report/isometric/isometricReportReadinessStore': { isometricReportReady: () => true },
  };
  const mod = await loadModule('src/components/report/client/useClientReportPdfExport.js', mocks, {
    window: { print() { prints++; }, open() { opens++; return {}; }, addEventListener() {}, removeEventListener() {} },
    document: { body:{classList:{remove(){},add(){}}}, fonts:{ready:Promise.resolve()} },
    crypto: { randomUUID: () => 'op-fictional-0001' },
  });
  const flow = mod.useClientReportPdfExport({activePageCount:1, projectName:'Audit',issuedDocument:{projectId:'p1',versionId:'v1',documentType:'project',issueFingerprint:'fp1'}});
  return {flow, values, prints:()=>prints, opens:()=>opens, snapshots:()=>snapshots};
}
const neverPrinted = f => { assert.equal(f.prints(),0,'no print dialogue'); assert.equal(f.opens(),0,'no print window'); };

test('Pending storage never prints or offers download; only verified storage makes the report ready', async () => {
  const pending = deferred(); let input;
  const f = await exportFixture(params => { input=params; return pending.promise; });
  const run=f.flow.handleExport(); let settled=false; run.then(()=>{settled=true;});
  await new Promise(r=>setImmediate(r));
  neverPrinted(f); assert.equal(settled,false);
  assert.equal(f.values[2].status,'storing'); assert.notEqual(f.values[2].status,'complete');
  assert.equal(input.projectId,'p1'); assert.equal(input.versionId,'v1');
  pending.resolve({complete:true,failed:[],stored:['project_report']});
  await run; assert.equal(f.values[2].status,'complete'); assert.equal(f.values[0],false);
  // Even after verified storage the hook issues no second, browser-rendered document.
  neverPrinted(f);
});
test('Storage rejection never qualifies as Report ready and never prints', async () => {
  const f=await exportFixture(async()=>{throw new Error('Asset registration refused');});
  await f.flow.handleExport();
  neverPrinted(f);
  assert.equal(f.values[2].status,'incomplete');
  assert.match(f.values[2].failed[0].error,/registration refused/);
  assert.equal(f.values[0],false);
});
test('Reported partial storage failure never counts as creation and stays recoverable', async () => {
  const f=await exportFixture(async()=>({complete:false,stored:['speaker_design'],failed:[{key:'project_report',error:'Upload failed'}]}));
  await f.flow.handleExport(); neverPrinted(f);
  assert.equal(f.values[2].status,'incomplete');
  assert.deepEqual(f.values[2].failed.map(x=>x.key),['project_report']);
  assert.equal(f.values[0],false, 'the dealer can act again');
});
test('An unconfirmed registration outcome is storage-pending, not ready, and is never printed', async () => {
  const f=await exportFixture(async()=>({complete:false,storagePending:true,failed:[],pending:[{key:'project_report',error:'Asset save acknowledgement is still pending.',code:'RECORD_ACK_PENDING'}]}));
  await f.flow.handleExport(); neverPrinted(f);
  assert.equal(f.values[2].status,'storage_pending'); assert.equal(f.values[1],null);
});
test('PDF creation failure retries from the existing snapshot; uncertain outcome reconciles; neither re-runs the export', async () => {
  let stores=0, storeInput, retryInputs=[]; const outcomes=[{ok:false,error:'Capture failed',stage:'capture'},{ok:false,pending:true,error:'still pending'},{ok:true}];
  const f=await exportFixture(async params=>{stores++;storeInput=params;return {complete:false,failed:[{key:'project_report',error:'Capture failed',stage:'capture'}]};},false,async args=>{retryInputs.push(args);return outcomes.shift();});
  await f.flow.handleExport();
  assert.equal(f.values[2].status,'incomplete'); assert.equal(f.snapshots(),1);
  await f.flow.retryMissing('project_report');            // capture fails again
  assert.equal(f.values[2].status,'incomplete');
  await f.flow.retryMissing('project_report');            // outcome uncertain: reconcile
  assert.equal(f.values[2].status,'storage_pending');
  await f.flow.retryMissing('project_report');            // confirmed
  assert.equal(f.values[2].status,'complete'); assert.equal(f.values[1],null);
  assert.equal(stores,1,'the export itself is never re-run'); assert.equal(f.snapshots(),1,'the composition is never re-captured from the page');
  assert.ok(retryInputs.length===3 && retryInputs.every(a=>a.reportSnapshot===storeInput.reportSnapshot && a.reportIdentity===storeInput.reportIdentity),'every retry reuses the same snapshot and identity');
  neverPrinted(f);
});
test('The Technical Report hook contains no browser print or second-document path', () => {
  const source = read('src/components/report/client/useClientReportPdfExport.js').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm,'');
  for (const forbidden of [/window\.print/, /openReportPrintWindow/, /printReportInWindow/, /closeReportPrintWindow/, /applyPrintDocumentTitle/, /preparePrintDocument/, /window\.open/, /storeOnly/])
    assert.doesNotMatch(source, forbidden, String(forbidden));
  const page = read('src/pages/RP22ClientReport.jsx');
  assert.doesNotMatch(page, /storeOnly/); assert.doesNotMatch(page, /window\.print/);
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
  await f.flow.handleExport();
  assert.equal(writes,0);assert.equal(f.values[0],false);assert.equal(f.values[2].status,'incomplete');
  assert.match(f.values[1],/Snapshot unavailable/);
});
test('Retry exceptions leave storing state and successful retry clears old error',async()=>{
  let attempt=0;
  const f=await exportFixture(async()=>({complete:false,failed:[{key:'project_report',error:'lost ack'}]}),false,async()=>{if(attempt++===0)throw Error('read failed');return {ok:true};});
  await f.flow.handleExport();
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

// ── One authoritative PDF: retrieval returns the registered file, byte for byte ──
const PDF_BYTES = new Uint8Array([0x25,0x50,0x44,0x46,0x2d,0x31,0x2e,0x37,0x0a,0x00,0xff,0x10,0x80,0x7f,0x25,0x25,0x45,0x4f,0x46]);
const sha256Hex = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
async function retrievalFixture({ stored = PDF_BYTES, sharedRead = null } = {}) {
  const downloads = []; const requests = []; let fetched = 0;
  const anchor = { click() { downloads.push({ href: anchor.href, name: anchor.download }); }, remove() {} };
  const objectBlobs = new Map();
  const { verifyIssuedPdf } = await import('../src/components/library/issuedDocument/verifyIssuedPdf.js');
  const mod = await loadModule('src/components/library/issuedDocument/issuedDocumentActions.js', {
    '@/api/base44Client': { base44: {
      integrations: { Core: { CreateFileSignedUrl: async args => { requests.push(args); return { signed_url: 'https://signed.example/' + args.file_uri }; } } },
      functions: { invoke: async () => ({}) } } },
    './verifyIssuedPdf.js': { verifyIssuedPdf },
    './issuedReadRecovery.js': { issuedReadRecovery: () => async body => { requests.push(body); return sharedRead; } },
    '@/components/state/sharedProjectStore': { isSharedProject: id => id === 'shared-project', getSharedReadContext: () => 'ctx' },
  }, {
    fetch: async () => { fetched++; return { ok: true, blob: async () => new Blob([stored], { type: 'application/pdf' }) }; },
    URL: { createObjectURL: blob => { const url = 'blob:' + objectBlobs.size; objectBlobs.set(url, blob); return url; }, revokeObjectURL() {} },
    document: { createElement: () => anchor, body: { appendChild() {} } },
  });
  return { mod, downloads, requests, objectBlobs, fetched: () => fetched };
}
const bytesOf = async blob => new Uint8Array(await blob.arrayBuffer());

test('Download PDF returns the exact registered file, byte for byte, under its registered name', async () => {
  const f = await retrievalFixture();
  const record = { id: 'r1', project_id: 'p1', version_id: 'v1', file_uri: 'private/report.pdf', filename: 'Sound Proof Technical Report - Audit.pdf' };
  await f.mod.downloadIssuedDocument(record);
  assert.equal(f.downloads.length, 1);
  assert.equal(f.downloads[0].name, record.filename);
  assert.deepEqual(f.requests.map(r => r.file_uri), ['private/report.pdf'], 'the registered private file is the only source');
  assert.deepEqual(await bytesOf(f.objectBlobs.get(f.downloads[0].href)), PDF_BYTES);
  assert.equal(f.fetched(), 1);
});

test('With an upload receipt the downloaded bytes must match the verified digest, otherwise nothing is saved', async () => {
  const sharedRead = { data: { signed_url: 'https://signed.example/shared.pdf', sha256: await sha256Hex(PDF_BYTES), size: PDF_BYTES.length } };
  const record = { id: 'r2', project_id: 'p1', version_id: 'v1', file_uri: 'private/report.pdf', document_operation_id: 'op1', filename: 'Report.pdf',
    issuedReceipt: { sha256: sharedRead.data.sha256, size: PDF_BYTES.length } };
  const ok = await retrievalFixture({ sharedRead });
  assert.ok(await ok.mod.downloadIssuedDocument(record), 'verified');
  assert.deepEqual(await bytesOf(ok.objectBlobs.get(ok.downloads[0].href)), PDF_BYTES);
  // A single altered byte in storage is refused before the browser receives it.
  const altered = Uint8Array.from(PDF_BYTES); altered[10] ^= 1;
  const bad = await retrievalFixture({ stored: altered, sharedRead });
  await assert.rejects(() => bad.mod.downloadIssuedDocument(record), /did not match the issued PDF/);
  assert.equal(bad.downloads.length, 0);
});

test('Shared-account retrieval still uses the authorised server read and refuses a disagreeing receipt', async () => {
  const digest = await sha256Hex(PDF_BYTES);
  const record = { id: 'r3', project_id: 'shared-project', version_id: 'v1', filename: 'Shared.pdf', issuedReceipt: { sha256: digest, size: PDF_BYTES.length } };
  const good = await retrievalFixture({ sharedRead: { data: { signed_url: 'https://signed.example/s.pdf', sha256: digest, size: PDF_BYTES.length } } });
  await good.mod.downloadIssuedDocument(record);
  assert.deepEqual(JSON.parse(JSON.stringify(good.requests)), [{ project_id: 'shared-project', version_id: 'v1', record_id: 'r3' }], 'only the authorised server read is used');
  const mismatch = await retrievalFixture({ sharedRead: { data: { signed_url: 'https://signed.example/s.pdf', sha256: 'f'.repeat(64), size: PDF_BYTES.length } } });
  await assert.rejects(() => mismatch.mod.downloadIssuedDocument(record), /could not be confirmed/);
  assert.equal(mismatch.fetched(), 0, 'no file is fetched once the receipt disagrees');
  const unscoped = await retrievalFixture();
  assert.equal(await unscoped.mod.resolveIssuedDocumentUrl({ id: 'r4', project_id: 'shared-project' }), null, 'a record with no version is never resolved');
});

test('The upload receipt must match the completed PDF before a record may exist', async () => {
  const { assertUploadReceipt } = await import('../src/components/library/issuedDocument/reportUploadReceipt.js');
  const entry = { uploadSha256: 'a'.repeat(64), uploadSize: 100 };
  assert.ok(assertUploadReceipt({ state: 'stored', file_uri: 'private/x.pdf', sha256: entry.uploadSha256, size: 100 }, entry));
  for (const receipt of [{ state: 'stored', file_uri: 'p', sha256: 'b'.repeat(64), size: 100 }, { state: 'stored', file_uri: 'p', sha256: entry.uploadSha256, size: 99 },
    { state: 'uploading' }, { state: 'stored', sha256: entry.uploadSha256, size: 100 }])
    assert.throws(() => assertUploadReceipt(receipt, entry));
});

test('Reopening a saved project reads the stored report and never mounts the generator', () => {
  const page = read('src/pages/RP22ClientReport.jsx');
  const router = page.slice(page.indexOf('export default function RP22ClientReport()'), page.indexOf('function GenerateClientReport('));
  // Generation needs an explicit create/update/regenerate intent; everything else is a stored-file read.
  assert.match(router, /completed \|\| !\(intent\.autoStore \|\| intent\.updateReport \|\| intent\.regenerateIntent\)/);
  assert.ok(router.indexOf('<StoredTechnicalReport') < router.indexOf('<GenerateClientReport'));
  assert.match(router, /downloadOnOpen=\{intent\.exportPdf\}/);
  const stored = read('src/components/report/client/StoredTechnicalReport.jsx');
  for (const forbidden of [/useClientReportPdfExport/, /storeProjectReportPublication/, /snapshotIssuedComposition/, /generat/i]) assert.doesNotMatch(stored, forbidden, String(forbidden));
  assert.match(stored, /downloadIssued\(record\)/);
});