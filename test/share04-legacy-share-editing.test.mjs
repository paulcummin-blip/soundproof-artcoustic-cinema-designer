import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';
import { PILOT_PAIRS, isAuthorisedShare, authoriseSharedEngineeringRead } from '../base44/shared/sharedProjectAuthority.js';

// SHARE-04: a valid share the originating dealer made before grants were stamped
// (James Ellaway) follows the same collaborative-editing methodology as every other
// dealer share. Fixtures use the real registered identities; no live data is touched.

const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const PAUL_SEAT = '6a830ea1be5e4f5cc807b130';
const OWNER = '6b103d3c574489d675628ed6';
const OWNER_SEAT = '6b10396782a1085403b7d33c';
const CR = '6afeca03dd5d3a51b1bf7d1b';
const JAMES = PILOT_PAIRS.find((p) => p.projectId === '6b103e348fe13e01d3ceeb65');
assert.notEqual(JAMES.editable, true, 'James Ellaway is the legacy non-editable registered pair');

let tick = 0;
const clock = () => new Date(Date.UTC(2026, 11, 12, 10, 0, 0) + (++tick) * 1000).toISOString();
const matches = (row, query) => Object.entries(query).every(([key, value]) => {
  if (value && typeof value === 'object') {
    if ('$exists' in value) return Object.hasOwn(row, key) === value.$exists;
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

const DESIGN = { dolby_config: '7.1.4', seating_positions: [{ id: 's1', x: 1, y: 2 }], subwooferInstances: [{ id: 'sub1' }] };
const build = (grantOverrides = {}) => {
  // The historical James Ellaway grant: active, no authorisation stamp, and none of the
  // editing fields (revision, fence, holder, pending) that later grants carry.
  const grant = {
    id: 'james-grant', project_id: JAMES.projectId, version_id: JAMES.versionId,
    owner_account_id: CR, owner_user_id: OWNER, recipient_account_id: PAUL_ACC, recipient_user_id: PAUL,
    generation: 2, active: true, created_date: '2026-12-02T16:30:00.000Z', ...grantOverrides,
  };
  return {
    User: table([
      { id: PAUL, role: 'user', account_id: PAUL_ACC, is_verified: true, soundproof_access_enabled: true },
      { id: OWNER, role: 'user', account_id: CR, is_verified: true, soundproof_access_enabled: true },
      { id: 'u-stranger', role: 'user', account_id: PAUL_ACC, is_verified: true, soundproof_access_enabled: true },
    ]),
    AccountMembership: table([
      { id: PAUL_SEAT, user_id: PAUL, account_id: PAUL_ACC, status: 'active', access_level: 'FULL_ACCESS' },
      { id: OWNER_SEAT, user_id: OWNER, account_id: CR, status: 'active', access_level: 'FULL_ACCESS' },
    ]),
    Account: table([
      { id: PAUL_ACC, name: 'Artcoustic', status: 'active', soundproof_eligible: true },
      { id: CR, name: 'Cinema Rooms', status: 'active', soundproof_eligible: true },
    ]),
    Project: table([{ id: JAMES.projectId, account_id: CR, dealer_account_id: 'cr-dealer', active_version_id: JAMES.versionId,
      name: 'James Ellaway', client_name: 'James', dealer_name: 'Cinema Rooms', updated_date: '2026-12-04T10:57:20.206Z', controlled_save: false }]),
    ProjectVersion: table([{ id: JAMES.versionId, project_id: JAMES.projectId, account_id: CR, version_number: 1,
      design_state: structuredClone(DESIGN), updated_date: '2026-12-04T10:57:20.206Z', controlled_save: false }]),
    ProjectStatus: table([]),
    ProjectSharePilotGrant: table([grant]),
  };
};

const run = async (db, session, body, extra = {}) => {
  const res = await handlePilot(
    new Request('https://x/', { method: 'POST', body: JSON.stringify(body) }),
    { enabled: true, authenticate: async () => session, service: () => db, sharedEditingEnabled: true, ...extra },
  );
  return { status: res.status, data: await res.json() };
};
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const OWNER_S = { id: OWNER, role: 'user', account_id: CR };
const act = (db, who, action, fields = {}) => run(db, who, { action, project_id: JAMES.projectId, ...fields });
const row = (db, name) => db[name].rows[0];
const design = (db) => JSON.stringify(db.ProjectVersion.rows[0].design_state);

// 1. Authorisation: only the exact registered owner/recipient record is accepted as a legacy share.
const base = build().ProjectSharePilotGrant.rows[0];
assert.equal(isAuthorisedShare(base), true);
for (const change of [{ owner_user_id: 'u-other' }, { recipient_user_id: 'u-stranger' }, { owner_account_id: 'acct-other' },
  { recipient_account_id: 'acct-other' }, { project_id: 'some-other-project' }]) {
  assert.equal(isAuthorisedShare({ ...base, ...change }), false, `rejected: ${JSON.stringify(change)}`);
}
assert.equal(isAuthorisedShare({ ...base, project_id: PILOT_PAIRS[0].projectId }), false, 'no other pair inherits it');

// 2. Paul sees, opens and reads James Ellaway.
const db = build();
const designBefore = design(db);
assert.deepEqual((await run(db, PAUL_S, { action: 'list' })).data.projects.map((p) => p.id), [JAMES.projectId]);
assert.equal((await act(db, PAUL_S, 'open')).status, 200);
const read = await act(db, PAUL_S, 'read_shared');
assert.equal(read.status, 200);
assert.equal(JSON.stringify(read.data.version.design_state), designBefore, 'Paul reads the dealer\'s saved design');
assert.ok(await authoriseSharedEngineeringRead(db, PAUL_S, JAMES.projectId, JAMES.versionId), 'shared engineering evidence resolves');

// 3. Editing is available and takes the exclusive lease on a grant that has no revision field.
const probe = await act(db, PAUL_S, 'holder');
assert.equal(probe.status, 200);
assert.equal(probe.data.editing_enabled, true, 'collaborative editing is offered');
const got = await act(db, PAUL_S, 'acquire', { session: 'paul-1' });
assert.equal(got.data.acquired, true, JSON.stringify(got));
assert.equal(row(db, 'ProjectSharePilotGrant').holder.actor, PAUL);
assert.equal(row(db, 'ProjectSharePilotGrant').revision, 1, 'the first transition stamps the revision once');

// 4. Exclusive editing: nobody else can take it while Paul holds it, and a wrong session cannot release it.
assert.equal((await act(db, OWNER_S, 'acquire', { session: 'owner-1' })).data.error, 'IN_USE');
assert.equal((await act(db, PAUL_S, 'acquire', { session: 'paul-2' })).data.error, 'IN_USE');
assert.equal((await act(db, PAUL_S, 'release', { session: 'paul-2', fence: got.data.fence })).status, 403);
assert.equal((await act(db, PAUL_S, 'renew', { session: 'paul-1', fence: got.data.fence })).data.renewed, true);
assert.equal((await act(db, { id: 'u-stranger', role: 'user', account_id: PAUL_ACC }, 'acquire', { session: 'x' })).status, 403, 'a stranger cannot edit');

// 5. Release, then the originating dealer can take control.
assert.equal((await act(db, PAUL_S, 'release', { session: 'paul-1', fence: got.data.fence })).data.released, true);
assert.equal(row(db, 'ProjectSharePilotGrant').holder, null);
const ownerGot = await act(db, OWNER_S, 'acquire', { session: 'owner-1' });
assert.equal(ownerGot.data.acquired, true);
assert.equal((await act(db, PAUL_S, 'acquire', { session: 'paul-3' })).data.error, 'IN_USE');
assert.equal((await act(db, OWNER_S, 'release', { session: 'owner-1', fence: ownerGot.data.fence })).data.released, true);

// 6. Acquiring and releasing never changed the client's saved design or project identity.
assert.equal(design(db), designBefore);
assert.equal(row(db, 'Project').name, 'James Ellaway');
assert.equal(row(db, 'Project').account_id, CR);
assert.equal(row(db, 'ProjectVersion').design_state._sharedSaveId, undefined, 'no shared save was written');

// 7. Revocation still ends all access immediately.
assert.equal((await act(db, OWNER_S, 'revoke')).data.active, false);
assert.equal((await act(db, PAUL_S, 'read_shared')).status, 403);
assert.equal((await act(db, PAUL_S, 'acquire', { session: 'paul-4' })).status, 403);
assert.deepEqual((await run(db, PAUL_S, { action: 'list' })).data.projects, []);
assert.equal(row(db, 'Project').controlled_save, false, 'revocation lifts the editing boundary');
assert.equal(design(db), designBefore);

// 8. An unauthorised or non-matching grant never gains editing.
const forged = build({ owner_user_id: 'u-forged' });
assert.equal((await act(forged, PAUL_S, 'read_shared')).status, 403);
assert.equal((await act(forged, PAUL_S, 'acquire', { session: 'p' })).status, 403);
const inactive = build({ active: false });
assert.equal((await act(inactive, PAUL_S, 'acquire', { session: 'p' })).status, 403);
const downgraded = build();
downgraded.User.rows.find((u) => u.id === PAUL).disabled = true;
assert.equal((await act(downgraded, PAUL_S, 'acquire', { session: 'p' })).status, 403, 'recipient identity is still verified');

console.log('SHARE-04: legacy registered share edits through the standard methodology; exclusivity, identity and revocation hold.');