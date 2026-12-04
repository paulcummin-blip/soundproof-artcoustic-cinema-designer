import assert from 'node:assert/strict';
import { authoriseSharedEngineeringRead } from '../base44/shared/sharedProjectAuthority.js';
import { admitSharedPublication, settleSharedPublication } from '../base44/shared/sharedEngineeringPublication.js';
import { establishOutcome } from '../base44/shared/pendingOutcome.mjs';
import { findPublication } from '../base44/shared/publishedEngineeringRead.js';
import { editingAuthority } from '../base44/functions/projectSharePilot/editingAuthority.mjs';

const CR = '6afeca03dd5d3a51b1bf7d1b';
const OWNER = '6b103d3c574489d675628ed6';
const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const P = '6b12c45c7f5ab82cda166a8b';
const V = '6b12c4770d47da831e47f3bd';
const TS = '2026-12-04T10:00:00.000Z';
const FP = 'fp-current';

const match = (r, q) => Object.entries(q).every(([k, v]) => r[k] === v);
const table = (rows) => ({
  rows,
  filter: async (q = {}) => rows.filter((r) => match(r, q)).map((r) => ({ ...r })),
  updateMany: async (q, u) => { const hit = rows.filter((r) => match(r, q)); hit.forEach((r) => Object.assign(r, u.$set)); return { updated: hit.length }; },
});
const build = ({ active = true, holder, pending = null, controlled = true } = {}) => ({
  User: table([
    { id: OWNER, role: 'user', account_id: CR, is_verified: true, soundproof_access_enabled: true },
    { id: PAUL, role: 'user', account_id: PAUL_ACC, is_verified: true, soundproof_access_enabled: true },
  ]),
  AccountMembership: table([
    { id: '6b10396782a1085403b7d33c', user_id: OWNER, account_id: CR, status: 'active', access_level: 'FULL_ACCESS' },
    { id: '6a830ea1be5e4f5cc807b130', user_id: PAUL, account_id: PAUL_ACC, status: 'active', access_level: 'FULL_ACCESS' },
  ]),
  Account: table([CR, PAUL_ACC].map((id) => ({ id, status: 'active', soundproof_eligible: true }))),
  Project: table([{ id: P, account_id: CR, active_version_id: V, controlled_save: controlled, updated_date: TS }]),
  ProjectVersion: table([{ id: V, project_id: P, account_id: CR, controlled_save: controlled, updated_date: TS }]),
  ProjectSharePilotGrant: table([{
    id: 'g1', created_date: '2026-12-01', project_id: P, version_id: V, owner_account_id: CR, owner_user_id: OWNER,
    recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active, generation: 1, revision: 0, fence: 3,
    holder: holder === undefined ? { actor: PAUL, session: 's1', fence: 3, expiresAt: Date.now() + 60000 } : holder, pending,
  }]),
  ProjectAnalysisCache: table([]),
});
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const OWNER_S = { id: OWNER, role: 'user', account_id: CR };
const admit = async (db, over = {}) => {
  const shared = await authoriseSharedEngineeringRead(db, PAUL_S, P, V);
  return admitSharedPublication(db, { shared, actor: PAUL, editSession: 's1', fence: 3, fingerprint: FP, sharedEditingEnabled: true, newSaveId: 'save1', ...over });
};

// Authorised collaborator publication: admitted, then settled after verification.
let db = build();
let r = await admit(db);
assert.equal(r.status, 'ok');
assert.equal(db.ProjectSharePilotGrant.rows[0].pending.id, 'save1');
assert.equal(db.ProjectSharePilotGrant.rows[0].pending.plan.writes[0].entity, 'EngineeringPublication');
const settled = await settleSharedPublication(db, { grantId: 'g1', actor: PAUL, editSession: 's1', fence: 3, saveId: 'save1' });
assert.equal(settled.status, 'settled');
assert.equal(db.ProjectSharePilotGrant.rows[0].pending, null);
assert.ok(db.ProjectSharePilotGrant.rows[0].holder, 'editing control is retained after settlement');

// Owner (dealer) with control is admitted the same way.
db = build({ holder: { actor: OWNER, session: 'o1', fence: 3, expiresAt: Date.now() + 60000 } });
const ownerShared = await authoriseSharedEngineeringRead(db, OWNER_S, P, V);
assert.equal((await admitSharedPublication(db, { shared: ownerShared, actor: OWNER, editSession: 'o1', fence: 3, fingerprint: FP, sharedEditingEnabled: true, newSaveId: 's' })).status, 'ok');

// Rejected without editing control.
for (const over of [{ editSession: undefined }, { fence: undefined }, { editSession: 'other' }, { fence: 2 }]) {
  db = build(); r = await admit(db, over);
  assert.equal(r.status, 'denied'); assert.equal(db.ProjectSharePilotGrant.rows[0].pending, null);
}
db = build({ holder: null }); assert.equal((await admit(db)).code, 'EDITING_CONTROL_REQUIRED');

