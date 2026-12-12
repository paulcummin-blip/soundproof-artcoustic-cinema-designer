import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';
import { authoriseSharedEngineeringRead } from '../base44/shared/sharedProjectAuthority.js';

// General dealer sharing: sharing with Artcoustic is a standard feature. Any dealer seat
// with Full Access on an active, eligible account may share its OWN project. There is no
// per-dealer or per-project activation. Every fixture here is internal; no live data.

const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const AVEN = 'acct-avensys';
const CR = '6afeca03dd5d3a51b1bf7d1b';
const RIBBLE = 'acct-ribble';
const SUSPENDED = 'acct-suspended';
const EXPIRED = 'acct-expired';

let tick = 0;
const clock = () => new Date(Date.UTC(2026, 11, 10, 10, 0, 0) + (++tick) * 1000).toISOString();
const matches = (row, query) => Object.entries(query).every(([key, value]) => {
  if (value && typeof value === 'object') {
    if ('$exists' in value) return Object.hasOwn(row, key) === value.$exists;
    if ('$eq' in value) return row[key] === value.$eq;
    if ('$ne' in value) return row[key] !== value.$ne;
  }
  return row[key] === value;
});
const table = (rows) => ({
  rows,
  filter: async (q = {}) => rows.filter((r) => matches(r, q)).map((r) => ({ ...r })),
  create: async (d) => { const r = { id: `new${rows.length + 1}`, created_date: clock(), updated_date: clock(), ...d }; rows.push(r); return { ...r }; },
  delete: async (id) => { rows.splice(rows.findIndex((r) => r.id === id), 1); },
  updateMany: async (q, u) => {
    const hit = rows.filter((r) => matches(r, q));
    hit.forEach((r) => Object.assign(r, u.$set, { updated_date: clock() }));
    return { updated: hit.length };
  },
});

const user = (id, account, extra = {}) => ({ id, role: 'user', account_id: account, is_verified: true, soundproof_access_enabled: true, ...extra });
const seat = (id, userId, account, level = 'FULL_ACCESS', extra = {}) => ({ id, user_id: userId, account_id: account, status: 'active', access_level: level, ...extra });
const project = (id, account, dealer, version, name) => ({ id, account_id: account, dealer_account_id: dealer, active_version_id: version, name, updated_date: '2026-12-10T09:00:00.000Z', dealer_name: name });
const version = (id, projectId, account) => ({ id, project_id: projectId, account_id: account, design_state: { dolby_config: '5.1.4' }, updated_date: '2026-12-10T09:00:00.000Z' });

