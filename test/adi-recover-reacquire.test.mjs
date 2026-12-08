import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';
import { ENGINEERING_WRITE, digestOf, pickFields } from '../base44/shared/engineeringWriteOutcome.mjs';

// ADI pending-operation recovery on re-acquire, exercised through the real handler.
const PAIR = {
  projectId: '6b0eaa28633190ecc40e3f2d',
  versionId: '6b0eaa30e7b3ff56f149d0b6',
  owner: { user: '6a1166c68ddc81e5ea2cdf6c', account: '6a2690efdfb8492ee7facc01' },
  recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
};

function table() {
  const rows = new Map();
  return {
    rows,
    hooks: {},
    async filter(query = {}) {
      if (this.hooks.beforeFilter) await this.hooks.beforeFilter();
      return [...rows.values()].filter((r) => Object.entries(query).every(([k, v]) => (v && typeof v === 'object' && v.$in ? v.$in.includes(r[k]) : r[k] === v))).map((r) => ({ ...r }));
    },
    async create(data) {
      const id = data.id || `rec-${rows.size + 1}-${Math.random().toString(36).slice(2, 8)}`;
      const row = { ...data, id, created_date: new Date().toISOString(), updated_date: new Date().toISOString() };
      rows.set(id, row);
      return { ...row };
    },
    async update(id, patch) { const next = { ...rows.get(id), ...patch }; rows.set(id, next); return next; },
    async updateMany(query, op) {
      let updated = 0;
      for (const [id, row] of rows) {
        if (Object.entries(query).every(([k, v]) => row[k] === v)) { rows.set(id, { ...row, ...op.$set }); updated++; }
      }
      return { updated };
    },
  };
}

