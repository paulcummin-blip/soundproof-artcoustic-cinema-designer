// ADI Gate 2 — focused tests for the narrow ordinary-reacquire recovery of a
// single admitted ProjectAnalysisCache EngineeringCacheWrite proved landed by the
// existing establishOutcome/readback.
//
// Wired cases exercise the integrated handler `acquire` action; pure countercases
// exercise the guards / candidate predicate directly; helper cases exercise the
// wired recovery with injected fakes. Mirrors the harness in
// share02b-recovery-safety.test.mjs.

import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';
import {
  isProjectAnalysisCacheRecoveryCandidate,
  reacquireLandedGuards,
  reacquireLandedProjectAnalysisCache,
} from '../base44/shared/landedProjectAnalysisCacheReacquire.js';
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

// Inject a pending single ProjectAnalysisCache EngineeringCacheWrite whose landed
// content is (optionally) stored. state: 'landed' | 'absent' | 'mismatch'. The
// write's scope defaults to the bound pair; pass `scope` to override.
async function injectProjectAnalysisCachePending(entities, actor, saveId, fields, state, fence = 1, scope = {}) {
  const grantRow = entities._stores.grant.rows.values().next().value;
  const digest = await digestOf(pickFields(fields, Object.keys(fields)));
  // Honor an explicitly-provided undefined (Object.hasOwn) so missing-scope
  // countercases can be tested; default only when the key is absent.
  const pick = (key, def) => (scope && Object.hasOwn(scope, key) ? scope[key] : def);
  const write = {
    entity: ENGINEERING_WRITE, cacheEntity: 'ProjectAnalysisCache', op: 'update',
    projectId: pick('projectId', PAIR.projectId), versionId: pick('versionId', PAIR.versionId),
    accountId: pick('accountId', PAIR.owner.account),
    recordId: 'pac-1', fields: Object.keys(fields), digest, stamped: true,
  };
  await entities.ProjectSharePilotGrant.updateMany(
    { id: grantRow.id },
    { $set: { pending: { id: saveId, actor, fence, admittedAt: Date.now(), plan: { writes: [write] } }, revision: grantRow.revision + 1 } },
  );
  if (state === 'landed') {
    await entities.ProjectAnalysisCache.create({ id: 'pac-1', project_id: write.projectId, version_id: write.versionId, account_id: write.accountId, cache_op_id: saveId, ...fields });
  } else if (state === 'mismatch') {
    const wrong = Object.fromEntries(Object.keys(fields).map((k) => [k, 'different']));
    await entities.ProjectAnalysisCache.create({ id: 'pac-1', project_id: write.projectId, version_id: write.versionId, account_id: write.accountId, cache_op_id: saveId, ...wrong });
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

async function malformHolderExpiry(entities) {
  const grantRow = entities._stores.grant.rows.values().next().value;
  if (grantRow.holder) {
    await entities.ProjectSharePilotGrant.updateMany(
      { id: grantRow.id },
      { $set: { holder: { ...grantRow.holder, expiresAt: null }, revision: grantRow.revision + 1 } },
    );
  }
}

async function revokeGrant(entities) {
  const grantRow = entities._stores.grant.rows.values().next().value;
  await entities.ProjectSharePilotGrant.updateMany(
    { id: grantRow.id },
    { $set: { active: false, revision: grantRow.revision + 1 } },
  );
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
  // ── Wired: the real eligible case ──────────────────────────────────────────
  await test('ordinary acquire reacquires a proved-landed ProjectAnalysisCache write with a fresh fence', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'landed', fence);
    await expireLease(entities);
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 200, `body=${JSON.stringify(r.body)}`);
    assert.equal(r.body.acquired, true);
    assert.equal(r.body.cache_recovered, true);
    assert.ok(r.body.fence > fence, 'a fresh fence is issued');
    const grantRow = entities._stores.grant.rows.values().next().value;
    assert.equal(grantRow.pending, null, 'the stale pending admission is cleared');
    assert.equal(grantRow.holder?.actor, PAIR.recipient.user, 'a fresh holder is recorded');
    assert.equal(entities._stores.quarantine.rows.size, 0, 'no quarantine marker is written for a ProjectAnalysisCache write');
  });

  // ── Wired protection countercases ─────────────────────────────────────────
  await test('a different actor cannot reacquire (branch owned, no quarantine fall-through)', async () => {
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
    assert.ok(grantRow.pending, 'pending admission is preserved');
    assert.equal(entities._stores.quarantine.rows.size, 0, 'quarantine is not invoked for a ProjectAnalysisCache write');
  });

  await test('a revoked grant cannot be reacquired', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'landed', fence);
    await revokeGrant(entities);
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.ok(r.status >= 400, `expected blocked, got ${r.status}`);
    assert.ok(entities._stores.grant.rows.values().next().value.pending, 'revocation keeps the admission');
  });

  await test('missing scope on the pending write fails closed', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'landed', fence, { accountId: undefined });
    await expireLease(entities);
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'RECOVERY_REQUIRED');
    assert.ok(entities._stores.grant.rows.values().next().value.pending, 'missing scope keeps the admission');
  });

  await test('mismatched scope on the pending write fails closed', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'landed', fence, { projectId: 'other-project' });
    await entities.ProjectAnalysisCache.update('pac-1', { project_id: 'other-project' });
    await expireLease(entities);
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'RECOVERY_REQUIRED');
    assert.ok(entities._stores.grant.rows.values().next().value.pending, 'mismatched scope keeps the admission');
  });

  await test('a live holder is never stolen', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'landed', fence);
    // lease NOT expired
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'RECOVERY_REQUIRED');
    const grantRow = entities._stores.grant.rows.values().next().value;
    assert.ok(grantRow.pending, 'live holder keeps the admission');
    assert.ok(grantRow.holder?.expiresAt > Date.now(), 'the live holder is preserved');
  });

  await test('a present holder with a malformed expiry fails closed', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'landed', fence);
    await malformHolderExpiry(entities);
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'RECOVERY_REQUIRED');
    assert.ok(entities._stores.grant.rows.values().next().value.pending, 'malformed holder expiry keeps the admission');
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

  await test('a CAS conflict (concurrent settle) returns RECOVERY_REQUIRED without quarantine', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { fence } = await acquire(entities, PAIR.recipient.user, 'sess-A');
    await injectProjectAnalysisCachePending(entities, PAIR.recipient.user, SAVE, LANDED_FIELDS, 'landed', fence);
    await expireLease(entities);
    // Wrap the grant updateMany: on the CAS-clear attempt (the first updateMany
    // that sets pending+holder to null), bump the stored revision just before the
    // conditional match so the CAS names a stale revision and matches nothing.
    const grantStore = entities._stores.grant;
    const origUpdateMany = grantStore.api.updateMany;
    let casClearSeen = false;
    grantStore.api.updateMany = async (query, op) => {
      const isCasClear = op?.$set && op.$set.pending === null && op.$set.holder === null && typeof op.$set.revision === 'number';
      if (isCasClear && !casClearSeen) {
        casClearSeen = true;
        for (const row of grantStore.rows.values()) if (row.id === query.id) row.revision = (query.revision ?? 0) + 1;
      }
      return origUpdateMany(query, op);
    };
    const r = await call(entities, PAIR.recipient.user, { action: 'acquire', session: 'sess-A' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'RECOVERY_REQUIRED');
    assert.ok(entities._stores.grant.rows.values().next().value.pending, 'CAS conflict keeps the admission');
    assert.equal(entities._stores.quarantine.rows.size, 0, 'no quarantine fall-through for a ProjectAnalysisCache write');
  });

  await test('a multi-write ProjectAnalysisCache plan is not cleared by this branch', async () => {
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

  await test('a Stage2 placement-cache pending keeps the quarantine path, not this branch', async () => {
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
    assert.equal(r.body.cache_recovered, undefined, 'the landed-reacquire branch did not handle the placement cache');
  });

  // ── Pure: candidate predicate ───────────────────────────────────────────────
  const write = (over = {}) => ({
    entity: ENGINEERING_WRITE, cacheEntity: 'ProjectAnalysisCache', op: 'update',
    projectId: PAIR.projectId, versionId: PAIR.versionId, accountId: PAIR.owner.account,
    recordId: 'pac-1', fields: ['a'], digest: 'd', stamped: true, ...over,
  });
  const grantWith = (writes, actor = PAIR.recipient.user) => ({
    id: 'g1', active: true, revision: 5, fence: 3,
    owner: PAIR.owner.user, recipient: PAIR.recipient.user, holder: null,
    pending: { id: SAVE, actor, fence: 3, admittedAt: 0, plan: { writes } },
  });

  await test('candidate: single ProjectAnalysisCache write', () => {
    assert.equal(isProjectAnalysisCacheRecoveryCandidate(grantWith([write()])), true);
  });
  await test('candidate: Stage2 placement cache is not a candidate', () => {
    assert.equal(isProjectAnalysisCacheRecoveryCandidate(grantWith([write({ cacheEntity: 'Stage2PlacementCache' })])), false);
  });
  await test('candidate: multi-write plan is not a candidate', () => {
    assert.equal(isProjectAnalysisCacheRecoveryCandidate(grantWith([write(), write({ recordId: 'pac-2' })])), false);
  });
  await test('candidate: design save (ProjectVersion) is not a candidate', () => {
    assert.equal(isProjectAnalysisCacheRecoveryCandidate(grantWith([{ entity: 'ProjectVersion', id: PAIR.versionId }])), false);
  });
  await test('candidate: no pending is not a candidate', () => {
    assert.equal(isProjectAnalysisCacheRecoveryCandidate({ ...grantWith([write()]), pending: null }), false);
  });

  // ── Pure: guards ───────────────────────────────────────────────────────────
  const pair = { projectId: PAIR.projectId, versionId: PAIR.versionId, owner: { account: PAIR.owner.account } };
  const baseGrant = (over = {}) => ({ ...grantWith([write()]), ...over });

  await test('guards: ok (absent holder)', () => {
    const e = reacquireLandedGuards(baseGrant(), PAIR.recipient.user, pair, Date.now());
    assert.deepEqual(e, { ok: true, reason: 'ok' });
  });
  await test('guards: ok (expired holder)', () => {
    const e = reacquireLandedGuards(baseGrant({ holder: { actor: PAIR.recipient.user, session: 's', fence: 3, expiresAt: Date.now() - 1 } }), PAIR.recipient.user, pair, Date.now());
    assert.deepEqual(e, { ok: true, reason: 'ok' });
  });
  await test('guards: grant_not_active (revocation)', () => {
    const e = reacquireLandedGuards(baseGrant({ active: false }), PAIR.recipient.user, pair, Date.now());
    assert.deepEqual(e, { ok: false, reason: 'grant_not_active' });
  });
  await test('guards: actor_mismatch', () => {
    const e = reacquireLandedGuards(baseGrant(), PAIR.owner.user, pair, Date.now());
    assert.deepEqual(e, { ok: false, reason: 'actor_mismatch' });
  });
  await test('guards: pair_scope_missing', () => {
    const e = reacquireLandedGuards(baseGrant(), PAIR.recipient.user, { projectId: '', versionId: PAIR.versionId, owner: { account: PAIR.owner.account } }, Date.now());
    assert.deepEqual(e, { ok: false, reason: 'pair_scope_missing' });
  });
  await test('guards: scope_project_mismatch (missing write project)', () => {
    const e = reacquireLandedGuards(grantWith([write({ projectId: undefined })]), PAIR.recipient.user, pair, Date.now());
    assert.deepEqual(e, { ok: false, reason: 'scope_project_mismatch' });
  });
  await test('guards: scope_version_mismatch', () => {
    const e = reacquireLandedGuards(grantWith([write({ versionId: 'other' })]), PAIR.recipient.user, pair, Date.now());
    assert.deepEqual(e, { ok: false, reason: 'scope_version_mismatch' });
  });
  await test('guards: scope_account_mismatch (missing write account)', () => {
    const e = reacquireLandedGuards(grantWith([write({ accountId: undefined })]), PAIR.recipient.user, pair, Date.now());
    assert.deepEqual(e, { ok: false, reason: 'scope_account_mismatch' });
  });
  await test('guards: live_holder', () => {
    const e = reacquireLandedGuards(baseGrant({ holder: { actor: PAIR.recipient.user, session: 's', fence: 3, expiresAt: Date.now() + 60000 } }), PAIR.recipient.user, pair, Date.now());
    assert.deepEqual(e, { ok: false, reason: 'live_holder' });
  });
  await test('guards: holder_expiry_malformed (null)', () => {
    const e = reacquireLandedGuards(baseGrant({ holder: { actor: PAIR.recipient.user, session: 's', fence: 3, expiresAt: null } }), PAIR.recipient.user, pair, Date.now());
    assert.deepEqual(e, { ok: false, reason: 'holder_expiry_malformed' });
  });
  await test('guards: holder_expiry_malformed (string)', () => {
    const e = reacquireLandedGuards(baseGrant({ holder: { actor: PAIR.recipient.user, session: 's', fence: 3, expiresAt: 'soon' } }), PAIR.recipient.user, pair, Date.now());
    assert.deepEqual(e, { ok: false, reason: 'holder_expiry_malformed' });
  });

  // ── Helper-level: post-guard failures return blocked (no fall-through) ─────
  // Build a write whose fields/digest match the readback row so establishOutcome
  // returns 'landed' (unless the case under test is the outcome itself).
  const matchedFields = Object.keys(LANDED_FIELDS);
  const matchedDigest = await digestOf(pickFields(LANDED_FIELDS, matchedFields));
  const matchedWrite = write({ fields: matchedFields, digest: matchedDigest });
  const matchedGrant = () => ({ ...grantWith([matchedWrite]) });
  const landedRow = () => [{ cache_op_id: SAVE, ...LANDED_FIELDS, project_id: PAIR.projectId, version_id: PAIR.versionId }];
  const realTransition = editingAuthority({ compareAndSet: async () => true, leaseMs: 30000 });

  await test('helper: cas_conflict', async () => {
    const g = matchedGrant();
    const r = await reacquireLandedProjectAnalysisCache({
      grant: g, actor: PAIR.recipient.user, session: 's', pair, now: Date.now(),
      outcomeReaders: { readEngineeringRecords: async () => landedRow() },
      compareAndSet: async () => false, readGrant: async () => null, transition: async () => null,
    });
    assert.equal(r.status, 'blocked'); assert.equal(r.reason, 'cas_conflict');
  });
  await test('helper: outcome_uncertain', async () => {
    const g = matchedGrant();
    const r = await reacquireLandedProjectAnalysisCache({
      grant: g, actor: PAIR.recipient.user, session: 's', pair, now: Date.now(),
      outcomeReaders: { readEngineeringRecords: async () => [] },
      compareAndSet: async () => true, readGrant: async () => null, transition: async () => null,
    });
    assert.equal(r.status, 'blocked'); assert.equal(r.reason, 'outcome_uncertain');
  });
  await test('helper: grant_revoked_after_clear', async () => {
    const g = matchedGrant();
    const r = await reacquireLandedProjectAnalysisCache({
      grant: g, actor: PAIR.recipient.user, session: 's', pair, now: Date.now(),
      outcomeReaders: { readEngineeringRecords: async () => landedRow() },
      compareAndSet: async () => true,
      readGrant: async () => ({ ...g, revision: g.revision + 1, pending: null, holder: null, active: false }),
      transition: async () => null,
    });
    assert.equal(r.status, 'blocked'); assert.equal(r.reason, 'grant_revoked_after_clear');
  });
  await test('helper: acquire_retry_failed', async () => {
    const g = matchedGrant();
    const r = await reacquireLandedProjectAnalysisCache({
      grant: g, actor: PAIR.recipient.user, session: 's', pair, now: Date.now(),
      outcomeReaders: { readEngineeringRecords: async () => landedRow() },
      compareAndSet: async () => true,
      readGrant: async () => ({ ...g, revision: g.revision + 1, pending: null, holder: null }),
      transition: async () => ({ status: 'in_use' }),
    });
    assert.equal(r.status, 'blocked'); assert.equal(r.reason, 'acquire_retry_failed');
  });
  await test('helper: acquired on the happy path', async () => {
    const g = matchedGrant();
    const r = await reacquireLandedProjectAnalysisCache({
      grant: g, actor: PAIR.recipient.user, session: 's', pair, now: Date.now(),
      outcomeReaders: { readEngineeringRecords: async () => landedRow() },
      compareAndSet: async () => true,
      readGrant: async () => ({ ...g, revision: g.revision + 1, pending: null, holder: null }),
      transition: realTransition,
    });
    assert.equal(r.status, 'acquired'); assert.ok(r.fence > g.fence);
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
}

run().catch((err) => { console.error(err); process.exitCode = 1; });