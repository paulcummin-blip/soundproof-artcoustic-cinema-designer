import assert from 'node:assert/strict';
import { handlePilot, canonicalGrant } from '../base44/functions/projectSharePilot/handler.js';

const CR = '6afeca03dd5d3a51b1bf7d1b';
const CR_DEALER = '0e99c41e-713d-4497-af9c-14fb1fd9f719';
const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const FIXTURE_OWNER = '6b103d3c574489d675628ed6';
const FIXTURE_SEAT = '6b10396782a1085403b7d33c';
const FIXTURE = '6b12c45c7f5ab82cda166a8b';
const TS = '2026-12-04T10:00:00.000Z';

let clock = 0;
const match = (r, q) => Object.entries(q).every(([k, v]) =>
  (v && typeof v === 'object' && '$in' in v) ? v.$in.includes(r[k]) : (v && typeof v === 'object' && '$exists' in v) ? Object.hasOwn(r,k) === v.$exists : (v && typeof v === 'object' && '$ne' in v) ? r[k] !== v.$ne : r[k] === v);
const table = (rows) => ({
  rows,
  filter: async (q = {}) => rows.filter((r) => match(r, q)).map((r) => ({ ...r })),
  create: async (d) => { const r = { id: `new${rows.length + 1}-${clock}`, created_date: `2026-12-04T10:00:${String(10 + clock++).padStart(2, '0')}`, ...d }; rows.push(r); return { ...r }; },
  delete: async (id) => { rows.splice(rows.findIndex((r) => r.id === id), 1); },
  updateMany: async (q, u) => { const hit = rows.filter((r) => match(r, q)); hit.forEach((r) => Object.assign(r, u.$set)); return { updated: hit.length }; },
});

const grants = [
  // Version-specific records the dealer explicitly granted (stamped) before sharing became project-level.
  { id: 'gL1', created_date: '2026-12-01T09:00:00', project_id: 'pL', version_id: 'vL1', owner_account_id: CR, owner_user_id: 'u-cr', recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active: true, generation: 0, authorised_by_user_id: 'u-cr', authorised_at: '2026-12-01T09:00:00.000Z' },
  { id: 'gL2', created_date: '2026-12-02T09:00:00', project_id: 'pL', version_id: 'vL2', owner_account_id: CR, owner_user_id: 'u-cr', recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active: true, generation: 0, authorised_by_user_id: 'u-cr', authorised_at: '2026-12-02T09:00:00.000Z' },
];
const db = {
  User: table([
    { id: 'u-cr', role: 'user', account_id: CR, is_verified: true, soundproof_access_enabled: true },
    { id: FIXTURE_OWNER, role: 'user', account_id: CR, is_verified: true, soundproof_access_enabled: true },
    { id: PAUL, role: 'user', account_id: PAUL_ACC, is_verified: true, soundproof_access_enabled: true },
  ]),
  AccountMembership: table([
    { id: 'seat-cr', user_id: 'u-cr', account_id: CR, status: 'active', access_level: 'FULL_ACCESS' },
    { id: FIXTURE_SEAT, user_id: FIXTURE_OWNER, account_id: CR, status: 'active', access_level: 'FULL_ACCESS' },
    { id: '6a830ea1be5e4f5cc807b130', user_id: PAUL, account_id: PAUL_ACC, status: 'active', access_level: 'FULL_ACCESS' },
  ]),
  Account: table([CR, PAUL_ACC].map((id) => ({ id, name: id, status: 'active', soundproof_eligible: true }))),
  Project: table([
    { id: 'pA', account_id: CR, dealer_account_id: CR_DEALER, active_version_id: 'vA1', name: 'A' },
    { id: 'pB', account_id: CR, dealer_account_id: CR_DEALER, active_version_id: 'vB1', name: 'B' },
    { id: 'pL', account_id: CR, dealer_account_id: CR_DEALER, active_version_id: 'vL2', name: 'L' },
    { id: FIXTURE, account_id: CR, dealer_account_id: CR_DEALER, active_version_id: 'fv1', controlled_save: true, updated_date: TS, name: 'Fixture' },
  ]),
  ProjectVersion: table([
    { id: 'vA1', project_id: 'pA', account_id: CR, version_number: 1, design_state: { a: 1 } },
    { id: 'vA2', project_id: 'pA', account_id: CR, version_number: 2, design_state: { a: 2 } },
    { id: 'vB1', project_id: 'pB', account_id: CR, version_number: 1, design_state: { b: 1 } },
    { id: 'vL1', project_id: 'pL', account_id: CR, version_number: 1, design_state: { l: 1 } },
    { id: 'vL2', project_id: 'pL', account_id: CR, version_number: 2, design_state: { l: 2 } },
    { id: 'fv1', project_id: FIXTURE, account_id: CR, version_number: 1, controlled_save: true, updated_date: TS, design_state: { f: 1 } },
    { id: 'fv2', project_id: FIXTURE, account_id: CR, version_number: 2, design_state: { f: 2 } },
  ]),
  ReportSnapshot: table([
    { id: 'report', account_id: CR, project_id: FIXTURE, version_id: 'fv1', report_type: 'project' },
    { id: 'other-version', account_id: CR, project_id: FIXTURE, version_id: 'fv2', report_type: 'project' },
    { id: 'other-account', account_id: PAUL_ACC, project_id: FIXTURE, version_id: 'fv1', report_type: 'project' },
    { id: 'other-type', account_id: CR, project_id: FIXTURE, version_id: 'fv1', report_type: 'technical' },
  ]),
  ProjectStatus: table([]),
  ProjectSharePilotGrant: table(grants),
};
const ledgerGuard = new Proxy({}, { get: (_t, p) => { if (p === 'CapacityLedger') throw new Error('ledger touched'); return db[p]; } });
const notified = [];
const call = async (user, body, extra = {}) => {
  const res = await handlePilot(
    new Request('https://x/', { method: 'POST', body: JSON.stringify(body) }),
    { enabled: true, authenticate: async () => user, service: () => ledgerGuard, notify: (a) => notified.push(a), ...extra },
  );
  return { status: res.status, data: await res.json() };
};
const DEALER = { id: 'u-cr', role: 'user', account_id: CR };
const PAUL_U = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const tokensBefore = JSON.stringify(db.Account.rows);

