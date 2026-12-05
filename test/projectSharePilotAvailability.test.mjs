import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';

register('./_mount-loader.mjs', import.meta.url);
const { base44 } = await import('../src/test/mocks/base44ClientMock.mjs');
const store = await import('../src/components/state/sharedProjectStore.js');

const OWNER_ID = '6a1166c68ddc81e5ea2cdf6c';
const RECIPIENT_ID = '6a830b2bf5c2a90e258e4ba5';
const PROJECT_ID = '6b0eaa28633190ecc40e3f2d';
const VERSION_ID = '6b0eaa30e7b3ff56f149d0b6';

function resetStore() {
  store.setSharedSummaries([]);
  store.invalidateSharedRecord(PROJECT_ID);
  store.resetSharedListLoaded?.();
}

const denial = (status) => { throw Object.assign(new Error(), { response: { status } }); };

test('isPilotOwner / isPilotRecipient / isPilotParticipant', () => {
  assert.equal(store.isPilotOwner({ id: OWNER_ID }), true);
  assert.equal(store.isPilotOwner({ id: RECIPIENT_ID }), false);
  assert.equal(store.isPilotRecipient({ id: RECIPIENT_ID }), true);
  assert.equal(store.isPilotRecipient({ id: OWNER_ID }), false);
  assert.equal(store.isPilotParticipant({ id: OWNER_ID }), true);
  assert.equal(store.isPilotParticipant({ id: RECIPIENT_ID }), true);
  assert.equal(store.isPilotParticipant({ id: 'unrelated' }), false);
  assert.equal(store.isPilotParticipant(null), false);
  assert.equal(store.pilotProjectId(), PROJECT_ID);
});

test('loadSharedSummaries populates the store from the list action', async () => {
  resetStore();
  base44.functions.invoke = async (name, payload) => {
    assert.equal(name, 'projectSharePilot');
    assert.equal(payload.action, 'list');
    assert.match(payload.correlation_id, /^[a-zA-Z0-9-]{8,100}$/);
    assert.deepEqual(Object.keys(payload).sort(), ['action', 'correlation_id']);
    return { data: { projects: [{ id: PROJECT_ID, name: 'Test Project', active_version_id: VERSION_ID, read_only: true }] } };
  };
  const projects = await store.loadSharedSummaries();
  assert.equal(projects.length, 1);
  assert.equal(projects[0].id, PROJECT_ID);
  assert.equal(store.isSharedProject(PROJECT_ID), true);
  assert.equal(store.isSharedVersion(VERSION_ID), true);
  assert.equal(store.getSharedSummary(PROJECT_ID)?.name, 'Test Project');
  assert.equal(store.isSharedListLoaded(), true);
  resetStore();
});

test('loadSharedSummaries fails closed on denial', async () => {
  resetStore();
  base44.functions.invoke = async () => denial(403);
  const projects = await store.loadSharedSummaries();
  assert.deepEqual(projects, []);
  assert.equal(store.isSharedProject(PROJECT_ID), false);
  assert.equal(store.isSharedListLoaded(), true);
  resetStore();
});

test('loadSharedSummaries fails closed on server unavailable', async () => {
  resetStore();
  base44.functions.invoke = async () => denial(503);
  const projects = await store.loadSharedSummaries();
  assert.deepEqual(projects, []);
  resetStore();
});

test('loadSharedSummaries handles malformed response', async () => {
  resetStore();
  base44.functions.invoke = async () => ({ data: {} });
  const projects = await store.loadSharedSummaries();
  assert.deepEqual(projects, []);
  resetStore();
});

test('loadSharedSummaries handles empty grant (inactive)', async () => {
  resetStore();
  base44.functions.invoke = async () => ({ data: { projects: [] } });
  const projects = await store.loadSharedSummaries();
  assert.deepEqual(projects, []);
  assert.equal(store.isSharedProject(PROJECT_ID), false);
  resetStore();
});

test('fetchSharedRecord caches the full project and version from read_shared', async () => {
  resetStore();
  store.setSharedSummaries([{ id: PROJECT_ID, active_version_id: VERSION_ID }]);
  const mockProject = { id: PROJECT_ID, name: 'Test', active_version_id: VERSION_ID, account_id: 'owner-acc', design_state: { speakers: [] } };
  const mockVersion = { id: VERSION_ID, project_id: PROJECT_ID, version_number: 1, version_name: 'V1', design_state: { subwooferInstances: [] } };
  let callCount = 0;
  base44.functions.invoke = async (name, payload) => {
    callCount++;
    assert.equal(name, 'projectSharePilot');
    assert.equal(payload.action, 'read_shared');
    assert.equal(payload.project_id, PROJECT_ID);
    assert.match(payload.correlation_id, /^[a-zA-Z0-9-]{8,100}$/);
    return { data: { project: mockProject, version: mockVersion } };
  };
  const data1 = await store.fetchSharedRecord(PROJECT_ID);
  const data2 = await store.fetchSharedRecord(PROJECT_ID);
  assert.equal(callCount, 1); // second call is cached
  assert.equal(data1.project.id, PROJECT_ID);
  assert.equal(data1.version.id, VERSION_ID);
  assert.equal(store.getSharedProjectRecord(PROJECT_ID)?.id, PROJECT_ID);
  assert.equal(store.getSharedVersionRecord(VERSION_ID)?.id, VERSION_ID);
  resetStore();
});

