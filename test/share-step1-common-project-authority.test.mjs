import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';
import { authoriseSharedEngineeringRead } from '../base44/shared/sharedProjectAuthority.js';

// STEP-1: one stored, explicit grant is the authority for the originating dealer
// (owner) and the Artcoustic collaborator. No hard-coded list is needed once a
// dealer has explicitly granted, and nothing becomes access without that stamp.

const CR = '6afeca03dd5d3a51b1bf7d1b';
const CR_DEALER = '0e99c41e-713d-4497-af9c-14fb1fd9f719';
const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const D2 = 'dealer-two';
const D3 = 'dealer-three';
const D4 = 'dealer-four';

const table = (rows) => ({
  rows,
  filter: async (q = {}) => rows.filter((r) => Object.entries(q).every(([k, v]) => r[k] === v)).map((r) => ({ ...r })),
  create: async (d) => { const r = { id: `new${rows.length + 1}`, created_date: `2026-12-08T10:00:0${rows.length}`, ...d }; rows.push(r); return { ...r }; },
  delete: async (id) => { rows.splice(rows.findIndex((r) => r.id === id), 1); },
  updateMany: async (q, u) => {
    const hit = rows.filter((r) => Object.entries(q).every(([k, v]) => (v && typeof v === 'object' && '$ne' in v) ? r[k] !== v.$ne : r[k] === v));
    hit.forEach((r) => Object.assign(r, u.$set));
    return { updated: hit.length };
  },
});

const user = (id, account) => ({ id, role: 'user', account_id: account, is_verified: true, soundproof_access_enabled: true });
const seat = (id, userId, account) => ({ id, user_id: userId, account_id: account, status: 'active', access_level: 'FULL_ACCESS' });
const stamp = { authorised_by_user_id: 'u-d2', authorised_at: '2026-12-08T09:00:00.000Z' };
const grantRow = (id, project, owner, ownerUser, extra = {}) => ({
  id, created_date: '2026-12-01T10:00:00', project_id: project, version_id: `v-${project}`,
  owner_account_id: owner, owner_user_id: ownerUser, recipient_account_id: PAUL_ACC, recipient_user_id: PAUL,
  active: true, generation: 0, revision: 0, fence: 0, holder: null, pending: null, ...extra,
});