// 1. Sharing a multi-version project: all versions are accessible to Paul.
assert.deepEqual((await call(DEALER, { action: 'grant', project_id: 'pA' })).data, { active: true });
assert.equal(notified.length, 1);
let list = (await call(PAUL_U, { action: 'list' })).data.projects;
const pA = list.find((p) => p.id === 'pA');
assert.deepEqual(pA.versions.map((v) => v.id).sort(), ['vA1', 'vA2']);
for (const v of ['vA1', 'vA2']) {
  const r = await call(PAUL_U, { action: 'read_shared', project_id: 'pA', version_id: v });
  assert.equal(r.status, 200); assert.equal(r.data.version.id, v);
}
assert.equal((await call(PAUL_U, { action: 'read_shared', project_id: 'pA' })).data.version.id, 'vA1', 'default is the active version');

// 2. A version created after sharing is included; changing the active version keeps sharing.
db.ProjectVersion.rows.push({ id: 'vA3', project_id: 'pA', account_id: CR, version_number: 3, design_state: { a: 3 } });
db.Project.rows.find((p) => p.id === 'pA').active_version_id = 'vA3';
list = (await call(PAUL_U, { action: 'list' })).data.projects;
assert.ok(list.find((p) => p.id === 'pA').versions.some((v) => v.id === 'vA3'), 'new version appears');
assert.equal((await call(PAUL_U, { action: 'read_shared', project_id: 'pA', version_id: 'vA3' })).status, 200);
assert.equal((await call(PAUL_U, { action: 'read_shared', project_id: 'pA', version_id: 'vA1' })).status, 200, 'older version still reachable');
assert.deepEqual((await call(DEALER, { action: 'status', project_id: 'pA' })).data, { active: true }, 'dealer still sees it shared');
assert.equal(grants.filter((g) => g.project_id === 'pA').length, 1, 'no new grant for the new version');
assert.equal(notified.length, 1, 'no notification for version creation or switching');
assert.deepEqual((await call(DEALER, { action: 'grant', project_id: 'pA' })).data, { active: true });
assert.equal(notified.length, 1, 'repeat share is not a new share');