async function build({ pendingWrite, holder, pendingActor = PAIR.recipient.user }) {
  const e = {};
  for (const n of ['ProjectSharePilotGrant', 'Project', 'ProjectVersion', 'Account', 'AccountMembership', 'User', 'SystemConfig',
    'ProjectAnalysisCache', 'Stage1PlacementCache', 'Stage2PlacementCache', 'OptimiserRunHistory', 'EngineeringCacheQuarantine', 'MonitoredOperation',
    'ProjectAssetExport', 'ReportSnapshot', 'Proposal', 'ProposalSection', 'ProposalGeneration']) e[n] = table();
  const future = new Date(Date.now() + 86400000).toISOString();
  await e.SystemConfig.create({ id: 'cfg', share_pilot_enabled: true, share03_creation_claimed: true });
  await e.Account.create({ id: PAIR.owner.account, name: 'Internal', status: 'active', soundproof_eligible: true, account_type: 'admin', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: future });
  await e.Account.create({ id: PAIR.recipient.account, name: 'Artcoustic', status: 'active', soundproof_eligible: true, account_type: 'dealer', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: future });
  await e.User.create({ id: PAIR.owner.user, role: 'admin', account_id: PAIR.owner.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await e.User.create({ id: PAIR.recipient.user, role: 'user', account_id: PAIR.recipient.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await e.AccountMembership.create({ id: PAIR.recipient.membership, user_id: PAIR.recipient.user, account_id: PAIR.recipient.account, email: 'r@test', status: 'active', access_level: 'FULL_ACCESS', membership_role: 'dealer_admin' });
  await e.Project.create({ id: PAIR.projectId, controlled_save: true, name: 'Test', account_id: PAIR.owner.account, active_version_id: PAIR.versionId });
  await e.ProjectVersion.create({ id: PAIR.versionId, controlled_save: true, project_id: PAIR.projectId, account_id: PAIR.owner.account, version_number: 1, version_name: 'V1', design_state: {} });
  await e.ProjectSharePilotGrant.create({
    id: 'g1', project_id: PAIR.projectId, version_id: PAIR.versionId, owner_account_id: PAIR.owner.account, owner_user_id: PAIR.owner.user,
    recipient_account_id: PAIR.recipient.account, recipient_user_id: PAIR.recipient.user, active: true, generation: 0, revision: 4, fence: 7,
    holder: holder === undefined ? { actor: PAIR.recipient.user, session: 'old', fence: 7, expiresAt: Date.now() - 5000 } : holder,
    pending: { id: 'op-1', actor: pendingActor, fence: 7, admittedAt: Date.now() - 60000, plan: { writes: [pendingWrite] } },
  });
  return e;
}

const FIELDS = ['status', 'current_fingerprint'];
const DATA = { status: 'complete', current_fingerprint: 'fp-1' };
async function planFor(cacheEntity, data = DATA) {
  return {
    entity: ENGINEERING_WRITE, cacheEntity, op: 'create', projectId: PAIR.projectId, versionId: PAIR.versionId,
    accountId: PAIR.owner.account, fields: FIELDS, digest: await digestOf(pickFields(DATA, FIELDS)), stamped: true,
  };
}
const storeRow = (e, cacheEntity, data, opId = 'op-1') => e[cacheEntity].create({ project_id: PAIR.projectId, version_id: PAIR.versionId, cache_op_id: opId, ...data });
const session = (id) => ({ id, role: id === PAIR.owner.user ? 'admin' : 'user', email: `${id}@t`, account_id: id === PAIR.owner.user ? PAIR.owner.account : PAIR.recipient.account });
const acquire = (e, actor = PAIR.recipient.user) => handlePilot(
  new Request('https://app/functions/projectSharePilot', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'acquire', project_id: PAIR.projectId, session: 'fresh' }) }),
  { enabled: true, sharedEditingEnabled: true, authenticate: async () => session(actor), service: () => e },
);
const grantOf = (e) => e.ProjectSharePilotGrant.rows.get('g1');

for (const cacheEntity of ['Stage2PlacementCache', 'ProjectAnalysisCache']) {
  // Landed + expired lease: settled and reacquired with a fresh fence.
  let e = await build({ pendingWrite: await planFor(cacheEntity) });
  await storeRow(e, cacheEntity, DATA);
  let res = await acquire(e);
  let body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.deepEqual([body.acquired, body.pending_settled, body.fence], [true, true, 8], `${cacheEntity}: settled and reacquired`);
  assert.equal(grantOf(e).pending, null);
  assert.equal(grantOf(e).holder.session, 'fresh');
  assert.equal(grantOf(e).holder.fence, 8);
  assert.equal(e.EngineeringCacheQuarantine.rows.size, 0, `${cacheEntity}: nothing quarantined`);

  // Another operation's identical content is not proof (stamped identity).
  e = await build({ pendingWrite: await planFor(cacheEntity) });
  await storeRow(e, cacheEntity, DATA, 'someone-else');
  res = await acquire(e);
  if (cacheEntity === 'ProjectAnalysisCache') {
    assert.equal(res.status, 409);
    assert.equal(grantOf(e).pending.id, 'op-1', 'unverified write is retained');
    assert.equal(e.EngineeringCacheQuarantine.rows.size, 0, 'authoritative cache is never quarantined');
  }
}

// Mismatched content on ProjectAnalysisCache: fails safely, pending retained, fence unchanged.
let e = await build({ pendingWrite: await planFor('ProjectAnalysisCache') });
await storeRow(e, 'ProjectAnalysisCache', { ...DATA, current_fingerprint: 'tampered' });
let res = await acquire(e);
assert.equal(res.status, 409);
assert.equal((await res.json()).error, 'RECOVERY_REQUIRED');
assert.equal(grantOf(e).pending.id, 'op-1');
assert.equal(grantOf(e).fence, 7);
assert.equal(grantOf(e).revision, 4, 'grant untouched');
assert.equal(e.EngineeringCacheQuarantine.rows.size, 0);

// Nothing stored at all: uncertain, retained.
e = await build({ pendingWrite: await planFor('ProjectAnalysisCache') });
res = await acquire(e);
assert.equal(res.status, 409);
assert.equal(grantOf(e).pending.id, 'op-1');

// Concurrent grant change during verification: conditional update loses, nothing is settled.
e = await build({ pendingWrite: await planFor('ProjectAnalysisCache') });
await storeRow(e, 'ProjectAnalysisCache', DATA);
let fired = false;
e.ProjectAnalysisCache.hooks.beforeFilter = async () => {
  if (fired) return;
  fired = true;
  const g = grantOf(e);
  e.ProjectSharePilotGrant.rows.set('g1', { ...g, revision: g.revision + 1 });
};
res = await acquire(e);
assert.equal(res.status, 409);
assert.equal(grantOf(e).pending.id, 'op-1', 'concurrent change keeps the pending operation');
assert.equal(grantOf(e).fence, 7);

// Unrelated actor (the owner) cannot settle another actor's pending operation.
e = await build({ pendingWrite: await planFor('ProjectAnalysisCache') });
await storeRow(e, 'ProjectAnalysisCache', DATA);
res = await acquire(e, PAIR.owner.user);
assert.equal(res.status, 409);
assert.equal(grantOf(e).pending.id, 'op-1');
assert.equal(grantOf(e).holder.session, 'old');

// Unrelated, unauthenticated-to-the-pair user is denied outright.
res = await acquire(e, 'stranger');
assert.equal(res.status, 403);
assert.equal(grantOf(e).pending.id, 'op-1');

// A live original lease is never cleared by recovery.
e = await build({ pendingWrite: await planFor('ProjectAnalysisCache'), holder: { actor: PAIR.recipient.user, session: 'old', fence: 7, expiresAt: Date.now() + 60000 } });
await storeRow(e, 'ProjectAnalysisCache', DATA);
res = await acquire(e);
assert.equal(res.status, 409);
assert.equal(grantOf(e).pending.id, 'op-1');
assert.equal(grantOf(e).holder.session, 'old');

console.log('adi-recover-reacquire: all assertions passed');