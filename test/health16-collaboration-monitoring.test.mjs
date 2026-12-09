// HEALTH-16 — collaboration System Health coverage: classification by dealer impact, document
// issuance and retrieval monitoring, the report watchdog, and notification behaviour.
//
// What is real here: the policy module, the incident recorder and its notification claims, the
// browser document-failure mapping, the retrieval reporter, the lease evidence reader, the real
// projectSharePilot handler (for real diagnostics) and the real watchdog function. What is
// replaced: the entity layer (an in-memory store) and SendEmail (a recording stub). So this
// verifies notification LOGIC, up to the message handed to the mail integration. It does not
// prove delivery by the hosted email service.
//
// Run: node --test test/health16-collaboration-monitoring.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('npm:@base44/sdk')) return {
      url: 'data:text/javascript,export const createClientFromRequest=()=>globalThis.__healthClient',
      shortCircuit: true,
    };
    if (specifier === 'base44:runtime') return {
      url: 'data:text/javascript,export const waitUntil=(p)=>{(globalThis.__deferred||=[]).push(Promise.resolve(p).catch(()=>{}));};export const secrets={get:()=>null}',
      shortCircuit: true,
    };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('.ts')) return {
      format: 'module',
      source: transformSync(readFileSync(new URL(url), 'utf8'), { loader: 'ts', format: 'esm' }).code,
      shortCircuit: true,
    };
    return next(url, context);
  },
});

const policy = await import('../base44/shared/systemHealth/collaborationFailurePolicy.js');
const { recordCollaborationIncident, recordCollaborationRecovery } = await import('../base44/shared/systemHealth/collaborationIncident.js');
const { readLeaseEvidence } = await import('../base44/shared/systemHealth/leaseEvidence.js');
const { createEngineeringIncidentReporter } = await import('../base44/shared/systemHealth/engineeringIncidentReporter.js');
const { recordClientDocumentFailure } = await import('../base44/shared/systemHealth/documentClientIncident.js');
const { reportDocumentRetrievalFailure } = await import('../base44/shared/systemHealth/documentRetrievalIncident.js');
const { reportDocumentOperationFailure } = await import('../base44/shared/systemHealth/documentFailureIncident.js');
const { buildPilotDiagnostic, createDiagnosticThrottle } = await import('../base44/shared/sharePilotDiagnostics.js');
const { handlePilot } = await import('../base44/functions/projectSharePilot/handler.js');
const { documentFailureReport } = await import('../src/components/systemHealth/documentFailureReport.js');
const { createHealthClient, incidents, occurrences } = await import('./fixtures/healthStore.mjs');

const OWNER = '6a2690efdfb8492ee7facc01';
const COLLAB = '6a82f6d2eab0f206c223f012';
const OWNER_USER = '6a1166c68ddc81e5ea2cdf6c';
const COLLAB_USER = '6a830b2bf5c2a90e258e4ba5';
const PROJECT = '6b0eaa28633190ecc40e3f2d';
const VERSION = '6b0eaa30e7b3ff56f149d0b6';
const flush = async () => { await Promise.all(globalThis.__deferred || []); globalThis.__deferred = []; };
const alerts = (health) => health.emails.length;

// ---------------------------------------------------------------------------
// 1. Genuine grant and sharing failures
// ---------------------------------------------------------------------------

test('genuine grant, revoke, list and open service failures alert; refusals never do', () => {
  const service = (action, stage) => policy.classifyShareFailure(buildPilotDiagnostic(
    { action, stage, account_id: COLLAB, owner_account_id: OWNER, upstream: { upstream_status: 500, upstream_kind: 'service_error' } }, 503, 'PILOT_UNAVAILABLE'));
  for (const [action, code] of [['grant', 'SHARE_GRANT_FAILED'], ['revoke', 'SHARE_REVOKE_FAILED'], ['list', 'SHARED_PROJECT_DISCOVERY_FAILED'], ['open', 'SHARED_PROJECT_OPEN_FAILED']]) {
    const c = service(action, 'grant_lookup');
    assert.equal(c.genuine, true, action);
    assert.equal(c.error_code, code);
    assert.equal(c.severity, 'high');
    assert.equal(c.user_blocked, true);
  }
  for (const [status, error] of [[401, 'PILOT_DENIED'], [403, 'PILOT_DENIED'], [404, 'PILOT_DISABLED'], [409, 'IN_USE'], [409, 'STALE_REVISION'], [409, 'RECOVERY_REQUIRED']]) {
    const c = policy.classifyShareFailure(buildPilotDiagnostic({ action: 'open', stage: 'identity_check' }, status, error));
    assert.equal(c.genuine, false, `${status} ${error} is expected behaviour`);
  }
  const throttled = policy.classifyShareFailure(buildPilotDiagnostic({ action: 'open', stage: 'grant_lookup', upstream: { upstream_status: 429 } }, 503, 'PILOT_UNAVAILABLE'));
  assert.equal(throttled.genuine, false, 'a rate limit is not a defect');
});