const grants = [];
const db = {
  User: table([
    user('u-ross', AVEN), user('u-ross-pl', AVEN, { soundproof_access_enabled: false }), user('u-ross-spo', AVEN),
    user('u-ross-unverified', AVEN, { is_verified: false }), user('u-ross-disabled', AVEN, { disabled: true }),
    user('u-cr', CR), user('u-ribble', RIBBLE), user('u-susp', SUSPENDED), user('u-exp', EXPIRED),
    user('u-admin-role', AVEN, { role: 'admin' }), user(PAUL, PAUL_ACC),
  ]),
  AccountMembership: table([
    seat('s-ross', 'u-ross', AVEN, 'FULL_ACCESS', { is_account_admin: true }),
    seat('s-ross-pl', 'u-ross-pl', AVEN, 'PRICE_LIST_ONLY'), seat('s-ross-spo', 'u-ross-spo', AVEN, 'SOUND_PROOF_ONLY'),
    seat('s-ross-unverified', 'u-ross-unverified', AVEN), seat('s-ross-disabled', 'u-ross-disabled', AVEN),
    seat('s-cr', 'u-cr', CR), seat('s-ribble', 'u-ribble', RIBBLE), seat('s-susp', 'u-susp', SUSPENDED), seat('s-exp', 'u-exp', EXPIRED),
    seat('s-admin', 'u-admin-role', AVEN),
    seat('6a830ea1be5e4f5cc807b130', PAUL, PAUL_ACC),
  ]),
  Account: table([
    ...[AVEN, CR, RIBBLE, PAUL_ACC].map((id) => ({ id, name: `Name ${id}`, status: 'active', soundproof_eligible: true })),
    { id: SUSPENDED, name: 'Suspended', status: 'suspended', soundproof_eligible: true },
    { id: EXPIRED, name: 'Expired', status: 'active', soundproof_eligible: true, soundproof_access_expires_at: '2026-01-01T00:00:00.000Z' },
  ]),
  Project: table([
    project('pDixon', AVEN, 'aven-dealer', 'vDixon', 'Dixon Cinema Room'),
    project('pRibble', RIBBLE, 'ribble-dealer', 'vRibble', 'Ribble room'),
    project('pCR', CR, 'cr-dealer', 'vCR', 'Cinema Rooms room'),
    project('pSusp', SUSPENDED, 'susp-dealer', 'vSusp', 'Suspended room'),
    project('pExp', EXPIRED, 'exp-dealer', 'vExp', 'Expired room'),
    { id: 'pInternal', account_id: AVEN, active_version_id: 'vInternal', name: 'No dealer identity' },
    { id: 'pNoVersion', account_id: AVEN, dealer_account_id: 'aven-dealer', name: 'No version' },
  ]),
  ProjectVersion: table([
    version('vDixon', 'pDixon', AVEN), version('vRibble', 'pRibble', RIBBLE), version('vCR', 'pCR', CR),
    version('vSusp', 'pSusp', SUSPENDED), version('vExp', 'pExp', EXPIRED), version('vInternal', 'pInternal', AVEN),
  ]),
  ProjectStatus: table([]),
  ProjectSharePilotGrant: table(grants),
};
const notified = [];
const call = async (session, body, extra = {}) => {
  const res = await handlePilot(
    new Request('https://x/', { method: 'POST', body: JSON.stringify(body) }),
    { enabled: true, authenticate: async () => session, service: () => db, sharedEditingEnabled: true, notify: (a) => notified.push(a), ...extra },
  );
  return { status: res.status, data: await res.json() };
};
const S = (id, account, role = 'user') => ({ id, role, account_id: account });
const ROSS = S('u-ross', AVEN);
const PAUL_S = S(PAUL, PAUL_ACC);
const row = (name, id) => db[name].rows.find((r) => r.id === id);

// 1. Avensys (an account never named in code) can start a share of its own project.
let r = await call(ROSS, { action: 'status', project_id: 'pDixon' });
assert.deepEqual(r.data, { active: false }, 'status never creates a grant');
assert.equal(grants.length, 0);
assert.deepEqual((await call(PAUL_S, { action: 'list' })).data.projects, [], 'nothing is listed before the dealer shares');
r = await call(ROSS, { action: 'grant', project_id: 'pDixon' });
assert.deepEqual(r.data, { active: true });
assert.equal(grants.length, 1);
assert.equal(grants[0].authorised_by_user_id, 'u-ross', 'the dealer\'s own explicit grant is stamped');
assert.equal(grants[0].recipient_user_id, PAUL, 'the recipient is resolved by the server, never supplied by the dealer');
assert.equal(notified.length, 1);
assert.deepEqual((await call(ROSS, { action: 'grant', project_id: 'pDixon' })).data, { active: true });
assert.equal(grants.length, 1, 'no duplicate grant'); assert.equal(notified.length, 1, 'no duplicate notification');

// 2. The shared project appears automatically for Artcoustic, with the originating dealer, and is not duplicated.
r = await call(PAUL_S, { action: 'list' });
assert.deepEqual(r.data.projects.map((p) => p.id), ['pDixon']);
assert.equal(r.data.projects[0].originating_account, `Name ${AVEN}`);
assert.equal(r.data.projects[0].read_only, true);
assert.equal((await call(PAUL_S, { action: 'read_shared', project_id: 'pDixon' })).status, 200);
assert.equal(db.Project.rows.filter((p) => p.name === 'Dixon Cinema Room').length, 1, 'no duplicate project');
assert.equal(row('Project', 'pDixon').account_id, AVEN, 'the dealer keeps ownership');
assert.ok(await authoriseSharedEngineeringRead(db, PAUL_S, 'pDixon', 'vDixon'), 'engineering read authority resolves for Artcoustic');
assert.ok(await authoriseSharedEngineeringRead(db, ROSS, 'pDixon', 'vDixon'), 'and for the owner');

