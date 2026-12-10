// SHARE-02R10 / HEALTH-13A — shared-project discovery states, release recovery and
// backend diagnostic precision. The real frontend stores run against the real
// projectSharePilot handler; only the browser transport is replaced.
// Run: node --test test/health13a-access-failure-handling.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const coordinationImports = (source) => source
  .replaceAll("@/components/state/pilotRequestCoordination", new URL("../src/components/state/pilotRequestCoordination.js", import.meta.url).href)
  .replaceAll("@/lib/rateLimitCoordination", new URL("../src/lib/rateLimitCoordination.js", import.meta.url).href);
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';
import { readSharePilotConfiguration } from '../base44/shared/pilotShareFlag.js';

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
  for (const n of ['ProjectSharePilotGrant', 'Project', 'ProjectVersion', 'Account', 'AccountMembership', 'User', 'SystemConfig', 'ProjectStatus']) e[n] = entity(n);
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
    id: 'grant-1', project_id: PAIR.projectId, version_id: PAIR.versionId, owner_account_id: PAIR.owner.account, owner_user_id: PAIR.owner.user,
    recipient_account_id: PAIR.recipient.account, recipient_user_id: PAIR.recipient.user,
    active: true, generation: 0, revision: 0, fence: 0, holder: null, pending: null,
  });
}

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');
const editingSource = await read('../src/components/state/editingControlStore.js');
const sharedSource = await read('../src/components/state/sharedProjectStore.js');
const diagSource = await read('../src/components/state/editingControlDiagnostics.js');
const toUrl = (code) => 'data:text/javascript,' + encodeURIComponent(code + `\n// ${Math.random()}`);

const incidents = [];
globalThis.__incidents = incidents;
const diagnostics = await import(toUrl(diagSource
  .replace('import { reportClientFailure } from "@/components/systemHealth/clientExperienceMonitor";', 'const reportClientFailure = (x) => globalThis.__incidents.push(x);')
  .replace('export { newCorrelationId } from "@/components/state/correlationId";', 'export const newCorrelationId = () => `c-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;')));
globalThis.__diagnostics = diagnostics;

// plan(payload) -> 'before' (request never reaches the server, HTTP 503)
//               | 'after'  (server processes it, the response is lost: HTTP 503)
//               | 'status:NNN' | null
async function world({ actor = PAIR.recipient.user, plan = () => null, mutate, readConfig = false } = {}) {
  const entities = createStore();
  await seed(entities);
  const sent = [];
  const diags = [];
  const session = { id: actor, role: actor === PAIR.owner.user ? 'admin' : 'user', email: 'x@test', account_id: actor === PAIR.owner.user ? PAIR.owner.account : PAIR.recipient.account };
  const fail = (status, error) => Object.assign(new Error(`HTTP ${status}`), { response: { status, data: { error } } });
  const serve = async (payload) => {
    const pilotConfiguration = readConfig ? await readSharePilotConfiguration(entities) : null;
    const res = await handlePilot(new Request('https://app/functions/projectSharePilot', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
    }), { enabled: !pilotConfiguration || pilotConfiguration.status === 'enabled', pilotConfiguration,
      sharedEditingEnabled: true, authenticate: async () => session, service: () => entities, diagnose: (d) => diags.push(d) });
    const data = await res.json();
    if (res.status >= 400) throw Object.assign(new Error(`HTTP ${res.status}`), { response: { status: res.status, data } });
    return { data };
  };
  const send = async (_fn, payload) => {
    sent.push(JSON.parse(JSON.stringify(payload)));
    const verdict = plan(payload, sent.filter((p) => p.action === payload.action).length);
    if (verdict === 'before') throw fail(503, 'PILOT_UNAVAILABLE');
    if (verdict && verdict.startsWith('status:')) throw fail(Number(verdict.slice(7)), 'PILOT_DENIED');
    const out = await serve(payload);
    if (verdict === 'after') throw fail(503, 'PILOT_UNAVAILABLE');
    return out;
  };
  const edit = await import(toUrl(coordinationImports(editingSource)
    .replace('import { base44 } from "@/api/base44Client";', 'let base44; export function injectClient(c) { base44 = c; }')
    .replace('import { newCorrelationId, reportEditingFailure } from "@/components/state/editingControlDiagnostics";', 'const { newCorrelationId, reportEditingFailure } = globalThis.__diagnostics;')));
  edit.injectClient({ functions: { invoke: send } });
  const shared = await import(toUrl(coordinationImports(sharedSource)
    .replace('import { base44 } from "@/api/base44Client";', 'let base44; export function injectClient(c) { base44 = c; }')
    .replace('import { newCorrelationId } from "@/components/state/correlationId";', 'const newCorrelationId = () => `c-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;')));
  shared.injectClient({ functions: { invoke: send } });
  if (mutate) mutate(entities);
  return { edit, shared, sent, diags, entities, serve };
}

const grantOf = (w) => w.entities._tables.ProjectSharePilotGrant.get('grant-1');
const ID = /^[a-zA-Z0-9-]{8,100}$/;

test('successful empty shared-project list is a verified, empty state (not a failure)', async () => {
  const w = await world({ mutate: (e) => e._tables.ProjectSharePilotGrant.set('grant-1', { ...e._tables.ProjectSharePilotGrant.get('grant-1'), active: false }) });
  const projects = await w.shared.loadSharedSummaries();
  assert.deepEqual(projects, []);
  assert.equal(w.shared.getSharedListState().status, 'ok');
  assert.equal(w.shared.getSharedListState().stale, false);
  assert.equal(w.diags.length, 0, 'a healthy empty list records no diagnostic');
});

test('failed list retrieval: bounded retry, retained previously verified list, then Retry recovers', async () => {
  let down = false;
  const w = await world({ plan: (p) => (down && p.action === 'list' ? 'before' : null) });
  assert.equal((await w.shared.loadSharedSummaries()).length, 1);
  assert.equal(w.shared.getSharedListState().status, 'ok');
  down = true;
  const held = await w.shared.loadSharedSummaries();
  const listCalls = w.sent.filter((p) => p.action === 'list');
  assert.equal(listCalls.length, 1 + 3, 'one verified load plus one attempt and two bounded retries');
  assert.equal(held.length, 1, 'previously verified project retained');
  const state = w.shared.getSharedListState();
  assert.equal(state.status, 'unavailable');
  assert.equal(state.stale, true, 'retained data is flagged as not newly verified');
  assert.equal(w.shared.isSharedProject(PAIR.projectId), true);
  down = false;
  assert.equal((await w.shared.loadSharedSummaries()).length, 1);
  assert.deepEqual({ s: w.shared.getSharedListState().status, st: w.shared.getSharedListState().stale }, { s: 'ok', st: false });
  for (const c of listCalls) assert.match(c.correlation_id, ID);
});

