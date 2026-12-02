// SHARE-02B Recovery Safety & Integration Tests
// ----------------------------------------------
// Focused tests confirming that the integrated server handler's recover and
// settle operations cannot clear an uncertain in-flight save without
// establishing its outcome, and that lease expiry does not permit takeover
// while an admitted save remains unresolved.
//
// Also confirms the integrated editing workflow acceptance criteria:
// - Both authorised identities can acquire editing control.
// - The second editor receives the Project in use message.
// - Read-only viewing remains available during editing.
// - All save pathways respect editing authority.
// - Expired sessions cannot save.
// - Pending saves prevent unsafe handover.
// - Existing unshared projects remain unaffected.

import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';

// ── Mock entity store (same as share02-editing-control-integration) ─────────
function createStore() {
  function makeEntity() {
    const rows = new Map();
    const api = {
      async filter(query, _sort, _limit) {
        const result = [];
        for (const row of rows.values()) {
          if (Object.entries(query).every(([k, v]) => {
            if (v && typeof v === 'object' && v.$ne !== undefined) return row[k] !== v.$ne;
            if (v && typeof v === 'object' && v.$gt !== undefined) {
              const rv = row[k]; return rv != null && String(rv) > String(v.$gt);
            }
            if (v && typeof v === 'object' && v.$in !== undefined) return v.$in.includes(row[k]);
            return row[k] === v;
          })) result.push(row);
        }
        return result;
      },
      async create(data) {
        const id = data.id || `rec-${rows.size + 1}-${Math.random().toString(36).slice(2, 8)}`;
        const now = new Date().toISOString();
        const row = { ...data, id, created_date: now, updated_date: now };
        rows.set(id, row); return row;
      },
      async update(id, patch) {
        const row = rows.get(id); if (!row) throw new Error('not found');
        const updated = { ...row, ...patch, updated_date: new Date().toISOString() };
        rows.set(id, updated); return updated;
      },
      async updateMany(query, op) {
        let count = 0;
        for (const [id, row] of rows.entries()) {
          if (Object.entries(query).every(([k, v]) => row[k] === v)) {
            const updated = { ...row, ...op.$set, updated_date: new Date().toISOString() };
            if (op.$set.revision !== undefined) updated.revision = op.$set.revision;
            rows.set(id, updated); count++;
          }
        }
        return { updated: count };
      },
    };
    return { api, rows };
  }

  const grant = makeEntity(); const project = makeEntity(); const version = makeEntity();
  const account = makeEntity(); const membership = makeEntity(); const user = makeEntity();
  const systemConfig = makeEntity();

  return {
    ProjectSharePilotGrant: grant.api, Project: project.api, ProjectVersion: version.api,
    Account: account.api, AccountMembership: membership.api, User: user.api,
    SystemConfig: systemConfig.api,
    _stores: { grant, project, version, account, membership, user, systemConfig },
  };
}

const PAIR = {
  projectId: '6b0ff86fd92c4be615ed8710',
  versionId: '6b0ff8d86845fe0870c707bb',
  owner: { user: '6b08826467dcc0a46e0305e5', account: '6afec9e83b4359ee843e1b36', membership: '6b06e1a3961ff1a3933ccdbf' },
  recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
};

function makeSession(userId, role = 'user') {
  return {
    id: userId, role, email: `${userId}@test`,
    account_id: userId === PAIR.owner.user ? PAIR.owner.account : PAIR.recipient.account,
  };
}