// 3. Cinema Rooms and another dealer share their own projects through the same path.
assert.deepEqual((await call(S('u-cr', CR), { action: 'grant', project_id: 'pCR' })).data, { active: true });
assert.deepEqual((await call(S('u-ribble', RIBBLE), { action: 'grant', project_id: 'pRibble' })).data, { active: true });
assert.deepEqual((await call(PAUL_S, { action: 'list' })).data.projects.map((p) => p.id).sort(), ['pCR', 'pDixon', 'pRibble']);

// 4. Ownership and account isolation.
const RIBBLE_S = S('u-ribble', RIBBLE);
for (const action of ['status', 'grant', 'revoke', 'holder']) {
  assert.equal((await call(RIBBLE_S, { action, project_id: 'pDixon', ...(action === 'holder' ? {} : {}) })).status, 403, `another dealer cannot ${action} Avensys' project`);
}
assert.equal((await call(RIBBLE_S, { action: 'acquire', project_id: 'pDixon', session: 'x' })).status, 403);
assert.equal((await call(PAUL_S, { action: 'grant', project_id: 'pDixon' })).status, 403, 'Artcoustic cannot grant');
assert.equal((await call(PAUL_S, { action: 'revoke', project_id: 'pDixon' })).status, 403, 'Artcoustic cannot revoke');
assert.equal((await call(PAUL_S, { action: 'grant', project_id: 'pRibble' })).status, 403);

// 5. Seat level, account eligibility and project completeness are enforced; no grant is created.
const before = grants.length;
const refused = [
  [S('u-ross-pl', AVEN), 'pDixon', 'Price List Only seat'],
  [S('u-ross-spo', AVEN), 'pDixon', 'Sound Proof Only seat'],
  [S('u-ross-unverified', AVEN), 'pDixon', 'unverified login'],
  [S('u-ross-disabled', AVEN), 'pDixon', 'disabled login'],
  [S('u-admin-role', AVEN, 'admin'), 'pDixon', 'platform admin role is not a dealer seat'],
  [S('u-susp', SUSPENDED), 'pSusp', 'suspended account'],
  [S('u-exp', EXPIRED), 'pExp', 'expired account'],
  [ROSS, 'pInternal', 'project without originating dealer identity'],
  [ROSS, 'pNoVersion', 'project without a current version'],
  [ROSS, 'unknown', 'unknown project'],
  [S('u-ross', 'acct-forged'), 'pDixon', 'session naming a different account'],
];
for (const [session, projectId, why] of refused) {
  assert.equal((await call(session, { action: 'grant', project_id: projectId })).status, 403, `refused: ${why}`);
}
assert.equal(grants.length, before, 'no grant was created by a refused request');
assert.equal((await call(null, { action: 'grant', project_id: 'pDixon' })).status, 401, 'signed-out');

// 6. The master switch still governs every request.
r = await handlePilot(new Request('https://x/', { method: 'POST', body: JSON.stringify({ action: 'grant', project_id: 'pRibble' }) }),
  { enabled: false, authenticate: async () => RIBBLE_S, service: () => db });
assert.equal(r.status, 404);