test('failed list with nothing previously held reads unavailable, never "no projects shared"', async () => {
  const w = await world({ plan: () => 'status:503' });
  assert.deepEqual(await w.shared.loadSharedSummaries(), []);
  assert.equal(w.shared.getSharedListState().status, 'unavailable');
  assert.equal(w.shared.getSharedListState().stale, false);
});

test('429 is never retried automatically (rate-limit protection)', async () => {
  const w = await world({ plan: () => 'status:429' });
  await w.shared.loadSharedSummaries();
  assert.equal(w.sent.filter((p) => p.action === 'list').length, 1);
  assert.equal(w.shared.getSharedListState().status, 'unavailable');
});

test('confirmed access revocation clears the list and reads denied', async () => {
  const w = await world();
  assert.equal((await w.shared.loadSharedSummaries()).length, 1);
  const stranger = await world({ actor: 'someone-else' });
  assert.deepEqual(await stranger.shared.loadSharedSummaries(), []);
  assert.equal(stranger.shared.getSharedListState().status, 'denied');
  // Revocation by the owner: the next verified list is empty and the card is gone.
  await w.entities.ProjectSharePilotGrant.update('grant-1', { active: false });
  assert.deepEqual(await w.shared.loadSharedSummaries(), []);
  assert.equal(w.shared.isSharedProject(PAIR.projectId), false);
  assert.equal(w.shared.getSharedListState().status, 'ok');
  // A 403 while holding projects clears them (fail closed on confirmed denial).
  const w2 = await world({ plan: (p, n) => (p.action === 'list' && n > 1 ? 'status:403' : null) });
  await w2.shared.loadSharedSummaries();
  assert.deepEqual(await w2.shared.loadSharedSummaries(), []);
  assert.equal(w2.shared.getSharedListState().status, 'denied');
  assert.equal(w2.shared.isSharedProject(PAIR.projectId), false);
});

test('temporary release failure is retried with the same session and fence and confirmed', async () => {
  const w = await world({ plan: (p, n) => (p.action === 'release' && n === 1 ? 'before' : null) });
  await w.edit.acquireEditingControl(PAIR.projectId);
  const { session, fence } = w.edit.getEditingControlState();
  assert.ok(grantOf(w).holder);
  const result = await w.edit.releaseEditingControl(PAIR.projectId);
  assert.equal(result.released, true);
  assert.equal(grantOf(w).holder, null, 'holder cleared on the server');
  const releases = w.sent.filter((p) => p.action === 'release');
  assert.equal(releases.length, 2);
  for (const r of releases) { assert.equal(r.session, session); assert.equal(r.fence, fence); assert.match(r.correlation_id, ID); }
  assert.equal(w.edit.getEditingControlState().status, 'idle');
});

test('release response lost after a successful server release is reconciled, not retried blindly', async () => {
  const w = await world({ plan: (p) => (p.action === 'release' ? 'after' : null) });
  await w.edit.acquireEditingControl(PAIR.projectId);
  const result = await w.edit.releaseEditingControl(PAIR.projectId);
  assert.deepEqual({ released: result.released, reconciled: result.reconciled }, { released: true, reconciled: true });
  assert.equal(w.sent.filter((p) => p.action === 'release').length, 1, 'no second release once the holder is confirmed gone');
  assert.ok(w.sent.some((p) => p.action === 'holder' && ID.test(p.correlation_id)));
  assert.equal(grantOf(w).holder, null);
});

test('a release from an obsolete session or fence never releases the newer holder', async () => {
  const w = await world();
  await w.edit.acquireEditingControl(PAIR.projectId);
  const mine = w.edit.getEditingControlState();
  // The lease lapsed and a newer session took control under a higher fence.
  const g = grantOf(w);
  await w.entities.ProjectSharePilotGrant.update('grant-1', {
    fence: g.fence + 1, revision: g.revision + 1,
    holder: { actor: PAIR.owner.user, session: 'newer-session-0001', fence: g.fence + 1, expiresAt: Date.now() + 60_000 },
  });
  const result = await w.edit.releaseEditingControl(PAIR.projectId);
  assert.equal(result.superseded, true);
  assert.equal(result.released, false);
  assert.equal(grantOf(w).holder.session, 'newer-session-0001', 'newer holder untouched');
  assert.equal(w.sent.filter((p) => p.action === 'release').length, 1, 'obsolete release is not retried');
  assert.equal(w.edit.getEditingControlState().status, 'idle', 'no local authority retained');
  // Backend evidence names the first failed condition.
  const diag = w.diags.find((d) => d.action === 'release');
  assert.equal(diag.stage, 'release_transition');
  assert.match(diag.summary, /session=mismatch/);
  assert.match(diag.summary, /fence=behind/);
  assert.match(diag.summary, /actor=other_actor/);
  assert.match(diag.summary, /grant_transition=not_attempted/);
  assert.ok(mine.fence < grantOf(w).holder.fence);
});

test('a pending authoritative save keeps blocking release and is never overridden', async () => {
  const w = await world();
  await w.edit.acquireEditingControl(PAIR.projectId);
  const g = grantOf(w);
  await w.entities.ProjectSharePilotGrant.update('grant-1', {
    revision: g.revision + 1, pending: { id: 'save-abc', actor: PAIR.recipient.user, fence: g.fence, admittedAt: Date.now(), plan: null },
  });
  const result = await w.edit.releaseEditingControl(PAIR.projectId);
  assert.equal(result.recoveryRequired, true);
  assert.equal(result.released, false);
  assert.equal(w.sent.filter((p) => p.action === 'release').length, 1);
  assert.ok(grantOf(w).holder, 'holder and pending protection preserved');
  assert.equal(grantOf(w).pending.id, 'save-abc');
});

test('release that keeps failing stops after the bound and reports unresolved, without local authority', async () => {
  const incidentStart = incidents.length;
  const w = await world({ plan: (p) => (p.action === 'release' ? 'before' : null) });
  await w.edit.acquireEditingControl(PAIR.projectId);
  const result = await w.edit.releaseEditingControl(PAIR.projectId);
  assert.equal(result.unresolved, true);
  assert.equal(result.released, false);
  assert.equal(w.sent.filter((p) => p.action === 'release').length, 4, 'one attempt plus three bounded retries');
  assert.equal(incidents.slice(incidentStart).filter(incident => incident.operation === 'editing-control:release').length, 1, 'identical failed attempts produce one client diagnostic');
  assert.equal(w.edit.getEditingControlState().status, 'idle');
  assert.equal(w.edit.getEditingControlState().fence, null);
});

