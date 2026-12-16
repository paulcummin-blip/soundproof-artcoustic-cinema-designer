import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequestCoordinator, retryAfterMs } from '../src/lib/rateLimitCoordination.js';
import { retryAuthRequest } from '../src/lib/authRecovery.js';

const scope = 'project_share_reads';
const rate = (seconds, bucket = scope, extra = {}) => Object.assign(new Error('503'), {
  response: { status: 503, data: { rate_limited: true, rate_limit_scope: bucket, retry_after: String(seconds), ...extra } },
});
const flush = () => new Promise(setImmediate);

function clock() {
  let time = 100_000;
  let nextId = 0;
  const events = new Map();
  const now = () => time;
  const requests = createRequestCoordinator({
    scope, now,
    schedule: (fn, delay) => { events.set(++nextId, { fn, at: time + delay }); return nextId; },
    cancel: (id) => events.delete(id),
  });
  return {
    ...requests, now,
    async advance(delay) {
      const end = time + delay;
      while (true) {
        const [id, event] = [...events.entries()].sort((a, b) => a[1].at - b[1].at)[0] || [];
        if (!event || event.at > end) break;
        events.delete(id);
        time = event.at;
        event.fn();
        await flush();
      }
      time = end;
      await flush();
    },
  };
}

for (const seconds of [1, 3, 5, 9]) {
  test(`verified ${seconds}s Retry-After defers related reads and prioritises saving and release`, async () => {
    const c = clock();
    const sent = [];
    const start = c.now();
    await assert.rejects(c.run('holder', async () => { throw rate(seconds); }));
    const list = c.run('list', async () => sent.push(['list', c.now()]));
    const save = c.run('save', async () => sent.push(['save', c.now()]), { priority: 0 });
    const release = c.run('release', async () => sent.push(['release', c.now()]), { priority: 0 });
    assert.equal(await c.run('holder', async () => assert.fail(), { background: true }), null);
    await c.advance(seconds * 1000 - 1);
    assert.deepEqual(sent, []);
    await c.advance(1);
    await Promise.all([list, save, release]);
    assert.deepEqual(sent, ['save', 'release', 'list'].map(action => [action, start + seconds * 1000]));
  });
}

test('renewal within its verified deadline honours the observed 15s cooldown', async () => {
  const c = clock();
  const start = c.now();
  const renewalDeadline = start + 25_000;
  let sentAt = null;
  await assert.rejects(c.run('renew', async () => { throw rate(15); }, { deadline: renewalDeadline }));
  await c.advance(1000);
  const retry = c.run('renew', async () => { sentAt = c.now(); }, { deadline: renewalDeadline, priority: 0 });
  await c.advance(13_999);
  assert.equal(sentAt, null);
  await c.advance(1);
  await retry;
  assert.equal(sentAt, start + 15_000);
});

test('concurrent throttles extend the shared cooldown and queued recovery probes run serially', async () => {
  const c = clock();
  const sent = [];
  const start = c.now();
  const first = c.run('holder', async () => { throw rate(1); });
  const second = c.run('read_shared', async () => { throw rate(3); });
  await Promise.allSettled([first, second]);
  let probe;
  const a = c.run('holder', () => new Promise((resolve, reject) => {
    sent.push(['holder', c.now()]);
    probe = () => reject(rate(5));
  })).catch(error => error);
  const b = c.run('list', async () => sent.push(['list', c.now()]));
  await c.advance(3000);
  assert.deepEqual(sent, [['holder', start + 3000]]);
  probe();
  await a;
  await c.advance(4999);
  assert.equal(sent.length, 1);
  await c.advance(1);
  await b;
  assert.deepEqual(sent[1], ['list', start + 8000]);
});

test('action-only limits, stale scopes and expiry never admit a queued write', async () => {
  const c = clock();
  await assert.rejects(c.run('holder', async () => { throw rate(9, 'unverified'); }));
  assert.equal(await c.run('save', async () => 'unrelated'), 'unrelated');
  await assert.rejects(c.run('list', async () => { throw rate(9); }));
  const expired = assert.rejects(c.run('save', async () => assert.fail(), { deadline: c.now() + 2000 }), { name: 'AbortError' });
  await c.advance(2000);
  await expired;
  const stale = assert.rejects(c.run('release', async () => assert.fail()), { name: 'AbortError' });
  c.reset();
  await stale;
  await c.advance(9000);
  assert.equal(await c.run('read_shared', async () => 'fresh'), 'fresh');
});

test('authority verification preserves its three-attempt cap and honors all bounded server hints', async () => {
  const delays = [];
  let attempts = 0;
  await assert.rejects(retryAuthRequest(async () => {
    attempts++;
    throw rate(attempts === 1 ? 9 : 5, 'account_access_reads');
  }, { sleep: async ms => delays.push(ms) }));
  assert.equal(attempts, 3);
  assert.deepEqual(delays, [9000, 5000]);
  const err = { originalError: { response: { headers: { 'Retry-After': 'Sat, 05 Dec 2026 19:00:09 GMT' } } } };
  assert.equal(retryAfterMs(err, Date.parse('2026-12-05T19:00:00Z')), 9000);
  assert.equal(retryAfterMs({ response: { headers: { 'Retry-After': '−1' } } }), null);
});