// 7. Exclusive editing and handover run through the same stored grant; revocation ends it.
r = await call(ROSS, { action: 'acquire', project_id: 'pDixon', session: 'ross-1' });
assert.equal(r.data.acquired, true, JSON.stringify(r.data));
assert.equal(row('Project', 'pDixon').controlled_save, true);
r = await call(PAUL_S, { action: 'acquire', project_id: 'pDixon', session: 'paul-1' });
assert.equal(r.status, 409); assert.equal(r.data.error, 'IN_USE');
let rev = row('ProjectVersion', 'vDixon').updated_date;
r = await call(ROSS, { action: 'save', project_id: 'pDixon', session: 'ross-1', fence: 1, save_id: 's1', changes: { design_state: { dolby_config: '7.1.4' } }, revision: rev });
assert.equal(r.data.saved, true);
assert.equal((await call(ROSS, { action: 'release', project_id: 'pDixon', session: 'ross-1', fence: 1 })).data.released, true);
r = await call(PAUL_S, { action: 'acquire', project_id: 'pDixon', session: 'paul-1' });
assert.equal(r.data.acquired, true);
assert.equal((await call(PAUL_S, { action: 'read_shared', project_id: 'pDixon' })).data.version.design_state.dolby_config, '7.1.4');
assert.equal((await call(PAUL_S, { action: 'release', project_id: 'pDixon', session: 'paul-1', fence: r.data.fence })).data.released, true);

// 8. Revocation by the dealer is immediate for every Artcoustic action and lifts the boundary.
assert.deepEqual((await call(ROSS, { action: 'revoke', project_id: 'pDixon' })).data, { active: false });
assert.equal((await call(PAUL_S, { action: 'read_shared', project_id: 'pDixon' })).status, 403);
assert.equal((await call(PAUL_S, { action: 'acquire', project_id: 'pDixon', session: 'paul-2' })).status, 403);
assert.equal(await authoriseSharedEngineeringRead(db, PAUL_S, 'pDixon', 'vDixon'), null);
assert.deepEqual((await call(PAUL_S, { action: 'list' })).data.projects.map((p) => p.id).sort(), ['pCR', 'pRibble']);
assert.equal(row('Project', 'pDixon').controlled_save, false, 'the dealer\'s ordinary saving resumes');
assert.deepEqual((await call(ROSS, { action: 'status', project_id: 'pDixon' })).data, { active: false });

// 9. A fresh explicit re-share after revocation works and is notified again.
const n = notified.length;
assert.deepEqual((await call(ROSS, { action: 'grant', project_id: 'pDixon' })).data, { active: true });
assert.equal(notified.length, n + 1);
assert.equal(grants.filter((g) => g.project_id === 'pDixon').length, 1, 're-share reuses the project record');
assert.equal((await call(PAUL_S, { action: 'read_shared', project_id: 'pDixon' })).status, 200);

// Older shares may predate the editing revision. Only the dealer's explicit
// re-share may initialise it. Existing fences and admitted saves carry forward.
const legacyProject = 'pLegacy';
const legacyVersion = 'vLegacy';
db.Project.rows.push(project(legacyProject, RIBBLE, 'ribble-dealer', legacyVersion, 'Legacy internal cinema'));
db.ProjectVersion.rows.push(version(legacyVersion, legacyProject, RIBBLE));
const legacyGrant = {
  id: 'older-share', project_id: legacyProject, version_id: legacyVersion,
  owner_user_id: RIBBLE_S.id, owner_account_id: RIBBLE,
  recipient_user_id: PAUL, recipient_account_id: PAUL_ACC, generation: 2, active: true,
};
grants.push(legacyGrant);
const legacyCall = (actor, action, fields = {}) => call(actor, { action, project_id: legacyProject, ...fields });