test('renewal denial diagnostics identify the exact failed condition', async () => {
  const w = await world();
  await w.edit.acquireEditingControl(PAIR.projectId);
  const { session, fence } = w.edit.getEditingControlState();
  const call = (p) => w.serve(p).then(() => null, (e) => e.response);
  // Wrong fence, right session.
  const wrongFence = await call({ action: 'renew', project_id: PAIR.projectId, session, fence: fence + 5, correlation_id: 'corr-fence-0001' });
  assert.equal(wrongFence.status, 403); assert.deepEqual(wrongFence.data, { error: 'PILOT_DENIED' });
  // Expired lease.
  const g = grantOf(w);
  await w.entities.ProjectSharePilotGrant.update('grant-1', { revision: g.revision + 1, holder: { ...g.holder, expiresAt: Date.now() - 1000 } });
  const expired = await call({ action: 'renew', project_id: PAIR.projectId, session, fence, correlation_id: 'corr-lease-0001' });
  assert.equal(expired.data.error, 'EXPIRED');
  const byCorr = (id) => w.diags.find((d) => d.correlation_id === id);
  assert.match(byCorr('corr-fence-0001').summary, /fence=ahead/);
  assert.match(byCorr('corr-fence-0001').summary, /session=match/);
  assert.match(byCorr('corr-fence-0001').summary, /revision=unchanged/);
  assert.match(byCorr('corr-lease-0001').summary, /lease=expired/);
  assert.equal(byCorr('corr-lease-0001').stage, 'renew_transition');
  // Grant revision comparison and transition outcome (compare-and-set loss) are distinguishable.
  const live = grantOf(w);
  await w.entities.ProjectSharePilotGrant.update('grant-1', { revision: live.revision + 1, holder: { ...live.holder, expiresAt: Date.now() + 30_000 } });
  const { editingAuthority } = await import('../base44/shared/editingAuthority.mjs');
  const { annotateTransition } = await import('../base44/shared/sharePilotDiagnostics.js');
  const stale = { id: 'grant-1', revision: live.revision, owner: PAIR.owner.user, recipient: PAIR.recipient.user, active: true, holder: { ...live.holder, expiresAt: Date.now() + 30_000 }, pending: null, fence: live.fence };
  const transition = editingAuthority({ compareAndSet: async () => false });
  const result = await transition(stale, { action: 'renew', actor: PAIR.recipient.user, session, fence });
  assert.equal(result.status, 'conflict');
  const ctx = {};
  await annotateTransition(ctx, async () => ({ ...stale, revision: live.revision + 1 }), stale, result, PAIR.recipient.user, session, fence);
  assert.equal(ctx.grant_transition, 'conflicted');
  assert.equal(ctx.revision_outcome, 'advanced');
  assert.equal(ctx.session_outcome, 'match');
});

test('diagnostics cover list, holder, acquire, save and shared-project opening, and stay bounded and safe', async () => {
  const w = await world();
  const call = (p) => w.serve(p).then((r) => ({ status: 200, data: r.data }), (e) => e.response);
  const SECRET_SESSION = 'super-secret-session-token-12345';
  const base = { project_id: PAIR.projectId, correlation_id: 'corr-cover-0001' };
  // list denied for a non-recipient
  const stranger = await world({ actor: 'someone-else' });
  await stranger.serve({ action: 'list', correlation_id: 'corr-list-00001' }).catch(() => {});
  assert.equal(stranger.diags[0].action, 'list');
  assert.equal(stranger.diags[0].stage, 'list_scope');
  assert.equal(stranger.diags[0].correlation_id, 'corr-list-00001');
  // holder / save / acquire / open failures
  await call({ action: 'save', ...base, session: SECRET_SESSION, fence: 99, changes: { design_state: { secret_design: true } }, revision: w.entities._tables.ProjectVersion.get(PAIR.versionId).updated_date });
  await call({ action: 'acquire', ...base, project_id: 'not-a-pilot-project' });
  await w.entities.ProjectSharePilotGrant.update('grant-1', { active: false });
  await call({ action: 'open', ...base });
  await call({ action: 'holder', ...base });
  await call({ action: 'read_shared', ...base });
  const byAction = Object.fromEntries(w.diags.map((d) => [d.action, d]));
  assert.deepEqual(Object.keys(byAction).sort(), ['acquire', 'holder', 'open', 'read_shared', 'save'], w.diags.map((d) => `${d.action}:${d.stage}:${d.http_status}:${d.error_code}`).join(' | '));
  assert.equal(byAction.acquire.stage, 'pair_resolution');
  assert.match(byAction.acquire.summary, /dependency_failure=pair_resolution/);
  assert.equal(byAction.open.stage, 'open_grant_state');
  assert.equal(byAction.holder.stage, 'editing_grant_state');
  for (const d of w.diags) {
    assert.ok(d.summary.length <= 500);
    assert.ok(!d.summary.includes(SECRET_SESSION), 'no session value');
    assert.ok(!/secret_design|design_state|token|password|@/i.test(d.summary), 'no payload, token or e-mail');
    assert.match(d.summary, /action=.*; stage=.*; http=\d+; backend_code=[A-Z_]+; correlation=/);
  }
  // Public responses stay generic.
  const denied = await call({ action: 'holder', ...base });
  assert.deepEqual(denied.data, { error: 'PILOT_DENIED' });
});

test('ordinary dealer-owned projects are unaffected: no pilot control, generic denial, no diagnostics noise', async () => {
  const w = await world();
  assert.equal(w.shared.isPilotProject('6b0000000000000000dealer1'), false);
  assert.equal(w.shared.isPilotProject(PAIR.projectId), true);
  // An ordinary project is never started through the editing store by the designer
  // hook (it gates on isPilotProject); a stray request is refused generically.
  const res = await w.serve({ action: 'holder', project_id: '6b0000000000000000dealer1', correlation_id: 'corr-dealer-01' }).catch((e) => e.response);
  assert.equal(res.status, 403);
  assert.deepEqual(res.data, { error: 'PILOT_DENIED' });
  assert.equal(w.edit.getEditingControlState().status, 'idle');
});

test('correlation ids on release, holder and list requests match their backend diagnostics', async () => {
  const w = await world();
  await w.edit.acquireEditingControl(PAIR.projectId);
  const g = grantOf(w);
  await w.entities.ProjectSharePilotGrant.update('grant-1', { fence: g.fence + 1, revision: g.revision + 1, holder: { actor: PAIR.owner.user, session: 'newer-session-0002', fence: g.fence + 1, expiresAt: Date.now() + 60_000 } });
  await w.edit.releaseEditingControl(PAIR.projectId);
  const release = w.sent.find((p) => p.action === 'release');
  const diag = w.diags.find((d) => d.action === 'release');
  assert.equal(diag.correlation_id, release.correlation_id);
  for (const p of w.sent) assert.match(p.correlation_id, ID, `${p.action} carries a valid correlation id`);
  // Every envelope the frontend sends is accepted by the real backend validation.
  assert.equal(w.diags.filter((d) => d.error_code === 'PILOT_DENIED' && d.stage === 'request_validation').length, 0);
});