function makeRequest(body) {
  return new Request('https://app/functions/projectSharePilot', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
}

async function setupStore(entities) {
  await entities.SystemConfig.create({ id: 'cfg-1', share_pilot_enabled: true, share03_creation_claimed: true });
  await entities.Account.create({ id: PAIR.owner.account, name: 'Cinema Rooms', status: 'active', soundproof_eligible: true, account_type: 'dealer', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: new Date(Date.now() + 86400000).toISOString() });
  await entities.User.create({ id: PAIR.owner.user, role: 'user', account_id: PAIR.owner.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await entities.AccountMembership.create({ id: PAIR.owner.membership, user_id: PAIR.owner.user, account_id: PAIR.owner.account, email: 'owner@test', status: 'active', access_level: 'FULL_ACCESS', membership_role: 'dealer_admin' });
  await entities.Account.create({ id: PAIR.recipient.account, name: 'Artcoustic', status: 'active', soundproof_eligible: true, account_type: 'dealer', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: new Date(Date.now() + 86400000).toISOString() });
  await entities.User.create({ id: PAIR.recipient.user, role: 'user', account_id: PAIR.recipient.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await entities.AccountMembership.create({ id: PAIR.recipient.membership, user_id: PAIR.recipient.user, account_id: PAIR.recipient.account, email: 'recip@test', status: 'active', access_level: 'FULL_ACCESS', membership_role: 'dealer_admin' });
  await entities.Project.create({ id: PAIR.projectId, name: 'James Ellaway', account_id: PAIR.owner.account, active_version_id: PAIR.versionId, status: 'active', dolby_config: '5.1.4', room_length: 5, room_width: 4 });
  await entities.ProjectVersion.create({ id: PAIR.versionId, project_id: PAIR.projectId, account_id: PAIR.owner.account, version_number: 1, version_name: 'V1', design_state: { subwooferInstances: [] } });
}

async function createGrant(entities, overrides = {}) {
  await entities.ProjectSharePilotGrant.create({
    project_id: PAIR.projectId, version_id: PAIR.versionId,
    owner_account_id: PAIR.owner.account, owner_user_id: PAIR.owner.user,
    recipient_account_id: PAIR.recipient.account, recipient_user_id: PAIR.recipient.user,
    active: true, generation: 0, revision: 0, fence: 0, holder: null, pending: null,
    ...overrides,
  });
}

// Helper: acquire editing control and return { fence, session }
async function acquire(entities, userId, session = 'sess-A') {
  const res = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session }), {
    enabled: true, authenticate: async () => makeSession(userId), service: () => entities,
  });
  const body = await res.json();
  assert.equal(res.status, 200, `acquire failed: ${JSON.stringify(body)}`);
  return { fence: body.fence, session };
}

// Helper: inject a pending save directly into the grant (simulates an admitted
// but unsettled save, e.g. after a network failure during write).
async function injectPending(entities, actor, saveId = 'save-pending', fence = 1) {
  const grantRow = entities._stores.grant.rows.values().next().value;
  const now = Date.now();
  await entities.ProjectSharePilotGrant.updateMany(
    { id: grantRow.id },
    { $set: { pending: { id: saveId, actor, fence, admittedAt: now, plan: null }, revision: grantRow.revision + 1 } },
  );
}

// Helper: expire the lease by setting holder.expiresAt to the past.
async function expireLease(entities) {
  const grantRow = entities._stores.grant.rows.values().next().value;
  if (grantRow.holder) {
    await entities.ProjectSharePilotGrant.updateMany(
      { id: grantRow.id },
      { $set: { holder: { ...grantRow.holder, expiresAt: Date.now() - 1000 }, revision: grantRow.revision + 1 } },
    );
  }
}

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (err) { failed++; console.error(`  ✗ ${name}: ${err.message}`); throw err; }
}

async function run() {
  // ── Recovery Safety Tests ──────────────────────────────────────────────

  // TEST 1: Acquire is blocked while a pending save exists (recovery_required)
  // even when the lease has expired. This confirms that lease expiry does not
  // permit takeover while an admitted save remains unresolved.
  await test('lease expiry does not permit takeover while an admitted save remains unresolved', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectPending(entities, PAIR.recipient.user);
    await expireLease(entities);
    // Another user tries to acquire — should get RECOVERY_REQUIRED, not IN_USE or success
    const res = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-B' }), {
      enabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 409);
    assert.equal(body.error, 'RECOVERY_REQUIRED');
    console.log('  TEST 1 PASSED: pending save blocks acquire even after lease expiry');
  });

  // TEST 2: Release is blocked while a pending save exists (recovery_required)
  await test('release is blocked while a pending save remains unresolved', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectPending(entities, PAIR.recipient.user);
    const res = await handlePilot(makeRequest({ action: 'release', project_id: PAIR.projectId, session: 'sess-A', fence }), {
      enabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 409);
    assert.equal(body.error, 'RECOVERY_REQUIRED');
    console.log('  TEST 2 PASSED: pending save blocks release (recovery_required)');
  });

  // TEST 3: Settle requires matching saveId — cannot clear pending without
  // establishing the outcome of the specific admitted save.
  await test('settle with wrong saveId cannot clear an admitted save', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectPending(entities, PAIR.recipient.user, 'save-correct');
    // Try to settle with a different save_id
    const res = await handlePilot(makeRequest({
      action: 'settle', project_id: PAIR.projectId, session: 'sess-A', fence, save_id: 'save-wrong',
    }), {
      enabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 409);
    assert.equal(body.error, 'SETTLE_FAILED');
    // Pending should still exist
    const grantRow = entities._stores.grant.rows.values().next().value;
    assert.ok(grantRow.pending, 'pending should still exist after wrong settle');
    console.log('  TEST 3 PASSED: settle with wrong saveId does not clear pending');
  });

  // TEST 4: Settle with correct saveId clears pending (positive control)
  await test('settle with correct saveId clears pending', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectPending(entities, PAIR.recipient.user, 'save-correct');
    const res = await handlePilot(makeRequest({
      action: 'settle', project_id: PAIR.projectId, session: 'sess-A', fence, save_id: 'save-correct',
    }), {
      enabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.settled, true);
    const grantRow = entities._stores.grant.rows.values().next().value;
    assert.equal(grantRow.pending, null, 'pending should be null after correct settle');
    console.log('  TEST 4 PASSED: settle with correct saveId clears pending');
  });

  // TEST 5: Recover by a non-pending actor (not admin) is denied
  await test('recover by a non-pending actor without admin role is denied', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectPending(entities, PAIR.recipient.user);
    // Owner (not the pending actor, not admin) tries to recover
    const res = await handlePilot(makeRequest({ action: 'recover', project_id: PAIR.projectId }), {
      enabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    assert.equal(res.status, 403);
    // Pending should still exist
    const grantRow = entities._stores.grant.rows.values().next().value;
    assert.ok(grantRow.pending, 'pending should still exist after denied recover');
    console.log('  TEST 5 PASSED: recover by non-pending non-admin actor is denied');
  });

  // TEST 6: Recover by the pending actor succeeds
  await test('recover by the pending actor clears the stuck pending', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectPending(entities, PAIR.recipient.user);
    // The pending actor (recipient) recovers
    const res = await handlePilot(makeRequest({ action: 'recover', project_id: PAIR.projectId }), {
      enabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.recovered, true);
    const grantRow = entities._stores.grant.rows.values().next().value;
    assert.equal(grantRow.pending, null, 'pending should be null after recover');
    console.log('  TEST 6 PASSED: recover by pending actor clears stuck pending');
  });

  // TEST 7: After recovery, a new acquire can proceed (recovery unblocks editing)
  await test('after pending actor recovers, a new acquire can proceed', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectPending(entities, PAIR.recipient.user);
    // Pending actor recovers
    const recRes = await handlePilot(makeRequest({ action: 'recover', project_id: PAIR.projectId }), {
      enabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    assert.equal(recRes.status, 200);
    // After recovery, a new acquire should succeed
    const acqRes = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-B' }), {
      enabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    assert.equal(acqRes.status, 200, 'new acquire should succeed after recovery');
    console.log('  TEST 7 PASSED: after recovery, new acquire can proceed');
  });

  // ── Integration Acceptance Tests ────────────────────────────────────────

  // TEST 8: Both authorised identities can acquire editing control
  await test('both authorised identities can acquire editing control (sequentially)', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    // Recipient acquires
    const acq1 = await acquire(entities, PAIR.recipient.user, 'sess-A');
    // Release
    await handlePilot(makeRequest({ action: 'release', project_id: PAIR.projectId, session: 'sess-A', fence: acq1.fence }), {
      enabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    // Owner acquires
    const acq2Res = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-B' }), {
      enabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    assert.equal(acq2Res.status, 200);
    console.log('  TEST 8 PASSED: both identities can acquire editing control');
  });

  // TEST 9: Second editor receives IN_USE message
  await test('second editor receives IN_USE when another editor holds control', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    await acquire(entities, PAIR.owner.user, 'sess-A');
    const res = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-B' }), {
      enabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 409);
    assert.equal(body.error, 'IN_USE');
    assert.ok(body.holder, 'IN_USE should include holder info');
    console.log('  TEST 9 PASSED: second editor receives IN_USE');
  });

  // TEST 10: Read-only viewing (read_shared) works for the recipient while
  // the owner holds editing control
  await test('read_shared works for recipient while owner holds editing control', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    // Owner acquires editing control
    await acquire(entities, PAIR.owner.user, 'sess-A');
    // Recipient can still read the shared project (read-only viewing)
    const res = await handlePilot(makeRequest({ action: 'read_shared', project_id: PAIR.projectId }), {
      enabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.project.id, PAIR.projectId);
    assert.equal(body.version.id, PAIR.versionId);
    console.log('  TEST 10 PASSED: read_shared works for recipient during editing');
  });

  // TEST 11: Expired session cannot save (wrong fence)
  await test('expired session with wrong fence cannot save', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    await acquire(entities, PAIR.recipient.user, 'sess-A');
    // Try to save with a wrong fence (simulates a stale/expired session)
    const res = await handlePilot(makeRequest({
      action: 'save', project_id: PAIR.projectId, session: 'sess-A', fence: 999,
      save_id: 'save-stale', changes: { design_state: { test: true } }, revision: null,
    }), {
      enabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    assert.equal(res.status, 403, 'save with wrong fence should be denied');
    console.log('  TEST 11 PASSED: expired session with wrong fence cannot save');
  });

  // TEST 12: Save with shared_fields persists to Project entity
  await test('save with shared_fields persists shared room fields to Project', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    const version = entities._stores.version.rows.get(PAIR.versionId);
    const res = await handlePilot(makeRequest({
      action: 'save', project_id: PAIR.projectId, session: 'sess-A', fence,
      save_id: 'save-shared',
      changes: {
        design_state: { subwooferInstances: [{ id: 'sub1' }] },
        shared_fields: { room_length: 6, room_width: 5, dolby_config: '7.1.4' },
      },
      revision: version.updated_date,
    }), {
      enabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 200, `save failed: ${JSON.stringify(body)}`);
    assert.equal(body.saved, true);
    // Verify shared fields were written to Project
    const updatedProject = entities._stores.project.rows.get(PAIR.projectId);
    assert.equal(updatedProject.room_length, 6);
    assert.equal(updatedProject.room_width, 5);
    assert.equal(updatedProject.dolby_config, '7.1.4');
    // Verify design_state was written to ProjectVersion
    const updatedVersion = entities._stores.version.rows.get(PAIR.versionId);
    assert.ok(updatedVersion.design_state.subwooferInstances.find(s => s.id === 'sub1'));
    console.log('  TEST 12 PASSED: save with shared_fields persists to both entities');
  });

  // TEST 13: Pending save prevents unsafe handover (acquire after failed save)
  await test('pending save after a failed write blocks new acquire (recovery_required)', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    // Simulate a failed write by making updateMany return 0 for version writes
    const origUpdateMany = entities.ProjectVersion.updateMany;
    entities.ProjectVersion.updateMany = async () => ({ updated: 0 });
    const version = entities._stores.version.rows.get(PAIR.versionId);
    const res = await handlePilot(makeRequest({
      action: 'save', project_id: PAIR.projectId, session: 'sess-A', fence,
      save_id: 'save-fail',
      changes: { design_state: { test: true } },
      revision: version.updated_date,
    }), {
      enabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    entities.ProjectVersion.updateMany = origUpdateMany;
    const body = await res.json();
    assert.equal(res.status, 409);
    assert.equal(body.error, 'RECOVERY_REQUIRED');
    // A new acquire should be blocked
    const acqRes = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-B' }), {
      enabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    const acqBody = await acqRes.json();
    assert.equal(acqRes.status, 409);
    assert.equal(acqBody.error, 'RECOVERY_REQUIRED');
    console.log('  TEST 13 PASSED: failed save blocks new acquire (recovery_required)');
  });

  // TEST 14: Existing unshared projects remain unaffected (pilot disabled)
  await test('pilot disabled: editing actions are denied for non-pilot projects', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    // Disable pilot
    await entities.SystemConfig.update('cfg-1', { share_pilot_enabled: false });
    const res = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-A' }), {
      enabled: false, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    assert.equal(res.status, 404);
    console.log('  TEST 14 PASSED: pilot disabled blocks editing actions');
  });

  console.log(`\n${passed}/${passed + failed} tests passed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => { console.error(err); process.exit(1); });