// 3. Multiple independently shared projects; unrelated versions are rejected.
await call(DEALER, { action: 'grant', project_id: 'pB' });
assert.equal(notified.length, 2);
assert.equal((await call(PAUL_U, { action: 'read_shared', project_id: 'pB', version_id: 'vA1' })).status, 403, 'version of another project');
assert.equal((await call(PAUL_U, { action: 'read_shared', project_id: 'pA', version_id: 'vB1' })).status, 403, 'version of another project');
assert.equal((await call(PAUL_U, { action: 'read_shared', project_id: 'pA', version_id: 'nope' })).status, 403);
assert.deepEqual((await call(PAUL_U, { action: 'list' })).data.projects.map((p) => p.id).sort(), ['pA', 'pB', 'pL']);

// 4. Existing version-specific records remain valid without re-sharing.
assert.equal(canonicalGrant(grants.filter((g) => g.project_id === 'pL')).id, 'gL1');
assert.equal((await call(PAUL_U, { action: 'read_shared', project_id: 'pL', version_id: 'vL1' })).status, 200);
assert.equal((await call(PAUL_U, { action: 'read_shared', project_id: 'pL', version_id: 'vL2' })).status, 200);
assert.deepEqual((await call(DEALER, { action: 'status', project_id: 'pL' })).data, { active: true });

// 5. Revocation covers every version, including legacy records.
assert.deepEqual((await call(DEALER, { action: 'revoke', project_id: 'pL' })).data, { active: false });
assert.ok(grants.filter((g) => g.project_id === 'pL').every((g) => g.active === false), 'all legacy records revoked');
for (const v of ['vL1', 'vL2']) assert.equal((await call(PAUL_U, { action: 'read_shared', project_id: 'pL', version_id: v })).status, 403);
await call(DEALER, { action: 'revoke', project_id: 'pA' });
for (const v of ['vA1', 'vA2', 'vA3']) assert.equal((await call(PAUL_U, { action: 'read_shared', project_id: 'pA', version_id: v })).status, 403);
assert.equal((await call(PAUL_U, { action: 'read_shared', project_id: 'pB' })).status, 200, 'other project untouched');

// 6. A genuine re-share after revocation notifies again.
const before = notified.length;
assert.deepEqual((await call(DEALER, { action: 'grant', project_id: 'pA' })).data, { active: true });
assert.equal(notified.length, before + 1);
assert.equal(grants.filter((g) => g.project_id === 'pA').length, 1, 're-share reuses the project record');

// 7. Project-level exclusive editing on the approved fixture.
const fixtureGrant = { id: 'gF', created_date: '2026-12-03T09:00:00', project_id: FIXTURE, version_id: 'fv1', owner_account_id: CR, owner_user_id: FIXTURE_OWNER, recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active: true, generation: 0, revision: 0, fence: 0, holder: null, pending: null };
grants.push(fixtureGrant);
const OWNER_F = { id: FIXTURE_OWNER, role: 'user', account_id: CR };
const edit = { sharedEditingEnabled: true };
let r = await call(PAUL_U, { action: 'acquire', project_id: FIXTURE, session: 'paul' }, edit);
assert.equal(r.status, 200, JSON.stringify(r.data));
r = await call(OWNER_F, { action: 'acquire', project_id: FIXTURE, session: 'dealer' }, edit);
assert.equal(r.status, 409); assert.equal(r.data.error, 'IN_USE', 'dealer is locked out of the whole project');
r = await call(OWNER_F, { action: 'acquire', project_id: FIXTURE, version_id: 'fv2', session: 'dealer' }, edit);
assert.equal(r.status, 409, 'another version of the same project cannot be opened for editing either');
r = await call(PAUL_U, { action: 'save', project_id: FIXTURE, version_id: 'fv2', session: 'paul', fence: 1, changes: { design_state: { x: 1 } }, revision: TS }, edit);
assert.notEqual(r.status, 200, 'a version outside controlled save is never written');
assert.equal(db.ProjectVersion.rows.find((v) => v.id === 'fv2').design_state.f, 2);
// Editing stays off without the editing switch (Step 2 covers explicit grants with it on).
r = await call(DEALER, { action: 'acquire', project_id: 'pB', session: 's' }, { sharedEditingEnabled: false });
assert.equal(r.data.error, 'EDITING_DISABLED');