// Another participant holds control.
db = build({ holder: { actor: OWNER, session: 'o1', fence: 4, expiresAt: Date.now() + 60000 } });
assert.equal((await admit(db)).code, 'IN_USE');

// Expired or superseded session.
db = build({ holder: { actor: PAUL, session: 's1', fence: 3, expiresAt: Date.now() - 1 } });
assert.equal((await admit(db)).code, 'EXPIRED');
db = build({ holder: { actor: PAUL, session: 's2', fence: 4, expiresAt: Date.now() + 60000 } });
assert.equal((await admit(db)).status, 'denied');

// Editing switch off, controlled save not ready, revoked grant.
db = build(); assert.equal((await admit(db, { sharedEditingEnabled: false })).code, 'EDITING_DISABLED');
db = build({ controlled: false }); assert.equal((await admit(db)).code, 'CONTROLLED_SAVE_NOT_READY');
db = build({ active: false });
assert.equal(await authoriseSharedEngineeringRead(db, PAUL_S, P, V), null);

// Incorrect project or version.
db = build();
assert.equal(await authoriseSharedEngineeringRead(db, PAUL_S, P, 'wrong-version'), null);
assert.equal(await authoriseSharedEngineeringRead(db, PAUL_S, 'wrong-project', V), null);

// A pending save blocks a different publication, but resumes the identical one.
db = build();
await admit(db);
let blocked = await admit(db, { fingerprint: 'fp-other', newSaveId: 'save2' });
assert.equal(blocked.code, 'RECOVERY_REQUIRED');
let resumed = await admit(db, { newSaveId: 'save3' });
assert.deepEqual([resumed.status, resumed.saveId, resumed.resumed], ['ok', 'save1', true]);
// A different actor can never resume it.
const other = await admitSharedPublication(db, { shared: await authoriseSharedEngineeringRead(db, OWNER_S, P, V), actor: OWNER, editSession: 'o1', fence: 3, fingerprint: FP, sharedEditingEnabled: true, newSaveId: 'x' });
assert.equal(other.status, 'denied');

// Interrupted between cache and version writes: outcome is never "landed" from half the evidence.
const pending = db.ProjectSharePilotGrant.rows[0].pending;
const readers = (versionRow, cacheRow) => ({
  readVersion: async () => versionRow, readProject: async () => null, readCache: async () => cacheRow,
});
const untouched = { id: V, updated_date: TS, published_fingerprint: null };
const pointerOnly = { id: V, updated_date: '2026-12-04T10:05:00.000Z', published_fingerprint: FP };
const cacheWith = { engineering_publications: { [FP]: { engineering_fingerprint: FP } } };
assert.equal(await establishOutcome(pending, readers(untouched, null)), 'uncertain'); // nothing landed: still blocked
assert.equal(await establishOutcome(pending, readers(pointerOnly, { engineering_publications: {} })), 'uncertain');
assert.equal(await establishOutcome(pending, readers(pointerOnly, null)), 'uncertain');
assert.equal(await establishOutcome(pending, readers({ ...untouched, published_fingerprint: 'fp-other' }, cacheWith)), 'uncertain');
assert.equal(await establishOutcome(pending, readers(pointerOnly, cacheWith)), 'landed');

// The interrupted publication is never selected as current evidence: a pointer
// without its stored publication reads as no evidence (stale), not as published.
assert.equal(findPublication({ engineering_publications: {} }, FP), null);

// Safe recovery: once both writes are verified, settlement succeeds and the
// evidence is restored through the read path by exact fingerprint.
const done = await settleSharedPublication(db, { grantId: 'g1', actor: PAUL, editSession: 's1', fence: 3, saveId: 'save1' });
assert.equal(done.status, 'settled');
assert.equal(findPublication(cacheWith, FP).engineering_fingerprint, FP);

// SHARE-02Q1 outstanding regression: a wrong fingerprint never selects evidence.
assert.equal(findPublication(cacheWith, 'fp-wrong'), null);
assert.equal(findPublication(cacheWith, ''), null);
assert.equal(findPublication(null, FP), null);

// Settlement by a superseded session is refused.
db = build(); await admit(db);
assert.equal((await settleSharedPublication(db, { grantId: 'g1', actor: PAUL, editSession: 'stale', fence: 3, saveId: 'save1' })).status, 'uncertain');
assert.ok(db.ProjectSharePilotGrant.rows[0].pending);

// Editing authority export preserved through the stub.
assert.equal(typeof editingAuthority({ compareAndSet: async () => true }), 'function');

console.log('SHARE-02Q2 tests passed');