test('normal acquire, renew, save and release still work end to end', async () => {
  const w = await world();
  assert.equal((await w.edit.acquireEditingControl(PAIR.projectId)).acquired, true);
  assert.deepEqual(await w.edit.renewEditingControl(PAIR.projectId), { renewed: true });
  const rev = w.entities._tables.ProjectVersion.get(PAIR.versionId).updated_date;
  assert.equal((await w.edit.saveSharedProject(PAIR.projectId, { design_state: { subwooferInstances: [{ id: 's1' }] } }, rev)).saved, true);
  assert.deepEqual(await w.edit.releaseEditingControl(PAIR.projectId), { released: true });
  assert.equal(grantOf(w).holder, null);
  assert.equal(w.diags.length, 0, 'a healthy workflow records no diagnostics');
  assert.equal(w.sent.filter((p) => p.action === 'release').length, 1);
});
// R11 mounts the real React subscriber and identity-reset provider over the
// same signed request/handler fixture used above.
const React = await import('react');
const { act, create } = await import('react-test-renderer');
const element = React.createElement;

async function mountDiscovery(w, waitForDepartingEditingRelease = () => Promise.resolve()) {
  const identity = React.createContext(null);
  const hooksUrl = new URL('../node_modules/react/index.js', import.meta.url).href;
  globalThis.__r11Discovery = {
    ...w.shared,
    waitForDepartingEditingRelease,
    useAuth: () => ({ user: React.useContext(identity) }),
    useLocation: () => ({ key: "projects", pathname: "/Projects", search: "" }),
    clearProjectRecordReads: () => {},
    useActiveProjectId: () => null,
    resetProjectEditingStatus: () => {},
    resetPilotRequests: () => {},
    clearEditingControl: w.edit.clearEditingControl,
    resetProjectHydration: () => {},
  };
  const provider = await import(toUrl(
    (await read('../src/components/state/ProjectHydrationProvider.jsx'))
      .replace('from "react"', `from "${hooksUrl}"`)
      .replace('import { useLocation } from "react-router-dom";', 'const { useLocation } = globalThis.__r11Discovery;')
      .replace(/import\s+\{([^}]+)\}\s+from\s+"@[^"]+";/g, 'const {$1} = globalThis.__r11Discovery;'),
  ));
  const hook = await import(toUrl(
    (await read('../src/components/projects/useSharedListState.js'))
      .replace('from "react"', `from "${hooksUrl}"`)
      .replace(/import\s+\{([^}]+)\}\s+from\s+"@[^"]+";/g, 'const {$1} = globalThis.__r11Discovery;'),
  ));
  function SharedWithMe() {
    const user = React.useContext(identity);
    const { status, projects } = hook.default(w.shared.isPilotRecipient(user));
    return element('section', { status }, projects.map((project) =>
      element('article', { key: project.id }, project.name),
    ));
  }
  const tree = (user) => element(identity.Provider, { value: user },
    element(provider.default, null, user && element(SharedWithMe)));
  const root = create(tree(null));
  return { root, tree };
}

async function seedSecondShare(e) {
  const { PILOT_PAIRS } = await import('../base44/shared/sharedProjectAuthority.js');
  const pair = PILOT_PAIRS[2];
  const row = (table, id) => e._tables[table].get(id);
  await e.Account.create({ ...row('Account', PAIR.recipient.account), id: pair.owner.account, name: 'Second dealer' });
  await e.User.create({ ...row('User', PAIR.recipient.user), id: pair.owner.user, account_id: pair.owner.account });
  await e.AccountMembership.create({ ...row('AccountMembership', PAIR.recipient.membership),
    id: pair.owner.membership, user_id: pair.owner.user, account_id: pair.owner.account });
  await e.Project.create({ ...row('Project', PAIR.projectId), id: pair.projectId, account_id: pair.owner.account,
    active_version_id: pair.versionId, name: 'Second shared project' });
  await e.ProjectVersion.create({ ...row('ProjectVersion', PAIR.versionId), id: pair.versionId,
    project_id: pair.projectId, account_id: pair.owner.account });
  await e.ProjectSharePilotGrant.create({ ...row('ProjectSharePilotGrant', 'grant-1'), id: 'grant-2',
    project_id: pair.projectId, version_id: pair.versionId, owner_account_id: pair.owner.account,
    owner_user_id: pair.owner.user });
}

test('identity mount and account refresh render both verified projects through the production list subscription', async () => {
  const w = await world();
  await seedSecondShare(w.entities);
  const { root, tree } = await mountDiscovery(w);
  const user = { id: PAIR.recipient.user, account_id: PAIR.recipient.account };
  const rows = () => root.root.findAllByType('article').map((item) => item.children[0]).sort();
  await act(async () => { root.update(tree(user)); });
  assert.deepEqual(rows(), ['P', 'Second shared project']);
  await act(async () => { root.update(tree({ ...user, updated_date: 'refreshed' })); });
  assert.deepEqual(rows(), ['P', 'Second shared project']);
  assert.equal(w.sent.filter((call) => call.action === 'list').length, 1);
  await act(async () => { root.update(tree(null)); });
  await w.entities.ProjectSharePilotGrant.update('grant-2', { active: false });
  await act(async () => { root.update(tree(user)); });
  assert.deepEqual(rows(), ['P']);
  await act(async () => root.unmount());
  delete globalThis.__r11Discovery;
});

test('overlapping consumers share a request and an older identity response cannot restore revoked cards', async () => {
  const w = await world();
  await seedSecondShare(w.entities);
  const pending = [];
  w.shared.injectClient({ functions: { invoke: (_name, body) => {
    const response = w.serve(body);
    return new Promise((resolve, reject) => pending.push(() => response.then(resolve, reject)));
  } } });
  const older = w.shared.loadSharedSummaries();
  assert.equal(w.shared.loadSharedSummaries(), older);
  assert.equal(pending.length, 1);
  // Snapshot the old server response before revocation, delay delivery.
  await new Promise(setImmediate);
  w.shared.resetSharedListLoaded();
  await w.entities.ProjectSharePilotGrant.update('grant-2', { active: false });
  const newer = w.shared.loadSharedSummaries();
  assert.equal(pending.length, 2);
  await pending[1]();
  await newer;
  assert.deepEqual(w.shared.getSharedListState().projects.map(({ name }) => name), ['P']);
  await pending[0]();
  assert.equal(await older, undefined);
  assert.deepEqual(w.shared.getSharedListState().projects.map(({ name }) => name), ['P']);
  assert.equal(w.shared.getSharedListState().status, 'ok');
});

