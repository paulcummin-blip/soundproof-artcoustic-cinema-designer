import test from 'node:test';
import assert from 'node:assert/strict';
import { handleReportUpload } from '../base44/shared/reportUploadRecovery.js';
import { writeSharedIssuedDocument } from '../base44/shared/controlledDocumentWrite.js';
import { reportUploadReceiptApi } from '../src/components/library/issuedDocument/reportUploadReceipt.js';
import { saveIssuedArtifact } from '../src/components/library/issuedDocument/issuedExportDurability.js';
import { resolveWorkflowStepState, WORKFLOW_STATE } from '../src/components/documentWorkflow/documentWorkflowStatus.js';

// ---------------------------------------------------------------- owner issuance, call by call
function fixture({ createResponse = 'record' } = {}) {
  const op = { id: 'op-record', operation_id: 'internal-report-uuid', operation_type: 'report_export', initiated_by: 'owner', account_id: 'account', project_id: 'internal', version_id: 'original', report_upload: null, report_record: null };
  const user = { id: 'owner', role: 'admin' };
  const actions = []; const reads = { assetFilter: 0 }; const assets = []; const files = new Map();
  const calls = { upload: 0, create: 0, verify: 0, clientCreate: 0 };
  const get = key => key.split('.').reduce((v, k) => v?.[k], op);
  const set = (key, value) => { const parts = key.split('.'); let at = op; while (parts.length > 1) { const k = parts.shift(); at = at[k] ??= {}; } at[parts[0]] = structuredClone(value); };
  const operations = {
    async filter(query) { return (query.id === op.id || query.operation_id === op.operation_id) ? [structuredClone(op)] : []; },
    async updateMany(query, update) {
      const matches = Object.entries(query).every(([key, v]) => v && typeof v === 'object' ? v.$in.includes(get(key)) : (v === null ? get(key) == null : get(key) === v));
      if (!matches) return { updated: 0 };
      for (const [key, value] of Object.entries(update.$set)) set(key, value);
      return { updated: 1 };
    },
  };
  const caller = {
    entities: {
      Project: { filter: async () => [{ id: 'internal', account_id: 'account' }] },
      ProjectVersion: { filter: async () => [{ id: 'original' }] },
      ProjectAssetExport: {
        filter: async () => { reads.assetFilter++; return structuredClone(assets); },
        create: async row => {
          calls.create++;
          const saved = { ...row, id: 'asset-1' }; assets.push(saved);
          return createResponse === 'record' ? saved : undefined;
        },
      },
    },
    integrations: { Core: { UploadPrivateFile: async ({ file }) => { calls.upload++; const uri = 'private/report-' + calls.upload; files.set(uri, new Uint8Array(await file.arrayBuffer())); return { file_uri: uri }; } } },
  };
  const service = { entities: { MonitoredOperation: operations } };
  const entry = {
    issued: { projectId: 'internal', versionId: 'original', accountId: 'account', documentType: 'project', uploadOperationId: op.operation_id, recordRecoveryVersion: 1, selectedVersionIds: ['original'], sourceRecordId: 'frozen', sourceFingerprints: { engineeringFingerprint: 'unchanged' } },
    filename: 'Sound Proof Technical Report.pdf', blob: new Blob(['%PDF-1.7 completed PDF bytes']), pageCount: 35, attemptStartedAt: '2026-12-08T00:00:00.000Z',
  };
  const invoke = async value => {
    actions.push(value.action);
    const data = await handleReportUpload({ service, caller, user, body: value, file: value.file });
    return { data };
  };
  const save = (e = entry) => saveIssuedArtifact({
    entry: e, timeoutMs: 50, update: patch => Object.assign(e, patch),
    api: { ...reportUploadReceiptApi({ invoke, entry: e, update: patch => Object.assign(e, patch) }), find: async () => assets },
    verifyFile: async () => { calls.verify++; },
  });
  return { op, actions, reads, assets, calls, entry, save, invoke };
}

test('a clean owner issuance is prepare, upload and one record write, with no confirming status, read or download', async () => {
  const f = fixture();
  const record = await f.save();
  assert.equal(record.id, 'asset-1');
  assert.deepEqual(f.actions, ['report_upload_prepare', 'report_upload_put', 'report_record_put']);
  assert.equal(f.calls.upload, 1);
  assert.equal(f.calls.create, 1);
  assert.equal(f.calls.verify, 0, 'the acknowledged upload is not downloaded back');
  assert.equal(f.reads.assetFilter, 0, 'a fresh record write is not preceded or followed by a record search');
  assert.equal(f.op.report_record.state, 'stored', 'the durable claim still records the stored asset');
  assert.equal(f.op.report_record.asset_id, 'asset-1');
});

test('an unacknowledged record create is still read back once and never written twice', async () => {
  const f = fixture({ createResponse: 'none' });
  const record = await f.save();
  assert.equal(record.id, 'asset-1');
  assert.equal(f.calls.create, 1);
  assert.equal(f.reads.assetFilter, 1, 'only the absent acknowledgement is read back');
  await f.save();
  assert.equal(f.calls.create, 1, 'a repeat after success creates nothing');
  assert.equal(f.calls.upload, 1);
});