const grants = [
  grantRow('g-d2', 'pD2', D2, 'u-d2', stamp),                          // explicit, active
  grantRow('g-legacy', 'pLegacy', D3, 'u-d3'),                          // legacy: active but never explicitly authorised
  grantRow('g-nodealer', 'pNoDealer', D2, 'u-d2', stamp),               // explicit but project has no originating dealer
  grantRow('g-two-a', 'pTwo', D4, 'u-d4', { authorised_by_user_id: 'u-d4', authorised_at: 'x' }),
  grantRow('g-two-b', 'pTwo', D4, 'u-d4', { authorised_by_user_id: 'u-d4', authorised_at: 'x', recipient_user_id: 'u-d4b', recipient_account_id: D2 }),
  grantRow('g-revoked', 'pRevoked', D2, 'u-d2', { ...stamp, active: false, generation: 1 }),
];
const db = {
  User: table([user('u-d2', D2), user('u-d2b', D2), user('u-d3', D3), user('u-d4', D4), user('u-cr', CR), user(PAUL, PAUL_ACC)]),
  AccountMembership: table([
    seat('s-d2', 'u-d2', D2), seat('s-d2b', 'u-d2b', D2), seat('s-d3', 'u-d3', D3), seat('s-d4', 'u-d4', D4),
    seat('s-cr', 'u-cr', CR), seat('6a830ea1be5e4f5cc807b130', PAUL, PAUL_ACC),
  ]),
  Account: table([D2, D3, D4, CR, PAUL_ACC].map((id) => ({ id, name: id, status: 'active', soundproof_eligible: true }))),
  Project: table([
    { id: 'pD2', account_id: D2, dealer_account_id: 'd2-dealer', active_version_id: 'vD2', name: 'D2 room' },
    { id: 'pNoDealer', account_id: D2, active_version_id: 'vND', name: 'No dealer' },
    { id: 'pRevoked', account_id: D2, dealer_account_id: 'd2-dealer', active_version_id: 'vRV', name: 'Revoked' },
    { id: 'pFresh', account_id: D2, dealer_account_id: 'd2-dealer', active_version_id: 'vFR', name: 'Never shared' },
    { id: 'pLegacy', account_id: D3, dealer_account_id: 'd3-dealer', active_version_id: 'vLG', name: 'Legacy' },
    { id: 'pTwo', account_id: D4, dealer_account_id: 'd4-dealer', active_version_id: 'vTW', name: 'Two' },
    { id: 'pCR', account_id: CR, dealer_account_id: CR_DEALER, active_version_id: 'vCR', name: 'Cinema Rooms' },
  ]),
  ProjectVersion: table([
    { id: 'vD2', project_id: 'pD2', account_id: D2, design_state: { a: 1 } },
    { id: 'vND', project_id: 'pNoDealer', account_id: D2, design_state: {} },
    { id: 'vLG', project_id: 'pLegacy', account_id: D3, design_state: {} },
    { id: 'vTW', project_id: 'pTwo', account_id: D4, design_state: {} },
    { id: 'vCR', project_id: 'pCR', account_id: CR, design_state: {} },
  ]),
  ProjectStatus: table([]),
  ProjectSharePilotGrant: table(grants),
};
const service = () => db;
const call = async (session, body, extra = {}) => {
  const res = await handlePilot(
    new Request('https://x/', { method: 'POST', body: JSON.stringify(body) }),
    { enabled: true, authenticate: async () => session, service, ...extra },
  );
  return { status: res.status, data: await res.json() };
};
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const D2_S = { id: 'u-d2', role: 'user', account_id: D2 };
const projectsBefore = JSON.stringify(db.Project.rows);
const grantsBefore = JSON.stringify(grants);

// Collaborator: only the explicitly authorised, complete, single-collaborator share is listed.
let r = await call(PAUL_S, { action: 'list' });
assert.equal(r.status, 200);
assert.deepEqual(r.data.projects.map((p) => p.id), ['pD2'], 'only the explicit grant is listed; legacy, no-dealer and ambiguous shares are not');
assert.equal(r.data.projects[0].read_only, true);

// Collaborator reads the one authoritative project and version.
r = await call(PAUL_S, { action: 'read_shared', project_id: 'pD2' });
assert.equal(r.status, 200);
assert.equal(r.data.version.id, 'vD2');
assert.equal((await call(PAUL_S, { action: 'open', project_id: 'pD2' })).status, 200);

// A legacy active grant that was never explicitly authorised is NOT access.
assert.equal((await call(PAUL_S, { action: 'read_shared', project_id: 'pLegacy' })).status, 403, 'unstamped legacy grant');
assert.equal((await call(PAUL_S, { action: 'read_shared', project_id: 'pNoDealer' })).status, 403, 'no originating dealer');
assert.equal((await call(PAUL_S, { action: 'read_shared', project_id: 'pTwo' })).status, 403, 'ambiguous collaborators fail closed');
assert.equal((await call(PAUL_S, { action: 'read_shared', project_id: 'pRevoked' })).status, 403, 'revoked grant');
assert.equal((await call(PAUL_S, { action: 'read_shared', project_id: 'pFresh' })).status, 403, 'never shared');

// Owner: any seat of the originating dealer account decides from the same grant.
assert.deepEqual((await call(D2_S, { action: 'status', project_id: 'pD2' })).data, { active: true });
assert.deepEqual((await call({ id: 'u-d2b', role: 'user', account_id: D2 }, { action: 'status', project_id: 'pD2' })).data, { active: true });
// Another dealer, the recipient and signed-out roles cannot act as owner.
assert.equal((await call({ id: 'u-d3', role: 'user', account_id: D3 }, { action: 'status', project_id: 'pD2' })).status, 403, 'other dealer isolated');
assert.equal((await call(PAUL_S, { action: 'grant', project_id: 'pD2' })).status, 403, 'collaborator cannot grant');
assert.equal((await call(PAUL_S, { action: 'revoke', project_id: 'pD2' })).status, 403, 'collaborator cannot revoke');

