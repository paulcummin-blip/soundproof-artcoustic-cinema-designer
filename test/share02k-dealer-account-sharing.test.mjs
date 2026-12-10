import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';

const CR = '6afeca03dd5d3a51b1bf7d1b';
const CR_DEALER = '0e99c41e-713d-4497-af9c-14fb1fd9f719';
const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const SEAT_CR = 'seat-cr-user';
const OTHER_ACC = 'other-account';

const table = (rows, hooks = {}) => ({
  rows,
  filter: async (q = {}) => rows.filter((r) => Object.entries(q).every(([k, v]) => r[k] === v)).map((r) => ({ ...r })),
  create: async (d) => { const r = { id: `new${rows.length + 1}`, created_date: `2026-12-04T10:00:0${rows.length}`, ...d }; rows.push(r); return { ...r }; },
  delete: async (id) => { rows.splice(rows.findIndex((r) => r.id === id), 1); },
  updateMany: async (q, u) => {
    const hit = rows.filter((r) => Object.entries(q).every(([k, v]) => (v && typeof v === 'object' && '$exists' in v) ? Object.hasOwn(r,k) === v.$exists : (v && typeof v === 'object' && '$ne' in v) ? r[k] !== v.$ne : r[k] === v));
    hit.forEach((r) => Object.assign(r, u.$set));
    return { updated: hit.length };
  },
  ...hooks,
});

const grants = [];
const db = {
  User: table([
    { id: 'u-cr', role: 'user', account_id: CR, is_verified: true, soundproof_access_enabled: true },
    { id: 'u-other', role: 'user', account_id: OTHER_ACC, is_verified: true, soundproof_access_enabled: true },
    { id: PAUL, role: 'user', account_id: PAUL_ACC, is_verified: true, soundproof_access_enabled: true },
  ]),
  AccountMembership: table([
    { id: SEAT_CR, user_id: 'u-cr', account_id: CR, status: 'active', access_level: 'FULL_ACCESS' },
    { id: 'seat-other', user_id: 'u-other', account_id: OTHER_ACC, status: 'active', access_level: 'FULL_ACCESS' },
    { id: '6a830ea1be5e4f5cc807b130', user_id: PAUL, account_id: PAUL_ACC, status: 'active', access_level: 'FULL_ACCESS' },
  ]),
  Account: table([CR, OTHER_ACC, PAUL_ACC].map((id) => ({ id, name: id, status: 'active', soundproof_eligible: true }))),
  Project: table([
    { id: 'pA', account_id: CR, dealer_account_id: CR_DEALER, active_version_id: 'vA', name: 'A' },
    { id: 'pB', account_id: CR, dealer_account_id: CR_DEALER, active_version_id: 'vB', name: 'B' },
    { id: 'pOther', account_id: OTHER_ACC, dealer_account_id: 'x', active_version_id: 'vO', name: 'O' },
    { id: 'pNoDealerId', account_id: CR, active_version_id: 'vF', name: 'F' },
    { id: 'pNoVersion', account_id: CR, dealer_account_id: CR_DEALER, name: 'N' },
  ]),
  ProjectVersion: table([
    { id: 'vA', project_id: 'pA', account_id: CR, design_state: { a: 1 } },
    { id: 'vB', project_id: 'pB', account_id: CR, design_state: { b: 1 } },
    { id: 'vO', project_id: 'pOther', account_id: OTHER_ACC, design_state: { o: 1 } },
    { id: 'vF', project_id: 'pNoDealerId', account_id: CR, design_state: { f: 1 } },
  ]),
  ProjectStatus: table([]),
  ProjectSharePilotGrant: table(grants),
};
// Any Project Token / ledger access would throw: sharing must not touch them.
const ledgerGuard = new Proxy({}, { get: (_t, p) => { if (p === 'CapacityLedger') throw new Error('ledger touched'); return db[p]; } });
const notified = [];

