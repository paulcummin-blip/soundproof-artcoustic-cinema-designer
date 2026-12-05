// SHARE-02R8 — the real frontend editing store and diagnostics module run against
// the real projectSharePilot request validation (handlePilot) and the real System
// Health code contract (CLIENT_FAILURES).
// Run: node --test test/share02r8-request-and-diagnostic-contracts.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const coordinationImports = (source) => source
  .replaceAll("@/components/state/pilotRequestCoordination", new URL("../src/components/state/pilotRequestCoordination.js", import.meta.url).href)
  .replaceAll("@/lib/rateLimitCoordination", new URL("../src/lib/rateLimitCoordination.js", import.meta.url).href);
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';
import { CLIENT_FAILURES } from '../base44/shared/systemHealth/clientIncidentPolicy.js';

const PAIR = {
  projectId: '6b0eaa28633190ecc40e3f2d',
  versionId: '6b0eaa30e7b3ff56f149d0b6',
  owner: { user: '6a1166c68ddc81e5ea2cdf6c', account: '6a2690efdfb8492ee7facc01' },
  recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
};

function createStore() {
  const tables = {};
  const entity = (name) => {
    const rows = new Map(); tables[name] = rows;
    const match = (row, q) => Object.entries(q).every(([k, v]) => {
      if (v && typeof v === 'object' && v.$ne !== undefined) return row[k] !== v.$ne;
      if (v && typeof v === 'object' && v.$gt !== undefined) return row[k] != null && String(row[k]) > String(v.$gt);
      if (v && typeof v === 'object' && v.$in !== undefined) return v.$in.includes(row[k]);
      return row[k] === v;
    });
    return {
      async filter(q) { return [...rows.values()].filter((r) => match(r, q)); },
      async create(d) { const id = d.id || `rec-${rows.size + 1}-${Math.random().toString(36).slice(2, 8)}`; const n = new Date().toISOString(); const r = { ...d, id, created_date: n, updated_date: n }; rows.set(id, r); return r; },
      async update(id, p) { const r = { ...rows.get(id), ...p, updated_date: new Date().toISOString() }; rows.set(id, r); return r; },
      async updateMany(q, op) {
        let count = 0;
        for (const [id, row] of rows.entries()) if (match(row, q)) { rows.set(id, { ...row, ...op.$set, updated_date: new Date().toISOString() }); count++; }
        return { updated: count };
      },
    };
  };
  const e = {};
  for (const n of ['ProjectSharePilotGrant', 'Project', 'ProjectVersion', 'Account', 'AccountMembership', 'User', 'SystemConfig']) e[n] = entity(n);
  e._tables = tables;
  return e;
}