assert.equal((await legacyCall(PAUL_S, 'read_shared')).status, 403);
assert.equal((await legacyCall(RIBBLE_S, 'status')).data.active, true);
assert.equal((await legacyCall(RIBBLE_S, 'revoke')).data.active, false);
assert.equal(Object.hasOwn(legacyGrant, 'revision'), false);
assert.equal((await legacyCall(PAUL_S, 'grant')).status, 403);
assert.equal((await legacyCall(ROSS, 'grant')).status, 403);
assert.equal(Object.hasOwn(legacyGrant, 'revision'), false);
assert.equal((await legacyCall(RIBBLE_S, 'grant')).data.active, true);
assert.equal(legacyGrant.authorised_by_user_id, RIBBLE_S.id);
assert.equal(legacyGrant.revision, 0);
assert.equal(legacyGrant.generation, 4);
const legacyEdit = await legacyCall(PAUL_S, 'acquire', { session: 'legacy-edit' });
assert.equal(legacyEdit.data.acquired, true);
assert.equal(legacyEdit.data.fence, 1);
assert.equal((await legacyCall(RIBBLE_S, 'acquire', { session: 'second-editor' })).status, 409);
assert.equal((await legacyCall(PAUL_S, 'release', { session: 'legacy-edit', fence: 1 })).data.released, true);
const releasedRevision = legacyGrant.revision;
await legacyCall(RIBBLE_S, 'revoke');
await legacyCall(RIBBLE_S, 'grant');
assert.equal(legacyGrant.revision, releasedRevision);
assert.equal(legacyGrant.fence, 1);
assert.equal((await legacyCall(RIBBLE_S, 'acquire', { session: 'handover' })).data.fence, 2);
assert.equal((await legacyCall(RIBBLE_S, 'release', { session: 'handover', fence: 2 })).data.released, true);

// A revision appearing between the read and conditional update must win.
await legacyCall(RIBBLE_S, 'revoke');
delete legacyGrant.revision;
const updateGrant = db.ProjectSharePilotGrant.updateMany;
db.ProjectSharePilotGrant.updateMany = async (query, change) => {
  if (query.id === legacyGrant.id && change.$set.active === true) legacyGrant.revision = 9;
  return updateGrant(query, change);
};
assert.equal((await legacyCall(RIBBLE_S, 'grant')).status, 409);
assert.equal(legacyGrant.revision, 9);
assert.equal(legacyGrant.active, false);
db.ProjectSharePilotGrant.updateMany = updateGrant;

// A re-share must never discard work admitted under an older fence.
delete legacyGrant.revision;
const pendingSave = { id: 'unsettled', actor: PAUL, fence: 2, admittedAt: Date.now() };
legacyGrant.holder = { actor: PAUL, session: 'old-session', fence: 2, expiresAt: Date.now() + 45000 };
legacyGrant.pending = pendingSave;
assert.equal((await legacyCall(RIBBLE_S, 'grant')).data.active, true);
assert.equal(legacyGrant.revision, 1);
assert.equal(legacyGrant.fence, 2);
assert.deepEqual(legacyGrant.pending, pendingSave);
assert.equal(legacyGrant.holder.expiresAt, 0);
assert.equal((await legacyCall(RIBBLE_S, 'acquire', { session: 'blocked' })).status, 409);
assert.equal(row('Project', legacyProject).account_id, RIBBLE);