// ---------------------------------------------------------------------------
// 2. Normal editing contention and handover, using the real handler's diagnostics
// ---------------------------------------------------------------------------

function seedWorld({ holder = null } = {}) {
  const health = createHealthClient(['ProjectSharePilotGrant', 'AccountMembership', 'User', 'MonitoredOperation']);
  const e = health.entities;
  const future = new Date(Date.now() + 86_400_000).toISOString();
  e.SystemConfig.rows.set('cfg', { ...e.SystemConfig.rows.get('cfg'), share_pilot_enabled: true, share03_creation_claimed: true });
  e.Account.rows.set(OWNER, { id: OWNER, name: 'Owner Dealer', status: 'active', soundproof_eligible: true, account_type: 'admin', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: future });
  e.Account.rows.set(COLLAB, { id: COLLAB, name: 'Artcoustic', status: 'active', soundproof_eligible: true, account_type: 'dealer', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: future });
  e.User.rows.set(OWNER_USER, { id: OWNER_USER, role: 'admin', account_id: OWNER, is_verified: true, disabled: false, soundproof_access_enabled: true });
  e.User.rows.set(COLLAB_USER, { id: COLLAB_USER, role: 'user', account_id: COLLAB, is_verified: true, disabled: false, soundproof_access_enabled: true });
  e.AccountMembership.rows.set('6a830ea1be5e4f5cc807b130', { id: '6a830ea1be5e4f5cc807b130', user_id: COLLAB_USER, account_id: COLLAB, email: 'c@test.invalid', status: 'active', access_level: 'FULL_ACCESS', membership_role: 'dealer_admin' });
  e.Project.rows.set(PROJECT, { id: PROJECT, controlled_save: true, updated_date: '2026-12-01T10:00:00.000Z', name: 'P', account_id: OWNER, active_version_id: VERSION, status: 'active', dolby_config: '5.1.4' });
  e.ProjectVersion.rows.set(VERSION, { id: VERSION, controlled_save: true, updated_date: '2026-12-01T10:00:00.000Z', project_id: PROJECT, account_id: OWNER, version_number: 1, version_name: 'V1', design_state: {} });
  e.ProjectSharePilotGrant.rows.set('grant-1', {
    id: 'grant-1', project_id: PROJECT, version_id: VERSION, owner_account_id: OWNER, owner_user_id: OWNER_USER,
    recipient_account_id: COLLAB, recipient_user_id: COLLAB_USER, active: true, generation: 0, revision: 0, fence: 1, holder, pending: null,
  });
  return health;
}

async function pilotCall(health, actor, payload) {
  const diagnostics = [];
  const session = { id: actor, role: actor === OWNER_USER ? 'admin' : 'user', email: 'x@test.invalid', account_id: actor === OWNER_USER ? OWNER : COLLAB };
  const response = await handlePilot(new Request('https://app/functions/projectSharePilot', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ project_id: PROJECT, ...payload }),
  }), { enabled: true, sharedEditingEnabled: true, authenticate: async () => session, service: () => health.entities, diagnose: (d) => diagnostics.push(d) });
  return { status: response.status, data: await response.json().catch(() => null), diagnostics };
}