// The consolidated report read is exact-version and grant-scoped.
const reportRequest = { action: 'read_project_report', project_id: FIXTURE, version_id: 'fv1' };
const readSnapshots = db.ReportSnapshot.filter;
db.ReportSnapshot.filter = async (...args) => ({ items: await readSnapshots(...args) });
const reportRead = await call(PAUL_U, reportRequest, edit);
assert.equal(reportRead.status, 200);
assert.deepEqual(reportRead.data.items.map((row) => row.id), ['report']);
assert.equal((await call(PAUL_U, { ...reportRequest, version_id: 'vA1' }, edit)).status, 403);
assert.equal((await call(PAUL_U, { ...reportRequest, version_id: undefined }, edit)).status, 403);
assert.equal((await call(PAUL_U, { ...reportRequest, project_id: 'pB', version_id: 'vB1' }, { sharedEditingEnabled: false })).status, 403);
assert.equal((await call(DEALER, reportRequest, edit)).status, 403);
const libraryRequest = { action: 'read_project_report', project_id: FIXTURE, library: true };
const library = await call(PAUL_U, libraryRequest, edit);
assert.equal(library.status, 200);
assert.deepEqual(library.data.versions.map(v => [v.id, v.controlled_save]), [['fv1', true], ['fv2', false]]);
assert.deepEqual(library.data.items.map(row => row.id).sort(), ['other-version', 'report']);
assert.equal((await call(DEALER, libraryRequest, edit)).status, 403);
assert.equal((await call(PAUL_U, reportRequest)).status, 403);
db.ReportSnapshot.filter = async (...args) => {
  fixtureGrant.active = false;
  fixtureGrant.generation += 1;
  return readSnapshots(...args);
};
assert.equal((await call(PAUL_U, libraryRequest, edit)).status, 403, 'revocation during the Library read suppresses every row');
assert.equal((await call(PAUL_U, reportRequest, edit)).status, 403);

// 8. No Project Token or ownership change.
assert.equal(JSON.stringify(db.Account.rows), tokensBefore);
assert.equal(db.Project.rows.find((p) => p.id === 'pB').account_id, CR);