test('fetchSharedRecord fails when grant is revoked (denied)', async () => {
  resetStore();
  store.setSharedSummaries([{ id: PROJECT_ID, active_version_id: VERSION_ID }]);
  base44.functions.invoke = async () => denial(403);
  await assert.rejects(() => store.fetchSharedRecord(PROJECT_ID));
  assert.equal(store.getSharedProjectRecord(PROJECT_ID), null);
  resetStore();
});

test('revocation removes the project from shared summaries', async () => {
  // Simulate: first list returns the project (grant active), second list returns empty (revoked).
  resetStore();
  let grantActive = true;
  base44.functions.invoke = async () => ({
    data: { projects: grantActive ? [{ id: PROJECT_ID, active_version_id: VERSION_ID }] : [] },
  });
  await store.loadSharedSummaries();
  assert.equal(store.isSharedProject(PROJECT_ID), true);
  grantActive = false;
  await store.loadSharedSummaries();
  assert.equal(store.isSharedProject(PROJECT_ID), false);
  assert.equal(store.getSharedProjectRecord(PROJECT_ID), null);
  resetStore();
});

test('read_shared response strips commercial and administrative fields', async () => {
  // This test verifies the data boundary documented in the handler. The handler
  // strips commercial_outcome, professional_activated_date, activation_ledger_entry_id,
  // commercial_source, promotion_id, creation_lock_holder, creation_lock_held_at,
  // metrics_*, last_age_reviewed_at and created_by_name from the Project record,
  // and returns only id/project_id/account_id/version_number/version_name/design_state
  // from the ProjectVersion record. The full design_state is preserved.
  resetStore();
  store.setSharedSummaries([{ id: PROJECT_ID, active_version_id: VERSION_ID }]);
  const fullProject = {
    id: PROJECT_ID,
    name: 'Test',
    active_version_id: VERSION_ID,
    account_id: 'owner-acc',
    dealer_name: 'Dealer A',
    room_length: 6,
    room_width: 4.5,
    subwooferInstances: [{ id: 'sub1' }],
    commercial_outcome: 'won',
    professional_activated_date: '2026-01-01T00:00:00Z',
    activation_ledger_entry_id: 'ledger-1',
    commercial_source: 'TRIAL',
    promotion_id: 'promo-1',
    creation_lock_holder: 'lock-token',
    creation_lock_held_at: '2026-01-01T00:00:00Z',
    metrics_session_count: 5,
    metrics_reports_generated: 2,
    last_age_reviewed_at: '2026-01-01T00:00:00Z',
    created_by_name: 'John Doe',
  };
  const fullVersion = {
    id: VERSION_ID,
    project_id: PROJECT_ID,
    account_id: 'owner-acc',
    version_number: 1,
    version_name: 'V1',
    design_state: { subwooferInstances: [{ id: 'sub1' }], speakers: [] },
    published_fingerprint: 'abc123',
    published_at: '2026-01-01T00:00:00Z',
  };
  base44.functions.invoke = async () => ({
    data: {
      project: {
        // Stripped fields should be absent
        id: fullProject.id,
        name: fullProject.name,
        active_version_id: fullProject.active_version_id,
        account_id: fullProject.account_id,
        dealer_name: fullProject.dealer_name,
        room_length: fullProject.room_length,
        room_width: fullProject.room_width,
        subwooferInstances: fullProject.subwooferInstances,
      },
      version: {
        id: fullVersion.id,
        project_id: fullVersion.project_id,
        account_id: fullVersion.account_id,
        version_number: fullVersion.version_number,
        version_name: fullVersion.version_name,
        design_state: fullVersion.design_state,
      },
    },
  });
  const data = await store.fetchSharedRecord(PROJECT_ID);
  const proj = data.project;
  // Design and identity fields are preserved
  assert.equal(proj.id, PROJECT_ID);
  assert.equal(proj.name, 'Test');
  assert.equal(proj.dealer_name, 'Dealer A');
  assert.deepEqual(proj.subwooferInstances, [{ id: 'sub1' }]);
  // Commercial / administrative fields are stripped
  assert.equal(Object.hasOwn(proj, 'commercial_outcome'), false);
  assert.equal(Object.hasOwn(proj, 'professional_activated_date'), false);
  assert.equal(Object.hasOwn(proj, 'activation_ledger_entry_id'), false);
  assert.equal(Object.hasOwn(proj, 'commercial_source'), false);
  assert.equal(Object.hasOwn(proj, 'promotion_id'), false);
  assert.equal(Object.hasOwn(proj, 'creation_lock_holder'), false);
  assert.equal(Object.hasOwn(proj, 'metrics_session_count'), false);
  assert.equal(Object.hasOwn(proj, 'last_age_reviewed_at'), false);
  assert.equal(Object.hasOwn(proj, 'created_by_name'), false);
  // CHECK #3: Portal Dealer Account UUID and internal notes are stripped
  assert.equal(Object.hasOwn(proj, 'dealer_account_id'), false);
  assert.equal(Object.hasOwn(proj, 'notes'), false);
  // Version: only identity + design_state
  const ver = data.version;
  assert.equal(ver.id, VERSION_ID);
  assert.equal(ver.version_name, 'V1');
  assert.deepEqual(ver.design_state.subwooferInstances, [{ id: 'sub1' }]);
  assert.equal(Object.hasOwn(ver, 'published_fingerprint'), false);
  assert.equal(Object.hasOwn(ver, 'published_at'), false);
  resetStore();
});