test('System Designer confirms acquisition and waits for the last queued save before handover', async () => {
  const w = await world();
  globalThis.__exclusive = { ...w.shared, ...w.edit, toast: () => assert.fail('unexpected save warning') };
  const reactUrl = new URL('../node_modules/react/index.js', import.meta.url).href;
  const hook = await import(toUrl((await read('../src/components/roomdesigner/useEditingControl.js'))
    .replace('from "react"', `from "${reactUrl}"`)
    .replace(/import\s+\{([^}]+)\}\s+from\s+"@[^"]+";/g, 'const {$1} = globalThis.__exclusive;')));
  let finishSave;
  const lastSave = new Promise(resolve => { finishSave = resolve; });
  const beforeRelease = () => lastSave;
  const user = { id: PAIR.recipient.user, account_id: PAIR.recipient.account };
  const renders = [];
  function Designer() {
    const state = hook.useEditingControl(PAIR.projectId, { designerUser: user, beforeRelease });
    renders.push([state.designerEntry, state.status]);
    return null;
  }
  let root;
  await act(async () => { root = create(element(Designer)); });
  assert.equal(renders[0][0], 'checking');
  assert.deepEqual(renders.at(-1), ['controlled', 'editing']);
  assert.ok(grantOf(w).holder);
  await act(async () => root.unmount());
  assert.equal(w.sent.filter(p => p.action === 'release').length, 0);
  assert.ok(grantOf(w).holder);
  finishSave(true);
  await hook.waitForDepartingEditingRelease();
  assert.equal(grantOf(w).holder, null);
  delete globalThis.__exclusive;
});

test('the mounted editor stops its timer on release and an immediate reopen renews only its own fence', async () => {
  const w = await world();
  globalThis.__r11Editing = { ...w.edit, isSharedEditingProject: w.shared.isSharedEditingProject, confirmOwnerGrant: w.shared.confirmOwnerGrant };
  const reactUrl = new URL('../node_modules/react/index.js', import.meta.url).href;
  const hook = await import(toUrl(
    (await read('../src/components/roomdesigner/useEditingControl.js'))
      .replace('from "react"', `from "${reactUrl}"`)
      .replace(/import\s+\{([^}]+)\}\s+from\s+"@[^"]+";/g, 'const {$1} = globalThis.__r11Editing;'),
  ));
  function Designer() {
    const { status } = hook.useEditingControl(PAIR.projectId);
    return element('main', { status });
  }
  const timers = new Map();
  let nextTimer = 0;
  // The hook renews from a one-shot timer aimed at the lease expiry. Only that
  // renewal timer is captured; the store's own timers run unchanged. A fired
  // timer removes itself, as a real one does.
  const setTimeoutOriginal = globalThis.setTimeout;
  const clearTimeoutOriginal = globalThis.clearTimeout;
  globalThis.setTimeout = (callback, delay, ...rest) => {
    if (typeof callback !== 'function' || !String(callback).includes('renewEditingControl(pid, session)')) {
      return setTimeoutOriginal(callback, delay, ...rest);
    }
    assert.ok(Number.isFinite(delay) && delay >= 0);
    const id = `renew-${++nextTimer}`;
    timers.set(id, () => { timers.delete(id); callback(); });
    return id;
  };
  globalThis.clearTimeout = (timer) => (timers.delete(timer) || clearTimeoutOriginal(timer));
  let root;
  try {
    await act(async () => { root = create(element(Designer)); });
    const previous = grantOf(w).holder;
    assert.ok(previous);
    assert.equal(timers.size, 1);
    const [oldTick] = timers.values();
    await act(async () => { oldTick(); });
    assert.equal(w.sent.filter((call) => call.action === 'renew').length, 1);
    await act(async () => { root.unmount(); root = create(element(Designer)); });
    const reopened = grantOf(w).holder;
    assert.ok(reopened);
    assert.equal(reopened.fence, previous.fence + 1);
    assert.notEqual(reopened.session, previous.session);
    assert.equal(timers.size, 1);
    await act(async () => { oldTick(); });
    assert.equal(w.sent.filter((call) => call.action === 'renew').length, 1);
    const [newTick] = timers.values();
    await act(async () => { newTick(); });
    assert.equal(w.sent.filter((call) => call.action === 'renew').at(-1).fence, reopened.fence);
    // Reproduce a normal server denial with no holder. A mounted hook must
    // neither keep its timer nor send a further renewal for this session.
    await w.entities.ProjectSharePilotGrant.update('grant-1', { holder: null });
    // The renewal re-armed the timer for the new expiry; that live timer fires next.
    const [liveTick = newTick] = timers.values();
    await act(async () => { liveTick(); });
    assert.equal(w.edit.getEditingControlState().status, 'error');
    assert.equal(timers.size, 0);
    const renewals = w.sent.filter((call) => call.action === 'renew').length;
    await act(async () => { newTick(); await w.edit.renewEditingControl(PAIR.projectId); });
    assert.equal(w.sent.filter((call) => call.action === 'renew').length, renewals);
    await act(async () => { root.unmount(); });
    assert.equal(grantOf(w).holder, null);
  } finally {
    globalThis.setTimeout = setTimeoutOriginal;
    globalThis.clearTimeout = clearTimeoutOriginal;
    delete globalThis.__r11Editing;
  }
});

test('configuration failure is correlated, fails closed and permits bounded recovery on a fresh read', async () => {
  const w = await world({ readConfig: true });
  const readConfig = w.entities.SystemConfig.filter;
  w.entities.SystemConfig.filter = async () => { throw new Error('temporarily unreadable'); };
  const probe = { action: 'holder', project_id: PAIR.projectId, correlation_id: 'cfg-holder-0001' };
  await assert.rejects(w.serve(probe), (error) => error.response.status === 503 &&
    error.response.data.error === 'PILOT_CONFIG_UNAVAILABLE');
  const diagnostic = w.diags.at(-1);
  assert.equal(diagnostic.stage, 'pilot_configuration');
  assert.equal(diagnostic.correlation_id, probe.correlation_id);
  assert.match(diagnostic.summary, /dependency_failure=config_read_failed/);
  await assert.rejects(w.serve({ ...probe, action: 'acquire', session: 'configuration-test' }),
    (error) => error.response.status === 503);
  assert.equal(grantOf(w).holder, null);
  assert.equal(grantOf(w).revision, 0);
  await w.entities.SystemConfig.update('cfg-1', { share_pilot_enabled: false });
  w.entities.SystemConfig.filter = readConfig;
  await assert.rejects(w.serve(probe), (error) => error.response.status === 404 &&
    error.response.data.error === 'PILOT_DISABLED');
  assert.equal(grantOf(w).holder, null);

  await w.entities.SystemConfig.update('cfg-1', { share_pilot_enabled: true });
  let reads = 0;
  w.entities.SystemConfig.filter = (...args) => {
    if (++reads === 1) throw new Error('transient read failure');
    return readConfig(...args);
  };
  assert.equal((await w.edit.acquireEditingControl(PAIR.projectId)).acquired, true);
  assert.equal(w.sent.filter((call) => call.action === 'holder').length, 2);
  assert.ok(grantOf(w).holder);
  assert.deepEqual(await w.edit.releaseEditingControl(PAIR.projectId), { released: true });
  assert.equal(grantOf(w).holder, null);
});

