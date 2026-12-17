import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// HEALTH-21B.1: execution provenance on report-export failures. Every record is fictional.
// The same in-memory SDK shape the HEALTH-21A tests use; nothing touches live data.

const { startOperation, reportOperationProgress, failOperation } = await import('../base44/shared/systemHealth/operationMonitor.js');
const { recordClientDocumentFailure } = await import('../base44/shared/systemHealth/documentClientIncident.js');
const { actingUserIdentity, sanitiseActingUser } = await import('../base44/shared/systemHealth/actingUserIdentity.js');
const { safeSourceRevision, safeReleaseIdentity, backendReleaseIdentity } = await import('../base44/shared/systemHealth/releaseIdentity.js');

const DEALER = 'a1a1a1a1a1a1a1a1a1a1a1a1';       // originating dealer account
const COLLAB = 'b2b2b2b2b2b2b2b2b2b2b2b2';       // acting (collaborator) account
const INITIATOR = 'c3c3c3c3c3c3c3c3c3c3c3c3';    // user who started the export
const ACTOR = 'd4d4d4d4d4d4d4d4d4d4d4d4';        // authenticated user executing the failure report
const ATTACKER = 'e5e5e5e5e5e5e5e5e5e5e5e5';     // id a browser tries to claim
const PROJECT = 'f6f6f6f6f6f6f6f6f6f6f6f6';
const VERSION = '0a0a0a0a0a0a0a0a0a0a0a0a';
const ARTIFACT = '3f2c1d9e-7a4b-4c58-9b1e-0d6a5c2e8f10';
const REVISION = '0123456789abcdef0123456789abcdef01234567';

function matches(record, query) {
  return Object.entries(query || {}).every(([key, cond]) => {
    const value = record[key];
    if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
      return Object.entries(cond).every(([op, arg]) => {
        if (op === '$in') return arg.includes(value ?? null);
        if (op === '$nin') return !arg.includes(value ?? null);
        if (op === '$lt') return value != null && value < arg;
        throw new Error(`unsupported operator ${op}`);
      });
    }
    return (value ?? null) === (cond ?? null);
  });
}
function entity(rows, seq) {
  return {
    rows,
    async create(data) { const r = { id: (seq.n++).toString(16).padStart(24, '0'), ...data }; rows.push(r); return { ...r }; },
    async get(id) { const r = rows.find((x) => x.id === id); if (!r) throw new Error('not found'); return { ...r }; },
    async update(id, data) { Object.assign(rows.find((x) => x.id === id), data); },
    async filter(query, _sort, limit = 50) { return rows.filter((r) => matches(r, query)).slice(0, typeof limit === 'number' ? limit : 50).map((r) => ({ ...r })); },
    async updateMany(query, ops) {
      const hit = rows.filter((r) => matches(r, query));
      for (const r of hit) {
        for (const [k, v] of Object.entries(ops.$set || {})) r[k] = v;
        for (const [k, v] of Object.entries(ops.$inc || {})) r[k] = (r[k] || 0) + v;
        for (const [k, v] of Object.entries(ops.$addToSet || {})) { r[k] = r[k] || []; if (!r[k].includes(v)) r[k].push(v); }
      }
      return { updated: hit.length };
    },
  };
}
function world() {
  const seq = { n: 1 };
  const entities = Object.fromEntries(['MonitoredOperation', 'IncidentOccurrence', 'SystemHealthIncident', 'Project', 'Account', 'ProjectVersion', 'SystemConfig']
    .map((name) => [name, entity([], seq)]));
  entities.Account.rows.push({ id: DEALER, name: 'Fictional Dealer' });
  entities.Project.rows.push({ id: PROJECT, name: 'Fictional Cinema', client_name: 'Fictional Client', account_id: DEALER });
  entities.ProjectVersion.rows.push({ id: VERSION, project_id: PROJECT, version_name: 'Original Design' });
  entities.SystemConfig.rows.push({ id: 'cfg', system_health: { alerts_enabled: false, alert_recipients: [] } });
  const client = { asServiceRole: { entities }, integrations: { Core: { SendEmail: async () => {} } } };
  return { client, entities };
}
const startReport = (client, patch = {}) => startOperation(client, {
  operation_id: 'report-op-fictional-0001', operation_type: 'report_export', initiated_by: INITIATOR,
  account_id: DEALER, project_id: PROJECT, version_id: VERSION, initial_stage: 'readiness',
  frontend_build_id: ARTIFACT, source_revision: REVISION, ...patch,
});
const occurrences = (w) => w.entities.IncidentOccurrence.rows;

