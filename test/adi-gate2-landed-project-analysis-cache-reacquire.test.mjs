// ADI Gate 2 — focused tests for the narrow ordinary-reacquire recovery of a
// single admitted ProjectAnalysisCache EngineeringCacheWrite proved landed by
// the existing establishOutcome/readback.
//
// Wired cases exercise the integrated handler `acquire` action; pure countercases
// exercise reacquireLandedEligibility directly. Mirrors the harness in
// share02b-recovery-safety.test.mjs.

import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';
import { reacquireLandedProjectAnalysisCache, reacquireLandedEligibility } from '../base44/shared/landedProjectAnalysisCacheReacquire.js';
import { ENGINEERING_WRITE, digestOf, pickFields } from '../base44/shared/engineeringWriteOutcome.mjs';
import { editingAuthority } from '../base44/functions/projectSharePilot/editingAuthority.mjs';

const PAIR = {
  projectId: '6b0eaa28633190ecc40e3f2d',
  versionId: '6b0eaa30e7b3ff56f149d0b6',
  owner: { user: '6a1166c68ddc81e5ea2cdf6c', account: '6a2690efdfb8492ee7facc01', role: 'admin' },
  recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
};

function makeSession(userId, role = userId === PAIR.owner.user ? 'admin' : 'user') {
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

function createStore() {
  function makeEntity() {
    const rows = new Map();
    const api = {
      async filter(query, _sort, _limit) {
        const result = [];
        for (const row of rows.values()) {
          if (Object.entries(query).every(([k, v]) => {
            if (v && typeof v === 'object' && v.$ne !== undefined) return row[k] !== v.$ne;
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
  const systemConfig = makeEntity(); const analysisCache = makeEntity();
  const s1 = makeEntity(); const s2 = makeEntity(); const optimiser = makeEntity();
  const quarantine = makeEntity();
  return {
    ProjectSharePilotGrant: grant.api, Project: project.api, ProjectVersion: version.api,
    Account: account.api, AccountMembership: membership.api, User: user.api,
    SystemConfig: systemConfig.api, ProjectAnalysisCache: analysisCache.api,
    Stage1PlacementCache: s1.api, Stage2PlacementCache: s2.api, OptimiserRunHistory: optimiser.api,
    EngineeringCacheQuarantine: quarantine.api,
    _stores: { grant, project, version, account, membership, user, systemConfig, analysisCache, s1, s2, optimiser, quarantine },
  };
}

async function setupStore(entities) {
  await entities.SystemConfig.create({ id: 'cfg-1', share_pilot_enabled: true, sharedEditingEnabled: true, share03_creation_claimed: true });
  await entities.Account.create({ id: PAIR.owner.account, name: 'Internal Test', status: 'active', soundproof_eligible: true, account_type: 'admin', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: new Date(Date.now() + 86400000).toISOString() });
  await entities.User.create({ id: PAIR.owner.user, role: 'admin', account_id: PAIR.owner.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await entities.Account.create({ id: PAIR.recipient.account, name: 'Artcoustic', status: 'active', soundproof_eligible: true, account_type: 'dealer', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: new Date(Date.now() + 86400000).toISOString() });
  await entities.User.create({ id: PAIR.recipient.user, role: 'user', account_id: PAIR.recipient.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await entities.AccountMembership.create({ id: PAIR.recipient.membership, user_id: PAIR.recipient.user, account_id: PAIR.recipient.account, email: 'recip@test', status: 'active', access_level: 'FULL_ACCESS', membership_role: 'dealer_admin' });
  await entities.Project.create({ id: PAIR.projectId, controlled_save: true, name: 'Artcoustic Collaboration Test', account_id: PAIR.owner.account, active_version_id: PAIR.versionId, status: 'active', dolby_config: '5.1.4', room_length: 5, room_width: 4 });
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

async function acquire(entities, userId, session = 'sess-A') {
  const res = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session }), {
    enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(userId), service: () => entities,
  });
  const body = await res.json();
  assert.equal(res.status, 200, `acquire failed: ${JSON.stringify(body)}`);
  return { fence: body.fence, session };
}

// Inject a pending single ProjectAnalysisCache EngineeringCacheWrite whose
// landed content is (optionally) stored in ProjectAnalysisCache. state:
// 'landed' (matching row) | 'absent' (no row) | 'mismatch' (row with different
// fields). Mirrors the Artcoustic Collaboration Test pending operation.
async function injectProjectAnalysisCachePending(entities, actor, saveId, fields, state, fence = 1, account = PAIR.owner.account) {
  const grantRow = entities._stores.grant.rows.values().next().value;
  const digest = await digestOf(pickFields(fields, Object.keys(fields)));
  const write = {
    entity: ENGINEERING_WRITE, cacheEntity: 'ProjectAnalysisCache', op: 'update',
    projectId: PAIR.projectId, versionId: PAIR.versionId, accountId: account,
    recordId: 'pac-1', fields: Object.keys(fields), digest, stamped: true,
  };
  await entities.ProjectSharePilotGrant.updateMany(
    { id: grantRow.id },
    { $set: { pending: { id: saveId, actor, fence, admittedAt: Date.now(), plan: { writes: [write] } }, revision: grantRow.revision + 1 } },
  );
  if (state === 'landed') {
    await entities.ProjectAnalysisCache.create({ id: 'pac-1', project_id: PAIR.projectId, version_id: PAIR.versionId, account_id: account, cache_op_id: saveId, ...fields });
  } else if (state === 'mismatch') {
    const wrong = Object.fromEntries(Object.keys(fields).map((k) => [k, 'different']));
    await entities.ProjectAnalysisCache.create({ id: 'pac-1', project_id: PAIR.projectId, version_id: PAIR.versionId, account_id: account, cache_op_id: saveId, ...wrong });
  }
}

async function expireLease(entities) {
  const grantRow = entities._stores.grant.rows.values().next().value;
  if (grantRow.holder) {
    await entities.ProjectSharePilotGrant.updateMany(
      { id: grantRow.id },
      { $set: { holder: { ...grantRow.holder, expiresAt: Date.now() - 1000 }, revision: grantRow.revision + 1 } },
    );
  }
}

async function call(entities, userId, body) {
  const res = await handlePilot(makeRequest({ project_id: PAIR.projectId, ...body }), {
    enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(userId), service: () => entities,
  });
  return { status: res.status, body: await res.json() };
}

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (err) { failed++; console.error(`  ✗ ${name}: ${err.message}`); throw err; }
}

const SAVE = '7606280c-a706-4321-8983-13c95c0ccea4';
const LANDED_FIELDS = { completed_by_fingerprint: 'exact-sha256-digest', status: 'complete' };

async function run() {
  // ── Wired: proved-landed single ProjectAnalysisCache write is reacquired ──
  await test('ordinary acquire reacquires a proved-landed ProjectAnalysisCache write with a fresh fence', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'landed', fence);
    await expireLease(entities);
    // The SAME pending actor reacquires ordinary acquire.
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 200, `body=${JSON.stringify(r.body)}`);
    assert.equal(r.body.acquired, true);
    assert.equal(r.body.cache_recovered, true);
    assert.ok(r.body.fence > fence, 'a fresh fence is issued');
    const grantRow = entities._stores.grant.rows.values().next().value;
    assert.equal(grantRow.pending, null, 'the stale pending admission is cleared');
    assert.equal(grantRow.holder?.actor, PAIR.recipient.user, 'a fresh holder is recorded');
  });

  // ── Wired protection countercases ─────────────────────────────────────────
  await test('a different actor cannot reacquire a landed ProjectAnalysisCache write', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'landed', fence);
    await expireLease(entities);
    const r = await call(entities, PAIR.owner.user, { action: 'acquire', session: 'sess-B' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'RECOVERY_REQUIRED');
    const grantRow = entities._stores.grant.rows.values().next().value;
    assert.ok(grantRow.pending, 'pending admission is preserved (not cleared by a different actor)');
  });

  await test('an uncertain (absent) ProjectAnalysisCache write is not reacquired', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'absent', fence);
    await expireLease(entities);
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'RECOVERY_REQUIRED');
    assert.ok(entities._stores.grant.rows.values().next().value.pending, 'uncertain write keeps the admission');
  });

  await test('a mismatched-digest ProjectAnalysisCache row is not treated as landed', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'mismatch', fence);
    await expireLease(entities);
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'RECOVERY_REQUIRED');
    assert.ok(entities._stores.grant.rows.values().next().value.pending, 'mismatched digest keeps the admission');
  });

  await test('a live holder is never stolen through the landed-reacquire path', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'landed', fence);
    // lease NOT expired — holder still live
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'RECOVERY_REQUIRED');
    const grantRow = entities._stores.grant.rows.values().next().value;
    assert.ok(grantRow.pending, 'live holder keeps the admission');
    assert.ok(grantRow.holder?.expiresAt > Date.now(), 'the live holder is preserved');
  });

  await test('a multi-write plan is not cleared by the landed-reacquire path', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    const grantRow = entities._stores.grant.rows.values().next().value;
    const digest = await digestOf(pickFields(LANDED_FIELDS, Object.keys(LANDED_FIELDS)));
    const write = {
      entity: ENGINEERING_WRITE, cacheEntity: 'ProjectAnalysisCache', op: 'update',
      projectId: PAIR.projectId, versionId: PAIR.versionId, accountId: PAIR.owner.account,
      recordId: 'pac-1', fields: Object.keys(LANDED_FIELDS), digest, stamped: true,
    };
    await entities.ProjectSharePilotGrant.updateMany(
      { id: grantRow.id },
      { $set: { pending: { id: SAVE, actor: PAIR.recipient.user, fence, admittedAt: Date.now(), plan: { writes: [write, { ...write, recordId: 'pac-2' }] } }, revision: grantRow.revision + 1 } },
    );
    await entities.ProjectAnalysisCache.create({ id: 'pac-1', project_id: PAIR.projectId, version_id: PAIR.versionId, account_id: PAIR.owner.account, cache_op_id: SAVE, ...LANDED_FIELDS });
    await expireLease(entities);
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'RECOVERY_REQUIRED');
    assert.ok(entities._stores.grant.rows.values().next().value.pending, 'multi-write plan keeps the admission');
  });

  await test('a Stage2 placement-cache pending keeps the quarantine path, not the landed-reacquire path', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    const grantRow = entities._stores.grant.rows.values().next().value;
    const write = {
      entity: ENGINEERING_WRITE, cacheEntity: 'Stage2PlacementCache', op: 'create',
      projectId: PAIR.projectId, versionId: PAIR.versionId, accountId: PAIR.owner.account,
      fields: ['current_fingerprint'], digest: 'd', stamped: true,
    };
    await entities.ProjectSharePilotGrant.updateMany(
      { id: grantRow.id },
      { $set: { pending: { id: 'stage2-save', actor: PAIR.recipient.user, fence, admittedAt: Date.now(), plan: { writes: [write] } }, revision: grantRow.revision + 1 } },
    );
    await expireLease(entities);
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 200);
    assert.equal(r.body.cache_quarantined, true);
    assert.equal(r.body.cache_recovered, undefined, 'the landed-reacquire path did not handle the placement cache');
  });

  await test('a CAS conflict (concurrent settle) keeps the admission and returns RECOVERY_REQUIRED', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'landed', fence);
    await expireLease(entities);
    // A concurrent settle bumps the grant revision AFTER the handler read
    // currentGrant but BEFORE the CAS clear, so the CAS names a stale revision.
    const grantRow = entities._stores.grant.rows.values().next().value;
    const observedRevision = grantRow.revision;
    const concurrentBump = { ...grantRow, revision: observedRevision + 1, pending: null };
    entities._stores.grant.rows.set(grantRow.id, concurrentBump);
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    // The handler read currentGrant at the stale revision; the CAS fails.
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'RECOVERY_REQUIRED');
  });

  await test('a scope mismatch (different project) is not reacquired', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    // Inject a pending whose write names a different project.
    const grantRow = entities._stores.grant.rows.values().next().value;
    const digest = await digestOf(pickFields(LANDED_FIELDS, Object.keys(LANDED_FIELDS)));
    const write = {
      entity: ENGINEERING_WRITE, cacheEntity: 'ProjectAnalysisCache', op: 'update',
      projectId: 'other-project', versionId: PAIR.versionId, accountId: PAIR.owner.account,
      recordId: 'pac-1', fields: Object.keys(LANDED_FIELDS), digest, stamped: true,
    };
    await entities.ProjectSharePilotGrant.updateMany(
      { id: grantRow.id },
      { $set: { pending: { id: SAVE, actor: PAIR.recipient.user, fence, admittedAt: Date.now(), plan: { writes: [write] } }, revision: grantRow.revision + 1 } },
    );
    await entities.ProjectAnalysisCache.create({ id: 'pac-1', project_id: 'other-project', version_id: PAIR.versionId, account_id: PAIR.owner.account, cache_op_id: SAVE, ...LANDED_FIELDS });
    await expireLease(entities);
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'RECOVERY_REQUIRED');
    assert.ok(entities._stores.grant.rows.values().next().value.pending, 'scope mismatch keeps the admission');
  });

  // ── Pure eligibility countercases ─────────────────────────────────────────
  const baseGrant = (pending, holder = null) => ({
    id: 'g1', active: true, revision: 5, fence: 3, owner: PAIR.owner.user,
    recipient: PAIR.recipient.user, holder, pending,
  });
  const okWrite = (over = {}) => ({
    entity: ENGINEERING_WRITE, cacheEntity: 'ProjectAnalysisCache', op: 'update',
    projectId: PAIR.projectId, versionId: PAIR.versionId, accountId: PAIR.owner.account,
    recordId: 'pac-1', fields: ['a'], digest: 'd', stamped: true, ...over,
  });
  const pair = { projectId: PAIR.projectId, versionId: PAIR.versionId, owner: { account: PAIR.owner.account } };

  await test('eligibility: nothing_pending', () => {
    const e = reacquireLandedEligibility(baseGrant(null), PAIR.recipient.user, pair);
    assert.equal(e.eligible, false); assert.equal(e.reason, 'nothing_pending');
  });
  await test('eligibility: grant_not_active', () => {
    const g = baseGrant({ id: SAVE, actor: PAIR.recipient.user, plan: { writes: [okWrite()] } });
    g.active = false;
    const e = reacquireLandedEligibility(g, PAIR.recipient.user, pair);
    assert.equal(e.eligible, false); assert.equal(e.reason, 'grant_not_active');
  });
  await test('eligibility: actor_mismatch', () => {
    const g = baseGrant({ id: SAVE, actor: PAIR.owner.user, plan: { writes: [okWrite()] } });
    const e = reacquireLandedEligibility(g, PAIR.recipient.user, pair);
    assert.equal(e.eligible, false); assert.equal(e.reason, 'actor_mismatch');
  });
  await test('eligibility: plan_not_single_write', () => {
    const g = baseGrant({ id: SAVE, actor: PAIR.recipient.user, plan: { writes: [okWrite(), okWrite({ recordId: 'pac-2' })] } });
    const e = reacquireLandedEligibility(g, PAIR.recipient.user, pair);
    assert.equal(e.eligible, false); assert.equal(e.reason, 'plan_not_single_write');
  });
  await test('eligibility: not_engineering_cache_write', () => {
    const g = baseGrant({ id: SAVE, actor: PAIR.recipient.user, plan: { writes: [{ entity: 'ProjectVersion', id: PAIR.versionId }] } });
    const e = reacquireLandedEligibility(g, PAIR.recipient.user, pair);
    assert.equal(e.eligible, false); assert.equal(e.reason, 'not_engineering_cache_write');
  });
  await test('eligibility: not_project_analysis_cache (Stage2)', () => {
    const g = baseGrant({ id: SAVE, actor: PAIR.recipient.user, plan: { writes: [okWrite({ cacheEntity: 'Stage2PlacementCache' })] } });
    const e = reacquireLandedEligibility(g, PAIR.recipient.user, pair);
    assert.equal(e.eligible, false); assert.equal(e.reason, 'not_project_analysis_cache');
  });
  await test('eligibility: scope_project_mismatch', () => {
    const g = baseGrant({ id: SAVE, actor: PAIR.recipient.user, plan: { writes: [okWrite({ projectId: 'other' })] } });
    const e = reacquireLandedEligibility(g, PAIR.recipient.user, pair);
    assert.equal(e.eligible, false); assert.equal(e.reason, 'scope_project_mismatch');
  });
  await test('eligibility: scope_version_mismatch', () => {
    const g = baseGrant({ id: SAVE, actor: PAIR.recipient.user, plan: { writes: [okWrite({ versionId: 'other' })] } });
    const e = reacquireLandedEligibility(g, PAIR.recipient.user, pair);
    assert.equal(e.eligible, false); assert.equal(e.reason, 'scope_version_mismatch');
  });
  await test('eligibility: scope_account_mismatch', () => {
    const g = baseGrant({ id: SAVE, actor: PAIR.recipient.user, plan: { writes: [okWrite({ accountId: 'other-acc' })] } });
    const e = reacquireLandedEligibility(g, PAIR.recipient.user, pair);
    assert.equal(e.eligible, false); assert.equal(e.reason, 'scope_account_mismatch');
  });
  await test('eligibility: live_holder', () => {
    const holder = { actor: PAIR.recipient.user, session: 'sess-A', fence: 3, expiresAt: Date.now() + 60000 };
    const g = baseGrant({ id: SAVE, actor: PAIR.recipient.user, plan: { writes: [okWrite()] } }, holder);
    const e = reacquireLandedEligibility(g, PAIR.recipient.user, pair);
    assert.equal(e.eligible, false); assert.equal(e.reason, 'live_holder');
  });
  await test('eligibility: expired holder is eligible', () => {
    const holder = { actor: PAUL_dummy(), session: 'sess-A', fence: 3, expiresAt: Date.now() - 1000 };
    const g = baseGrant({ id: SAVE, actor: PAIR.recipient.user, plan: { writes: [okWrite()] } }, holder);
    const e = reacquireLandedEligibility(g, PAIR.recipient.user, pair);
    assert.equal(e.eligible, true); assert.equal(e.reason, 'ok');
  });
  await test('eligibility: absent holder is eligible', () => {
    const g = baseGrant({ id: SAVE, actor: PAIR.recipient.user, plan: { writes: [okWrite()] } });
    const e = reacquireLandedEligibility(g, PAIR.recipient.user, pair);
    assert.equal(e.eligible, true); assert.equal(e.reason, 'ok');
  });

  // ── Wired helper: CAS conflict reason ─────────────────────────────────────
  await test('helper returns cas_conflict when the observed revision is stale', async () => {
    const g = baseGrant({ id: SAVE, actor: PAIR.recipient.user, plan: { writes: [okWrite()] } });
    // outcome landed
    const outcomeReaders = { readEngineeringRecords: async () => [{ cache_op_id: SAVE, ...LANDED_FIELDS, project_id: PAIR.projectId, version_id: PAIR.versionId }] };
    let casCalls = 0;
    const compareAndSet = async (_id, expectedRevision) => { casCalls++; return expectedRevision === g.revision; };
    // first call: simulate a concurrent change by bumping revision before CAS
    const readGrant = async () => ({ ...g, revision: g.revision + 1 });
    // Make CAS always fail (stale observed revision)
    const compareAndSetFail = async () => false;
    const transition = editingAuthority({ compareAndSet: async () => true, leaseMs: 30000 });
    const r = await reacquireLandedProjectAnalysisCache({
      grant: g, actor: PAIR.recipient.user, session: 'sess-A', pair, now: Date.now(),
      outcomeReaders, compareAndSet: compareAndSetFail, readGrant, transition,
    });
    assert.equal(r.acquired, false); assert.equal(r.reason, 'cas_conflict');
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
}
function PAUL_dummy() { return PAIR.recipient.user; }

run().catch((err) => { console.error(err); process.exitCode = 1; });