async function seed(e) {
  const future = new Date(Date.now() + 86_400_000).toISOString();
  await e.SystemConfig.create({ id: 'cfg-1', share_pilot_enabled: true, share03_creation_claimed: true });
  await e.Account.create({ id: PAIR.owner.account, name: 'Internal Test', status: 'active', soundproof_eligible: true, account_type: 'admin', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: future });
  await e.User.create({ id: PAIR.owner.user, role: 'admin', account_id: PAIR.owner.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await e.Account.create({ id: PAIR.recipient.account, name: 'Artcoustic', status: 'active', soundproof_eligible: true, account_type: 'dealer', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: future });
  await e.User.create({ id: PAIR.recipient.user, role: 'user', account_id: PAIR.recipient.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await e.AccountMembership.create({ id: PAIR.recipient.membership, user_id: PAIR.recipient.user, account_id: PAIR.recipient.account, email: 'recip@test', status: 'active', access_level: 'FULL_ACCESS', membership_role: 'dealer_admin' });
  await e.Project.create({ id: PAIR.projectId, controlled_save: true, name: 'P', account_id: PAIR.owner.account, active_version_id: PAIR.versionId, status: 'active', dolby_config: '5.1.4', room_length: 5, room_width: 4 });
  await e.ProjectVersion.create({ id: PAIR.versionId, controlled_save: true, project_id: PAIR.projectId, account_id: PAIR.owner.account, version_number: 1, version_name: 'V1', design_state: { subwooferInstances: [] } });
  await e.ProjectSharePilotGrant.create({
    project_id: PAIR.projectId, version_id: PAIR.versionId, owner_account_id: PAIR.owner.account, owner_user_id: PAIR.owner.user,
    recipient_account_id: PAIR.recipient.account, recipient_user_id: PAIR.recipient.user,
    active: true, generation: 0, revision: 0, fence: 0, holder: null, pending: null,
  });
}

const storeSource = await readFile(new URL('../src/components/state/editingControlStore.js', import.meta.url), 'utf8');
const diagSource = await readFile(new URL('../src/components/state/editingControlDiagnostics.js', import.meta.url), 'utf8');
const toUrl = (code) => 'data:text/javascript,' + encodeURIComponent(code + `\n// ${Math.random()}`);

// The real diagnostics module, with only the browser transport captured.
const incidents = [];
globalThis.__incidents = incidents;
const diagnostics = await import(toUrl(diagSource.replace(
  'import { reportClientFailure } from "@/components/systemHealth/clientExperienceMonitor";',
  'const reportClientFailure = (x) => globalThis.__incidents.push(x);',
).replace(
  'export { newCorrelationId } from "@/components/state/correlationId";',
  'export const newCorrelationId = () => `c-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;',
)));
globalThis.__diagnostics = diagnostics;

async function world({ actor = PAIR.recipient.user, mutateBody = null } = {}) {
  const entities = createStore();
  await seed(entities);
  const envelopes = [];
  const session = { id: actor, role: actor === PAIR.owner.user ? 'admin' : 'user', email: 'x@test', account_id: actor === PAIR.owner.user ? PAIR.owner.account : PAIR.recipient.account };
  const send = async (_fn, payload) => {
    envelopes.push(JSON.parse(JSON.stringify(payload)));
    const body = mutateBody ? mutateBody(payload) : payload;
    const res = await handlePilot(new Request('https://app/functions/projectSharePilot', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }), { enabled: true, sharedEditingEnabled: true, authenticate: async () => session, service: () => entities });
    const data = await res.json();
    if (res.status >= 400) throw Object.assign(new Error(`HTTP ${res.status}`), { response: { status: res.status, data } });
    return { data };
  };
  const code = coordinationImports(storeSource)
    .replace('import { base44 } from "@/api/base44Client";', 'let base44; export function injectClient(c) { base44 = c; }')
    .replace('import { newCorrelationId, reportEditingFailure } from "@/components/state/editingControlDiagnostics";',
      'const { newCorrelationId, reportEditingFailure } = globalThis.__diagnostics;');
  const store = await import(toUrl(code));
  store.injectClient({ functions: { invoke: send } });
  return { store, envelopes, entities, send };
}

const call = (w, payload) => w.send('projectSharePilot', payload).then((r) => ({ status: 200, data: r.data }), (e) => ({ status: e.response.status, data: e.response.data }));

test('frontend envelopes (acquire, renew, save, release) pass real backend validation', async () => {
  const w = await world();
  const acq = await w.store.acquireEditingControl(PAIR.projectId);
  assert.equal(acq.acquired, true);
  const { session, fence } = w.store.getEditingControlState();
  assert.deepEqual(await w.store.renewEditingControl(PAIR.projectId), { renewed: true });
  const version = w.entities._tables.ProjectVersion.get(PAIR.versionId);
  const saved = await w.store.saveSharedProject(PAIR.projectId, { design_state: { subwooferInstances: [{ id: 's1', model: 'sub3-12' }] } }, version.updated_date);
  assert.equal(saved.saved, true, JSON.stringify(saved));
  await w.store.releaseEditingControl(PAIR.projectId);
  const byAction = (a) => w.envelopes.filter((e) => e.action === a);
  assert.match(byAction('renew')[0].correlation_id, /^[a-zA-Z0-9-]{8,100}$/);
  assert.match(byAction('save')[0].correlation_id, /^[a-zA-Z0-9-]{8,100}$/);
  assert.equal(byAction('release').length, 1);
  assert.equal(w.entities._tables.ProjectSharePilotGrant.values().next().value.holder, null, 'released');
  assert.ok(session && Number.isInteger(fence));
});

test('renew and save with and without correlation_id (older sessions) are accepted', async () => {
  const w = await world();
  await w.store.acquireEditingControl(PAIR.projectId);
  const { session, fence } = w.store.getEditingControlState();
  const rev = () => w.entities._tables.ProjectVersion.get(PAIR.versionId).updated_date;
  const base = { project_id: PAIR.projectId, session, fence };
  const renewOld = await call(w, { action: 'renew', ...base });
  assert.equal(renewOld.status, 200); assert.equal(renewOld.data.renewed, true);
  assert.equal(renewOld.data.session, session); assert.equal(renewOld.data.fence, fence);
  assert.equal((await call(w, { action: 'renew', ...base, correlation_id: 'corr-12345678' })).status, 200);
  assert.equal((await call(w, { action: 'save', ...base, changes: { design_state: { a: 1 } }, revision: rev() })).status, 200);
  assert.equal((await call(w, { action: 'save', ...base, correlation_id: 'abcd-1234-efgh', changes: { design_state: { a: 2 } }, revision: rev() })).status, 200);
});

test('malformed correlation ids and unsupported fields are still rejected before any operation', async () => {
  const w = await world();
  await w.store.acquireEditingControl(PAIR.projectId);
  const { session, fence } = w.store.getEditingControlState();
  const base = { action: 'renew', project_id: PAIR.projectId, session, fence };
  for (const bad of ['short', 'has space in it', 'x'.repeat(101), '../../etc', 12345678, {}, ['abcdefgh'], null, '']) {
    assert.equal((await call(w, { ...base, correlation_id: bad })).status, 403, `rejects ${JSON.stringify(bad)}`);
  }
  assert.equal((await call(w, { ...base, extra_field: 'x' })).status, 403);
  assert.equal((await call(w, { ...base, correlation_id: 'corr-12345678', extra_field: 'x' })).status, 403);
  // HEALTH-13A: list/open/read_shared also carry a valid correlation id; a malformed one is refused.
  assert.equal((await call(w, { action: 'list', correlation_id: 'corr-12345678' })).status, 200);
  assert.equal((await call(w, { action: 'list', correlation_id: 'bad id' })).status, 403);
  // The valid request is untouched by the rejected ones.
  assert.equal((await call(w, { ...base, correlation_id: 'corr-12345678' })).status, 200);
});

test('fencing, session and participant checks still apply to requests carrying correlation_id', async () => {
  const w = await world();
  await w.store.acquireEditingControl(PAIR.projectId);
  const { session, fence } = w.store.getEditingControlState();
  const cid = 'corr-12345678';
  assert.equal((await call(w, { action: 'renew', project_id: PAIR.projectId, session, fence: fence + 1, correlation_id: cid })).status, 403);
  assert.equal((await call(w, { action: 'renew', project_id: PAIR.projectId, session: 'other-session', fence, correlation_id: cid })).status, 403);
  assert.equal((await call(w, { action: 'save', project_id: PAIR.projectId, session, fence, correlation_id: cid, changes: { design_state: {} }, revision: '2000-01-01T00:00:00.000Z' })).data.error, 'STALE_REVISION');
  const stranger = await world({ actor: 'someone-else' });
  assert.equal((await call(stranger, { action: 'acquire', project_id: PAIR.projectId, session: 's', correlation_id: cid })).status, 403);
});

test('successful renewal recovery after a temporary failure, through the real backend', async () => {
  let failNext = 0;
  const w = await world({ mutateBody: (p) => { if (p.action === 'renew' && failNext > 0) { failNext--; throw Object.assign(new Error('HTTP 503'), { response: { status: 503, data: { error: 'PILOT_UNAVAILABLE' } } }); } return p; } });
  await w.store.acquireEditingControl(PAIR.projectId);
  failNext = 1;
  const first = await w.store.renewEditingControl(PAIR.projectId);
  assert.equal(first.verifying, true);
  assert.equal(w.store.getEditingControlState().status, 'verifying');
  assert.equal((await w.store.saveSharedProject(PAIR.projectId, { design_state: {} }, null)).verifying, true);
  await new Promise((r) => setTimeout(r, 1300));
  assert.equal(w.store.getEditingControlState().status, 'editing');
  assert.deepEqual(incidents.at(-1) && incidents.at(-1).operation, 'editing-control:renew');
  w.store.clearEditingControl();
});

test('renewal and save diagnostics use a code the System Health endpoint accepts and keep correlation', async () => {
  incidents.length = 0;
  const reports = [
    { action: 'renew', stage: 'transport', correlationId: 'corr-12345678', status: 503, code: 'PILOT_UNAVAILABLE', authority: 'uncertain', projectId: PAIR.projectId },
    { action: 'renew', stage: 'renew_response', correlationId: 'corr-87654321', status: 403, code: 'PILOT_DENIED', authority: 'lost', projectId: PAIR.projectId },
    { action: 'save', stage: 'save_request', correlationId: 'corr-abcdefgh', status: null, code: undefined, authority: 'uncertain', projectId: PAIR.projectId },
    { action: 'save', stage: 'save_response', correlationId: 'corr-hgfedcba', status: 200, code: 'EDITING_CONFLICT', authority: 'held', projectId: PAIR.projectId },
  ];
  for (const r of reports) diagnostics.reportEditingFailure(r);
  assert.equal(incidents.length, reports.length);
  incidents.forEach((i, n) => {
    assert.ok(Object.hasOwn(CLIENT_FAILURES, i.code), `${i.code} is in the backend contract`);
    assert.match(i.operation, /^editing-control:(renew|save)$/);
    assert.ok(i.detail.includes(`correlation=${reports[n].correlationId}`));
    assert.equal(i.correlationId, reports[n].correlationId);
    assert.ok(!/design_state|changes|token|password/i.test(i.detail));
  });
  assert.match(incidents[0].detail, /authority=uncertain/);
  assert.match(incidents[1].detail, /authority=lost/);
  // A malformed correlation id is dropped from the detail, never echoed.
  diagnostics.reportEditingFailure({ action: 'renew', stage: 'x', correlationId: 'bad id<script>', authority: 'uncertain' });
  assert.match(incidents.at(-1).detail, /correlation=none/);
});