console.log('share-general-dealer-sharing: all assertions passed');
// First sharing must preserve the designer already open on the owner's device.
const ownerProject = 'pOwnerSession';
const ownerVersion = 'vOwnerSession';
db.Project.rows.push(project(ownerProject, AVEN, 'internal-dealer', ownerVersion, 'Internal session fixture'));
db.ProjectVersion.rows.push(version(ownerVersion, ownerProject, AVEN));
const action = (who, name, extra = {}) => call(who, { project_id: ownerProject, action: name, ...extra });
const enter = (who, session, owner = false) => action(who, 'acquire', { session, ...(owner ? {owner_entry:true} : {}) });
const leave = (who, session, fence) => action(who, 'release', {session, fence});
assert.deepEqual((await action(ROSS,'designer_status')).data,{active:false,owner_session:true});
assert.equal((await enter(PAUL_S,'collaborator',true)).status,403);
const attempts = await Promise.all([enter(ROSS,'owner-A',true),enter(ROSS,'owner-B',true)]);
assert.equal(attempts.filter(x=>x.data.acquired).length,1,'one concurrent owner entry');
const ownerClient = attempts[0].data.acquired ? 'owner-A' : 'owner-B';
const ownerFence = attempts.find(x=>x.data.acquired).data.fence;
const activeRow = grants.find(g=>g.project_id===ownerProject);
assert.equal(grants.filter(g=>g.project_id===ownerProject).length,1);
assert.equal(activeRow.active,false);
assert.ok(!activeRow.authorised_at);
assert.equal(row('Project',ownerProject).controlled_save,undefined);
assert.equal((await action(PAUL_S,'read_shared')).status,403);
const countNotifications=notified.length;
assert.equal((await action(ROSS,'grant')).data.active,true);
assert.equal(notified.length,countNotifications+1);
assert.equal(activeRow.holder.session,ownerClient);
assert.equal(activeRow.holder.fence,ownerFence);
assert.equal((await action(PAUL_S,'holder')).data.holder_role,'owner');
assert.equal((await enter(PAUL_S,'collaborator')).data.error,'IN_USE');
assert.equal((await action(ROSS,'renew',{session:ownerClient,fence:ownerFence})).data.renewed,true);
assert.equal((await leave(ROSS,ownerClient,ownerFence)).data.released,true);
const edit = await enter(PAUL_S,'collaborator');
assert.equal(edit.data.acquired,true);
assert.equal((await enter(ROSS,'owner-cold',true)).data.error,'IN_USE');
const versionBefore = row('ProjectVersion',ownerVersion);
const changed = {...versionBefore.design_state, dolby_config:'7.1.4'};
const saved = await action(PAUL_S,'save',{session:'collaborator',fence:edit.data.fence,save_id:'first-handover',changes:{design_state:changed},revision:versionBefore.updated_date});
assert.equal(saved.data.saved,true);
assert.equal((await leave(PAUL_S,'collaborator',edit.data.fence)).data.released,true);
const reopened = await enter(ROSS,'owner-cold');
assert.equal(reopened.data.acquired,true);
const { _sharedEditBy, _sharedEditAt, _sharedSaveId, ...restored } = row('ProjectVersion',ownerVersion).design_state;
assert.deepEqual(restored,changed);
assert.equal(_sharedEditBy,PAUL);
assert.equal(_sharedSaveId,'first-handover');
const now = Date.now;
try {
  // The browser disappeared without releasing. Advance beyond verified expiry.
  Date.now = () => reopened.data.expiresAt+1;
  const recovered = await enter(PAUL_S,'collaborator-return');
  assert.equal(recovered.data.acquired,true);
  assert.ok(recovered.data.fence > reopened.data.fence);
  assert.equal((await action(ROSS,'revoke')).data.active,false);
  assert.equal((await action(PAUL_S,'renew',{session:'collaborator-return',fence:recovered.data.fence})).status,403);
  assert.equal((await action(PAUL_S,'read_shared')).status,403);
  assert.equal((await enter(ROSS,'owner-restored',true)).data.error,'IN_USE','the previous designer must disappear before re-entry');
  assert.equal((await leave(PAUL_S,'collaborator-return',recovered.data.fence)).data.released,true);
  const again = await enter(ROSS,'owner-restored',true);
  assert.equal(again.data.ordinary_owner,true);
  assert.equal((await leave(ROSS,'owner-restored',again.data.fence)).data.released,true);
} finally { Date.now=now; }
assert.equal(row('Project',ownerProject).account_id,AVEN);


// Reproduce the registered viewing-only pilot using independent in-memory records.
const legacyPilotId = '6b103e348fe13e01d3ceeb65';
const pilotOwner = { id: 'u-cr', account_id: CR, role: 'user' };
db.Project.rows.push(project(legacyPilotId, CR, 'internal-dealer', 'old-view-version', 'Compatibility fixture'));
db.ProjectVersion.rows.push(version('old-view-version', legacyPilotId, CR));
const historical = { id: 'old-view-grant', project_id: legacyPilotId, version_id: 'old-view-version',
  owner_account_id: CR, owner_user_id: pilotOwner.id, recipient_account_id: PAUL_ACC,
  recipient_user_id: PAUL, generation: 2, active: true };