test('a retry after a lost upload response still reconciles the receipt and verifies the stored file', async () => {
  const f = fixture();
  const original = f.invoke;
  let dropped = false;
  const lossy = async value => {
    const result = await original(value);
    if (value.action === 'report_upload_put' && !dropped) { dropped = true; throw Error('browser lost completed upload response'); }
    return result;
  };
  const e = f.entry;
  const attempt = () => saveIssuedArtifact({
    entry: e, timeoutMs: 50, update: patch => Object.assign(e, patch),
    api: { ...reportUploadReceiptApi({ invoke: lossy, entry: e, update: patch => Object.assign(e, patch) }), find: async () => f.assets },
    verifyFile: async () => { f.calls.verify++; },
  });
  await assert.rejects(attempt(), /Retry storage/);
  const record = await attempt();
  assert.equal(record.id, 'asset-1');
  assert.equal(f.calls.upload, 1, 'never a second upload');
  assert.equal(f.calls.create, 1);
  assert.equal(f.calls.verify, 1, 'a recovered reference is verified');
  assert.ok(f.actions.includes('report_upload_status'), 'recovery reads the receipt');
});

// ---------------------------------------------------------------- collaborator record write
function sharedScope({ pending = null, holder = {}, projectVersion = {} } = {}) {
  const grant = { id: 'grant', active: true, revision: 4, fence: 7, owner_user_id: 'dealer', recipient_user_id: 'paul',
    holder: { actor: 'paul', session: 's1', fence: 7, expiresAt: Date.now() + 20000, ...holder }, pending };
  const version = { id: 'v1', project_id: 'p1', account_id: 'dealer-account', published_fingerprint: 'fp', updated_date: 'u1', ...projectVersion };
  const created = []; const writes = { grant: 0 };
  const entities = {
    ProjectSharePilotGrant: { filter: async () => [grant], updateMany: async () => { writes.grant++; return { updated: 1 }; } },
    ProjectVersion: { filter: async () => [version] },
    ProjectAssetExport: {
      create: async row => { const saved = { ...row, id: 'asset-' + (created.length + 1) }; created.push(saved); return saved; },
      filter: async query => created.filter(r => r.document_operation_id === query.document_operation_id),
    },
  };
  const scope = { shared: { pair: { editable: true }, grant: { id: 'grant' } }, entities, project: { id: 'p1', account_id: 'dealer-account' }, version };
  const body = { editing_session: 's1', editing_fence: 7 };
  return { scope, body, created, writes, grant };
}
const issuedRow = { document_type: 'speaker_design', file_uri: 'private/x.pdf', filename: 'x.pdf' };

test('a collaborator issued-document record is written under the live lease even while a design save is pending', async () => {
  const s = sharedScope({ pending: { id: 'design-save', actor: 'paul', fence: 7, plan: { writes: [{ entity: 'design' }] } } });
  const saved = await writeSharedIssuedDocument({ scope: s.scope, user: { id: 'paul' }, body: s.body, record: issuedRow });
  assert.equal(saved.id, 'asset-1');
  assert.equal(saved.account_id, 'dealer-account', 'the originating dealer account owns the record');
  assert.equal(s.created.length, 1);
  assert.equal(s.writes.grant, 0, 'no admission, pending operation or settlement was written to the grant');
  assert.equal(s.grant.pending.id, 'design-save', 'the pending design save is untouched');
});

test('the lease is still required: wrong session, wrong fence, expiry and revocation write nothing', async () => {
  const cases = [
    sharedScope({ holder: { session: 'other' } }),
    sharedScope({ holder: { fence: 6 } }),
    sharedScope({ holder: { expiresAt: Date.now() - 1 } }),
    (() => { const s = sharedScope(); s.grant.active = false; return s; })(),
  ];
  for (const s of cases) {
    await assert.rejects(writeSharedIssuedDocument({ scope: s.scope, user: { id: 'paul' }, body: s.body, record: issuedRow }), error => error.status === 403);
    assert.equal(s.created.length, 0);
  }
});

test('a design that changed before the write, or a different publication, is still refused', async () => {
  const s = sharedScope();
  s.scope.version = { ...s.scope.version, published_fingerprint: 'older' };
  await assert.rejects(writeSharedIssuedDocument({ scope: s.scope, user: { id: 'paul' }, body: s.body, record: issuedRow }), error => error.status === 409);
  assert.equal(s.created.length, 0);
});

test('a record whose create response is lost is read back by its own operation id', async () => {
  const s = sharedScope();
  const create = s.scope.entities.ProjectAssetExport.create;
  s.scope.entities.ProjectAssetExport.create = async row => { await create(row); throw Error('response lost'); };
  const saved = await writeSharedIssuedDocument({ scope: s.scope, user: { id: 'paul' }, body: s.body, record: issuedRow });
  assert.equal(saved.id, 'asset-1');
  assert.equal(s.created.length, 1);
});

// ---------------------------------------------------------------- Ready, not Failed
test('a stored matching document is Ready even when an earlier attempt recorded an error', () => {
  const exports = [{ version_id: 'v1', document_type: 'speaker_design', file_uri: 'private/x.pdf', source_fingerprints: { engineeringFingerprint: 'fp' } }];
  const base = { exports, versionId: 'v1', documentType: 'speaker_design', engineeringFingerprint: 'fp' };
  assert.equal(resolveWorkflowStepState({ ...base, generationError: 'The PDF could not be verified.' }).state, WORKFLOW_STATE.READY);
  assert.equal(resolveWorkflowStepState({ ...base, exports: [], generationError: 'The PDF could not be stored.' }).state, WORKFLOW_STATE.FAILED);
  assert.equal(resolveWorkflowStepState({ ...base, isGenerating: true }).state, WORKFLOW_STATE.GENERATING);
});