async function editingStore(client) {
  const url = new URL('../src/components/state/editingControlStore.js', import.meta.url);
  const source = (await readFile(url, 'utf8'))
    .replace('import { base44 } from "@/api/base44Client";', 'let base44; export const attach = (client) => { base44 = client; };')
    .replace(/import \{ newCorrelationId, reportEditingFailure \}[^\n]*/, 'export const reports = []; const newCorrelationId = () => "correlation-id"; const reportEditingFailure = (x) => reports.push(x);')
    .replace('@/components/state/pilotRequestCoordination', new URL('../src/components/state/pilotRequestCoordination.js', import.meta.url).href + '?' + Math.random())
    .replace('@/lib/rateLimitCoordination', new URL('../src/lib/rateLimitCoordination.js', import.meta.url).href)
    .replace('@/components/state/sharedSaveOutcome', new URL('../src/components/state/sharedSaveOutcome.js', import.meta.url).href);
  const store = await import('data:text/javascript,' + encodeURIComponent(source));
  store.attach(client);
  await store.acquireEditingControl('fixture');
  return store;
}

test('uncertain throttled writes are submitted once, without a client report or an automatic replay', async () => {
  const actions = [];
  const store = await editingStore({ functions: { invoke: async (_fn, req) => {
    actions.push(req.action);
    if (req.action === 'holder') return { data: { editing_enabled: true } };
    if (req.action === 'acquire') return { data: { acquired: true, fence: 1, expiresAt: Date.now() + 30_000 } };
    throw rate(9, undefined, { rate_limit_scope: undefined });
  } } });
  try {
    const draft = { name: 'unsaved' };
    assert.equal((await store.saveSharedProject('fixture', draft, 'rev')).saved, false);
    const held = store.getEditingControlState();
    assert.equal(held.status, 'verifying');
    assert.equal(held.saveOutcomeUnverified, true);
    assert.equal(store.canRenewEditingControl('fixture', held.session, held.fence), true);
    assert.equal((await store.saveSharedProject('fixture', draft, 'rev')).saved, false);
    assert.equal(actions.filter(a => a === 'save').length, 1);
    assert.equal(store.reports.length, 0);
    assert.deepEqual(draft, { name: 'unsaved' });
  } finally { store.clearEditingControl(); }
});

test('a rate-limited save recovers the exact committed revision without replaying the write', async () => {
  let stampedSaveId;
  const writes = [];
  const revision = '2026-12-07T13:28:00Z';
  const store = await editingStore({ functions: { invoke: async (_fn, req) => {
    if (req.action === 'holder') return { data: { active: true, editing_enabled: true, pending: null,
      holder: { actor: 'editor', fence: 1, expiresAt: Date.now() + 30_000 } } };
    if (req.action === 'acquire') return { data: { acquired: true, fence: 1, expiresAt: Date.now() + 30_000 } };
    if (req.action === 'save') {
      writes.push(req);
      stampedSaveId = req.save_id;
      throw rate(1, undefined, { rate_limit_scope: undefined });
    }
    if (req.action === 'read_shared') return { data: {
      project: { id: 'fixture' },
      version: { id: 'saved-version', project_id: 'fixture', updated_date: revision,
        design_state: { _sharedSaveId: stampedSaveId, _sharedEditBy: 'editor' } },
    } };
    assert.fail('unexpected operation ' + req.action);
  } } });
  try {
    const result = await store.saveSharedProject('fixture', { design_state: {} }, '2026-12-07T13:27:00Z', 'saved-version');
    assert.deepEqual(result, { saved: true, saveId: stampedSaveId, revision });
    assert.equal(store.getEditingControlState().status, 'editing');
    assert.equal(writes.length, 1);
    assert.equal(writes[0].save_id, writes[0].correlation_id);
  } finally { store.clearEditingControl(); }
});

test('a known lease expiring before Retry-After cannot dispatch another renewal or a save', async () => {
  const actions = [];
  const store = await editingStore({ functions: { invoke: async (_fn, req) => {
    actions.push(req.action);
    if (req.action === 'holder') return { data: { editing_enabled: true } };
    if (req.action === 'acquire') return { data: { acquired: true, fence: 1, expiresAt: Date.now() + 65 } };
    throw rate(1);
  } } });
  try {
    assert.equal((await store.renewEditingControl('fixture')).verifying, true);
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(store.getEditingControlState().status, 'expired');
    assert.equal((await store.saveSharedProject('fixture', {}, 'rev')).saved, false);
    assert.deepEqual(actions, ['holder', 'acquire', 'renew']);
    assert.deepEqual(store.reports, []);
  } finally { store.clearEditingControl(); }
});


