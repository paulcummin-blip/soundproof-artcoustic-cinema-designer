import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';

// STEP-2: the explicitly authorised collaborator edits the originating dealer's own
// project through the one project-level editing lease. The dealer owns the project,
// both sides see the same saved design, saves stay conditional, one editor at a
// time, and revocation ends the collaborator's authority and lifts the boundary.

const CR = '6afeca03dd5d3a51b1bf7d1b';
const CR_DEALER = '0e99c41e-713d-4497-af9c-14fb1fd9f719';
const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const D2 = 'dealer-two';
const D3 = 'dealer-three';

let tick = 0;
const clock = () => new Date(Date.UTC(2026, 11, 8, 10, 0, 0) + (++tick) * 1000).toISOString();
const matches = (r, q) => Object.entries(q).every(([k, v]) => (v && typeof v === 'object' && '$ne' in v) ? r[k] !== v.$ne : r[k] === v);
const table = (rows) => ({
  rows,
  filter: async (q = {}) => rows.filter((r) => matches(r, q)).map((r) => ({ ...r })),
  create: async (d) => { const r = { id: `new${rows.length + 1}`, created_date: clock(), updated_date: clock(), ...d }; rows.push(r); return { ...r }; },
  updateMany: async (q, u) => {
    const hit = rows.filter((r) => matches(r, q));
    hit.forEach((r) => Object.assign(r, u.$set, { updated_date: clock() }));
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
const project = (id, account, dealer, version, name) => ({ id, account_id: account, dealer_account_id: dealer, active_version_id: version, name, updated_date: '2026-12-08T09:00:00.000Z', dealer_name: 'Dealer' });
const version = (id, projectId, account) => ({ id, project_id: projectId, account_id: account, design_state: { dolby_config: '5.1.4', screen_size: 120 }, updated_date: '2026-12-08T09:00:00.000Z' });

const grants = [
  grantRow('g-d2', 'pD2', D2, 'u-d2', stamp),
  grantRow('g-legacy', 'pLegacy', D3, 'u-d3'),
  grantRow('g-cr', 'pCR', CR, 'u-cr', { authorised_by_user_id: 'u-cr', authorised_at: '2026-12-08T09:00:00.000Z' }),
  grantRow('g-cr-old', 'pCRold', CR, 'u-cr'),
];
const db = {
  User: table([user('u-d2', D2), user('u-d2b', D2), user('u-d3', D3), user('u-cr', CR), user(PAUL, PAUL_ACC)]),
  AccountMembership: table([
    seat('s-d2', 'u-d2', D2), seat('s-d2b', 'u-d2b', D2), seat('s-d3', 'u-d3', D3), seat('s-cr', 'u-cr', CR),
    seat('6a830ea1be5e4f5cc807b130', PAUL, PAUL_ACC),
  ]),
  Account: table([D2, D3, CR, PAUL_ACC].map((id) => ({ id, name: id, status: 'active', soundproof_eligible: true }))),
  Project: table([
    project('pD2', D2, 'd2-dealer', 'vD2', 'D2 room'),
    project('pLegacy', D3, 'd3-dealer', 'vLG', 'Legacy'),
    project('pFresh', D2, 'd2-dealer', 'vFR', 'Never shared'),
    project('pCR', CR, CR_DEALER, 'vCR', 'Cinema Rooms stored'),
    project('pCRold', CR, CR_DEALER, 'vCRo', 'Cinema Rooms legacy'),
  ]),
  ProjectVersion: table([
    version('vD2', 'pD2', D2), version('vLG', 'pLegacy', D3), version('vFR', 'pFresh', D2),
    version('vCR', 'pCR', CR), version('vCRo', 'pCRold', CR),
  ]),
  ProjectStatus: table([]),
  ProjectSharePilotGrant: table(grants),
};
const call = async (session, body, extra = {}) => {
  const res = await handlePilot(
    new Request('https://x/', { method: 'POST', body: JSON.stringify(body) }),
    { enabled: true, authenticate: async () => session, service: () => db, sharedEditingEnabled: true, ...extra },
  );
  return { status: res.status, data: await res.json() };
};
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const D2_S = { id: 'u-d2', role: 'user', account_id: D2 };
const D2B_S = { id: 'u-d2b', role: 'user', account_id: D2 };
const D3_S = { id: 'u-d3', role: 'user', account_id: D3 };
const CR_S = { id: 'u-cr', role: 'user', account_id: CR };
const row = (name, id) => db[name].rows.find((r) => r.id === id);
const grant = () => row('ProjectSharePilotGrant', 'g-d2');
const P = { project_id: 'pD2' };

// ── Switch off: nothing can be acquired or created, exactly as before. ──
let r = await call(D2_S, { action: 'acquire', ...P, session: 's0' }, { sharedEditingEnabled: false });
assert.equal(r.status, 403); assert.equal(r.data.error, 'EDITING_DISABLED');
assert.equal(row('Project', 'pD2').controlled_save, undefined, 'no boundary without the switch');

// ── Probe is read-only and reports that editing is available for the stored share. ──
r = await call(D2_S, { action: 'holder', ...P });
assert.equal(r.status, 200); assert.equal(r.data.editing_enabled, true);
r = await call(PAUL_S, { action: 'holder', ...P });
assert.equal(r.data.editing_enabled, true, 'collaborator sees the same availability');
assert.equal(row('Project', 'pD2').controlled_save, undefined, 'probing never changes the project');
assert.equal(grant().holder, null);

// ── Acquisition: the owner's first acquire sets the existing controlled-save boundary. ──
r = await call(D2_S, { action: 'acquire', ...P, session: 'owner-1' });
assert.equal(r.status, 200); assert.equal(r.data.acquired, true); assert.equal(r.data.fence, 1);
assert.equal(row('Project', 'pD2').controlled_save, true);
assert.equal(row('ProjectVersion', 'vD2').controlled_save, true);
assert.equal(row('Project', 'pD2').account_id, D2, 'originating dealer still owns the project');

// Exclusive editing: the collaborator and another dealer seat cannot take over a live lease.
r = await call(PAUL_S, { action: 'acquire', ...P, session: 'collab-1' });
assert.equal(r.status, 409); assert.equal(r.data.error, 'IN_USE');
r = await call(D2B_S, { action: 'acquire', ...P, session: 'seat-b' });
assert.equal(r.status, 409); assert.equal(r.data.error, 'IN_USE');
r = await call(PAUL_S, { action: 'holder', ...P });
assert.equal(r.data.holder_role, 'owner');

// ── Ordinary design editing and conditional save by the owner. ──
let rev = row('ProjectVersion', 'vD2').updated_date;
const ownerDesign = { dolby_config: '7.1.4', screen_size: 130, seating_positions: [{ id: 'seat-1' }] };
r = await call(D2_S, { action: 'save', ...P, session: 'owner-1', fence: 1, save_id: 'save-1', changes: { design_state: ownerDesign }, revision: rev });
assert.equal(r.status, 200); assert.equal(r.data.saved, true);
assert.equal(row('ProjectVersion', 'vD2').design_state.screen_size, 130);
assert.equal(row('ProjectVersion', 'vD2').design_state._sharedEditBy, 'u-d2');
assert.equal(grant().pending, null, 'save settled');
// A stale baseline is refused and writes nothing.
r = await call(D2_S, { action: 'save', ...P, session: 'owner-1', fence: 1, save_id: 'save-stale', changes: { design_state: { screen_size: 1 } }, revision: rev });
assert.equal(r.status, 409); assert.equal(r.data.error, 'STALE_REVISION');
assert.equal(row('ProjectVersion', 'vD2').design_state.screen_size, 130);
// The collaborator cannot write while the owner holds the lease.
r = await call(PAUL_S, { action: 'save', ...P, session: 'collab-1', fence: 1, save_id: 'x', changes: { design_state: { screen_size: 2 } }, revision: row('ProjectVersion', 'vD2').updated_date });
assert.equal(r.status, 403);
assert.equal(row('ProjectVersion', 'vD2').design_state.screen_size, 130);

// Shared room fields go to the same project record, still fenced.
rev = row('ProjectVersion', 'vD2').updated_date;
r = await call(D2_S, { action: 'save', ...P, session: 'owner-1', fence: 1, save_id: 'save-2', changes: { design_state: ownerDesign, shared_fields: { room_width: 5.2 } }, revision: rev });
assert.equal(r.data.saved, true); assert.equal(row('Project', 'pD2').room_width, 5.2);
assert.equal((await call(D2_S, { action: 'save', ...P, session: 'owner-1', fence: 1, changes: { shared_fields: { name: 'x' } }, revision: rev })).status, 400, 'only room fields are shared');

// ── Release, then the collaborator reopens the same saved design. ──
r = await call(D2_S, { action: 'renew', ...P, session: 'owner-1', fence: 1 });
assert.equal(r.data.renewed, true);
r = await call(D2_S, { action: 'release', ...P, session: 'owner-1', fence: 1 });
assert.equal(r.data.released, true); assert.equal(grant().holder, null);

r = await call(PAUL_S, { action: 'read_shared', ...P });
assert.equal(r.status, 200);
assert.deepEqual({ ...r.data.version.design_state, _sharedEditAt: 0 }, { ...row('ProjectVersion', 'vD2').design_state, _sharedEditAt: 0 }, 'collaborator sees the saved design');
assert.equal(r.data.project.account_id, D2);

r = await call(PAUL_S, { action: 'acquire', ...P, session: 'collab-1' });
assert.equal(r.data.acquired, true); assert.equal(r.data.fence, 2, 'a new fence each acquisition');
r = await call(D2_S, { action: 'acquire', ...P, session: 'owner-2' });
assert.equal(r.status, 409); assert.equal(r.data.error, 'IN_USE');
r = await call(D2_S, { action: 'holder', ...P });
assert.equal(r.data.holder_role, 'recipient'); assert.equal(r.data.holder.label, 'Artcoustic');

const collabDesign = { ...ownerDesign, screen_size: 142, subwooferInstances: [{ id: 'sub-1' }] };
r = await call(PAUL_S, { action: 'save', ...P, session: 'collab-1', fence: 2, save_id: 'save-3', changes: { design_state: collabDesign }, revision: row('ProjectVersion', 'vD2').updated_date });
assert.equal(r.status, 200); assert.equal(r.data.saved, true);
assert.equal(row('ProjectVersion', 'vD2').design_state._sharedEditBy, PAUL);
// The old owner session and fence are no longer authority.
r = await call(D2_S, { action: 'save', ...P, session: 'owner-1', fence: 1, save_id: 'old', changes: { design_state: { screen_size: 3 } }, revision: row('ProjectVersion', 'vD2').updated_date });
assert.equal(r.status, 403);
assert.equal(row('ProjectVersion', 'vD2').design_state.screen_size, 142);

// ── Reopen and release: the owner sees exactly what the collaborator saved. ──
assert.equal((await call(PAUL_S, { action: 'release', ...P, session: 'collab-1', fence: 2 })).data.released, true);
assert.equal(row('ProjectVersion', 'vD2').design_state.subwooferInstances[0].id, 'sub-1');
assert.equal(row('Project', 'pD2').account_id, D2);

// Any seat of the originating dealer account is the owner side of the same lease.
r = await call(D2B_S, { action: 'acquire', ...P, session: 'seat-b' });
assert.equal(r.data.acquired, true); assert.equal(r.data.fence, 3);
r = await call(D2B_S, { action: 'save', ...P, session: 'seat-b', fence: 3, save_id: 'save-4', changes: { design_state: { ...collabDesign, screen_size: 150 } }, revision: row('ProjectVersion', 'vD2').updated_date });
assert.equal(r.data.saved, true);
assert.equal((await call(D2B_S, { action: 'release', ...P, session: 'seat-b', fence: 3 })).data.released, true);

// ── Nobody else can act. ──
assert.equal((await call(D3_S, { action: 'acquire', ...P, session: 'x' })).status, 403, 'another dealer');
assert.equal((await call(D3_S, { action: 'holder', ...P })).status, 403);
assert.equal((await call(D2_S, { action: 'acquire', project_id: 'pFresh', session: 'x' })).status, 403, 'unshared project');
assert.equal(row('Project', 'pFresh').controlled_save, undefined);
assert.equal((await call(D3_S, { action: 'acquire', project_id: 'pLegacy', session: 'x' })).status, 403, 'unstamped legacy grant is not stored authority');
assert.equal((await call(PAUL_S, { action: 'acquire', project_id: 'pLegacy', session: 'x' })).status, 403);
assert.equal((await call(PAUL_S, { action: 'grant', ...P })).status, 403, 'collaborator cannot grant');
assert.equal((await call(PAUL_S, { action: 'revoke', ...P })).status, 403, 'collaborator cannot revoke');

// ── Cinema Rooms: an explicit stored grant edits; an unstamped legacy grant stays read-only. ──
r = await call(CR_S, { action: 'acquire', project_id: 'pCR', session: 'cr-1' });
assert.equal(r.data.acquired, true, 'stored grant edits');
assert.equal((await call(CR_S, { action: 'release', project_id: 'pCR', session: 'cr-1', fence: 1 })).data.released, true);
r = await call(CR_S, { action: 'acquire', project_id: 'pCRold', session: 'cr-2' });
assert.equal(r.status, 403); assert.equal(r.data.error, 'EDITING_DISABLED', 'unstamped grant stays read-only');
assert.equal(row('Project', 'pCRold').controlled_save, undefined);

// ── Revocation: authority ends and the dealer's ordinary saving resumes. ──
r = await call(PAUL_S, { action: 'acquire', ...P, session: 'collab-2' });
assert.equal(r.data.acquired, true);
const live = r.data.fence;
r = await call(D2_S, { action: 'revoke', ...P });
assert.deepEqual(r.data, { active: false });
assert.equal(grant().holder, null, 'live holder cleared');
assert.equal(row('Project', 'pD2').controlled_save, false, 'boundary lifted for the originating dealer');
assert.equal(row('ProjectVersion', 'vD2').controlled_save, false);
r = await call(PAUL_S, { action: 'save', ...P, session: 'collab-2', fence: live, save_id: 'late', changes: { design_state: { screen_size: 9 } }, revision: row('ProjectVersion', 'vD2').updated_date });
assert.equal(r.status, 403);
assert.equal(row('ProjectVersion', 'vD2').design_state.screen_size, 150);
assert.equal((await call(PAUL_S, { action: 'acquire', ...P, session: 'collab-3' })).status, 403);
assert.equal((await call(PAUL_S, { action: 'read_shared', ...P })).status, 403);
assert.equal((await call(D2_S, { action: 'acquire', ...P, session: 'owner-3' })).status, 403, 'no lease without a grant');

// Re-share: a fresh lease and a fresh boundary, never the old authority.
assert.deepEqual((await call(D2_S, { action: 'grant', ...P })).data, { active: true });
r = await call(PAUL_S, { action: 'acquire', ...P, session: 'collab-4' });
assert.equal(r.data.error, 'IN_USE', 're-sharing cannot overlap a still-displayed, revoked session');
assert.equal((await call(PAUL_S, { action: 'release', ...P, session: 'collab-2', fence: live })).data.released, true);
r = await call(PAUL_S, { action: 'acquire', ...P, session: 'collab-4' });
assert.equal(r.data.acquired, true); assert.ok(r.data.fence > live);
assert.equal(row('Project', 'pD2').controlled_save, true);
assert.equal((await call(PAUL_S, { action: 'release', ...P, session: 'collab-4', fence: r.data.fence })).data.released, true);

// An unresolved admitted save keeps the boundary through revocation.
r = await call(D2_S, { action: 'acquire', ...P, session: 'owner-5' });
Object.assign(grant(), { pending: { id: 'unsettled', actor: 'u-d2', fence: r.data.fence, admittedAt: Date.now(), plan: null } });
assert.deepEqual((await call(D2_S, { action: 'revoke', ...P })).data, { active: false });
assert.equal(row('Project', 'pD2').controlled_save, true, 'protected while a save is unresolved');
assert.equal(grant().pending.id, 'unsettled');

// Nothing outside the test projects was touched.
assert.equal(grants.length, 4, 'no grant was created');
assert.equal(row('Project', 'pLegacy').controlled_save, undefined);
console.log('step 2 stored editing: all assertions passed');