import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';
import { PILOT_PAIRS, registeredRecipientPairs } from '../base44/shared/sharedProjectAuthority.js';

// SHARE-04: shared-project VISIBILITY is independent of EDITING eligibility.
// Fixtures are in-memory; no live data is read or written.

const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const PAUL_SEAT = '6a830ea1be5e4f5cc807b130';
const OWNER = '6b103d3c574489d675628ed6';
const OWNER_SEAT = '6b10396782a1085403b7d33c';
const CR = '6afeca03dd5d3a51b1bf7d1b';

const JAMES = PILOT_PAIRS.find((p) => p.projectId === '6b103e348fe13e01d3ceeb65');
const COLLAB = PILOT_PAIRS.find((p) => p.projectId === '6b12c45c7f5ab82cda166a8b');
assert.ok(JAMES && COLLAB, 'both registered pairs exist');
assert.notEqual(JAMES.editable, true, 'James Ellaway is a non-editable registered pair');
assert.equal(COLLAB.editable, true, 'Artcoustic Collaboration Test is an editable registered pair');

// The discovery helper does not look at editing eligibility.
assert.deepEqual(registeredRecipientPairs(PAUL).map((p) => p.projectId).sort(),
  PILOT_PAIRS.filter((p) => p.recipient.user === PAUL).map((p) => p.projectId).sort());
assert.ok(registeredRecipientPairs(PAUL).some((p) => p.projectId === JAMES.projectId));
assert.deepEqual(registeredRecipientPairs('someone-else'), []);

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
  create: async (d) => { const r = { id: `new${rows.length + 1}`, ...d }; rows.push(r); return { ...r }; },
  delete: async (id) => { rows.splice(rows.findIndex((r) => r.id === id), 1); },
  updateMany: async (q, u) => {
    const hit = rows.filter((r) => matches(r, q));
    hit.forEach((r) => Object.assign(r, u.$set));
    return { updated: hit.length };
  },
});

const grant = (pair, extra = {}) => ({
  id: `grant-${pair.projectId}`, project_id: pair.projectId, version_id: pair.versionId,
  owner_account_id: CR, owner_user_id: OWNER, recipient_account_id: PAUL_ACC, recipient_user_id: PAUL,
  generation: 2, revision: 0, fence: 0, holder: null, pending: null, active: true,
  created_date: '2026-12-02T16:30:00.000Z', ...extra,
});
const project = (pair, name) => ({ id: pair.projectId, account_id: CR, dealer_account_id: 'cr-dealer', active_version_id: pair.versionId, name, client_name: 'Client' });
const version = (pair) => ({ id: pair.versionId, project_id: pair.projectId, account_id: CR, design_state: { dolby_config: '5.1.4' } });

const build = () => ({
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
  Project: table([project(JAMES, 'James Ellaway'), project(COLLAB, 'Artcoustic Collaboration Test')]),
  ProjectVersion: table([version(JAMES), version(COLLAB)]),
  ProjectStatus: table([]),
  ProjectSharePilotGrant: table([grant(JAMES), grant(COLLAB)]),
});

const run = async (db, session, body, extra = {}) => {
  const res = await handlePilot(
    new Request('https://x/', { method: 'POST', body: JSON.stringify(body) }),
    { enabled: true, authenticate: async () => session, service: () => db, sharedEditingEnabled: true, ...extra },
  );
  return { status: res.status, data: await res.json() };
};
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const listed = async (db, session = PAUL_S) => {
  const r = await run(db, session, { action: 'list' });
  return r.status === 200 ? r.data.projects.map((p) => p.id).sort() : r.status;
};
const both = [COLLAB.projectId, JAMES.projectId].sort();

// 1. Valid, active registered shares are listed whether or not the pair is editable.
{
  const db = build();
  const before = JSON.stringify([db.Project.rows, db.ProjectVersion.rows, db.ProjectSharePilotGrant.rows]);
  assert.deepEqual(await listed(db), both, 'James Ellaway and Collaboration Test are both discoverable');
  const projects = (await run(db, PAUL_S, { action: 'list' })).data.projects;
  assert.ok(projects.every((p) => p.read_only === true), 'listing summaries are read-only summaries');
  assert.equal(projects.find((p) => p.id === JAMES.projectId).name, 'James Ellaway');
  assert.equal(JSON.stringify([db.Project.rows, db.ProjectVersion.rows, db.ProjectSharePilotGrant.rows]), before,
    'discovery never changes the owner project, saved design or the grant');

  // 2. Visibility does not confer editing: with the editing switch off a listed share still cannot be edited
  //    (James Ellaway's own editing path is covered by share04-legacy-share-editing.test.mjs).
  assert.equal((await run(db, PAUL_S, { action: 'acquire', project_id: JAMES.projectId, session: 's-james' }, { sharedEditingEnabled: false })).status, 403,
    'a listed share cannot be edited while editing is disabled');
  const editable = await run(db, PAUL_S, { action: 'holder', project_id: COLLAB.projectId });
  assert.notEqual(editable.status, 404);
}

// 3. Revoked shares are not discoverable, and only the revoked one drops out.
{
  const db = build();
  db.ProjectSharePilotGrant.rows.find((g) => g.project_id === JAMES.projectId).active = false;
  assert.deepEqual(await listed(db), [COLLAB.projectId]);
  db.ProjectSharePilotGrant.rows.find((g) => g.project_id === COLLAB.projectId).active = false;
  assert.deepEqual(await listed(db), []);
}

// 4. Unauthorised or invalid identities see nothing and cannot widen discovery.
{
  const db = build();
  assert.equal(await listed(db, { id: 'u-stranger', role: 'user', account_id: PAUL_ACC }), 403, 'not a registered recipient');
  assert.equal(await listed(db, { id: OWNER, role: 'user', account_id: CR }), 403, 'the owner is not a recipient');
  db.User.rows.find((u) => u.id === PAUL).disabled = true;
  assert.equal(await listed(db), 403, 'a recipient that fails identity validation is denied');
}

// 5. The owner's account must still verify, and the grant must belong to the registered pair.
{
  const db = build();
  db.Account.rows.find((a) => a.id === CR).status = 'suspended';
  assert.deepEqual(await listed(db), [], 'an ineligible owner account hides registered shares');
  const db2 = build();
  db2.ProjectSharePilotGrant.rows.find((g) => g.project_id === JAMES.projectId).recipient_user_id = 'u-stranger';
  assert.deepEqual(await listed(db2), [COLLAB.projectId], 'a grant naming another recipient does not list for Paul');
}

// 6. Ordinary dealer shares still need the dealer's explicit authorisation stamp.
{
  const db = build();
  db.Project.rows.push({ id: 'pDealer', account_id: CR, dealer_account_id: 'cr-dealer', active_version_id: 'vDealer', name: 'Dealer room' });
  db.ProjectVersion.rows.push({ id: 'vDealer', project_id: 'pDealer', account_id: CR, design_state: {} });
  const stored = { ...grant({ projectId: 'pDealer', versionId: 'vDealer' }), id: 'grant-dealer' };
  db.ProjectSharePilotGrant.rows.push(stored);
  assert.deepEqual(await listed(db), both, 'an unstamped ordinary dealer grant is not listed');
  stored.authorised_by_user_id = OWNER;
  stored.authorised_at = '2026-12-12T10:00:00.000Z';
  assert.deepEqual(await listed(db), [...both, 'pDealer'].sort(), 'a stamped ordinary dealer share is listed');
}

console.log('SHARE-04: shared-project visibility is independent of editing eligibility.');