test('throttled release waits, verifies the departing fence, and uses at most the existing retry', async () => {
  const calls = [];
  let firstReleaseAt, requests = 0;
  const store = await editingStore({ functions: { invoke: async (_fn, req) => {
    calls.push({ action: req.action, at: Date.now(), fence: req.fence });
    if (req.action === 'holder') return { data: { editing_enabled: true, holder: { fence: 17, expiresAt: Date.now() + 30_000 } } };
    if (req.action === 'acquire') return { data: { acquired: true, fence: 17, expiresAt: Date.now() + 30_000 } };
    if (req.action === 'release' && ++requests === 1) {
      firstReleaseAt = Date.now();
      throw rate(1);
    }
    return { data: { released: true } };
  } } });
  try {
    assert.deepEqual(await store.releaseEditingControl('fixture'), { released: true });
    assert.deepEqual(calls.map(c => c.action), ['holder', 'acquire', 'release', 'holder', 'release']);
    assert.ok(calls[3].at >= firstReleaseAt + 1000);
    assert.ok(calls[4].at >= firstReleaseAt + 1000);
    assert.equal(calls[4].fence, 17);
    assert.equal(store.reports.length, 0);
  } finally { store.clearEditingControl(); }
});

test('client monitoring neither reports a verified throttle twice nor flushes unrelated telemetry during cooldown', async () => {
  const { invokePilotRequest, resetPilotRequests } = await import('../src/components/state/pilotRequestCoordination.js');
  const { configureExperienceTransport, flushExperienceIncidents, reportClientFailure } =
    await import('../src/components/systemHealth/clientExperienceMonitor.js');
  const calls = [];
  configureExperienceTransport(async (_name, body) => { calls.push(body.operation); return { recorded: true }; });
  try {
    const fault = rate(9);
    await assert.rejects(invokePilotRequest({ functions: { invoke: async () => { throw fault; } } }, { action: 'holder' }));
    reportClientFailure({ code: 'DATA_REQUEST_FAILED', operation: 'same-throttle', error: fault });
    reportClientFailure({ code: 'RENDER_FAILED', operation: 'unrelated-render' });
    await flushExperienceIncidents();
    assert.deepEqual(calls, []);
    resetPilotRequests();
    await flushExperienceIncidents();
    assert.deepEqual(calls, ['unrelated-render']);
  } finally { resetPilotRequests(); }
});

test('a verified refusal before save admission may retry once on the exact same revision and id', async () => {
  const saves = [];
  const store = await editingStore({functions:{invoke:async (_name, request) => {
    if (request.action === 'holder') return {data:{editing_enabled:true}};
    if (request.action === 'acquire') return {data:{acquired:true,fence:5,expiresAt:Date.now()+30_000}};
    assert.equal(request.action, 'save');
    saves.push(structuredClone(request));
    if (saves.length === 1) throw rate(1,scope,{write_not_started:true});
    return {data:{saved:true,revision:'next',save_id:request.save_id}};
  }}});
  try {
    const start = Date.now();
    const result = await store.saveSharedProject('fixture',{name:'work'},'r1','v1');
    assert.equal(result.saved,true);
    assert.equal(saves.length,2);
    assert.deepEqual(saves[0],saves[1]);
    assert.ok(Date.now()-start>=990);
  } finally { store.clearEditingControl(); }
});

test('a 25 second holder limit queues the first autosave within the original lease and yields to renewal', async () => {
  const c=clock(), start=c.now(), events=[];
  await assert.rejects(c.run('holder',async()=>{throw rate(25)}));
  const save=c.run('save',async()=>events.push('save'),{priority:0,deadline:start+35000});
  const renew=c.run('renew',async()=>events.push('renew'),{priority:-1,deadline:start+35000});
  await c.advance(24999);
  assert.deepEqual(events,[]);
  await c.advance(1);
  await Promise.all([renew,save]);
  assert.deepEqual(events,['renew','save']);
});
test('publication may repeat a refused holder check but never a mutation',async()=>{
  const {readPublicationHolder}=await import('../src/components/state/pilotRequestCoordination.js');
  let calls=0;
  const client={functions:{invoke:async()=>{if (++calls===1) throw rate(1);return {data:{active:true}}}}};
  const options={isCurrent:()=>true,deadline:Date.now()+5000,priority:1};
  assert.equal((await readPublicationHolder(client,{action:'holder'},options)).data.active,true);
  await assert.rejects(readPublicationHolder(client,{action:'save'},options));
  assert.equal(calls,2);
});

test('HEALTH-18 release and holder can honour a 29s read limit inside the last confirmed lease only', async()=>{
  for(const action of ['release','holder']){
    const c=clock(),start=c.now(),sent=[];
    await assert.rejects(c.run('release',async()=>{throw rate(29)}));
    await assert.rejects(c.run(action,async()=>assert.fail(),{deadline:start+28000}),{name:'AbortError'});
    const inside=c.run(action,async()=>sent.push(c.now()),{priority:0,deadline:start+39000});
    await c.advance(28999);assert.deepEqual(sent,[]);
    await c.advance(1);await inside;assert.deepEqual(sent,[start+29000]);
  }
});