test('a routine successful renewal, release and handover produce no monitoring request at all', async () => {
  const live = { actor: COLLAB_USER, session: 'sess-collab-0001', fence: 1, expiresAt: Date.now() + 40_000 };
  const health = seedWorld({ holder: live });
  const renewed = await pilotCall(health, COLLAB_USER, { action: 'renew', session: 'sess-collab-0001', fence: 1 });
  assert.equal(renewed.status, 200, JSON.stringify(renewed.diagnostics));
  const released = await pilotCall(health, COLLAB_USER, { action: 'release', session: 'sess-collab-0001', fence: 1 });
  assert.equal(released.status, 200);
  const acquired = await pilotCall(health, OWNER_USER, { action: 'acquire', session: 'sess-owner-00001' });
  assert.equal(acquired.status, 200, 'the other authorised user acquires after the release');
  for (const call of [renewed, released, acquired]) assert.deepEqual(call.diagnostics, []);
  assert.equal(health.calls.filter((c) => /^(SystemHealthIncident|IncidentOccurrence)\./.test(c)).length, 0, 'no System Health entity was touched');
});

test('normal contention, expiry and handover are classified as expected and never alert', async () => {
  const health = seedWorld({ holder: { actor: OWNER_USER, session: 'sess-owner-00001', fence: 1, expiresAt: Date.now() + 40_000 } });
  // Contention: the other user asks to edit while the owner holds control.
  const busy = await pilotCall(health, COLLAB_USER, { action: 'acquire', session: 'sess-collab-0001' });
  assert.equal(busy.data.error, 'IN_USE');
  assert.deepEqual(busy.diagnostics, [], 'IN_USE is never recorded');
  // Handover: the collaborator's old session tries to renew after another user holds control.
  const handover = await pilotCall(health, COLLAB_USER, { action: 'renew', session: 'sess-collab-0001', fence: 1 });
  assert.equal(handover.status, 403);
  assert.equal(policy.classifyShareFailure(handover.diagnostics[0]).genuine, false, 'a superseded session is a handover');
  // Normal expiry.
  const expired = seedWorld({ holder: { actor: COLLAB_USER, session: 'sess-collab-0001', fence: 1, expiresAt: Date.now() - 5_000 } });
  const late = await pilotCall(expired, COLLAB_USER, { action: 'renew', session: 'sess-collab-0001', fence: 1 });
  assert.equal(late.data.error, 'EXPIRED');
  const c = policy.classifyShareFailure(late.diagnostics[0]);
  assert.equal(c.genuine, false);
  assert.equal(c.category, 'lease_expired');
  // A release by a session that no longer holds control blocks nobody.
  const stale = await pilotCall(health, COLLAB_USER, { action: 'release', session: 'sess-collab-0001', fence: 1 });
  assert.equal(policy.classifyShareFailure(stale.diagnostics[0]).genuine, false);
});

// ---------------------------------------------------------------------------
// 3. Renewal and release failures with actual dealer impact
// ---------------------------------------------------------------------------

const lease = (action, extra = {}, status = 403, error = 'PILOT_DENIED') => buildPilotDiagnostic({
  action, stage: `${action}_transition`, account_id: COLLAB, owner_account_id: OWNER, user_id: COLLAB_USER, project_id: PROJECT, version_id: VERSION,
  transition: 'denied', grant_transition: 'not_attempted',
  actor_outcome: 'match', session_outcome: 'match', fence_outcome: 'match', lease_outcome: 'live', ...extra,
}, status, error);

test('a live editor refused a renewal has lost control and saving is blocked: alert', () => {
  const c = policy.classifyShareFailure(lease('renew'));
  assert.equal(c.genuine, true);
  assert.equal(c.error_code, 'EDITING_CONTROL_LOST');
  assert.equal(c.severity, 'high');
  assert.equal(c.user_blocked, true);
});

test('a renewal that lost a concurrent write but still holds control is not a failure', () => {
  const c = policy.classifyShareFailure(lease('renew', { grant_transition: 'conflicted', transition: 'conflict',
    fresh_session_outcome: 'match', fresh_fence_outcome: 'match', fresh_lease_outcome: 'live' }));
  assert.equal(c.genuine, false);
  assert.equal(c.category, 'contention_resolved');
});

test('a failed renewal is judged by what happened to control, not by the operation name', async () => {
  const d = lease('renew', {}, 503, 'PILOT_UNAVAILABLE');
  const evidence = (holder, live) => ({ checked: true, holder, live });
  assert.equal(policy.classifyShareFailure(d, evidence('acting_user', true)).severity, 'medium', 'control still held: recorded, no alert');
  assert.equal(policy.classifyShareFailure(d, evidence('acting_user', true)).user_blocked, false);
  assert.equal(policy.classifyShareFailure(d, evidence('acting_user', false)).error_code, 'EDITING_CONTROL_LOST');
  assert.equal(policy.classifyShareFailure(d, evidence('other_user', true)).severity, 'high');
  assert.equal(policy.classifyShareFailure(d, evidence('none', false)).genuine, false, 'a cleared holder has no impact');
  const unknown = policy.classifyShareFailure(d, evidence('unreadable', null));
  assert.equal(unknown.severity, 'medium');
  assert.equal(unknown.user_blocked, null, 'uncertain authority is reported as Unknown, not as a verdict');
});