test('report export start stores the artifact id and source revision separately; garbage is unknown', async () => {
  const w = world();
  await startReport(w.client);
  const [record] = w.entities.MonitoredOperation.rows;
  assert.equal(record.frontend_build_id, ARTIFACT);
  assert.equal(record.source_revision, REVISION);
  assert.notEqual(record.frontend_build_id, record.source_revision);
  assert.equal(record.backend_release_id, null, 'no authoritative runtime value in this environment');

  const unknown = world();
  await startReport(unknown.client, { frontend_build_id: null, source_revision: null });
  assert.equal(unknown.entities.MonitoredOperation.rows[0].frontend_build_id, null);
  assert.equal(unknown.entities.MonitoredOperation.rows[0].source_revision, null);

  const bad = world();
  await startReport(bad.client, { frontend_build_id: 'has spaces <script>', source_revision: ARTIFACT });
  assert.equal(bad.entities.MonitoredOperation.rows[0].frontend_build_id, null);
  assert.equal(bad.entities.MonitoredOperation.rows[0].source_revision, null, 'a UUID is never accepted as a source revision');
});

test('identity helpers never invent or relabel identities', () => {
  assert.equal(safeSourceRevision(ARTIFACT), null);
  assert.equal(safeSourceRevision(REVISION), REVISION);
  assert.equal(safeSourceRevision('abc123'), null);
  assert.equal(safeReleaseIdentity(undefined), null);
  assert.equal(backendReleaseIdentity(), null);
  assert.equal(actingUserIdentity({ userId: 'x' }), null);
  assert.equal(sanitiseActingUser({ user_id: '<bad>' }), null);
  assert.deepEqual(sanitiseActingUser({ user_id: ACTOR, account_id: COLLAB, role: 'user', source: 'authenticated_session', extra: 'dropped' }),
    { user_id: ACTOR, account_id: COLLAB, role: 'user', source: 'authenticated_session' });
});

test('a failed report export keeps project, version, accounts, verified user, artifact, revision and stage', async () => {
  const w = world();
  await startReport(w.client);
  // Retry-style traffic after the start must not touch the stored identity.
  await reportOperationProgress(w.client, { operation_id: 'report-op-fictional-0001', stage: 'capture' });
  await w.entities.MonitoredOperation.update(w.entities.MonitoredOperation.rows[0].id,
    { report_upload: { state: 'unknown' }, report_record: { state: 'unknown' } });
  const outcome = await failOperation(w.client, {
    operation_id: 'report-op-fictional-0001', error_code: 'EXPORT_FAILED', diagnostic_summary: 'PDF creation failed.',
    document: { kind: 'technical_report', stage: 'generation', actingAccountId: COLLAB, actingUserId: ACTOR, actingRole: 'user' },
  });
  assert.equal(outcome.recorded, true);
  const [occurrence] = occurrences(w);
  assert.ok(occurrence, 'an occurrence was recorded');
  assert.equal(occurrence.operation, 'report_export');
  assert.equal(occurrence.project_id, PROJECT);
  assert.equal(occurrence.version_id, VERSION);
  assert.equal(occurrence.account_id, DEALER, 'originating dealer account stays on the occurrence');
  assert.equal(occurrence.frontend_build_id, ARTIFACT);
  assert.equal(occurrence.source_revision, REVISION);
  assert.equal(occurrence.backend_release_id, null);
  assert.equal(occurrence.error_code, 'DOCUMENT_GENERATION_FAILED');
  assert.deepEqual(occurrence.acting_user, { user_id: ACTOR, account_id: COLLAB, role: 'user', source: 'authenticated_session' });
  assert.notEqual(occurrence.acting_user.user_id, INITIATOR, 'the executing session, not the initiator, is the acting user');
  assert.notEqual(occurrence.acting_user.account_id, occurrence.account_id, 'acting and originating accounts stay distinct');
  const [group] = w.entities.SystemHealthIncident.rows;
  assert.equal(group.stage_failed, 'generation');
  // The operation record itself still holds the originating identity after reconciliation.
  const stored = w.entities.MonitoredOperation.rows[0];
  assert.equal(stored.frontend_build_id, ARTIFACT);
  assert.equal(stored.source_revision, REVISION);
  assert.equal(stored.state, 'failed');
});