console.log('share02k-project-level-sharing: all assertions passed');
// Controlled document lifecycle uses the real scoped read, grant admission,
// stamped write and receipt settlement. The in-memory tables model the Base44
// overloads and account boundaries without using a hosted project.
const { buildAtomicParameterIndex } = await import('../base44/shared/engineeringPublicationContract.js');
const { completePublication } = await import('./fixtures/reportEngineeringPublication.mjs');
const { completeEvidence } = await import('../src/test/fixtures/reportSnapshotFixtures.mjs');
const { saveSharedReportSnapshot } = await import('../base44/shared/saveSharedReportSnapshot.js');
const { resolveDocumentAccess } = await import('../base44/shared/controlledDocumentWrite.js');
const { sharedReportNarrativeAccess } = await import('../base44/shared/sharedReportNarrativeAccess.js');
const { sharedProposalGenerationAccess, sharedProposalReadScope } = await import('../base44/shared/sharedProposalDocuments.js');
const { contextRevision } = await import('../base44/shared/designContext/designContextPersistence.js');
const { handleReportUpload } = await import('../base44/shared/reportUploadRecovery.js');
const { signIssuedDocumentRecord } = await import('../base44/shared/issuedDocumentRead.js');
const { reportUploadReceiptApi } = await import('../src/components/library/issuedDocument/reportUploadReceipt.js');
const { saveIssuedArtifact } = await import('../src/components/library/issuedDocument/issuedExportDurability.js');
const fingerprint = 'eng:v1:c19ceb2efb6c3d9c';
const project = db.Project.rows.find(row => row.id === FIXTURE);
project.roomDims = '{"widthM":5.18,"lengthM":7.29,"heightM":2.8}';
project.screen_size = 120;
const version = db.ProjectVersion.rows.find(row => row.id === 'fv1');
version.published_fingerprint = fingerprint;
const identity = { account_id: CR, project_id: FIXTURE, version_id: 'fv1' };
const context = { id: 'context', ...identity, updated_at: TS, context_items: [] };
const publication = completePublication();
publication.publication_contract_version = 2;
publication.provenance.bass_fingerprint = 'cal:v8:cbf2c9881a3c211a';
const summary = publication.engineering_summary;
const seat = { id: 'seat-r1-c1', row: 1 };
const speaker = { id: 'lcr-l', role: 'front', model: 'SL-12', position: { x: 0, y: 0, z: 1 } };
summary.project.seatIds = [seat.id];
summary.project.reportCounts = { seatResultsByParameter: {} };
for (let i = 1; i <= 21; i += 1) {
  summary.parameterAuthority['p' + i] = { state: 'scored', level: 'L2', scope: 'room' };
  const value = { value: i, state: 'scored', level: 'L2' };
  summary.roomResultsByParameter[i] = value;
  if ([10, 20].includes(i)) summary.project.reportCounts.seatResultsByParameter['p' + i] = [
    { ...value, seatId: seat.id, row: 1, column: 1, priority: 'primary' },
  ];
}
Object.assign(publication.report_snapshot, {
  seatingPositions: [seat], placedSpeakers: [speaker],
  report_project: { project_id: FIXTURE, version_id: 'fv1', version_name: 'Original Design', name: 'Fixture',
    roomDims: project.roomDims, room_width: 5.18, room_length: 7.29, room_height: 2.8,
    screen_size: 120, screen_width_m: 3.048, aspect_ratio: '2.35:1', dolby_config: '1.1.0',
    seating_rows: 1, seats_per_row_by_row: [1], seating_positions: [seat], selected_speakers: [speaker],
    subwooferInstances: [], acoustic_treatment_enabled: false, selected_abfuser_qty: 0 },
});
// The v2 fixture must select the same saved design, timestamp and completed bass as the report.
version.published_at = publication.published_at;
version.version_name = publication.report_snapshot.report_project.version_name;
version.design_state = { seating_positions: [seat], selected_speakers: [speaker], subwooferInstances: [], screen_size: 120 };
publication.parameter_index = buildAtomicParameterIndex(publication);
const { auditEngineeringPublication } = await import('../base44/shared/publicationGateAuthority.js');
const publicationAudit = auditEngineeringPublication(publication, { expectedFingerprint: fingerprint, project });
assert.deepEqual(publicationAudit.missing_fields, []);
Object.assign(db, {
  SystemConfig: table([{ share_pilot_enabled: true }]),
  ProjectAnalysisCache: table([{ ...identity, engineering_publications: { [fingerprint]: publication },
    current_fingerprint: publication.provenance.bass_fingerprint,
    completed_by_fingerprint: { [publication.provenance.bass_fingerprint]: {
      job: { resultFingerprint: publication.provenance.bass_fingerprint },
      graphPayload: { postEqRspCurve: [{ frequency: 40, db: 0 }], correctionCurve: [] },
    } } }]),
  DesignContext: table([context]),
  ProposalAsset: table([]),
  ProjectAssetExport: table([]),
  ReportSnapshot: table([]),
  Proposal: table([]),
  ProposalSection: table([]),
  ProposalGeneration: table([]),
});
const oldMatch = match;
for (const entity of Object.values(db)) {
  const find = entity.filter;
  entity.filter = async (query, options) => {
    const exact = Object.fromEntries(Object.entries(query).filter(([, v]) => !v?.$in));
    const rows = (await find(exact)).filter(row => Object.entries(query).every(([k, v]) =>
      v?.$in ? v.$in.includes(row[k]) : oldMatch(row, { [k]: v })));
    return options && typeof options === 'object' ? { items: rows.slice(0, options.limit) } : rows;
  };
  const create = entity.create;
  entity.create = row => create({ updated_date: TS, ...row });
}
const absent = { get: async () => null, filter: async () => [] };
const caller = { entities: { Project: absent, ProjectVersion: absent }, asServiceRole: { entities: db } };
const uploads = new Map();
const operations = [];
const getPath = (row, key) => key.split('.').reduce((current, part) => current?.[part], row);
const matchesOperation = (row, query) => Object.entries(query).every(([key, value]) =>
  value?.$in ? value.$in.includes(getPath(row, key)) : getPath(row, key) === value);