test('a failed release that leaves the holder in place and blocks the other user alerts', async () => {
  const d = lease('release', {}, 503, 'PILOT_UNAVAILABLE');
  const holding = policy.classifyShareFailure(d, { checked: true, holder: 'acting_user', live: true });
  assert.equal(holding.genuine, true);
  assert.equal(holding.error_code, 'EDITING_RELEASE_FAILED');
  assert.equal(holding.severity, 'high');
  assert.equal(holding.user_blocked, true);
  for (const evidence of [{ holder: 'acting_user', live: false }, { holder: 'other_user', live: true }, { holder: 'none', live: false }]) {
    assert.equal(policy.classifyShareFailure(d, { checked: true, ...evidence }).genuine, false, JSON.stringify(evidence));
  }
  assert.equal(policy.classifyShareFailure(d, { checked: true, holder: 'unreadable', live: null }).severity, 'medium');
  // A release refused to the live, matching holder also leaves the lease in place.
  assert.equal(policy.classifyShareFailure(lease('release')).severity, 'high');
  assert.equal(policy.classifyShareFailure(lease('release', { session_outcome: 'mismatch' })).genuine, false);
});

test('lease evidence is read from the stored grant, only after a service failure', async () => {
  const health = seedWorld({ holder: { actor: COLLAB_USER, session: 's', fence: 1, expiresAt: Date.now() + 30_000 } });
  const failed = lease('release', {}, 503, 'PILOT_UNAVAILABLE');
  assert.deepEqual(await readLeaseEvidence(health.entities, failed), { checked: true, holder: 'acting_user', live: true });
  assert.deepEqual(await readLeaseEvidence(health.entities, { ...failed, acting_user_id: OWNER_USER }), { checked: true, holder: 'other_user', live: true });
  assert.equal(await readLeaseEvidence(health.entities, lease('release')), null, 'a refusal needs no extra read');
  assert.equal(await readLeaseEvidence(health.entities, lease('save', {}, 503, 'PILOT_UNAVAILABLE')), null);
  const broken = { ProjectSharePilotGrant: { filter: async () => { throw new Error('down'); } } };
  assert.equal((await readLeaseEvidence(broken, failed)).holder, 'unreadable', 'unreadable authority stays Unknown');
});

// ---------------------------------------------------------------------------
// 4. Originating dealer and acting account
// ---------------------------------------------------------------------------

test('the originating dealer is the affected account; the acting account is evidence', async () => {
  const same = policy.actorEvidence({ originatingAccountId: OWNER, actingAccountId: OWNER, actingUserId: OWNER_USER });
  assert.equal(same.relationship, 'originating_dealer');
  const collab = policy.actorEvidence({ originatingAccountId: OWNER, actingAccountId: COLLAB, actingUserId: COLLAB_USER });
  assert.equal(collab.relationship, 'authorised_collaborator');
  assert.equal(collab.affectedAccountId, OWNER);
  assert.equal(collab.actingAccountId, COLLAB);
  const unknown = policy.actorEvidence({ actingAccountId: COLLAB });
  assert.equal(unknown.relationship, 'unknown');
  assert.match(unknown.summary, /Originating dealer account: Unknown/);

  const health = createHealthClient();
  await recordCollaborationIncident(health.client, {
    classification: policy.classifyShareFailure(lease('renew')), component: 'share_pilot', operation: 'projectSharePilot:renew',
    actor: collab, projectId: PROJECT, versionId: VERSION, environment: 'production',
  });
  const [incident] = incidents(health.entities);
  assert.equal(incident.account_id, OWNER, 'the incident belongs to the originating dealer');
  assert.match(incident.diagnostic_summary, new RegExp(`Acting account: ${COLLAB}`));
  assert.match(incident.diagnostic_summary, /authorised collaborator/);
});