const call = async (user, body, extra = {}) => {
  const res = await handlePilot(
    new Request('https://x/', { method: 'POST', body: JSON.stringify(body) }),
    { enabled: true, authenticate: async () => user, service: () => ledgerGuard, notify: (a) => notified.push(a), ...extra },
  );
  return { status: res.status, data: await res.json() };
};
const CR_USER = { id: 'u-cr', role: 'user', account_id: CR };
const projectsBefore = JSON.stringify(db.Project.rows);

// Dealer-initiated share of a project that was never registered
let r = await call(CR_USER, { action: 'status', project_id: 'pA' });
assert.deepEqual(r.data, { active: false }, 'no grant is created automatically');
assert.equal(grants.length, 0);
r = await call(CR_USER, { action: 'grant', project_id: 'pA' });
assert.deepEqual(r.data, { active: true });
assert.equal(grants.length, 1);
assert.equal(grants[0].owner_user_id, 'u-cr');
assert.equal(notified.length, 1, 'newly activated grant notifies');

// Repeated request does not create a duplicate or notify again
r = await call(CR_USER, { action: 'grant', project_id: 'pA' });
assert.equal(grants.length, 1); assert.equal(notified.length, 1, 'no duplicate notification');

// A second independent share coexists
r = await call(CR_USER, { action: 'grant', project_id: 'pB' });
assert.deepEqual(r.data, { active: true });
assert.equal(grants.length, 2); assert.equal(notified.length, 2);
r = await call({ id: PAUL, role: 'user', account_id: PAUL_ACC }, { action: 'list' });
assert.deepEqual(r.data.projects.map((p) => p.id).sort(), ['pA', 'pB']);
assert.ok(r.data.projects.every((p) => p.read_only === true));

// Revoking one share leaves the other intact
r = await call(CR_USER, { action: 'revoke', project_id: 'pA' });
assert.deepEqual(r.data, { active: false });
r = await call({ id: PAUL, role: 'user', account_id: PAUL_ACC }, { action: 'list' });
assert.deepEqual(r.data.projects.map((p) => p.id), ['pB']);
r = await call({ id: PAUL, role: 'user', account_id: PAUL_ACC }, { action: 'read_shared', project_id: 'pA' });
assert.equal(r.status, 403, 'revoked share is unreadable');
r = await call({ id: PAUL, role: 'user', account_id: PAUL_ACC }, { action: 'read_shared', project_id: 'pB' });
assert.equal(r.status, 200);

// Unauthorised accounts, projects and roles are rejected
assert.equal((await call({ id: 'u-other', role: 'user', account_id: OTHER_ACC }, { action: 'grant', project_id: 'pA' })).status, 403, 'other dealer cannot share Cinema Rooms project');
assert.equal((await call(CR_USER, { action: 'grant', project_id: 'pNoDealerId' })).status, 403, 'no originating dealer identity');
assert.equal((await call(CR_USER, { action: 'grant', project_id: 'pNoVersion' })).status, 403, 'no active version');
assert.equal((await call(CR_USER, { action: 'grant', project_id: 'unknown' })).status, 403, 'unknown project');
assert.equal((await call({ id: PAUL, role: 'user', account_id: PAUL_ACC }, { action: 'grant', project_id: 'pA' })).status, 403, 'recipient cannot grant');

// Editing needs the separate editing switch. (Step 2: with it on, a dealer's explicit
// stored grant is editable through the one lease; that path is covered in share-step2.)
r = await call(CR_USER, { action: 'acquire', project_id: 'pB', session: 's1' }, { sharedEditingEnabled: false });
assert.equal(r.status, 403); assert.equal(r.data.error, 'EDITING_DISABLED');
r = await call({ id: PAUL, role: 'user', account_id: PAUL_ACC }, { action: 'save', project_id: 'pB', session: 's', fence: 1, changes: {} }, { sharedEditingEnabled: false });
assert.equal(r.status, 403);

// Ownership and Project Tokens untouched
assert.equal(JSON.stringify(db.Project.rows.map(({designer_authority_id, ...data}) => data)), projectsBefore, 'projects (ownership) unchanged');

console.log('share02k-dealer-account-sharing: all assertions passed');