test('save acknowledgement invalidates the old shared Project/Version pair and immediate reopen reads the saved revision', async () => {
  const w = await world();
  await w.shared.loadSharedSummaries();
  const fixtures = {
    ...w.shared, ...w.edit,
    base44: { entities: w.entities },
    observeSaveEvidence: () => {},
  };
  globalThis.__r12 = fixtures;
  const inject = (source) => source
    .replace(/import\s+\{([^}]+)\}\s+from\s+"@[^"]+";/g, 'const {$1} = globalThis.__r12;')
    .replace("import { observeSaveEvidence } from './saveReliabilityEvidence.js';", 'const { observeSaveEvidence } = globalThis.__r12;');
  try {
    const cache = await import(toUrl(inject(await read('../src/components/state/projectReadCache.js'))));
    Object.assign(fixtures, cache);
    const { saveDesignStateRouted } = await import(toUrl(inject(await read('../src/components/state/sharedProjectSave.js'))));
    const baseline = { project: await cache.readProjectRecord(PAIR.projectId),
      version: await cache.readProjectVersionRecord(PAIR.versionId) };
    const originalRevision = baseline.version.updated_date;
    assert.equal(baseline.project.room_width, 4);
    assert.equal((await w.edit.acquireEditingControl(PAIR.projectId)).acquired, true);
    await saveDesignStateRouted(PAIR.projectId, baseline, { subwooferInstances: [{ id: 'new-design' }] },
      { room_width: 4.23 }, () => {});
    assert.equal(w.shared.getSharedProjectRecord(PAIR.projectId), null);
    assert.equal(w.shared.getSharedVersionRecord(PAIR.versionId), null);
    assert.equal((await w.edit.releaseEditingControl(PAIR.projectId)).released, true);

    const [p, same] = await Promise.all([cache.readProjectRecord(PAIR.projectId, { forceSharedRefresh: true }),
      cache.readProjectRecord(PAIR.projectId, { forceSharedRefresh: true })]);
    const v = await cache.readProjectVersionRecord(PAIR.versionId);
    assert.equal(p, same);
    assert.equal(p.room_width, 4.23);
    assert.equal(v.design_state.subwooferInstances[0].id, 'new-design');
    assert.equal(v.updated_date, baseline.version.updated_date);
    assert.equal(w.sent.filter(({ action }) => action === 'read_shared').length, 2,
      'one read before the save and one combined read on reopen');

    // Electronic receipt guards use force to read the current saved version.
    // A warm shared cache must not satisfy that request.
    await w.entities.ProjectVersion.update(PAIR.versionId, {
      design_state: { subwooferInstances: [{ id: 'later-saved-design' }] },
    });
    assert.equal((await cache.readProjectVersionRecord(PAIR.versionId)).design_state.subwooferInstances[0].id, 'new-design');
    const [fresh, concurrent] = await Promise.all([
      cache.readProjectVersionRecord(PAIR.versionId, { force: true }),
      cache.readProjectVersionRecord(PAIR.versionId, { force: true }),
    ]);
    assert.equal(fresh, concurrent);
    assert.equal(fresh.design_state.subwooferInstances[0].id, 'later-saved-design');
    assert.equal(w.sent.filter(({ action }) => action === 'read_shared').length, 3,
      'concurrent forced version reads share one grant-checked refresh');

    w.shared.injectClient({ functions: { invoke: async () => ({ data: {
      project: { ...p, room_width: 4 }, version: { ...v, updated_date: '2020-01-01T00:00:00Z' },
    } }) } });
    assert.notEqual(v.updated_date, originalRevision);
    await assert.rejects(cache.readProjectRecord(PAIR.projectId, { forceSharedRefresh: true }), /latest saved design/);
    assert.equal(w.shared.getSharedProjectRecord(PAIR.projectId), null);
    assert.equal(w.shared.getSharedVersionRecord(PAIR.versionId), null);

    const ownedId = 'owned-regular-project';
    await w.entities.Project.create({ id: ownedId, room_width: 5.1 });
    assert.equal((await cache.readProjectRecord(ownedId)).room_width, 5.1);
    await w.entities.Project.update(ownedId, { room_width: 5.2 });
    cache.invalidateProjectRead(ownedId);
    assert.equal((await cache.readProjectRecord(ownedId)).room_width, 5.2);
  } finally {
    delete globalThis.__r12;
  }
});

test('an invalidated in-flight shared read cannot replace the latest Project/Version pair', async () => {
  const w = await world();
  await w.shared.loadSharedSummaries();
  const latest = (await w.serve({ action: 'read_shared', project_id: PAIR.projectId })).data;
  const responses = [];
  w.shared.injectClient({ functions: { invoke: () => new Promise((resolve) => responses.push(resolve)) } });
  const older = w.shared.fetchSharedRecord(PAIR.projectId);
  const staleRejected = assert.rejects(older, /selection changed/);
  await Promise.resolve();
  w.shared.invalidateSharedRecord(PAIR.projectId);
  const newer = w.shared.fetchSharedRecord(PAIR.projectId);
  await Promise.resolve();
  responses[1]({ data: { ...latest, project: { ...latest.project, room_width: 4.23 } } });
  await newer;
  responses[0]({ data: latest });
  await staleRejected;
  assert.equal(w.shared.getSharedProjectRecord(PAIR.projectId).room_width, 4.23);
  assert.equal(w.shared.getSharedVersionRecord(PAIR.versionId).id, PAIR.versionId);
});

test('authorised shared reopen retries a temporary configuration failure once and uses a fresh verified payload', async () => {
  const w = await world({ readConfig: true });
  await w.shared.loadSharedSummaries();
  const filter = w.entities.SystemConfig.filter;
  let reads = 0;
  w.entities.SystemConfig.filter = (...args) => {
    if (++reads === 1) throw new Error('temporarily unreadable');
    return filter(...args);
  };
  const result = await w.shared.fetchSharedRecord(PAIR.projectId, { refresh: true });
  assert.equal(result.version.id, PAIR.versionId);
  const requests = w.sent.filter((call) => call.action === 'read_shared');
  assert.equal(requests.length, 2);
  assert.equal(requests[0].correlation_id, requests[1].correlation_id);
  assert.equal(grantOf(w).holder, null);
  await w.entities.ProjectSharePilotGrant.update('grant-1', { active: false });
  await assert.rejects(w.shared.fetchSharedRecord(PAIR.projectId, { refresh: true }),
    (error) => error.response.status === 403);
  assert.equal(w.shared.getSharedProjectRecord(PAIR.projectId), null);
});

