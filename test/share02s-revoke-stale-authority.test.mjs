import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';
import { editingAuthority } from '../base44/shared/editingAuthority.mjs';
import { grantState } from '../base44/shared/editingGrantStore.js';

// Endpoint-level regression: revoking and re-sharing a grant must never restore
// an old editing holder, session or fence. In-memory fixtures only; no real
// project, dealer or grant is touched.

function entity() {
  const rows = new Map();
  const matches = (row, q) => Object.entries(q).every(([k, v]) =>
    (v && typeof v === 'object' && Object.hasOwn(v, '$ne')) ? row[k] !== v.$ne : row[k] === v);
  return {
    rows,
    filter: async (q = {}) => [...rows.values()].filter((r) => matches(r, q)),
    create: async (d) => {
      const id = d.id || `rec-${rows.size + 1}`;
      const now = new Date().toISOString();
      const row = { ...d, id, created_date: now, updated_date: now };
      rows.set(id, row);
      return row;
    },
    updateMany: async (q, op) => {
      let updated = 0;
      for (const [id, row] of rows) {
        if (matches(row, q)) { rows.set(id, { ...row, ...op.$set, updated_date: new Date().toISOString() }); updated++; }
      }
      return { updated };
    },
  };
}

const PAIR = {
  projectId: '6b0eaa28633190ecc40e3f2d',
  versionId: '6b0eaa30e7b3ff56f149d0b6',
  owner: { user: '6a1166c68ddc81e5ea2cdf6c', account: '6a2690efdfb8492ee7facc01' },
  recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
};
const future = () => new Date(Date.now() + 86400000).toISOString();
const session = (id) => ({ id, role: id === PAIR.owner.user ? 'admin' : 'user', email: `${id}@test`, account_id: id === PAIR.owner.user ? PAIR.owner.account : PAIR.recipient.account });