grants.push(historical);
const legacyPilot = (who, action, fields = {}) => call(who, { action, project_id: legacyPilotId, ...fields });
assert.equal((await legacyPilot(PAUL_S, 'read_shared')).status, 403);
assert.equal((await legacyPilot(PAUL_S, 'acquire', { session: 'early' })).status, 403);
// SHARE-04: discovery of registered shares before dealer consent (verified against the real registered
// owner identity) is covered by share04-discovery-independent-of-editing.test.mjs; this fixture's owner is synthetic.
assert.equal((await legacyPilot(pilotOwner, 'designer_status')).data.owner_session, true);
const held = await legacyPilot(pilotOwner, 'acquire', { session:'owner-working', owner_entry:true });
assert.equal(held.data.ordinary_owner, true, JSON.stringify(held.data));
assert.equal(historical.authorised_at, undefined);
assert.equal((await legacyPilot(pilotOwner, 'grant')).data.active, true);
assert.equal(historical.authorised_by_user_id, pilotOwner.id);
assert.equal(grants.filter(g => g.project_id === legacyPilotId).length, 1);
assert.ok((await call(PAUL_S, { action: 'list' })).data.projects.some(p => p.id === legacyPilotId));
assert.equal((await legacyPilot(PAUL_S, 'acquire', { session: 'recipient' })).data.error, 'IN_USE');
assert.equal((await legacyPilot(pilotOwner,'release',{session:'owner-working',fence:held.data.fence})).data.released,true);
assert.equal((await legacyPilot(PAUL_S,'acquire',{session:'recipient'})).data.acquired,true);
assert.equal((await legacyPilot(pilotOwner,'revoke')).data.active,false);
assert.equal((await legacyPilot(PAUL_S,'read_shared')).status,403);
assert.ok(!(await call(PAUL_S, { action: 'list' })).data.projects.some(p => p.id === legacyPilotId), 'a revoked share is not listed');
console.log('Historical viewing consent, owner-held migration, authoritative grant, exclusive access and revocation passed.');
// A project with an explicitly null reference and six interrupted first entries.
{
  const id = 'unselected-owner', vid = 'unselected-version';
  const p = { ...project(id, AVEN, 'dealer', vid, 'Null reference'), designer_authority_id: null, controlled_save: false };
  const v = version(vid, id, AVEN);
  const before = structuredClone(v);
  db.Project.rows.push(p);
  db.ProjectVersion.rows.push(v);
  const rows = () => grants.filter(g => g.project_id === id);
  for (let i = 0; i < 6; i++) {
    grants.push({ id: 'inert-' + i, project_id: id, version_id: vid, owner_account_id: AVEN,
      owner_user_id: ROSS.id, recipient_account_id: PAUL_ACC, recipient_user_id: PAUL,
      active: false, generation: 0, revision: 0, fence: 0, awaiting_selection: true,
      holder: null, closing_holder: null, pending: null, created_date: clock() });
  }
  const inert = structuredClone(rows());
  const acquire = session => call(ROSS, { project_id: id, action: 'acquire', owner_entry: true, session });
  const attempts = await Promise.all(['a', 'b'].map(acquire));
  assert.equal(attempts.filter(x => x.data.acquired).length, 1, JSON.stringify(attempts));
  const grant = rows().find(g => g.id === p.designer_authority_id);
  assert.equal(grant.awaiting_selection, false);
  assert.equal(grant.active, false);
  assert.equal(grant.fence, 1);
  assert.equal(grant.revision, 1);
  assert.equal(grant.holder.ownerBeforeShare, true);
  assert.equal((await acquire('other')).data.error, 'IN_USE');
  assert.equal((await call(PAUL_S, { project_id: id, action: 'read_shared' })).status, 403);
  assert.equal((await call(ROSS, { project_id: id, action: 'release', session: grant.holder.session, fence: 1 })).data.released, true);
  assert.equal((await acquire('reopen')).data.fence, 2);
  assert.equal(p.designer_authority_id, grant.id);
  assert.equal(rows().length, 7);
  assert.deepEqual(rows().filter(g => g.awaiting_selection), inert);
  assert.equal(p.controlled_save, false);
  assert.deepEqual(v, before);
  console.log('Null reference, concurrent selection, exclusion, release and reopen passed.');
}