test('opening the same shared card discards the retained hydration and loads the saved design before rendering it', async () => {
  const w = await world();
  await w.shared.loadSharedSummaries();
  const { transformSync } = await import('esbuild');
  const hooksUrl = new URL('../node_modules/react/index.js', import.meta.url).href;
  const room = { activeVersionId: PAIR.versionId, isProjectHydrationReady: true,
    roomDims: { widthM: 4, lengthM: 5 } };
  const fixtures = {
    ...w.shared,
    useActiveProjectId: () => PAIR.projectId,
    setActiveProjectId: () => {},
    useAppState: () => room,
    isCommercialHydrationComplete: () => true,
    getActiveCommercialAuthority: () => ({}),
    clearCommercialEdits: () => {},
    createCommercialAuthority: () => ({}),
    markCommercialHydrated: () => ({}),
    normaliseCommercialSelections: () => ({}),
    setActiveCommercialAuthority: () => {},
    createSaveBaseline: (project, version) => ({ project, version }),
    buildReadFailureContext: () => ({}),
    mergeProjectAndVersion: (project, version) => ({ ...project, design: version.design_state }),
    hydrateProjectIntoAppState: (project) => {
      room.roomDims.widthM = project.room_width;
      room.design = project.design;
    },
    base44: { entities: w.entities },
    createPortal: (node) => node,
    useNavigate: () => (href) => { fixtures.href = href; },
    ChevronDown: () => null, Check: () => null, Plus: () => null, AlertCircle: () => null,
    truncateVersionName: (name) => name, findNextEmptySlot: () => 2, NEW_VERSION_DEFAULT_NAME: 'New',
  };
  globalThis.__r12Open = fixtures;
  const load = async (path) => {
    const source = (await read(path))
      .replace('from "react"', `from "${hooksUrl}"`)
      .replace(/import\s+\{([^}]+)\}\s+from\s+"(?:@[^"]+|react-dom|react-router-dom|lucide-react)";/g,
        'const {$1} = globalThis.__r12Open;')
      .replace('import VersionCollisionNotice from "./VersionCollisionNotice";', 'const VersionCollisionNotice = () => null;');
    return import(toUrl(transformSync(source, { loader: 'jsx', format: 'esm' }).code));
  };
  let root;
  try {
    const state = await load('../src/components/state/projectHydrationStore.js');
    Object.assign(fixtures, state, await load('../src/components/state/projectReadCache.js'));
    state.beginProjectHydration(PAIR.projectId);
    const oldProject = await fixtures.readProjectRecord(PAIR.projectId);
    const oldVersion = await fixtures.readProjectVersionRecord(PAIR.versionId);
    state.completeDesignHydration(PAIR.projectId, {
      activeVersionId: PAIR.versionId, saveBaseline: { project: oldProject, version: oldVersion },
    });

    await w.entities.Project.update(PAIR.projectId, { room_width: 4.23 });
    await w.entities.ProjectVersion.update(PAIR.versionId, { design_state: { subwooferInstances: [{ id: 'latest' }] } });
    const Dropdown = (await load('../src/components/versions/OpenVersionDropdown.jsx')).default;
    const Hydrator = (await load('../src/components/state/ProjectDesignHydrator.jsx')).default;
    await act(async () => {
      root = create(element(Dropdown, { projectId: PAIR.projectId, projectName: 'P',
        versions: [oldVersion], activeVersionId: PAIR.versionId, readOnly: true }));
    });
    const findOpen = () => root.root.findAllByType('button').find((button) => button.props.title === 'Open the current version');
    assert.ok(findOpen());
    for (const recipient of [true, false]) {
      await act(async () => root.update(element(Dropdown, { projectId: PAIR.projectId, projectName: 'P',
        versions: [oldVersion], activeVersionId: PAIR.versionId, readOnly: recipient, blocked: true })));
      assert.equal(findOpen().props.disabled, true);
      assert.equal(root.root.findAllByType('button').every(button => button.props.disabled), true);
      await act(async () => findOpen().props.onClick());
      assert.equal(fixtures.href, undefined);
    }
    await act(async () => root.update(element(Dropdown, { projectId: PAIR.projectId, projectName: 'P',
      versions: [oldVersion], activeVersionId: PAIR.versionId, readOnly: true, blocked: false })));
    await act(async () => { findOpen().props.onClick(); });
    assert.match(fixtures.href, /shared=1/);
    assert.equal(state.getProjectHydration().design, 'pending');
    assert.equal(w.shared.getSharedProjectRecord(PAIR.projectId), null);
    await act(async () => { root.update(element(Hydrator, { projectId: PAIR.projectId })); });
    assert.equal(state.getProjectHydration().design, 'loaded');
    assert.equal(room.roomDims.widthM, 4.23);
    assert.equal(room.design.subwooferInstances[0].id, 'latest');
    assert.notEqual(state.getProjectHydration().identity.saveBaseline.version.updated_date, oldVersion.updated_date);
  } finally {
    if (root) await act(async () => root.unmount());
    delete globalThis.__r12Open;
  }
});

test('administrator evidence distinguishes upstream throttling, service errors and transport failures', async () => {
  const w = await world({ readConfig: true });
  const configRead = w.entities.SystemConfig.filter;
  const probe = { action: 'holder', project_id: PAIR.projectId, correlation_id: 'upstream-holder-test' };
  w.entities.SystemConfig.filter = async () => {
    throw Object.assign(new Error('private@example.test'), {
      status: 429, code: 'RATE_LIMIT_EXCEEDED',
      originalError: { response: { status: 429, headers: { 'retry-after': '2' } } },
    });
  };
  await assert.rejects(w.serve(probe), error => {
    assert.deepEqual(error.response, { status: 503, data: { error: 'PILOT_CONFIG_UNAVAILABLE', rate_limited: true, retry_after: '2', rate_limit_scope: 'project_share_reads' } });
    return true;
  });
  assert.match(w.diags.at(-1).summary, /upstream_status=429; upstream_code=RATE_LIMIT_EXCEEDED; retry_after=2; upstream_kind=rate_limit/);
  assert.doesNotMatch(w.diags.at(-1).summary, /private@/);

  w.entities.SystemConfig.filter = configRead;
  const findGrants = w.entities.ProjectSharePilotGrant.filter;
  w.entities.ProjectSharePilotGrant.filter = async () => {
    throw Object.assign(new Error('upstream unavailable'), { status: 502, code: 'bad_gateway' });
  };
  await assert.rejects(w.serve(probe), error => error.response.status === 503);
  assert.equal(w.diags.at(-1).stage, 'grant_lookup');
  assert.match(w.diags.at(-1).summary, /upstream_status=502; upstream_code=bad_gateway; upstream_kind=service_error/);

  w.entities.ProjectSharePilotGrant.filter = findGrants;
  w.entities.User.filter = async () => {
    throw Object.assign(new Error('socket closed'), { originalError: { code: 'ECONNRESET' } });
  };
  await assert.rejects(w.serve(probe), error => error.response.status === 503);
  assert.equal(w.diags.at(-1).stage, 'acting_participant');
  assert.match(w.diags.at(-1).summary, /upstream_code=ECONNRESET; upstream_kind=transport/);
  assert.doesNotMatch(w.diags.at(-1).summary, /upstream_status/);
});