async function fixture(grantOverrides = {}) {
  const e = Object.fromEntries(['ProjectSharePilotGrant', 'Project', 'ProjectVersion', 'Account', 'AccountMembership', 'User', 'SystemConfig'].map((n) => [n, entity()]));
  await e.SystemConfig.create({ id: 'cfg', share_pilot_enabled: true, share03_creation_claimed: true });
  await e.Account.create({ id: PAIR.owner.account, name: 'Internal Test', status: 'active', soundproof_eligible: true, account_type: 'admin', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: future() });
  await e.User.create({ id: PAIR.owner.user, role: 'admin', account_id: PAIR.owner.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await e.Account.create({ id: PAIR.recipient.account, name: 'Artcoustic', status: 'active', soundproof_eligible: true, account_type: 'dealer', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: future() });
  await e.User.create({ id: PAIR.recipient.user, role: 'user', account_id: PAIR.recipient.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await e.AccountMembership.create({ id: PAIR.recipient.membership, user_id: PAIR.recipient.user, account_id: PAIR.recipient.account, email: 'r@test', status: 'active', access_level: 'FULL_ACCESS', membership_role: 'dealer_admin' });
  await e.Project.create({ id: PAIR.projectId, controlled_save: true, name: 'Fixture', account_id: PAIR.owner.account, active_version_id: PAIR.versionId });
  await e.ProjectVersion.create({ id: PAIR.versionId, controlled_save: true, project_id: PAIR.projectId, account_id: PAIR.owner.account, version_number: 1, version_name: 'V1', design_state: {} });
  await e.ProjectSharePilotGrant.create({
    project_id: PAIR.projectId, version_id: PAIR.versionId,
    owner_account_id: PAIR.owner.account, owner_user_id: PAIR.owner.user,
    recipient_account_id: PAIR.recipient.account, recipient_user_id: PAIR.recipient.user,
    active: true, generation: 0, revision: 0, fence: 0, holder: null, pending: null, ...grantOverrides,
  });
  const call = (body, actor = PAIR.recipient.user) => handlePilot(
    new Request('https://app/functions/projectSharePilot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ project_id: PAIR.projectId, ...body }) }),
    { enabled: true, sharedEditingEnabled: true, authenticate: async () => session(actor), service: () => e },
  );
  const grant = () => [...e.ProjectSharePilotGrant.rows.values()][0];
  const save = (s, fence, id) => ({
    action: 'save', session: s, fence, save_id: id,
    revision: e.ProjectVersion.rows.get(PAIR.versionId).updated_date, changes: { design_state: { t: 1 } },
  });
  return { e, call, grant, save };
}

let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log(`  ✓ ${name}`); }

await test('revoke then re-share never restores an old holder, session or fence', async () => {
  const { call, grant, save } = await fixture();
  const acquired = await call({ action: 'acquire', session: 'old' });
  assert.equal(acquired.status, 200);
  const { fence: oldFence } = await acquired.json();
  const revision = grant().revision;

  assert.equal((await call({ action: 'revoke' }, PAIR.owner.user)).status, 200);
  assert.equal(grant().active, false);
  assert.equal(grant().holder, null, 'revoke must clear the holder');
  assert.ok(grant().revision > revision, 'revoke must advance the editing revision');
  assert.equal(grant().fence, oldFence, 'fence history is preserved');
  for (const action of ['renew', 'release']) assert.equal((await call({ action, session: 'old', fence: oldFence })).status, 403);
  assert.equal((await call(save('old', oldFence, 's1'))).status, 403);

  assert.equal((await call({ action: 'grant' }, PAIR.owner.user)).status, 200);
  assert.equal(grant().active, true);
  assert.equal(grant().holder, null, 're-share must not restore the holder');
  for (const body of [{ action: 'renew', session: 'old', fence: oldFence }, save('old', oldFence, 's2')]) {
    assert.equal((await call(body)).status, 403, `stale ${body.action} after re-share`);
  }
  const fresh = await call({ action: 'acquire', session: 'new' });
  assert.equal(fresh.status, 200);
  const next = (await fresh.json()).fence;
  assert.equal(next, oldFence + 1, 'fresh acquire issues a new fence');
  assert.equal((await call(save('old', oldFence, 's3'))).status, 403, 'old fence still refused');
  assert.equal((await call({ action: 'renew', session: 'old', fence: next })).status, 403, 'old session cannot use the new fence');
});

await test('a legacy live holder left on an inactive grant is cleared on re-share', async () => {
  const { call, grant, save } = await fixture({
    active: false, generation: 3, revision: 5, fence: 80,
    holder: { actor: PAIR.recipient.user, session: 'stale', fence: 80, expiresAt: Date.now() + 600000 },
  });
  assert.equal((await call({ action: 'grant' }, PAIR.owner.user)).status, 200);
  assert.equal(grant().holder, null);
  assert.equal(grant().fence, 80);
  assert.equal((await call({ action: 'renew', session: 'stale', fence: 80 })).status, 403);
  assert.equal((await call(save('stale', 80, 's'))).status, 403);
});

await test('a pending write survives revoke and re-share, is not usable for editing, and still settles', async () => {
  const pending = { id: 'op-1', actor: PAIR.recipient.user, fence: 7, admittedAt: Date.now(), plan: { writes: [{ entity: 'x', digest: 'd' }] } };
  const holder = { actor: PAIR.recipient.user, session: 'old', fence: 7, expiresAt: Date.now() + 600000 };
  const { e, call, grant, save } = await fixture({ fence: 7, revision: 4, holder, pending });

  assert.equal((await call({ action: 'revoke' }, PAIR.owner.user)).status, 200);
  assert.deepEqual(grant().pending, pending, 'pending write preserved on revoke');
  assert.equal(grant().holder.session, 'old', 'holder kept only so the pending write can settle');
  assert.equal(grant().holder.expiresAt, 0, 'holder lease expired on revoke');

  assert.equal((await call({ action: 'grant' }, PAIR.owner.user)).status, 200);
  assert.deepEqual(grant().pending, pending, 'pending write preserved on re-share');
  assert.equal(grant().holder.expiresAt, 0);
  const refused = [403, 409];
  const renew = await call({ action: 'renew', session: 'old', fence: 7 });
  assert.ok(refused.includes(renew.status), `expired holder cannot renew (got ${renew.status})`);
  const saved = await call(save('old', 7, 'new-save'));
  assert.ok(refused.includes(saved.status), `expired holder cannot save (got ${saved.status})`);
  assert.deepEqual(e.ProjectVersion.rows.get(PAIR.versionId).design_state, {}, 'no write landed');
  assert.deepEqual(grant().pending, pending, 'refused save does not replace the pending write');
  assert.equal((await call({ action: 'acquire', session: 'new' })).status, 409, 'fresh acquire waits for pending recovery');
  assert.equal(grant().fence, 7);

  const authority = editingAuthority({ compareAndSet: async () => true });
  const settled = await authority(
    { ...grantState(grant()), owner: PAIR.owner.user, recipient: PAIR.recipient.user },
    { action: 'settle', actor: PAIR.recipient.user, session: 'old', fence: 7, saveId: 'op-1' },
  );
  assert.equal(settled.status, 'ok');
  assert.equal(settled.grant.pending, null, 'verified pending write still settles');
});

await test('only the owner can revoke or re-share', async () => {
  const { call, grant } = await fixture();
  assert.equal((await call({ action: 'revoke' }, PAIR.recipient.user)).status, 403);
  assert.equal(grant().active, true);
});

console.log(`\n${passed}/4 tests passed`);