db.MonitoredOperation = {
  filter: async query => operations.filter(row => matchesOperation(row, query)).map(row => structuredClone(row)),
  updateMany: async (query, patch) => {
    const row = operations.find(op => matchesOperation(op, query));
    if (!row) return { updated: 0 };
    for (const [path, value] of Object.entries(patch.$set)) {
      const parts = path.split('.');
      const key = parts.pop();
      const container = parts.reduce((current, part) => current[part] ??= {}, row);
      container[key] = value;
    }
    return { updated: 1 };
  },
};
caller.integrations = { Core: { UploadPrivateFile: async ({ file }) => {
  const file_uri = 'private/' + file.name;
  uploads.set(file_uri, new Uint8Array(await file.arrayBuffer()));
  return { file_uri };
} } };
caller.asServiceRole.integrations = { Core: { CreateFileSignedUrl: async ({ file_uri }) => {
  assert.ok(uploads.has(file_uri));
  return { signed_url: 'https://storage.invalid/signed' };
} } };
const previousDeno = globalThis.Deno;
globalThis.Deno = { env: { get: () => 'true' } };
const body = { project_id: FIXTURE, version_id: 'fv1', editing_session: 'documents', editing_fence: 5, context_revision: contextRevision(context) };
Object.assign(fixtureGrant, { active: true, fence: 5, revision: 5, pending: null,
  holder: { actor: PAUL, session: 'documents', fence: 5, expiresAt: Date.now() + 60_000 } });
const record = { ...identity, report_type: 'project', report_schema_version: 1, generated_at: TS,
  source_fingerprints: { engineeringFingerprint: fingerprint },
  payload: { reportEvidence: completeEvidence({ reportType: 'project', versionId: 'fv1', fingerprint }) } };