// ---------------------------------------------------------------------------
// 5. Authoritative engineering persistence and replaceable cache failures
// ---------------------------------------------------------------------------

test('authoritative persistence failures alert; replaceable cache failures never do', async () => {
  const health = createHealthClient();
  const report = createEngineeringIncidentReporter(health.client, { throttle: () => true });
  const base = { cacheEntity: 'Stage2PlacementCache', op: 'update', projectId: PROJECT, versionId: VERSION,
    originatingAccountId: OWNER, actingAccountId: COLLAB, actingUserId: COLLAB_USER, operationId: 'op-engineering-1', outcome: 'failed' };
  report({ ...base, replaceable: true, errorCode: 'WRITE_UNCERTAIN' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(alerts(health), 0, 'a rebuildable cache never alerts');
  assert.equal(incidents(health.entities)[0].error_code, 'ENGINEERING_CACHE_WRITE_FAILED');
  assert.equal(incidents(health.entities)[0].severity, 'low');

  report({ ...base, cacheEntity: 'ProjectVersion', replaceable: false, errorCode: 'OUTCOME_UNCERTAIN' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(alerts(health), 1, 'an uncertain authoritative write alerts');
  const authoritative = incidents(health.entities).find((i) => i.error_code === policy.SHARED_PERSISTENCE_UNCERTAIN);
  assert.equal(authoritative.account_id, OWNER);
  assert.equal(authoritative.user_blocked, true);
  assert.equal(authoritative.data_committed, null, 'an unproven outcome is Unknown, not "not committed"');
});

// ---------------------------------------------------------------------------
// 6. Document generation, upload, registration and storage
// ---------------------------------------------------------------------------

test('the browser names each failing stage; pending, duplicate and registered documents are not reported', () => {
  const stage = (s, extra = {}) => documentFailureReport({ stage: s, classification: 'unknown', ...extra }, { documentType: 'proposal' });
  assert.equal(stage('capture').code, 'DOCUMENT_GENERATION_FAILED');
  assert.equal(stage('composition').code, 'DOCUMENT_GENERATION_FAILED');
  assert.equal(stage('storage_upload').code, 'DOCUMENT_UPLOAD_FAILED');
  assert.equal(stage('asset_record').code, 'LIBRARY_REGISTRATION_FAILED');
  assert.equal(stage('storage_upload', { classification: 'network' }).code, 'DOCUMENT_STORAGE_UNCERTAIN', 'a timeout does not prove the write failed');
  assert.equal(stage('storage_upload').documentKind, 'client_proposal');
  assert.equal(stage('storage_upload', { code: 'REPORT_UPLOAD_ACK_PENDING' }), null);
  assert.equal(stage('asset_record', { classification: 'duplicate' }), null);
  assert.equal(stage('asset_record', { facts: { asset_record_created: true } }), null);
});

const receipts = (operationId, upload, record) => ({
  operation_id: operationId, operation_type: 'report_export', project_id: PROJECT, version_id: VERSION, account_id: OWNER,
  started_at: new Date().toISOString(), state: 'running', current_stage: 'uploading', initiated_by: COLLAB_USER,
  report_upload: { state: upload }, report_record: record ? { state: record } : null,
});
const browserBody = (operationId, code = 'DOCUMENT_UPLOAD_FAILED') => ({ code, body: { operation_id: operationId, document_kind: 'client_proposal', operation: 'issued-export:storage_upload' } });
const collaborator = { id: COLLAB_USER, account_id: COLLAB, role: 'user' };

test('the server checks the stored receipts before it classifies issuance as failed', async () => {
  const health = createHealthClient(['MonitoredOperation']);
  const op = (id, upload, record) => health.entities.MonitoredOperation.rows.set(id, { id, ...receipts(id, upload, record) });
  op('op-issued-0001', 'stored', 'stored');
  op('op-upload-0002', 'unknown', null);
  op('op-library-0003', 'stored', 'unknown');

  const issued = await recordClientDocumentFailure(health.client, collaborator, { ...browserBody('op-issued-0001'), projectId: PROJECT, versionId: VERSION, originatingAccountId: OWNER });
  assert.equal(issued.reason, 'already_issued');
  assert.equal(incidents(health.entities).length, 0, 'a stored and registered document is never reported');

  const claimed = await recordClientDocumentFailure(health.client, collaborator, { ...browserBody('op-upload-0002'), body: { ...browserBody('op-upload-0002').body, asset_record_created: true }, projectId: PROJECT, originatingAccountId: OWNER });
  assert.equal(claimed.reason, 'already_issued', 'a Library row the browser saw can only reduce reporting');

  const failed = await recordClientDocumentFailure(health.client, collaborator, { ...browserBody('op-upload-0002'), projectId: PROJECT, versionId: VERSION, originatingAccountId: OWNER, environment: 'production' });
  assert.equal(failed.recorded, true);
  assert.equal(alerts(health), 1, 'a genuinely failed upload alerts once');
  assert.equal(incidents(health.entities)[0].account_id, OWNER);

  const registration = await recordClientDocumentFailure(health.client, collaborator, { ...browserBody('op-library-0003', 'LIBRARY_REGISTRATION_FAILED'), projectId: PROJECT, originatingAccountId: OWNER, environment: 'production' });
  assert.equal(registration.recorded, true, 'a stored file without its Library record is a genuine registration failure');

  const unknownCode = await recordClientDocumentFailure(health.client, collaborator, { code: 'DATA_REQUEST_FAILED', body: {}, projectId: PROJECT });
  assert.equal(unknownCode.reason, 'not_a_document_failure');
});

test('a late failure signal for an operation whose document is already issued is suppressed', async () => {
  const health = createHealthClient(['MonitoredOperation']);
  const record = { id: 'rec-1', ...receipts('op-issued-0009', 'stored', 'stored') };
  health.entities.MonitoredOperation.rows.set('rec-1', record);
  assert.deepEqual(await reportDocumentOperationFailure(health.client, record, { errorCode: 'EXPORT_FAILED' }), { issued: true });
  assert.equal(incidents(health.entities).length, 0);
  const stalled = { id: 'rec-2', ...receipts('op-pending-0010', 'unknown', null) };
  const outcome = await reportDocumentOperationFailure(health.client, stalled, { errorCode: 'EXPORT_FAILED' });
  assert.equal(outcome.issued, false);
  assert.equal(outcome.classification.error_code, 'DOCUMENT_STORAGE_UNCERTAIN');
});

// ---------------------------------------------------------------------------
// 7. Document retrieval
// ---------------------------------------------------------------------------

test('retrieval: restrictions and ordinary missing documents are expected; service and verification failures are not', () => {
  const c = (status, extra) => policy.classifyDocumentRetrievalFailure({ status, ...extra });
  for (const status of [400, 401, 403, 404]) assert.equal(c(status).genuine, false, String(status));
  assert.equal(c(404, { documentExists: false }).genuine, false);
  assert.equal(c(404, { documentExists: true }).genuine, true, 'a 404 is genuine when stored evidence says the document exists');
  assert.equal(c(404, { documentExists: true, authorised: false }).genuine, false);
  assert.equal(c(500).genuine, true);
  assert.equal(c(503).genuine, true);
  assert.equal(c(409).genuine, true);
  assert.equal(c(409, { authorised: false }).genuine, false);
});

test('retrieval reporter: records only genuine failures of an identified, authorised caller', async () => {
  const health = createHealthClient(['ProjectAssetExport']);
  health.entities.ProjectAssetExport.rows.set('asset-nofile', { id: 'asset-nofile', project_id: PROJECT, document_type: 'project', file_uri: null });
  health.entities.ProjectAssetExport.rows.set('asset-ok', { id: 'asset-ok', project_id: PROJECT, document_type: 'project', file_uri: 'private://x' });
  const scope = { project: { id: PROJECT, account_id: OWNER }, version: { id: VERSION } };
  const report = (error, extra = {}) => reportDocumentRetrievalFailure(health.client, { error, user: collaborator, scope, operation: 'readIssuedProjectDocuments', body: {}, ...extra });

  assert.equal((await report({ status: 403 })).reason, 'expected');
  assert.equal((await report({ status: 404 }, { body: { record_id: 'asset-gone' } })).reason, 'expected', 'a deleted document is not an incident');
  assert.equal((await report({ status: 404 }, { body: { record_id: 'asset-ok' } })).reason, 'expected');
  assert.equal(incidents(health.entities).length, 0);

  const missingFile = await report({ status: 404 }, { body: { record_id: 'asset-nofile' } });
  assert.equal(missingFile.recorded, true, 'a stored record whose file cannot be served is a genuine retrieval failure');
  assert.equal(alerts(health), 1);
  assert.equal(incidents(health.entities)[0].account_id, OWNER);

  const service = await report({ status: 503 }, { operation: 'readSharedProposalDocument' });
  assert.equal(service.recorded, true);
  assert.equal((await report({ status: 409 }, { scope: null })).reason, 'expected', 'a 409 before access was resolved is not a retrieval fault');
  assert.equal((await reportDocumentRetrievalFailure(health.client, { error: { status: 503 }, user: null, operation: 'x' })).reason, 'unidentified_caller');
  const duplicate = await report({ status: 503 }, { operation: 'readSharedProposalDocument' });
  assert.equal(duplicate.reason, 'throttled', 'a loop of identical failures records once per window');
});

// ---------------------------------------------------------------------------
// 8. Report watchdog
// ---------------------------------------------------------------------------

test('the watchdog never reports an export whose document is already issued, and still reports a real stall', async () => {
  const health = createHealthClient(['MonitoredOperation']);
  globalThis.__healthClient = { ...health.client, auth: { me: async () => ({ id: 'admin-1', role: 'admin' }) } };
  const old = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
  const add = (id, upload, record) => health.entities.MonitoredOperation.rows.set(id, {
    id, ...receipts(id, upload, record), started_at: old, last_progress_at: old, account_id: OWNER,
  });
  add('op-issued-watch', 'stored', 'stored');
  add('op-stalled-watch', 'uploading', null);
  const { default: watchdog } = await import('../base44/functions/runSystemHealthWatchdog/entry.ts');
  const response = await watchdog(new Request('https://app/functions/runSystemHealthWatchdog', { method: 'POST' }));
  const result = await response.json();
  assert.equal(result.success, true);
  const issued = health.entities.MonitoredOperation.rows.get('op-issued-watch');
  assert.equal(issued.state, 'completed', 'the issued document is closed as completed');
  assert.equal(issued.watchdog_notified ?? false, false);
  const stalled = health.entities.MonitoredOperation.rows.get('op-stalled-watch');
  assert.equal(stalled.state, 'failed', 'a genuinely incomplete export is still detected');
  assert.equal(stalled.error_code, 'OPERATION_STALLED');
  const list = incidents(health.entities);
  assert.equal(list.length, 1);
  assert.match(list[0].diagnostic_summary, /op-stalled-watch/);
  assert.ok(!list.some((i) => /op-issued-watch/.test(i.diagnostic_summary)));
});

// ---------------------------------------------------------------------------
// 9. Recovery, recurrence and duplicate notifications
// ---------------------------------------------------------------------------

test('duplicate prevention, recovery and recurrence follow the incident group', async () => {
  const health = createHealthClient();
  const actor = policy.actorEvidence({ originatingAccountId: OWNER, actingAccountId: COLLAB, actingUserId: COLLAB_USER });
  const classification = policy.classifyEngineeringWriteFailure({ errorCode: 'OUTCOME_UNCERTAIN' });
  const record = () => recordCollaborationIncident(health.client, {
    classification, component: 'shared_engineering_persistence', operation: 'ProjectVersion.update', actor,
    projectId: PROJECT, versionId: VERSION, environment: 'production',
  });

  await Promise.all([record(), record(), record()]);
  // The same underlying failure reported concurrently may briefly create duplicate groups; the
  // existing recorder keeps the oldest as canonical and dismisses the rest as merged duplicates.
  const live = () => incidents(health.entities).filter((g) => g.incident_status !== 'dismissed');
  const merged = incidents(health.entities).filter((g) => g.incident_status === 'dismissed');
  assert.equal(live().length, 1, 'concurrent occurrences share one live group');
  assert.ok(merged.every((g) => /merged into/.test(g.admin_notes || '')), 'any duplicate is dismissed as merged, never left open');
  assert.equal(occurrences(health.entities).length, 3, 'every occurrence is preserved as evidence');
  assert.equal(alerts(health), 1, 'three failures send one email');
  await record();
  assert.equal(alerts(health), 1, 'a repeat inside the window stays silent');

  const recovered = await recordCollaborationRecovery(health.client, {
    component: 'shared_engineering_persistence', operation: 'ProjectVersion.update', actor, summary: 'Settled.',
  });
  assert.equal(recovered.recorded, true);
  assert.equal(live()[0].recovery_successful, true);
  assert.equal(alerts(health), 1, 'a recovery sends nothing');
  // Groups are scoped by mechanism, environment and affected account: another dealer with no open incident.
  const otherDealer = policy.actorEvidence({ originatingAccountId: COLLAB, actingAccountId: COLLAB, actingUserId: COLLAB_USER });
  const none = await recordCollaborationRecovery(health.client, { component: 'shared_engineering_persistence', operation: 'ProjectVersion.update', actor: otherDealer, summary: 'x' });
  assert.equal(none.recorded, false, 'a recovery with no open incident records nothing');

  await record();
  assert.equal(live()[0].recovery_successful, false, 'a new failure after recovery clears the recovered state');

  // An administrator resolves it; the next failure is a recurrence and alerts once.
  const [group] = live();
  health.entities.SystemHealthIncident.rows.set(group.id, { ...group, incident_status: 'resolved', resolved_at: new Date().toISOString() });
  await Promise.all([record(), record()]);
  assert.equal(alerts(health), 2, 'one recurrence email, not two');
  assert.match(health.emails[1].subject, /./);
});

test('one document failure reported by the browser and again by the server is one notification; distinct failures stay distinct', async () => {
  const health = createHealthClient(['MonitoredOperation']);
  const row = { id: 'op-x-0001', ...receipts('op-x-0001', 'unknown', null) };
  health.entities.MonitoredOperation.rows.set('op-x-0001', row);
  const fromBrowser = await recordClientDocumentFailure(health.client, collaborator, { ...browserBody('op-x-0001'), projectId: PROJECT, versionId: VERSION, originatingAccountId: OWNER, environment: 'production' });
  assert.equal(fromBrowser.recorded, true);
  const fromServer = await reportDocumentOperationFailure(health.client, row, { errorCode: 'EXPORT_FAILED' });
  assert.equal(fromServer.issued, false);
  const live = incidents(health.entities).filter((g) => g.incident_status !== 'dismissed');
  assert.equal(live.length, 1, 'the same operation failing through two paths is one incident group');
  assert.equal(occurrences(health.entities).length, 2, 'both reports are kept as evidence');
  assert.equal(alerts(health), 1, 'one administrator email');
  // A genuinely different failure (a Library registration failure) is never absorbed into it.
  const registration = await recordClientDocumentFailure(health.client, collaborator, { ...browserBody('op-y-0002', 'LIBRARY_REGISTRATION_FAILED'), projectId: PROJECT, originatingAccountId: OWNER, environment: 'production' });
  assert.equal(registration.recorded, true);
  assert.equal(incidents(health.entities).filter((g) => g.incident_status !== 'dismissed').length, 2, 'a distinct failure keeps its own group');
});

test('an email provider failure is reported as not sent and does not suppress the next alert', async () => {
  const health = createHealthClient([], { failEmail: true });
  const actor = policy.actorEvidence({ originatingAccountId: OWNER });
  const classification = policy.classifyEngineeringWriteFailure({ errorCode: 'OUTCOME_UNCERTAIN' });
  const result = await recordCollaborationIncident(health.client, { classification, component: 'c', operation: 'o', actor, environment: 'production' });
  assert.equal(result.recorded, true, 'the incident is recorded even when mail fails');
  assert.notEqual(incidents(health.entities)[0].notification_status, 'sent');
  assert.equal(incidents(health.entities)[0].initial_notification_claimed, false, 'the claim is released so the next occurrence retries');
});

test('medium and low evidence is recorded for administrators but never emailed', async () => {
  const health = createHealthClient();
  const actor = policy.actorEvidence({ originatingAccountId: OWNER });
  const medium = policy.classifyShareFailure(lease('renew', {}, 503, 'PILOT_UNAVAILABLE'), { checked: true, holder: 'acting_user', live: true });
  assert.equal(medium.severity, 'medium');
  await recordCollaborationIncident(health.client, { classification: medium, component: 'share_pilot', operation: 'projectSharePilot:renew', actor, environment: 'production' });
  assert.equal(incidents(health.entities).length, 1);
  assert.equal(alerts(health), 0);
});

test('the diagnostic throttle bounds repeated identical failures', () => {
  const throttle = createDiagnosticThrottle({ windowMs: 1000, now: () => 0 });
  assert.equal(throttle('k'), true);
  assert.equal(throttle('k'), false);
});