test('without a session the stored initiator is used and labelled as such', async () => {
  const w = world();
  await startReport(w.client);
  await failOperation(w.client, { operation_id: 'report-op-fictional-0001', error_code: 'EXPORT_FAILED', document: { kind: 'technical_report', stage: 'generation' } });
  assert.deepEqual(occurrences(w)[0].acting_user, { user_id: INITIATOR, account_id: null, role: null, source: 'operation_initiator' });
});

test('a browser-claimed user id is never used; the stored artifact beats the one the browser repeats', async () => {
  const w = world();
  await startReport(w.client);
  const result = await recordClientDocumentFailure(w.client, { id: ACTOR, account_id: COLLAB, role: 'user' }, {
    code: 'DOCUMENT_UPLOAD_FAILED', projectId: PROJECT, versionId: VERSION, originatingAccountId: DEALER, environment: 'production',
    body: {
      operation_id: 'report-op-fictional-0001', document_kind: 'technical_report', operation: 'issued-export',
      user_id: ATTACKER, acting_user_id: ATTACKER, acting_user: { user_id: ATTACKER }, frontend_build_id: 'browser-claimed-build',
    },
  });
  assert.notEqual(result.recorded, false);
  const [occurrence] = occurrences(w);
  assert.equal(occurrence.acting_user.user_id, ACTOR);
  assert.equal(occurrence.acting_user.account_id, COLLAB);
  assert.equal(occurrence.account_id, DEALER);
  assert.equal(occurrence.frontend_build_id, ARTIFACT, 'stored operation identity wins');
  assert.equal(occurrence.source_revision, REVISION);
  assert.ok(!JSON.stringify(occurrence).includes(ATTACKER), 'the claimed id appears nowhere on the occurrence');
});

test('with no stored operation the browser artifact id is kept as a label only; revision and backend stay unknown', async () => {
  const w = world();
  await recordClientDocumentFailure(w.client, { id: ACTOR, account_id: DEALER, role: 'user' }, {
    code: 'LIBRARY_REGISTRATION_FAILED', projectId: PROJECT, versionId: VERSION, originatingAccountId: DEALER, environment: 'production',
    body: { operation_id: 'report-op-fictional-0002', document_kind: 'technical_report', frontend_build_id: ARTIFACT },
  });
  const [occurrence] = occurrences(w);
  assert.equal(occurrence.frontend_build_id, ARTIFACT);
  assert.equal(occurrence.source_revision, null);
  assert.equal(occurrence.backend_release_id, null);
  assert.equal(occurrence.acting_user.user_id, ACTOR);
});

test('operations started before this change fail cleanly with every new field unknown', async () => {
  const w = world();
  w.entities.MonitoredOperation.rows.push({
    id: 'legacy000000000000000001', operation_id: 'report-op-legacy-0001', operation_type: 'report_export', state: 'running',
    account_id: DEALER, project_id: PROJECT, version_id: VERSION, started_at: new Date().toISOString(), current_stage: 'capture',
  });
  const outcome = await failOperation(w.client, { operation_id: 'report-op-legacy-0001', error_code: 'EXPORT_FAILED', document: { kind: 'technical_report', stage: 'generation' } });
  assert.equal(outcome.recorded, true);
  const [occurrence] = occurrences(w);
  assert.equal(occurrence.frontend_build_id, null);
  assert.equal(occurrence.source_revision, null);
  assert.equal(occurrence.acting_user, null);
  assert.equal(occurrence.project_id, PROJECT);
});

