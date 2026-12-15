import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const coordinationImports = (source) => source
  .replaceAll("@/components/state/pilotRequestCoordination", new URL("../src/components/state/pilotRequestCoordination.js", import.meta.url).href)
  .replaceAll("@/lib/rateLimitCoordination", new URL("../src/lib/rateLimitCoordination.js", import.meta.url).href);
import { editingAuthority } from '../base44/shared/editingAuthority.mjs';

const source = await readFile(new URL('../src/components/state/editingControlStore.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadStore() {
  const code = coordinationImports(source)
    .replace('import { base44 } from "@/api/base44Client";', 'let base44; export function injectClient(c) { base44 = c; }')
    .replace(
      'import { newCorrelationId, reportEditingFailure } from "@/components/state/editingControlDiagnostics";',
      'let reports = []; export const getReports = () => reports; const newCorrelationId = () => "corr-" + Math.random().toString(36).slice(2, 10); const reportEditingFailure = (r) => reports.push(r);',
    );
  return import('data:text/javascript,' + encodeURIComponent(code + `\n// ${Math.random()}`));
}

function makeWorld({ now = { t: Date.now() } } = {}) {
  let grant = { id: 'g', active: true, owner: 'dealer', recipient: 'paul', fence: 0, revision: 0, holder: null, pending: null };
  const transition = editingAuthority({ now: () => now.t, compareAndSet: async (_id, rev, next) => { if (rev !== grant.revision) return false; grant = next; return true; } });
  const faults = []; // queue of faults consumed by renew calls
  const calls = [];
  const client = { functions: { invoke: async (_fn, req) => {
    calls.push(req);
    if (req.action === 'holder') return { data: { editing_enabled: true } };
    if (req.action === 'renew' && faults.length) {
      const f = faults.shift();
      if (f === 'transport') throw new Error('Network Error');
      if (typeof f === 'number') throw Object.assign(new Error('HTTP ' + f), { response: { status: f, data: { error: f === 503 ? 'PILOT_UNAVAILABLE' : 'X' } } });
      if (f === 'ok-no-echo') return { data: { renewed: true } };
      if (f === 'wrong-fence') return { data: { renewed: true, session: req.session, fence: req.fence + 1, expiresAt: now.t + 1 } };
    }
    if (req.action === 'save') {
      const h = grant.holder;
      if (h && h.session === req.session && h.fence === req.fence && h.expiresAt > now.t) return { data: { saved: true, save_id: 's', revision: 'r' } };
      throw Object.assign(new Error('403'), { response: { status: 403, data: { error: 'PILOT_DENIED' } } });
    }
    const r = await transition(grant, { ...req, actor: 'paul' });
    if (r.status === 'ok' && req.action === 'acquire') return { data: { acquired: true, fence: r.grant.fence, expiresAt: r.grant.holder.expiresAt } };
    if (r.status === 'ok' && req.action === 'renew') return { data: { renewed: true, session: r.grant.holder.session, fence: r.grant.holder.fence, expiresAt: r.grant.holder.expiresAt } };
    if (r.status === 'ok' && req.action === 'save') return { data: { saved: true, save_id: 's', revision: 'r' } };
    if (r.status === 'ok') return { data: {} };
    if (r.status === 'expired') throw Object.assign(new Error('409'), { response: { status: 409, data: { error: 'EXPIRED' } } });
    throw Object.assign(new Error('403'), { response: { status: 403, data: { error: 'PILOT_DENIED' } } });
  } } };
  return { client, calls, faults, now, get grant() { return grant; }, set grant(v) { grant = v; } };
}

async function editing(world) {
  const store = await loadStore();
  store.injectClient(world.client);
  const res = await store.acquireEditingControl('p');
  assert.equal(res.acquired, true);
  assert.equal(store.getEditingControlState().status, 'editing');
  return store;
}

test('1. normal renewal validates authority and stays editing', async () => {
  const w = makeWorld(); const store = await editing(w);
  w.now.t += 10_000;
  assert.deepEqual(await store.renewEditingControl('p'), { renewed: true });
  assert.equal(store.getEditingControlState().status, 'editing');
  assert.equal(w.grant.holder.expiresAt, w.now.t + 30_000);
  store.clearEditingControl();
});

test('2-4. temporary failure -> verifying (saves blocked, state kept) -> same session/fence renewal restores editing', async () => {
  const w = makeWorld(); const store = await editing(w);
  const { session, fence } = store.getEditingControlState();
  const unsaved = { design: 'unsaved' }; // client-held work is never touched by the store
  w.faults.push(503);
  const first = await store.renewEditingControl('p');
  assert.equal(first.verifying, true);
  let s = store.getEditingControlState();
  assert.equal(s.status, 'verifying');
  assert.equal(s.session, session); assert.equal(s.fence, fence);
  const blocked = await store.saveSharedProject('p', unsaved);
  assert.equal(blocked.saved, false); assert.equal(blocked.verifying, true);
  assert.ok(!w.calls.some((c) => c.action === 'save'), 'no save request while authority is uncertain');
  assert.match(store.formatSaveError(blocked), /preserved/);
  await sleep(1200); // first bounded retry succeeds
  s = store.getEditingControlState();
  assert.equal(s.status, 'editing');
  assert.equal(s.session, session); assert.equal(s.fence, fence);
  const saved = await store.saveSharedProject('p', unsaved);
  assert.equal(saved.saved, true);
  assert.equal(unsaved.design, 'unsaved');
  store.clearEditingControl();
});

test('success without validated authority never restores editing', async () => {
  const w = makeWorld(); const store = await editing(w);
  w.faults.push('transport', 'ok-no-echo');
  await store.renewEditingControl('p');
  await sleep(1200);
  assert.equal(store.getEditingControlState().status, 'verifying');
  store.clearEditingControl();
});

test('5. expired lease is confirmed loss and blocks', async () => {
  const w = makeWorld(); const store = await editing(w);
  w.now.t += 31_000;
  const r = await store.renewEditingControl('p');
  assert.equal(r.lost, true);
  assert.equal(store.getEditingControlState().status, 'expired');
  assert.equal((await store.saveSharedProject('p', {})).saved, false);
  store.clearEditingControl();
});

test('5b. expiry during recovery is not extended locally', async () => {
  const w = makeWorld(); const store = await editing(w);
  w.faults.push('transport');
  await store.renewEditingControl('p');
  w.now.t += 31_000;
  await sleep(1200);
  assert.equal(store.getEditingControlState().status, 'expired');
  assert.ok(w.grant.holder.expiresAt < w.now.t, 'lease was not extended');
  store.clearEditingControl();
});

test('6. revoked grant is confirmed loss', async () => {
  const w = makeWorld(); const store = await editing(w);
  w.grant = { ...w.grant, active: false };
  const r = await store.renewEditingControl('p');
  assert.equal(r.lost, true);
  assert.equal(store.getEditingControlState().status, 'error');
  store.clearEditingControl();
});

test('7. superseded session is confirmed loss', async () => {
  const w = makeWorld(); const store = await editing(w);
  w.grant = { ...w.grant, holder: { ...w.grant.holder, session: 'someone-else' } };
  assert.equal((await store.renewEditingControl('p')).lost, true);
  assert.equal(store.getEditingControlState().status, 'error');
  store.clearEditingControl();
});

test('8. different fencing generation is confirmed loss, including an echoed wrong fence', async () => {
  const w = makeWorld(); const store = await editing(w);
  w.grant = { ...w.grant, fence: 9, holder: { ...w.grant.holder, fence: 9 } };
  assert.equal((await store.renewEditingControl('p')).lost, true);
  store.clearEditingControl();
  const w2 = makeWorld(); const s2 = await editing(w2);
  w2.faults.push('wrong-fence');
  assert.equal((await s2.renewEditingControl('p')).lost, true);
  assert.equal(s2.getEditingControlState().status, 'error');
  s2.clearEditingControl();
});

test('9. repeated transport failures use bounded retries then wait for the next scheduled renewal', async () => {
  const w = makeWorld(); const store = await editing(w);
  for (let i = 0; i < 20; i++) w.faults.push(i % 2 ? 429 : 'transport');
  await store.renewEditingControl('p');
  await sleep(8000);
  const renews = w.calls.filter((c) => c.action === 'renew').length;
  assert.equal(renews, 4, '1 attempt + 3 bounded retries');
  const s = store.getEditingControlState();
  assert.equal(s.status, 'verifying'); assert.equal(s.retriesExhausted, true);
  assert.equal(w.calls.filter((c) => c.action === 'renew').length, renews, 'no further attempts until the next scheduled renewal');
  w.faults.length = 0;
  await store.renewEditingControl('p'); // next scheduled renewal confirms
  assert.equal(store.getEditingControlState().status, 'editing');
  store.clearEditingControl();
});

test('diagnostics carry attribution only, temporary failures are not authority loss', async () => {
  const w = makeWorld(); const store = await editing(w);
  w.faults.push(503);
  await store.renewEditingControl('p');
  const [r] = store.getReports();
  assert.equal(r.action, 'renew'); assert.equal(r.stage, 'transport'); assert.equal(r.status, 503);
  assert.equal(r.code, 'PILOT_UNAVAILABLE'); assert.equal(r.authority, 'uncertain');
  assert.match(r.correlationId, /^corr-/);
  assert.deepEqual(Object.keys(r).sort(), ['action', 'authority', 'code', 'correlationId', 'projectId', 'stage', 'status']);
  store.clearEditingControl();
});

test('10. server echoes verified authority; save writer and cache recovery protections untouched', async () => {
  const handler = await readFile(new URL('../base44/functions/projectSharePilot/handler.js', import.meta.url), 'utf8');
  assert.match(handler, /renewed: true,\s*session: result\.grant\.holder\?\.session/);
  assert.match(handler, /saveWithEditingControl\(/);
  assert.match(handler, /quarantineAndRelease\(entities/);
  const diag = await readFile(new URL('../src/components/state/editingControlDiagnostics.js', import.meta.url), 'utf8');
  assert.doesNotMatch(diag, /design_state|changes|password|accessToken/);
});

test('HEALTH-18 slow renewal stays single-flight and a superseded reply cannot revive editing', async () => {
  const w=makeWorld(), store=await editing(w);
  let release, start, n=0;
  const barrier=new Promise(resolve=>release=resolve);
  const started=new Promise(resolve=>start=resolve);
  const invoke=w.client.functions.invoke;
  w.client.functions.invoke=async (...args)=>{
    const reply=await invoke(...args);
    if(args[1].action==='renew'){ n++;start();await barrier; }
    return reply;
  };
  const late=store.renewEditingControl('p');
  await started;
  await store.renewEditingControl('p');
  assert.equal(n,1);
  store.clearEditingControl();
  release();
  await late;
  assert.equal(store.getEditingControlState().status,'idle');
  assert.equal(store.getEditingControlState().fence,null);
});