record.payload.reportEvidence.identity.project_id = FIXTURE;
const save = async (request = body) => saveSharedReportSnapshot({
  scope: await resolveDocumentAccess(caller, PAUL_U, request, true), user: PAUL_U, body: { ...request, record },
});
try {
  await assert.rejects(save({ ...body, editing_fence: 4 }), error => error.status === 403);
  await assert.rejects(save({ ...body, context_revision: 'stale' }), error => error.status === 409);
  await assert.rejects(save({ ...body, version_id: 'fv2' }), error => [400, 404].includes(error.status));
  const snapshot = await save();
  assert.equal(snapshot.account_id, CR);
  assert.equal(snapshot.context_revision, body.context_revision);
  assert.equal(snapshot.payload.reportEvidence.identity.source_fingerprint, fingerprint);
  assert.equal(fixtureGrant.pending, null);
  const narrative = await sharedReportNarrativeAccess(caller, PAUL_U, body, true);
  assert.deepEqual((await narrative.ProjectVersion.filter({ project_id: FIXTURE, id: { $in: ['fv1', 'fv2'] } })).items.map(row => row.id), ['fv1']);
  assert.deepEqual((await narrative.ProjectVersion.filter({ project_id: 'pA', id: { $in: ['fv1'] } })).items, []);

  const { commitReportDesignIntent } = await import('../base44/shared/reportDesignIntent/commitReportDesignIntent.js');
  const designIntent = { status: 'accepted',
    text: 'The seating is arranged around the main listening position. This helps the loudspeaker layout maintain consistent levels across both rows.',
    evidence_fingerprints: record.source_fingerprints, context_revision: body.context_revision };
  const commit = narrativeRecord => commitReportDesignIntent({
    entities: narrative, projectId: FIXTURE, versionId: 'fv1', narrativeRecord,
  });
  await assert.rejects(commit({ ...designIntent, evidence_fingerprints: { engineeringFingerprint: 'stale' } }),
    error => error.status === 409);
  assert.equal((await commit(designIntent)).snapshot_id, snapshot.id);
  const restored = (await narrative.ReportSnapshot.filter()).items[0];
  assert.deepEqual(restored.payload.design_intent, designIntent);
  assert.deepEqual(restored.payload.reportEvidence, snapshot.payload.reportEvidence);
  await assert.rejects(sharedProposalGenerationAccess(caller, PAUL_U, body), /before generating a proposal/);
  const issued = [];
  for (const type of ['project', 'speaker_design']) {
    const operationId = 'report-upload-' + type;
    operations.push({
      id: operationId, operation_id: operationId, operation_type: 'report_export', initiated_by: PAUL,
      ...identity, report_upload: null, report_record: null,
    });
    const entry = {
      issued: { projectId: FIXTURE, versionId: 'fv1', accountId: CR,
        selectedVersionIds: ['fv1'], documentType: type, uploadOperationId: operationId,
        recordRecoveryVersion: 1, sourceRecordId: type === 'project' ? snapshot.id : null,
        sourceFingerprints: { engineeringFingerprint: fingerprint } },
      filename: type + '.pdf', blob: new Blob(['%PDF-1.7 fixture bytes']), pageCount: 1,
      attemptStartedAt: TS,
    };
    const invoke = async value => ({ data: await handleReportUpload({ service: caller.asServiceRole, caller,
      user: { ...PAUL_U, soundproof_access_enabled: true, access_level: 'FULL_ACCESS' },
      body: { ...value, ...body }, file: value.file }) });
    const scope = await resolveDocumentAccess(caller, PAUL_U, body);
    const saved = await saveIssuedArtifact({
      entry,
      api: { ...reportUploadReceiptApi({ invoke, entry, update: patch => Object.assign(entry, patch) }),
        find: query => scope.entities.ProjectAssetExport.filter({ ...query, ...identity }),
      },
      verifyFile: async (uri, pdf) => assert.deepEqual(uploads.get(uri), new Uint8Array(await pdf.arrayBuffer())),
    });
    issued.push(saved);
    assert.equal(saved.account_id, CR);
    assert.equal(saved.source_fingerprints.engineeringFingerprint, fingerprint);
    assert.equal(await signIssuedDocumentRecord(caller.asServiceRole, scope, saved.id), 'https://storage.invalid/signed');
  }
  assert.equal(uploads.size, 2);
  const generation = await sharedProposalGenerationAccess(caller, PAUL_U, body);
  generation.confirmContextRevision(body.context_revision);
  const proposal = await generation.entities.Proposal.create({ status: 'generating' });
  const [section] = await generation.entities.ProposalSection.bulkCreate([{ proposal_id: proposal.id, body: '' }]);
  await generation.entities.ProposalSection.update(section.id, { body: 'Validated client copy' });
  await generation.entities.ProposalGeneration.create({ proposal_id: proposal.id });
  await generation.entities.Proposal.update(proposal.id, { status: 'generated' });
  assert.equal(fixtureGrant.pending, null);
  fixtureGrant.holder = null;
  const read = await sharedProposalReadScope(caller, PAUL_U, body);
  assert.equal((await read.entities.Proposal.filter({ id: proposal.id })).items?.[0]?.status
    || (await read.entities.Proposal.filter({ id: proposal.id }))[0]?.status, 'generated');
  const owner = { entities: { ...db, Project: { get: async () => project }, ProjectVersion: { get: async () => version } }, asServiceRole: { entities: db } };
  const dealerScope = await resolveDocumentAccess(owner, OWNER_F, body);
  assert.equal(dealerScope.project.account_id, CR);
  assert.equal((await dealerScope.entities.ProjectAssetExport.filter(identity)).length, 2);
  assert.equal(await signIssuedDocumentRecord(caller.asServiceRole, dealerScope, issued[0].id), 'https://storage.invalid/signed');
  const forged = await db.ProjectAssetExport.create({ ...issued[0], id: 'forged', file_uri: issued[1].file_uri });
  await assert.rejects(signIssuedDocumentRecord(caller.asServiceRole, dealerScope, forged.id), error => error.status === 409);
  await assert.rejects(save(), error => error.status === 403);
  fixtureGrant.holder = { actor: PAUL, session: 'documents', fence: 5, expiresAt: Date.now() - 1 };
  await assert.rejects(save(), error => error.status === 403);
  fixtureGrant.active = false;
  await assert.rejects(save(), error => error.status === 404);
  await assert.rejects(sharedProposalReadScope(caller, PAUL_U, body), error => error.status === 404);
} finally {
  if (previousDeno === undefined) delete globalThis.Deno;
  else globalThis.Deno = previousDeno;
}