test('existing occurrence rows are never modified by recording a new one', async () => {
  const w = world();
  w.entities.IncidentOccurrence.rows.push({ id: 'old000000000000000000001', occurrence_id: 'old', notification_group_key: 'k', timestamp: '2026-01-01T00:00:00.000Z', error_code: 'X', project_id: null });
  const before = JSON.stringify(w.entities.IncidentOccurrence.rows[0]);
  await startReport(w.client);
  await failOperation(w.client, { operation_id: 'report-op-fictional-0001', error_code: 'EXPORT_FAILED', document: { kind: 'technical_report', stage: 'generation', actingUserId: ACTOR } });
  assert.equal(JSON.stringify(w.entities.IncidentOccurrence.rows[0]), before);
});

test('the browser registration request carries the artifact identity, or explicit unknown', async () => {
  globalThis.__SOUND_PROOF_BUILD_ID__ = ARTIFACT;
  const withIdentity = await import('../src/components/report/client/reportOperationRegistration.js?with-identity');
  let payload;
  await withIdentity.ensureReportRegistration({
    attempt: { operationId: 'report-op-fictional-0003' }, projectId: PROJECT, versionId: VERSION, online: true,
    invoke: async (body) => { payload = body; return { data: { recorded: true, operation_id: body.operation_id } }; },
  });
  assert.equal(payload.action, 'start');
  assert.equal(payload.frontend_build_id, ARTIFACT);
  assert.equal(payload.source_revision, null, 'no source revision was injected, so it is explicitly unknown');
  assert.ok('source_revision' in payload);
  delete globalThis.__SOUND_PROOF_BUILD_ID__;
  const without = await import('../src/components/report/client/reportOperationRegistration.js?without-identity');
  let second;
  await without.ensureReportRegistration({
    attempt: { operationId: 'report-op-fictional-0004' }, projectId: PROJECT, versionId: VERSION, online: true,
    invoke: async (body) => { second = body; return { data: { recorded: true, operation_id: body.operation_id } }; },
  });
  assert.equal(second.frontend_build_id, null);
});

test('source revision is only exposed from a clean git checkout and is never the artifact UUID', () => {
  const config = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8');
  assert.match(config, /__SOUND_PROOF_SOURCE_REVISION__/);
  assert.match(config, /'status', '--porcelain'/);
  assert.match(config, /\[0-9a-f\]\{40\}/);
  assert.doesNotMatch(config, /__SOUND_PROOF_SOURCE_REVISION__:\s*JSON\.stringify\(command === "build" \? randomUUID/);
});

test('server entry points use session identity only and the schemas declare the new fields', () => {
  const entry = readFileSync(new URL('../base44/functions/manageMonitoredOperation/entry.ts', import.meta.url), 'utf8');
  assert.match(entry, /actingUserId: user\.id, actingRole: user\.role/);
  assert.doesNotMatch(entry, /body\.(acting_user|user_id|actingUserId)/);
  const occurrence = JSON.parse(readFileSync(new URL('../base44/entities/IncidentOccurrence.jsonc', import.meta.url), 'utf8'));
  assert.equal(occurrence.properties.source_revision.nullable, true);
  assert.equal(occurrence.properties.acting_user.nullable, true);
  assert.ok(!occurrence.required.includes('acting_user') && !occurrence.required.includes('source_revision'));
  const operation = JSON.parse(readFileSync(new URL('../base44/entities/MonitoredOperation.jsonc', import.meta.url), 'utf8'));
  assert.equal(operation.properties.source_revision.nullable, true);
});