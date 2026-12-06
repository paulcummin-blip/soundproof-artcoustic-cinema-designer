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
  (v && typeof v === 'object' && '$ne' in v) ? r[k] !== v.$ne : r[k] === v);
const table = (rows) => ({
  rows,
  filter: async (q = {}) => rows.filter((r) => match(r, q)).map((r) => ({ ...r })),
  create: async (d) => { const r = { id: `new${rows.length + 1}-${clock}`, created_date: `2026-12-04T10:00:${String(10 + clock++).padStart(2, '0')}`, ...d }; rows.push(r); return { ...r }; },
  delete: async (id) => { rows.splice(rows.findIndex((r) => r.id === id), 1); },
  updateMany: async (q, u) => { const hit = rows.filter((r) => match(r, q)); hit.forEach((r) => Object.assign(r, u.$set)); return { updated: hit.length }; },
});

const grants = [
  // Legacy version-specific records that already exist in production-style data.
  { id: 'gL1', created_date: '2026-12-01T09:00:00', project_id: 'pL', version_id: 'vL1', owner_account_id: CR, owner_user_id: 'u-cr', recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active: true, generation: 0 },
  { id: 'gL2', created_date: '2026-12-02T09:00:00', project_id: 'pL', version_id: 'vL2', owner_account_id: CR, owner_user_id: 'u-cr', recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active: true, generation: 0 },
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
// Dealer-account shares never become editable.
r = await call(DEALER, { action: 'acquire', project_id: 'pB', session: 's' }, edit);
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
assert.equal((await call(PAUL_U, { ...reportRequest, project_id: 'pB', version_id: 'vB1' }, edit)).status, 403);
assert.equal((await call(DEALER, reportRequest, edit)).status, 403);
assert.equal((await call(PAUL_U, reportRequest)).status, 403);
db.ReportSnapshot.filter = async (...args) => {
  fixtureGrant.active = false;
  fixtureGrant.generation += 1;
  return readSnapshots(...args);
};
assert.equal((await call(PAUL_U, reportRequest, edit)).status, 403, 'revocation during the read suppresses the report');

// 8. No Project Token or ownership change.
assert.equal(JSON.stringify(db.Account.rows), tokensBefore);
assert.equal(db.Project.rows.find((p) => p.id === 'pB').account_id, CR);

console.log('share02k-project-level-sharing: all assertions passed');