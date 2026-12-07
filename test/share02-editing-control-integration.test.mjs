import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';
import { joinDesignAutosave, saveCompletedPlan } from '../src/components/room/bass/optimiserPlan/completedPlanSave.js';
import { authoriseSharedEngineeringRead, resolveSharedEvidenceRead } from '../base44/shared/sharedProjectAuthority.js';
import { resolveDocumentAccess } from '../base44/shared/controlledDocumentWrite.js';
import { reconcileSharedSave } from '../src/components/state/sharedSaveOutcome.js';
import { readIssuedDocumentRecords } from '../base44/shared/issuedDocumentRead.js';
import { admitSharedPublication } from '../base44/shared/sharedEngineeringPublication.js';
import { findPublication } from '../base44/shared/publishedEngineeringRead.js';
import { resolveWorkflowStatus, WORKFLOW_STATE } from '../src/components/documentWorkflow/documentWorkflowStatus.js';
import { deriveNoChangeReceipt, stampCompletion } from '../src/components/room/bass/optimiserPlan/adiCompletion.js';

// ── Mock entity store ──────────────────────────────────────────────────────
// A lightweight in-memory store that mimics the Base44 service-role entity API:
// filter, create, update, updateMany. Each entity is a Map keyed by id.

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
              const rv = row[k];
              return rv != null && String(rv) > String(v.$gt);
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
        rows.set(id, row);
        return row;
      },
      async update(id, patch) {
        const row = rows.get(id);
        if (!row) throw new Error('not found');
        const updated = { ...row, ...patch, updated_date: new Date().toISOString() };
        rows.set(id, updated);
        return updated;
      },
      async updateMany(query, op) {
        let count = 0;
        for (const [id, row] of rows.entries()) {
          if (Object.entries(query).every(([k, v]) => (v && typeof v === 'object' && Object.hasOwn(v, '$ne') ? row[k] !== v.$ne : row[k] === v))) {
            const updated = { ...row, ...op.$set, updated_date: new Date().toISOString() };
            // revision should increment, not be overwritten by $set if both present
            if (op.$set.revision !== undefined) updated.revision = op.$set.revision;
            rows.set(id, updated);
            count++;
          }
        }
        return { updated: count };
      },
    };
    return { api, rows };
  }

  const grant = makeEntity();
  const project = makeEntity();
  const version = makeEntity();
  const account = makeEntity();
  const membership = makeEntity();
  const user = makeEntity();
  const systemConfig = makeEntity();
  const assetExport = makeEntity();

  return {
    ProjectSharePilotGrant: grant.api,
    Project: project.api,
    ProjectVersion: version.api,
    Account: account.api,
    AccountMembership: membership.api,
    User: user.api,
    SystemConfig: systemConfig.api,
    ProjectAssetExport: assetExport.api,
    _stores: { grant, project, version, account, membership, user, systemConfig },
  };
}

// ── Shared pilot-pair fixtures ──────────────────────────────────────────────
// These must match the hardcoded PILOT_PAIRS in handler.js (pair 0 = SHARE-01).
const PAIR = {
  projectId: '6b0eaa28633190ecc40e3f2d',
  versionId: '6b0eaa30e7b3ff56f149d0b6',
  owner: { user: '6a1166c68ddc81e5ea2cdf6c', account: '6a2690efdfb8492ee7facc01', role: 'admin' },
  recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
};

function makeSession(userId) {
  return { id: userId, role: userId === PAIR.owner.user ? 'admin' : 'user', email: `${userId}@test`, account_id: userId === PAIR.owner.user ? PAIR.owner.account : PAIR.recipient.account };
}