test('two shares from one dealer use one participant verification per invocation', async () => {
  const w = await world();
  await seedSecondShare(w.entities);
  const { PILOT_PAIRS } = await import('../base44/shared/sharedProjectAuthority.js');
  const [ , extra, existing ] = PILOT_PAIRS;
  const tables = w.entities._tables;
  await w.entities.Project.create({ ...tables.Project.get(existing.projectId), id: extra.projectId,
    active_version_id: extra.versionId, name: 'Another fixture share' });
  await w.entities.ProjectVersion.create({ ...tables.ProjectVersion.get(existing.versionId),
    id: extra.versionId, project_id: extra.projectId });
  await w.entities.ProjectSharePilotGrant.create({ ...tables.ProjectSharePilotGrant.get('grant-2'),
    id: 'additional-grant', project_id: extra.projectId, version_id: extra.versionId });
  let reads = 0;
  for (const entity of ['User', 'AccountMembership', 'Account']) {
    const filter = w.entities[entity].filter;
    w.entities[entity].filter = (query, ...args) => {
      if (Object.values(query).includes(existing.owner.user) || Object.values(query).includes(existing.owner.account)) reads++;
      return filter(query, ...args);
    };
  }
  assert.equal((await w.serve({ action: 'list' })).data.projects.length, 3);
  assert.equal(reads, 3, 'two shares from the same dealer formerly used six participant reads');
  await w.entities.AccountMembership.update(existing.owner.membership, { status: 'inactive' });
  assert.equal((await w.serve({ action: 'list' })).data.projects.length, 1, 'next request still verifies revocation');
});

test('Projects discovery waits for departing release and skips an obsolete mount', async () => {
  const w = await world();
  let finishRelease;
  const releasePending = new Promise(resolve => { finishRelease = resolve; });
  const { root, tree } = await mountDiscovery(w, () => releasePending);
  const user = { id: PAIR.recipient.user, account_id: PAIR.recipient.account };
  await act(async () => root.update(tree(user)));
  assert.equal(w.sent.filter(call => call.action === 'list').length, 0);
  await act(async () => root.update(tree(null)));
  await act(async () => root.update(tree(user)));
  await act(async () => finishRelease());
  assert.equal(w.sent.filter(call => call.action === 'list').length, 1);
  await act(async () => root.unmount());
  delete globalThis.__r11Discovery;
});

test('holder polling merges focus and visibility and ignores old account results', async () => {
  const reactUrl = new URL('../node_modules/react/index.js', import.meta.url).href;
  const holder = await import(toUrl(coordinationImports(await read('../src/components/state/projectEditingStatusStore.js'))
    .replace('from "react"', `from "${reactUrl}"`)
    .replace('import { base44 } from "@/api/base44Client";', 'let base44; export function injectClient(c) { base44 = c; }')
    .replace('import { newCorrelationId } from "@/components/state/correlationId";', 'const newCorrelationId = () => "holder-test-id";')));
  const pending = [];
  holder.injectClient({ functions: { invoke: () => new Promise(resolve => pending.push(resolve)) } });
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  globalThis.window = new EventTarget();
  let root;
  const wait = () => Promise.resolve();
  function Poll({ scope }) {
    holder.useProjectEditingStatus([PAIR.projectId], scope, wait);
    return null;
  }
  try {
    await act(async () => { root = create(element(Poll, { scope: 'first account' })); });
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      void holder.refreshEditingStatus([PAIR.projectId]);
    });
    assert.equal(pending.length, 1, 'one request for initial mount, wake events and concurrent refresh');
    await act(async () => {
      holder.resetProjectEditingStatus();
      root.update(element(Poll, { scope: 'second account' }));
    });
    assert.equal(pending.length, 2);
    await act(async () => pending[1]({ data: { holder_role: 'recipient', editing_enabled: true } }));
    await act(async () => pending[0]({ data: { holder_role: 'owner', editing_enabled: false } }));
    assert.equal(holder.getProjectEditingHolder(PAIR.projectId), 'recipient');
    assert.equal(holder.getProjectEditingAvailable(PAIR.projectId), true);
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    assert.equal(pending.length, 3, 'a later refresh still performs a fresh read');
    await act(async () => pending[2]({ data: { holder_role: null } }));
  } finally {
    if (root) await act(async () => root.unmount());
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
  }
});


test('cold shared report handoff reads its exact version through the grant and rejects revocation', async () => {
  const w = await world();
  const oldWindow = globalThis.window;
  const versionId = '6b1000000000000000000018';
  const route = new URLSearchParams({
    projectId: PAIR.projectId,
    versionId,
    shared: '1',
    ctxRev: 'confirmed-context',
  });
  try {
    await w.entities.ProjectVersion.create({
      ...w.entities._tables.ProjectVersion.get(PAIR.versionId),
      id: versionId,
      version_name: 'Report design',
    });
    globalThis.window = { location: { pathname: '/RP22ClientReport', search: '?' + route } };
    assert.equal(w.shared.isSharedProject(PAIR.projectId), true);
    assert.equal(w.shared.isSharedProject('other-project'), false);
    const record = await w.shared.fetchSharedRecord(PAIR.projectId);
    assert.equal(record.version.id, versionId);
    assert.equal(record.version.version_name, 'Report design');
    assert.equal(w.shared.getSharedVersionRecord(versionId).id, versionId);
    assert.equal(w.sent[0].version_id, versionId);
    assert.equal(route.get('ctxRev'), 'confirmed-context');

    await w.entities.ProjectSharePilotGrant.update('grant-1', { active: false });
    await assert.rejects(w.shared.fetchSharedRecord(PAIR.projectId, { refresh: true }),
      error => error.response.status === 403);
    assert.equal(w.shared.getSharedVersionRecord(versionId), null);
  } finally {
    globalThis.window = oldWindow;
  }
});