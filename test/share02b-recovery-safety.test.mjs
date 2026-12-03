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
  await entities.SystemConfig.create({ id: 'cfg-1', share_pilot_enabled: true, sharedEditingEnabled: true, share03_creation_claimed: true });
  await entities.Account.create({ id: PAIR.owner.account, name: 'Cinema Rooms', status: 'active', soundproof_eligible: true, account_type: 'dealer', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: new Date(Date.now() + 86400000).toISOString() });
  await entities.User.create({ id: PAIR.owner.user, role: 'user', account_id: PAIR.owner.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await entities.AccountMembership.create({ id: PAIR.owner.membership, user_id: PAIR.owner.user, account_id: PAIR.owner.account, email: 'owner@test', status: 'active', access_level: 'FULL_ACCESS', membership_role: 'dealer_admin' });
  await entities.Account.create({ id: PAIR.recipient.account, name: 'Artcoustic', status: 'active', soundproof_eligible: true, account_type: 'dealer', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: new Date(Date.now() + 86400000).toISOString() });
  await entities.User.create({ id: PAIR.recipient.user, role: 'user', account_id: PAIR.recipient.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await entities.AccountMembership.create({ id: PAIR.recipient.membership, user_id: PAIR.recipient.user, account_id: PAIR.recipient.account, email: 'recip@test', status: 'active', access_level: 'FULL_ACCESS', membership_role: 'dealer_admin' });
  await entities.Project.create({ id: PAIR.projectId, controlled_save: true, name: 'James Ellaway', account_id: PAIR.owner.account, active_version_id: PAIR.versionId, status: 'active', dolby_config: '5.1.4', room_length: 5, room_width: 4 });
  await entities.ProjectVersion.create({ id: PAIR.versionId, controlled_save: true, project_id: PAIR.projectId, account_id: PAIR.owner.account, version_number: 1, version_name: 'V1', design_state: { subwooferInstances: [] } });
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
    enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(userId), service: () => entities,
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

// Helper: inject a pending save WITH a real plan so its outcome can be
// established from the persisted records. state: 'landed' | 'not_landed' | 'partial'.
async function injectPlannedPending(entities, actor, saveId, state, ageMs = 0, fence = 1) {
  const grantRow = entities._stores.grant.rows.values().next().value;
  const version = entities._stores.version.rows.get(PAIR.versionId);
  const project = entities._stores.project.rows.get(PAIR.projectId);
  const plan = { writes: [
    { entity: 'ProjectVersion', id: PAIR.versionId, patch: { design_state: { x: 1 } }, revision: version.updated_date, scope: {} },
    { entity: 'Project', id: PAIR.projectId, patch: { room_length: 9 }, revision: project.updated_date, scope: {} },
  ] };
  await entities.ProjectSharePilotGrant.updateMany(
    { id: grantRow.id },
    { $set: { pending: { id: saveId, actor, fence, admittedAt: Date.now() - ageMs, plan }, revision: grantRow.revision + 1 } },
  );
  await new Promise((r) => setTimeout(r, 5));
  if (state === 'landed' || state === 'partial') {
    await entities.ProjectVersion.updateMany({ id: PAIR.versionId }, { $set: { design_state: { x: 1, _sharedSaveId: saveId } } });
  }
  if (state === 'landed') await entities.Project.updateMany({ id: PAIR.projectId }, { $set: { room_length: 9 } });
}

async function call(entities, userId, body) {
  const res = await handlePilot(makeRequest({ project_id: PAIR.projectId, ...body }), {
    enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(userId), service: () => entities,
  });
  return { status: res.status, body: await res.json() };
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
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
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
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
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
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 409);
    assert.equal(body.error, 'SETTLE_FAILED');
    // Pending should still exist
    const grantRow = entities._stores.grant.rows.values().next().value;
    assert.ok(grantRow.pending, 'pending should still exist after wrong settle');
    console.log('  TEST 3 PASSED: settle with wrong saveId does not clear pending');
  });

  // TEST 4: Settle clears pending only when the persisted writes are verified
  await test('settle clears pending only after the write is verified as landed', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectPlannedPending(entities, PAIR.recipient.user, 'save-ok', 'landed');
    const r = await call(entities, PAIR.recipient.user, { action: 'settle', session: 'sess-A', fence, save_id: 'save-ok' });
    assert.equal(r.status, 200);
    assert.equal(r.body.settled, true);
    assert.equal(entities._stores.grant.rows.values().next().value.pending, null);
    console.log('  TEST 4 PASSED: settle with verified landed write clears pending');
  });

  await test('settle with the right saveId but unverified/partial/absent write cannot clear pending', async () => {
    for (const state of ['none', 'not_landed', 'partial']) {
      const entities = createStore();
      await setupStore(entities);
      await createGrant(entities);
      const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
      if (state === 'none') await injectPending(entities, PAIR.recipient.user, 'save-x');
      else await injectPlannedPending(entities, PAIR.recipient.user, 'save-x', state, 10 * 60_000);
      const r = await call(entities, PAIR.recipient.user, { action: 'settle', session: 'sess-A', fence, save_id: 'save-x' });
      assert.equal(r.status, 409, `state ${state}`);
      assert.ok(entities._stores.grant.rows.values().next().value.pending, `pending kept for ${state}`);
    }
    console.log('  TEST 4b PASSED: settle never clears an unverified save');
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
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    assert.equal(res.status, 403);
    // Pending should still exist
    const grantRow = entities._stores.grant.rows.values().next().value;
    assert.ok(grantRow.pending, 'pending should still exist after denied recover');
    console.log('  TEST 5 PASSED: recover by non-pending non-admin actor is denied');
  });

  // TEST 6: Recover by the pending actor cannot clear an uncertain save
  await test('recover by the pending actor cannot clear an uncertain in-flight save', async () => {
    const cases = [
      ['no plan', async (e) => injectPending(e, PAIR.recipient.user)],
      ['partial write', async (e) => injectPlannedPending(e, PAIR.recipient.user, 'save-r', 'partial', 10 * 60_000)],
      ['not landed but recent', async (e) => injectPlannedPending(e, PAIR.recipient.user, 'save-r', 'not_landed', 1000)],
      ['not landed, 10 minutes old', async (e) => injectPlannedPending(e, PAIR.recipient.user, 'save-r', 'not_landed', 10 * 60_000)],
      ['not landed, 24 hours old', async (e) => injectPlannedPending(e, PAIR.recipient.user, 'save-r', 'not_landed', 24 * 3600_000)],
    ];
    for (const [label, inject] of cases) {
      const entities = createStore();
      await setupStore(entities);
      await createGrant(entities);
      await acquire(entities, PAIR.recipient.user, 'sess-A');
      await inject(entities);
      const r = await call(entities, PAIR.recipient.user, { action: 'recover' });
      assert.equal(r.status, 409, label);
      assert.equal(r.body.error, 'OUTCOME_UNCERTAIN', label);
      const g = entities._stores.grant.rows.values().next().value;
      assert.ok(g.pending, `pending kept: ${label}`);
      assert.ok(g.holder, `holder kept: ${label}`);
    }
    console.log('  TEST 6 PASSED: recover cannot clear an uncertain save, even for the pending actor');
  });

  await test('recover clears pending only when outcome is established (landed only)', async () => {
    for (const [state, age] of [['landed', 0]]) {
      const entities = createStore();
      await setupStore(entities);
      await createGrant(entities);
      await acquire(entities, PAIR.recipient.user, 'sess-A');
      await injectPlannedPending(entities, PAIR.recipient.user, 'save-r', state, age);
      const r = await call(entities, PAIR.recipient.user, { action: 'recover' });
      assert.equal(r.status, 200, state);
      assert.equal(r.body.recovered, true);
      assert.equal(entities._stores.grant.rows.values().next().value.pending, null);
    }
    console.log('  TEST 6b PASSED: recover clears only with an established outcome');
  });

  await test('recover with nothing pending never steals a live holder', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    await acquire(entities, PAIR.recipient.user, 'sess-A');
    const r = await call(entities, PAIR.recipient.user, { action: 'recover' });
    assert.equal(r.status, 200);
    assert.equal(r.body.recovered, false);
    assert.ok(entities._stores.grant.rows.values().next().value.holder);
    console.log('  TEST 6c PASSED: recover cannot clear a live holder');
  });

  // TEST 7: After an established recovery a new acquire can proceed
  await test('after an established recovery, a new acquire can proceed', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectPlannedPending(entities, PAIR.recipient.user, 'save-r', 'landed');
    // Pending actor recovers
    const recRes = await handlePilot(makeRequest({ action: 'recover', project_id: PAIR.projectId }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    assert.equal(recRes.status, 200);
    // After recovery, a new acquire should succeed
    const acqRes = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-B' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    assert.equal(acqRes.status, 200, 'new acquire should succeed after recovery');
    console.log('  TEST 7 PASSED: after recovery, new acquire can proceed');
  });

  // ── SHARE-02C acceptance ────────────────────────────────────────────────

  await test('holder reports who is working (owner / recipient / none) for Projects cards', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    let r = await call(entities, PAIR.recipient.user, { action: 'holder' });
    assert.equal(r.body.holder_role, null);
    const { fence } = await acquire(entities, PAIR.owner.user, 'sess-A');
    r = await call(entities, PAIR.recipient.user, { action: 'holder' });
    assert.equal(r.body.holder_role, 'owner');
    r = await call(entities, PAIR.owner.user, { action: 'holder' });
    assert.equal(r.body.holder_role, 'owner');
    await call(entities, PAIR.owner.user, { action: 'release', session: 'sess-A', fence });
    r = await call(entities, PAIR.owner.user, { action: 'holder' });
    assert.equal(r.body.holder_role, null, 'message removed after safe release');
    await acquire(entities, PAIR.recipient.user, 'sess-B');
    r = await call(entities, PAIR.owner.user, { action: 'holder' });
    assert.equal(r.body.holder_role, 'recipient');
    await expireLease(entities);
    r = await call(entities, PAIR.owner.user, { action: 'holder' });
    assert.equal(r.body.holder_role, null, 'expired lease is not reported as working');
    console.log('  TEST 14a PASSED: holder_role drives card messaging');
  });

  await test('owner and collaborator saves both route through the editing authority with stamped attribution', async () => {
    for (const userId of [PAIR.owner.user, PAIR.recipient.user]) {
      const entities = createStore();
      await setupStore(entities);
      await createGrant(entities);
      const { fence } = await acquire(entities, userId, 'sess-A');
      const version = entities._stores.version.rows.get(PAIR.versionId);
      const r = await call(entities, userId, {
        action: 'save', session: 'sess-A', fence, save_id: 'save-1',
        changes: { design_state: { y: 2 } }, revision: version.updated_date,
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const ds = entities._stores.version.rows.get(PAIR.versionId).design_state;
      assert.equal(ds._sharedEditBy, userId);
      assert.equal(ds._sharedSaveId, 'save-1');
      assert.equal(entities._stores.grant.rows.values().next().value.pending, null, 'settled');
    }
    console.log('  TEST 14b PASSED: owner and collaborator saves route through authority');
  });

  await test('stale session cannot save after another editor took over; new editor sees latest save', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const a = await acquire(entities, PAIR.owner.user, 'sess-A');
    let version = entities._stores.version.rows.get(PAIR.versionId);
    await call(entities, PAIR.owner.user, { action: 'save', session: 'sess-A', fence: a.fence, save_id: 's1', changes: { design_state: { z: 1 } }, revision: version.updated_date });
    await expireLease(entities);
    const b = await acquire(entities, PAIR.recipient.user, 'sess-B');
    assert.ok(b.fence > a.fence);
    const stale = await call(entities, PAIR.owner.user, { action: 'save', session: 'sess-A', fence: a.fence, save_id: 's2', changes: { design_state: { z: 99 } }, revision: entities._stores.version.rows.get(PAIR.versionId).updated_date });
    assert.equal(stale.status, 403);
    const latest = await call(entities, PAIR.recipient.user, { action: 'read_shared' });
    assert.equal(latest.body.version.design_state.z, 1, 'new editor reads the previous editor\'s saved design');
    console.log('  TEST 14c PASSED: stale session blocked; latest design readable by new editor');
  });

  await test('release is refused while a save is pending, and succeeds once it is settled', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.owner.user, 'sess-A');
    await injectPlannedPending(entities, PAIR.owner.user, 'save-p', 'landed');
    let r = await call(entities, PAIR.owner.user, { action: 'release', session: 'sess-A', fence });
    assert.equal(r.status, 409);
    r = await call(entities, PAIR.owner.user, { action: 'settle', session: 'sess-A', fence, save_id: 'save-p' });
    assert.equal(r.status, 200);
    r = await call(entities, PAIR.owner.user, { action: 'release', session: 'sess-A', fence });
    assert.equal(r.status, 200);
    console.log('  TEST 14d PASSED: pending saves settle before release');
  });

  await test('elapsed time alone never releases an unresolved save; card does not advertise availability', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    await acquire(entities, PAIR.owner.user, 'sess-A');
    await injectPlannedPending(entities, PAIR.owner.user, 'save-t', 'not_landed', 7 * 24 * 3600_000);
    await expireLease(entities);
    for (const who of [PAIR.owner.user, PAIR.recipient.user]) {
      const acq = await call(entities, who, { action: 'acquire', session: 'sess-' + who });
      assert.equal(acq.status, 409, 'acquire blocked');
      const rec = await call(entities, who, { action: 'recover' });
      assert.ok(rec.status === 409 || rec.status === 403, 'recover refuses on time alone');
      const h = await call(entities, who, { action: 'holder' });
      assert.equal(h.body.holder_role, null);
      assert.equal(h.body.unresolved_save, true, 'card is told an unresolved save remains');
    }
    assert.ok(entities._stores.grant.rows.values().next().value.pending, 'pending retained');
    const fs = await import('node:fs');
    const store = fs.readFileSync('src/components/state/projectEditingStatusStore.js', 'utf8');
    assert.match(store, /unresolved_save[\s\S]*"reconciling"/);
    const card = fs.readFileSync('src/components/projects/ProjectCardPrototype.jsx', 'utf8');
    assert.match(card, /otherHolds = !!editingHolder && \(reconciling/);
    console.log('  TEST 14e PASSED: time alone cannot release; card stays unavailable');
  });

  // ── SHARE-02D separate collaborative-editing gate ───────────────────────
  const CINEMA = { projectId: '6b103e348fe13e01d3ceeb65', owner: '6b103d3c574489d675628ed6' };
  const callWith = async (entities, userId, body, opts, projectId = PAIR.projectId) => {
    const res = await handlePilot(makeRequest({ project_id: projectId, ...body }), {
      enabled: true, ...opts, authenticate: async () => makeSession(userId), service: () => entities,
    });
    return { status: res.status, body: await res.json() };
  };

  await test('SHARE-02D: missing or false editing switch denies every lease/save; no lease is created', async () => {
    for (const opts of [{}, { sharedEditingEnabled: false }, { sharedEditingEnabled: undefined }, { sharedEditingEnabled: 'true' }]) {
      const entities = createStore();
      await setupStore(entities);
      await createGrant(entities);
      for (const who of [PAIR.owner.user, PAIR.recipient.user]) {
        for (const body of [
          { action: 'acquire', session: 'sess-' + who },
          { action: 'renew', session: 'sess-' + who, fence: 1 },
          { action: 'save', session: 'sess-' + who, fence: 1, changes: { design_state: { q: 1 } }, revision: null },
        ]) {
          const r = await callWith(entities, who, body, opts);
          assert.equal(r.status, 403, `${body.action} denied`);
          assert.equal(r.body.error, 'EDITING_DISABLED');
        }
      }
      const g = entities._stores.grant.rows.values().next().value;
      assert.equal(g.holder, null, 'no lease created');
      assert.equal(g.fence, 0, 'no fence issued');
    }
    console.log('  TEST 15a PASSED: missing/false/non-boolean switch fails closed');
  });

  await test('SHARE-02D: read-only sharing and holder status still work with editing disabled', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const read = await callWith(entities, PAIR.recipient.user, { action: 'read_shared' }, {});
    assert.equal(read.status, 200);
    const listRes = await handlePilot(makeRequest({ action: 'list' }), {
      enabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    assert.equal(listRes.status, 200);
    const h = await callWith(entities, PAIR.recipient.user, { action: 'holder' }, {});
    assert.equal(h.status, 200);
    assert.equal(h.body.editing_enabled, false, 'frontend is told editing is off');
    console.log('  TEST 15b PASSED: read-only sharing unaffected');
  });

  await test('SHARE-02D: switch true permits only the internal pilot pair; Cinema Rooms cannot acquire', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const ok = await callWith(entities, PAIR.owner.user, { action: 'acquire', session: 'sess-ok' }, { sharedEditingEnabled: true });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.acquired, true);
    const h = await callWith(entities, PAIR.owner.user, { action: 'holder' }, { sharedEditingEnabled: true });
    assert.equal(h.body.editing_enabled, true);
    for (const body of [{ action: 'acquire', session: 'sess-c' }, { action: 'renew', session: 'sess-c', fence: 1 }, { action: 'save', session: 'sess-c', fence: 1, changes: { design_state: { a: 1 } } }]) {
      const r = await callWith(entities, CINEMA.owner, body, { sharedEditingEnabled: true }, CINEMA.projectId);
      assert.equal(r.status, 403, `Cinema Rooms ${body.action} denied`);
      // Denied either by participant checks (PILOT_DENIED) or by the editing gate.
      assert.ok(['EDITING_DISABLED', 'PILOT_DENIED'].includes(r.body.error));
    }
    const rec = await callWith(entities, PAIR.owner.user, { action: 'acquire', session: 'x' }, { sharedEditingEnabled: true }, 'some-normal-dealer-project');
    assert.equal(rec.status, 403);
    assert.equal(rec.body.error, 'PILOT_DENIED', 'normal dealer projects are not pilot projects');
    console.log('  TEST 15c PASSED: only the authorised internal pilot may edit');
  });

  await test('SHARE-02D: a previously admitted save can still be settled/recovered after editing is disabled', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.owner.user, 'sess-A');
    await injectPlannedPending(entities, PAIR.owner.user, 'save-d', 'landed');
    const off = {};
    const s = await callWith(entities, PAIR.owner.user, { action: 'settle', session: 'sess-A', fence, save_id: 'save-d' }, off);
    assert.equal(s.status, 200);
    assert.equal(entities._stores.grant.rows.values().next().value.pending, null);
    await acquire(entities, PAIR.owner.user, 'sess-B').catch(() => {});
    const entities2 = createStore();
    await setupStore(entities2);
    await createGrant(entities2);
    await acquire(entities2, PAIR.owner.user, 'sess-A');
    await injectPlannedPending(entities2, PAIR.owner.user, 'save-e', 'landed');
    const r = await callWith(entities2, PAIR.owner.user, { action: 'recover' }, off);
    assert.equal(r.status, 200);
    assert.equal(r.body.recovered, true);
    console.log('  TEST 15d PASSED: settlement and recovery survive disabling');
  });

  await test('SHARE-02D: frontend probes editing_enabled before acquiring and the env flag parses strictly', async () => {
    const fs = await import('node:fs');
    const store = fs.readFileSync('src/components/state/editingControlStore.js', 'utf8');
    assert.ok(store.indexOf('editing_enabled') > -1 && store.indexOf('editing_enabled') < store.indexOf('action: "acquire"'), 'probe precedes acquire');
    const entry = fs.readFileSync('base44/functions/projectSharePilot/entry.ts', 'utf8');
    assert.match(entry, /SHARED_EDITING_ENV/);
    const { parseSharedEditingFlag } = await import('../base44/functions/projectSharePilot/handler.js');
    for (const v of [undefined, null, '', 'false', '0', 'yes', '1']) assert.equal(parseSharedEditingFlag(v), false, String(v));
    assert.equal(parseSharedEditingFlag('true'), true);
    assert.equal(parseSharedEditingFlag(' TRUE '), true);
    console.log('  TEST 15e PASSED: frontend probe and strict parsing');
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
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    // Owner acquires
    const acq2Res = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-B' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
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
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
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
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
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
      save_id: 'save-stale', changes: { design_state: { test: true } }, revision: entities._stores.version.rows.get(PAIR.versionId).updated_date,
    }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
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
        shared_fields: { room_length: 6, room_width: 5 },
      },
      revision: version.updated_date,
    }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 200, `save failed: ${JSON.stringify(body)}`);
    assert.equal(body.saved, true);
    // Verify shared fields were written to Project
    const updatedProject = entities._stores.project.rows.get(PAIR.projectId);
    assert.equal(updatedProject.room_length, 6);
    assert.equal(updatedProject.room_width, 5);
    assert.equal(updatedProject.dolby_config, '5.1.4');
    // Verify design_state was written to ProjectVersion
    const updatedVersion = entities._stores.version.rows.get(PAIR.versionId);
    assert.ok(updatedVersion.design_state.subwooferInstances.find(s => s.id === 'sub1'));
    console.log('  TEST 12 PASSED: save with shared_fields persists to both entities');
  });

  await test('shared save rejects protected fields and invalid revision inputs before admission', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const actor = PAIR.owner.user;
    const { fence } = await acquire(entities, actor, 'sess-A');
    const project = entities._stores.project.rows.get(PAIR.projectId);
    const version = entities._stores.version.rows.get(PAIR.versionId);
    version.updated_date = '2026-12-02T13:20:22.173000';
    const request = { action: 'save', session: 'sess-A', fence,
      save_id: 'boundary', revision: version.updated_date, changes: { design_state: { valid: true } } };
    for (const field of ['id', 'account_id', 'owner_user_id', 'controlled_save', 'active_version_id',
        'permissions', 'commercial_tier', 'promotion_id', 'dolby_config']) {
      const r = await call(entities, actor, { ...request,
        changes: { ...request.changes, shared_fields: { room_width: 5, [field]: 'rejected' } } });
      assert.equal(r.status, 400);
      assert.equal(r.body.error, 'INVALID_SHARED_FIELDS');
    }
    for (const revision of [undefined, null, '', 0, {}, 'invalid', '2000-01-01T00:00:00Z']) {
      const r = await call(entities, actor, { ...request, revision });
      assert.equal(r.status, 409);
      assert.equal(r.body.error, 'STALE_REVISION');
    }
    for (const record of [project, version]) {
      const previous = record.updated_date;
      record.updated_date = null;
      const r = await call(entities, actor, request);
      assert.equal(r.body.error, 'STALE_REVISION');
      record.updated_date = previous;
    }
    assert.equal(entities._stores.project.rows.get(PAIR.projectId), project);
    assert.equal(entities._stores.version.rows.get(PAIR.versionId), version);
    const saved = await call(entities, actor, request);
    assert.equal(saved.status, 200);
    assert.equal(saved.body.revision, entities._stores.version.rows.get(PAIR.versionId).updated_date);
    const next = await call(entities, actor, {
      ...request, save_id: 'boundary-next', revision: saved.body.revision,
      changes: { design_state: { valid: 'next save' } },
    });
    assert.equal(next.status, 200);
  });

  await test('an active version switch at the Project write preserves room geometry and holds recovery', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const actor = PAIR.recipient.user;
    const { fence } = await acquire(entities, actor, 'sess-A');
    const version = entities._stores.version.rows.get(PAIR.versionId);
    const project = entities._stores.project.rows.get(PAIR.projectId);
    const originalWidth = project.room_width;
    const updateMany = entities.Project.updateMany.bind(entities.Project);
    entities.Project.updateMany = async (query, operation) => {
      assert.equal(query.active_version_id, PAIR.versionId);
      // Model a switch between preparation and write without relying on timestamps.
      project.active_version_id = 'other-version';
      return updateMany(query, operation);
    };
    const result = await call(entities, actor, { action: 'save', session: 'sess-A', fence,
      save_id: 'active-version-race', revision: version.updated_date,
      changes: { design_state: { valid: true }, shared_fields: { room_width: 12 } } });
    assert.equal(result.status, 409);
    assert.equal(result.body.error, 'RECOVERY_REQUIRED');
    assert.equal(entities._stores.project.rows.get(PAIR.projectId).room_width, originalWidth);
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
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    entities.ProjectVersion.updateMany = origUpdateMany;
    const body = await res.json();
    assert.equal(res.status, 409);
    assert.equal(body.error, 'RECOVERY_REQUIRED');
    // A new acquire should be blocked
    const acqRes = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-B' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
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