function makeRequest(body) {
  return new Request('https://app/functions/projectSharePilot', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function setupStore(entities) {
  // SystemConfig with pilot enabled
  await entities.SystemConfig.create({ id: 'cfg-1', share_pilot_enabled: true, sharedEditingEnabled: true, share03_creation_claimed: true });

  // Owner account + membership + user
  await entities.Account.create({ id: PAIR.owner.account, name: 'Internal Test', status: 'active', soundproof_eligible: true, account_type: 'admin', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: new Date(Date.now() + 86400000).toISOString() });
  await entities.User.create({ id: PAIR.owner.user, role: 'admin', account_id: PAIR.owner.account, is_verified: true, disabled: false, soundproof_access_enabled: true });

  // Recipient account + membership + user
  await entities.Account.create({ id: PAIR.recipient.account, name: 'Artcoustic', status: 'active', soundproof_eligible: true, account_type: 'dealer', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: new Date(Date.now() + 86400000).toISOString() });
  await entities.User.create({ id: PAIR.recipient.user, role: 'user', account_id: PAIR.recipient.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await entities.AccountMembership.create({ id: PAIR.recipient.membership, user_id: PAIR.recipient.user, account_id: PAIR.recipient.account, email: 'recip@test', status: 'active', access_level: 'FULL_ACCESS', membership_role: 'dealer_admin' });

  // Project + version
  await entities.Project.create({ id: PAIR.projectId, controlled_save: true, name: 'James Ellaway', account_id: PAIR.owner.account, active_version_id: PAIR.versionId, status: 'active', dolby_config: '5.1.4', room_length: 5, room_width: 4 });
  await entities.ProjectVersion.create({ id: PAIR.versionId, controlled_save: true, project_id: PAIR.projectId, account_id: PAIR.owner.account, version_number: 1, version_name: 'V1', design_state: { subwooferInstances: [] } });
}

async function createGrant(entities) {
  // Create the grant record directly in the mock store. The handler's grant
  // action has a pair-1-only creation guard, so we bypass it by inserting the
  // record directly. This tests the editing actions independently.
  const scope = {
    project_id: PAIR.projectId,
    version_id: PAIR.versionId,
    owner_account_id: PAIR.owner.account,
    owner_user_id: PAIR.owner.user,
    recipient_account_id: PAIR.recipient.account,
    recipient_user_id: PAIR.recipient.user,
  };
  await entities.ProjectSharePilotGrant.create({
    ...scope, active: true, generation: 0, revision: 0, fence: 0, holder: null, pending: null,
  });
}

// ── Tests ────────────────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (err) { failed++; console.error(`  ✗ ${name}: ${err.message}`); throw err; }
}

async function run() {
  await test('cutover is owner-only, dormant, revision-checked and recoverable after a partial write', async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const p = entities._stores.project.rows.get(PAIR.projectId);
    const v = entities._stores.version.rows.get(PAIR.versionId);
    delete p.controlled_save;
    v.controlled_save = false;
    const call = async (body, actor = PAIR.owner.user, opts = {}) => handlePilot(
      makeRequest({ project_id: PAIR.projectId, ...body }),
      { enabled: true, controlledSaveCutoverEnabled: true, authenticate: async () => makeSession(actor), service: () => entities, ...opts },
    );
    const activate = { action: 'activate_controlled_save', project_revision: p.updated_date, version_revision: v.updated_date };
    const statusAction = { action: 'controlled_save_status' };
    assert.equal((await call(statusAction, PAIR.recipient.user)).status, 403);
    assert.equal((await call({ ...statusAction, project_id: 'unrelated-project' })).status, 403);
    const initial = await (await call(statusAction)).json();
    assert.equal(initial.version_revision, v.updated_date);
    assert.equal(initial.project_revision, p.updated_date);
    assert.equal(initial.can_activate, true);
    assert.equal(initial.sharing_active, true);
    assert.equal((await (await call(statusAction, PAIR.owner.user, { controlledSaveCutoverEnabled: false })).json()).can_activate, false);
    assert.equal((await (await call(statusAction, PAIR.owner.user, { sharedEditingEnabled: true })).json()).can_activate, false);

    assert.equal((await call(activate, PAIR.recipient.user)).status, 403);
    assert.equal((await call(activate, PAIR.owner.user, { controlledSaveCutoverEnabled: false })).status, 403);
    assert.equal((await call(activate, PAIR.owner.user, { sharedEditingEnabled: true })).status, 403);
    assert.equal((await call({ ...activate, project_revision: 'invalid' })).status, 409);
    const updateVersion = entities.ProjectVersion.updateMany;
    entities.ProjectVersion.updateMany = async () => { throw Error('response lost'); };
    const partial = await call(activate);
    assert.equal(partial.status, 409);
    const state = await partial.json();
    assert.equal(state.project_controlled, true);
    assert.equal(state.version_controlled, false);
    const blocked = await call({ action: 'acquire', session: 'first' }, PAIR.owner.user, { sharedEditingEnabled: true });
    assert.equal((await blocked.json()).error, 'CONTROLLED_SAVE_NOT_READY');
    const read = await call({ action: 'read_shared' }, PAIR.recipient.user);
    assert.equal(read.status, 200);
    entities.ProjectVersion.updateMany = updateVersion;
    const retry = { ...activate, project_revision: state.project_revision, version_revision: state.version_revision };
    const completed = await call(retry);
    assert.equal(completed.status, 200);
    assert.equal((await completed.json()).controlled_save_ready, true);
    assert.equal((await call({ action: 'acquire', session: 'first' }, PAIR.owner.user, { sharedEditingEnabled: true })).status, 200);
  });

  // TEST 1: Owner can acquire exclusive editing control
  {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const res = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-A' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 200, `acquire should return 200, got ${res.status}: ${JSON.stringify(body)}`);
    assert.equal(body.acquired, true);
    assert.equal(typeof body.fence, 'number');
    assert.ok(body.expiresAt, 'acquire should return an expiresAt');
    console.log('  TEST 1 PASSED: owner acquires exclusive editing control');
  }

  // TEST 2: Second user gets IN_USE when project is already being edited
  {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    // Owner acquires first
    await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-A' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    // Recipient tries to acquire
    const res = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-B' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 409);
    assert.equal(body.error, 'IN_USE');
    assert.ok(body.holder, 'IN_USE response should include current holder');
    console.log('  TEST 2 PASSED: second editor gets IN_USE when project is being edited');
  }

  // TEST 3: Holder can release editing control
  {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const acqRes = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-A' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    const acqBody = await acqRes.json();
    const fence = acqBody.fence;
    const res = await handlePilot(makeRequest({ action: 'release', project_id: PAIR.projectId, session: 'sess-A', fence }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.released, true);
    // After release, a new acquire should succeed
    const acq2 = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-B' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    assert.equal(acq2.status, 200);
    console.log('  TEST 3 PASSED: holder releases editing control, new editor can acquire');
  }

  // TEST 4: Authorised save through editing control succeeds and persists
  {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const acqRes = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-A' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const acqBody = await acqRes.json();
    const fence = acqBody.fence;
    // Read current version updated_date
    const version = entities._stores.version.rows.get(PAIR.versionId);
    const res = await handlePilot(makeRequest({
      action: 'save', project_id: PAIR.projectId, session: 'sess-A', fence,
      save_id: 'save-1',
      changes: { design_state: { subwooferInstances: [{ id: 'sub1', model: 'sub3-12' }] } },
      revision: version.updated_date,
    }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 200, `save should return 200, got ${res.status}: ${JSON.stringify(body)}`);
    assert.equal(body.saved, true);
    assert.equal(body.save_id, 'save-1');
    // Verify the design_state was actually written
    const updatedVersion = entities._stores.version.rows.get(PAIR.versionId);
    assert.ok(updatedVersion.design_state.subwooferInstances.find(s => s.id === 'sub1'), 'design_state should contain the new subwoofer');
    // Verify attribution was stamped
    assert.equal(updatedVersion.design_state._sharedEditBy, PAIR.recipient.user, 'attribution should be stamped in design_state');
    console.log('  TEST 4 PASSED: authorised save persists design_state and stamps attribution');
  }

  // TEST 5: Save without editing control (no acquire) is denied
  {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const res = await handlePilot(makeRequest({
      action: 'save', project_id: PAIR.projectId, session: 'sess-A', fence: 0,
      save_id: 'save-1', changes: { design_state: { test: true } }, revision: entities._stores.version.rows.get(PAIR.versionId).updated_date,
    }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    assert.equal(res.status, 403, 'save without acquire should be denied');
    console.log('  TEST 5 PASSED: save without editing control is denied');
  }

  // TEST 6: holder reports current editing state
  {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    // Before acquire: holder is null
    const res0 = await handlePilot(makeRequest({ action: 'holder', project_id: PAIR.projectId }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    const body0 = await res0.json();
    assert.equal(res0.status, 200);
    assert.equal(body0.holder, null);
    // After acquire: holder shows the actor
    await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-A' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    const res1 = await handlePilot(makeRequest({ action: 'holder', project_id: PAIR.projectId }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body1 = await res1.json();
    assert.equal(res1.status, 200);
    assert.ok(body1.holder, 'holder should be present after acquire');
    assert.equal(body1.holder.actor, PAIR.owner.user);
    console.log('  TEST 6 PASSED: holder reports current editing state');
  }

  // TEST 7: Owner can revoke, which deactivates editing and sharing
  {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    // Acquire first
    await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-A' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    // Owner revokes
    const res = await handlePilot(makeRequest({ action: 'revoke', project_id: PAIR.projectId }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.active, false);
    // After revoke, acquire should be denied
    const acq = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-C' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    assert.equal(acq.status, 403);
    console.log('  TEST 7 PASSED: owner revoke deactivates editing and sharing');
  }

  // TEST 8: Stale revision is rejected
  {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const acqRes = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-A' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const fence = (await acqRes.json()).fence;
    // Send a deliberately wrong revision
    const res = await handlePilot(makeRequest({
      action: 'save', project_id: PAIR.projectId, session: 'sess-A', fence,
      save_id: 'save-stale',
      changes: { design_state: { test: true } },
      revision: '2000-01-01T00:00:00.000Z', // very old
    }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.error, 'STALE_REVISION');
    console.log('  TEST 8 PASSED: stale revision is rejected before admission');
  }

  // TEST 9: Renew extends the lease
  {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const acqRes = await handlePilot(makeRequest({ action: 'acquire', project_id: PAIR.projectId, session: 'sess-A' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    const acqBody = await acqRes.json();
    const fence = acqBody.fence;
    const res = await handlePilot(makeRequest({ action: 'renew', project_id: PAIR.projectId, session: 'sess-A', fence }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.owner.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.renewed, true);
    assert.ok(body.expiresAt >= acqBody.expiresAt, 'renewed expiresAt should be at least as late as acquired');
    console.log('  TEST 9 PASSED: renew extends the editing lease');
  }

  // TEST 10: Existing read_shared still works (no regression)
  {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const res = await handlePilot(makeRequest({ action: 'read_shared', project_id: PAIR.projectId }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.project.id, PAIR.projectId);
    assert.equal(body.version.id, PAIR.versionId);
    console.log('  TEST 10 PASSED: existing read_shared still works');
  }

  // TEST 11: Existing list still works (no regression)
  {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const res = await handlePilot(makeRequest({ action: 'list' }), {
      enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(PAIR.recipient.user), service: () => entities,
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.projects.length, 1);
    assert.equal(body.projects[0].id, PAIR.projectId);
    console.log('  TEST 11 PASSED: existing list still works');
  }

  await test("canonical ADI saves once through the shared gateway and is restricted by the grant", async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const ids = { projectId: PAIR.projectId, versionId: PAIR.versionId };
    const recipient = PAIR.recipient.user;
    const call = (body, userId = recipient) => handlePilot(
      makeRequest({ project_id: ids.projectId, ...body }),
      { enabled: true, sharedEditingEnabled: true, authenticate: async () => makeSession(userId), service: () => entities },
    );
    const read = async () => {
      const response = await call({ action: "read_shared" });
      assert.equal(response.status, 200);
      return await response.json();
    };
    const session = "adi-test-session";
    const acquire = await call({ action: "acquire", session });
    assert.equal(acquire.status, 200);
    const { fence } = await acquire.json();
    const plan = stampCompletion({
      ...ids, terminalOutcome: "no_useful_improvement", recordKind: "run_evidence",
      designFingerprint: "current-design", resultFingerprint: "current-result",
      run: { runId: "shared-adi", startedAt: "2026-12-07T10:00:00Z" },
    }, { outcome: "no_useful_improvement" });
    let before;
    let writes = 0;
    let writeBytes;
    let readBytes;
    const size = data => Buffer.byteLength(JSON.stringify(data));
    const args = {
      ...ids, plan, current: () => true,
      readVersion: async () => {
        const evidence = await read();
        readBytes = size(evidence);
        before = evidence.version;
        return before;
      },
      writePlan: async optimiser_plan => {
        writes++;
        const body = {
          action: "save", project_id: ids.projectId, session, fence, save_id: "adi-canonical",
          revision: before.updated_date,
          changes: { design_state: { ...before.design_state, optimiser_plan } },
        };
        writeBytes = size(body);
        const saved = await call(body);
        assert.equal(saved.status, 200, JSON.stringify(await saved.json()));
      },
    };
    await saveCompletedPlan(args);
    assert.equal((await saveCompletedPlan(args)).reused, true);
    assert.equal(writes, 1);
    const release = await call({ action: "release", session, fence });
    assert.equal(release.status, 200);
    const { version: reopened } = await read();
    assert.equal(reopened.account_id, PAIR.owner.account);
    const { optimiser_plan, _sharedEditBy, _sharedEditAt, _sharedEditOperationId, ...state } = reopened.design_state;
    assert.deepEqual(state.subwooferInstances, []);
    assert.equal(state.splConfig?.bassAdiReceipt, undefined);
    assert.equal(deriveNoChangeReceipt(optimiser_plan, ids).status, "no-changes");
    assert.deepEqual(optimiser_plan, plan);
    assert.equal((await call({ action: "read_shared" }, "outside-account")).status, 403);
    console.log("Shared fixture JSON bytes", { canonicalResult: size(plan), version: size(reopened), write: writeBytes, read: readBytes });

    const secondSession = "adi-expiring-session";
    const second = await call({ action: "acquire", session: secondSession });
    assert.equal(second.status, 200);
    const expiredFence = (await second.json()).fence;
    const grant = [...entities._stores.grant.rows.values()][0];
    grant.holder.expiresAt = Date.now() - 1000;
    const deniedBody = {
      action: "save", session: secondSession, fence: expiredFence, save_id: "adi-denied",
      revision: reopened.updated_date,
      changes: { design_state: { ...reopened.design_state, optimiser_plan: null } },
    };
    assert.equal((await call(deniedBody)).status, 403);
    assert.equal((await call({ action: "revoke" }, PAIR.owner.user)).status, 200);
    assert.equal((await call(deniedBody)).status, 403);
    assert.equal((await call({ action: "read_shared" })).status, 403);
    const final = entities._stores.version.rows.get(ids.versionId);
    assert.deepEqual(final.design_state.optimiser_plan, plan);
  });

  await test("delayed ADI autosave, occupied publication, exact cold read and renewed editing", async () => {
    const entities = createStore();
    await setupStore(entities);
    await createGrant(entities);
    const { projectId, versionId } = PAIR;
    const actor = PAIR.recipient.user;
    const session = "overlap-test";
    const call = (body) => handlePilot(makeRequest({ project_id: projectId, ...body }), {
      enabled: true, sharedEditingEnabled: true,
      authenticate: async () => makeSession(actor), service: () => entities,
    });
    const readVersion = async () => {
      const response = await call({ action: "read_shared" });
      assert.equal(response.status, 200);
      return (await response.json()).version;
    };
    const engineeringFingerprint = "eng:already-published";
    const bassFingerprint = "cal:current";
    const initial = entities._stores.version.rows.get(versionId);
    initial.published_fingerprint = engineeringFingerprint;
    const publication = {
      engineering_fingerprint: engineeringFingerprint,
      report_snapshot: { report_project: { project_id: projectId, version_id: versionId } },
      provenance: { bass_fingerprint: bassFingerprint },
    };
    const cache = { engineering_publications: { [engineeringFingerprint]: publication } };
    const acquired = await call({ action: "acquire", session });
    assert.equal(acquired.status, 200);
    const { fence } = await acquired.json();
    const plan = stampCompletion({
      projectId, versionId, terminalOutcome: "trade_off", recordKind: "run_evidence",
      designFingerprint: bassFingerprint, resultFingerprint: bassFingerprint,
      run: { runId: "overlapping-run", startedAt: "2026-12-07T10:00:00Z" },
    }, { outcome: "trade_off" });

    const versionApi = entities.ProjectVersion;
    const updateMany = versionApi.updateMany.bind(versionApi);
    const enteredWrite = Promise.withResolvers();
    const finishWrite = Promise.withResolvers();
    let writes = 0;
    versionApi.updateMany = async (query, operation) => {
      writes++;
      enteredWrite.resolve();
      await finishWrite.promise;
      return updateMany(query, operation);
    };
    const bucket = {};
    const base = await readVersion();
    const autosave = joinDesignAutosave(bucket, () => call({
      action: "save", session, fence, save_id: "reconciliation-autosave", revision: base.updated_date,
      changes: { design_state: { ...base.design_state, optimiser_plan: plan } },
    }));
    await enteredWrite.promise;
    const grant = [...entities._stores.grant.rows.values()][0];
    const pending = grant.pending;
    assert.ok(pending?.id, "autosave must be admitted before the version update is released");
    assert.equal(pending.fence, fence);
    const refused = await admitSharedPublication(entities, {
      shared: await authoriseSharedEngineeringRead(entities, makeSession(actor), projectId, versionId),
      actor, editSession: session, fence, fingerprint: engineeringFingerprint,
      sharedEditingEnabled: true, newSaveId: "overlapping-publication",
    });
    assert.deepEqual(refused, { status: "denied", code: "RECOVERY_REQUIRED" });
    assert.deepEqual((await entities.ProjectSharePilotGrant.filter({ id: grant.id }))[0].pending, pending);
    const joined = joinDesignAutosave(bucket, () => assert.fail("ADI must join the admitted autosave"));
    assert.equal(joined, autosave);
    finishWrite.resolve();
    assert.equal((await joined).status, 200);
    const readAction = async action => {
      const response = await call({ action });
      assert.equal(response.status, 200);
      return response.json();
    };
    const verify = (overrides = {}) => reconcileSharedSave({
      projectId, fence, saveId: "reconciliation-autosave", revision: base.updated_date,
      readDesign: () => readAction("read_shared"),
      readHolder: () => readAction("holder"),
      settle: async () => assert.fail("already settled"),
      isCurrent: () => true, ...overrides,
    });
    assert.equal((await verify()).saved, true);
    assert.equal(await verify({ fence: fence + 1 }), null);
    assert.equal(await verify({ saveId: "other-operation" }), null);
    assert.equal(await verify({ isCurrent: () => false }), null);
    const recognised = await saveCompletedPlan({
      projectId, versionId, plan, readVersion, current: () => true,
      writePlan: async () => assert.fail("exact saved result must not be written twice"),
    });
    assert.equal(recognised.reused, true);
    assert.equal(writes, 1);
    assert.equal((await call({ action: "release", session, fence })).status, 200);

    const reopened = await readVersion();
    assert.deepEqual(reopened.design_state.optimiser_plan, plan);
    const scope = await authoriseSharedEngineeringRead(entities, makeSession(actor), projectId, versionId);
    assert.equal(scope.version.updated_date, reopened.updated_date);
    const retained = findPublication(cache, scope.version.published_fingerprint);
    assert.equal(retained?.provenance?.bass_fingerprint, plan.completion.resultFingerprint);
    for (const document_type of ["project", "speaker_design", "proposal"]) {
      await entities.ProjectAssetExport.create({
        document_type, project_id: projectId, version_id: versionId, account_id: scope.project.account_id,
        file_uri: "private/" + document_type, source_fingerprints: { engineeringFingerprint },
      });
    }
    const inaccessible = Object.assign(new Error("hidden by owner row policy"), { status: 404 });
    const client = {
      entities: { Project: { get: async () => { throw inaccessible; } } },
      asServiceRole: { entities },
    };
    const request = { project_id: projectId, version_id: versionId };
    const readOptions = { distinguishReadFailure: true };
    const documentScope = await resolveDocumentAccess(client, makeSession(actor), request, false, readOptions);
    assert.equal(documentScope.version.id, scope.version.id);
    assert.equal((await resolveSharedEvidenceRead(entities, makeSession(actor), projectId, versionId)).status, "allowed");
    assert.equal((await resolveSharedEvidenceRead(entities, makeSession(actor), projectId, "other-version")).status, "denied");
    assert.deepEqual(await readIssuedDocumentRecords({ ...documentScope, entities: { ...entities,
      ProjectAssetExport: { filter: async () => [] },
    } }), []);
    const readConfig = entities.SystemConfig.filter;
    entities.SystemConfig.filter = async () => { throw Object.assign(new Error("throttled"), { status: 429 }); };
    try {
      assert.equal((await resolveSharedEvidenceRead(entities, makeSession(actor), projectId, versionId)).status, "unavailable");
      await assert.rejects(resolveDocumentAccess(client, makeSession(actor), request, false, readOptions), { status: 503 });
    } finally {
      entities.SystemConfig.filter = readConfig;
    }
    const readVersionDependency = entities.ProjectVersion.filter;
    entities.ProjectVersion.filter = async () => { throw new Error("version dependency unavailable"); };
    try {
      assert.equal((await resolveSharedEvidenceRead(entities, makeSession(actor), projectId, versionId)).status, "unavailable");
    } finally {
      entities.ProjectVersion.filter = readVersionDependency;
    }
    const exports = await readIssuedDocumentRecords(documentScope);
    assert.equal(exports.length, 3);
    const current = resolveWorkflowStatus({ exports, versionId, engineeringFingerprint: retained.engineering_fingerprint });
    assert.equal(current.technicalReport.state, WORKFLOW_STATE.READY);
    assert.equal(current.clientProposal.state, WORKFLOW_STATE.READY);
    const unavailable = resolveWorkflowStatus({ exports, versionId, engineeringFingerprint: null });
    assert.equal(unavailable.technicalReport.state, WORKFLOW_STATE.VERIFICATION_UNAVAILABLE);
    assert.equal(unavailable.clientProposal.state, WORKFLOW_STATE.VERIFICATION_UNAVAILABLE);

    const nextSession = "cold-reopen";
    const reacquired = await call({ action: "acquire", session: nextSession });
    assert.equal(reacquired.status, 200);
    const next = await reacquired.json();
    assert.ok(next.fence > fence);
    const renewed = await call({ action: "renew", session: nextSession, fence: next.fence });
    assert.equal(renewed.status, 200);
    assert.equal((await renewed.json()).fence, next.fence);
  });

  console.log(`\n${passed}/${passed + failed} tests passed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => { console.error(err); process.exit(1); });