// No additional sharing is activated: a non-allowlisted dealer cannot start a share.
r = await call(D2_S, { action: 'grant', project_id: 'pFresh' });
assert.equal(r.status, 403, 'dealer without a stored explicit grant cannot start sharing');
assert.equal(grants.length, 6, 'no grant was created');
assert.equal((await call({ id: 'u-d3', role: 'user', account_id: D3 }, { action: 'grant', project_id: 'pLegacy' })).status, 403, 'legacy dealer cannot re-grant');

// Editing stays off while the separate editing switch is off (Step 2 covers editing with it on).
r = await call(D2_S, { action: 'acquire', project_id: 'pD2', session: 's1' }, { sharedEditingEnabled: false });
assert.equal(r.status, 403); assert.equal(r.data.error, 'EDITING_DISABLED');

// Engineering read authority resolves identically for owner and collaborator.
const ctxRead = (session) => authoriseSharedEngineeringRead(db, session, 'pD2', 'vD2');
assert.ok(await ctxRead(PAUL_S), 'collaborator authorised');
assert.ok(await ctxRead(D2_S), 'owner authorised');
assert.equal(await ctxRead({ id: 'u-d3', role: 'user', account_id: D3 }), null);
assert.equal(await authoriseSharedEngineeringRead(db, PAUL_S, 'pD2', 'vOTHER'), null, 'version must belong to the project');
assert.equal(await authoriseSharedEngineeringRead(db, PAUL_S, 'pLegacy', 'vLG'), null);

// Revocation takes effect for both sides immediately, and a re-share restamps.
r = await call(D2_S, { action: 'revoke', project_id: 'pD2' });
assert.deepEqual(r.data, { active: false });
assert.equal((await call(PAUL_S, { action: 'read_shared', project_id: 'pD2' })).status, 403);
assert.equal(await ctxRead(PAUL_S), null);
assert.deepEqual((await call(PAUL_S, { action: 'list' })).data.projects, []);
r = await call(D2_S, { action: 'grant', project_id: 'pD2' });
assert.deepEqual(r.data, { active: true });
assert.equal(grants.find((g) => g.id === 'g-d2').authorised_by_user_id, 'u-d2');
assert.equal((await call(PAUL_S, { action: 'read_shared', project_id: 'pD2' })).status, 200);

// Allowlisted dealer: unchanged first share, now explicitly stamped.
const CR_S = { id: 'u-cr', role: 'user', account_id: CR };
r = await call(CR_S, { action: 'grant', project_id: 'pCR' });
assert.deepEqual(r.data, { active: true });
const created = grants.find((g) => g.project_id === 'pCR');
assert.equal(created.authorised_by_user_id, 'u-cr');
assert.ok(created.authorised_at);
assert.ok((await call(PAUL_S, { action: 'list' })).data.projects.some((p) => p.id === 'pCR'));

// Existing dealer projects and every other grant were not touched.
assert.equal(JSON.stringify(db.Project.rows), projectsBefore, 'projects unchanged');
for (const id of ['g-legacy', 'g-nodealer', 'g-two-a', 'g-two-b', 'g-revoked']) {
  assert.equal(JSON.stringify(grants.find((g) => g.id === id)), JSON.stringify(JSON.parse(grantsBefore).find((g) => g.id === id)), `${id} unchanged`);
}
// Unauthorised and unknown callers
assert.equal((await call({ id: 'nobody', role: 'user', account_id: 'x' }, { action: 'list' })).status, 403);
assert.equal((await call(PAUL_S, { action: 'read_shared', project_id: 'unknown' })).status, 403);

console.log('share-step1-common-project-authority: all assertions passed');