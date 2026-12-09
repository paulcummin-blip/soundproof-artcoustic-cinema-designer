import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  instrumentClientExperience,
  configureExperienceTransport,
  setExperienceContext,
} from '../src/components/systemHealth/clientExperienceMonitor.js';
import { requestDealerNavigationUrl } from '../src/components/projects/dealerNavigationRequest.js';
import {
  stallSeverity,
  clientFailureSeverity,
  isOptionalClientOperation,
  operationInitialStage,
} from '../base44/shared/systemHealth/operationMonitor.js';

const OPT = 'function:resolveDealerAccountNavigation';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function harness(invoke) {
  const sent = [];
  configureExperienceTransport(async (name, payload) => {
    sent.push({ name, payload });
    return { data: { recorded: true } };
  });
  setExperienceContext({ userId: 'u', pagePath: '/Projects' });
  const client = instrumentClientExperience({ functions: { invoke }, entities: {} });
  const actions = () => sent.filter((s) => s.name === 'manageMonitoredOperation').map((s) => s.payload.action);
  const incidents = () => sent.filter((s) => s.name === 'recordClientExperienceIncident').map((s) => s.payload);
  return { client, sent, actions, incidents };
}
const opts = (extra = {}) => ({ monitorAfterMs: 10, timeoutMs: 80, ...extra });

test('completed lookup records start then complete, and returns the response', async () => {
  const h = harness(async () => { await sleep(30); return { data: { eligible: true, url: 'https://dealer.example/x' } }; });
  const out = await h.client.functions.invokeOptional('resolveDealerAccountNavigation', {}, opts());
  assert.equal(out.status, 'completed');
  await sleep(20);
  assert.deepEqual(h.actions(), ['start', 'complete']);
  assert.deepEqual(h.incidents(), []);
});

test('fast lookup (before monitoring begins) records nothing and does not alert', async () => {
  const h = harness(async () => ({ data: {} }));
  const out = await h.client.functions.invokeOptional('resolveDealerAccountNavigation', {}, opts({ monitorAfterMs: 1000 }));
  assert.equal(out.status, 'completed');
  await sleep(10);
  assert.deepEqual(h.actions(), []);
});

test('a lookup that never settles is abandoned within its bound and recorded as failed (timed out)', async () => {
  const h = harness(() => new Promise(() => {}));
  const started = Date.now();
  const out = await h.client.functions.invokeOptional('resolveDealerAccountNavigation', {}, opts());
  assert.equal(out.status, 'timed_out');
  assert.ok(Date.now() - started < 500);
  await sleep(20);
  assert.deepEqual(h.actions(), ['start', 'fail']);
  const fail = h.sent.find((s) => s.payload.action === 'fail').payload;
  assert.equal(fail.error_code, 'OPTIONAL_REQUEST_TIMED_OUT');
  assert.deepEqual(h.incidents(), [], 'one incident only: the monitored record carries it');
});

test('a late response after timeout is ignored and does not change the outcome or record anything', async () => {
  let release;
  const h = harness(() => new Promise((r) => { release = r; }));
  const out = await h.client.functions.invokeOptional('resolveDealerAccountNavigation', {}, opts());
  assert.equal(out.status, 'timed_out');
  await sleep(20);
  const before = h.sent.length;
  release({ data: { eligible: true, url: 'https://late.example' } });
  await sleep(20);
  assert.equal(h.sent.length, before);
});

test('cancelling (owner unmounted) records cancelled and resolves without a result', async () => {
  let release;
  const h = harness(() => new Promise((r) => { release = r; }));
  const controller = new AbortController();
  const pending = h.client.functions.invokeOptional('resolveDealerAccountNavigation', {}, opts({ signal: controller.signal, timeoutMs: 1000 }));
  await sleep(30);
  controller.abort();
  assert.equal((await pending).status, 'cancelled');
  await sleep(20);
  assert.deepEqual(h.actions(), ['start', 'cancel']);
  release({ data: { eligible: true, url: 'https://late.example' } });
  await sleep(10);
  assert.deepEqual(h.actions(), ['start', 'cancel']);
  assert.deepEqual(h.incidents(), []);
});

test('an already-cancelled signal never issues a request', async () => {
  let calls = 0;
  const h = harness(async () => { calls += 1; return { data: {} }; });
  const controller = new AbortController();
  controller.abort();
  assert.equal((await h.client.functions.invokeOptional('resolveDealerAccountNavigation', {}, opts({ signal: controller.signal }))).status, 'cancelled');
  assert.equal(calls, 0);
});

test('a server failure after monitoring began records failed; before monitoring it is reported once', async () => {
  const slowFail = harness(async () => { await sleep(30); throw Object.assign(new Error('boom'), { status: 500 }); });
  assert.equal((await slowFail.client.functions.invokeOptional('resolveDealerAccountNavigation', {}, opts())).status, 'failed');
  await sleep(20);
  assert.deepEqual(slowFail.actions(), ['start', 'fail']);
  assert.equal(slowFail.sent.find((s) => s.payload.action === 'fail').payload.error_code, 'DATA_REQUEST_FAILED');

  const fastFail = harness(async () => { throw Object.assign(new Error('boom'), { status: 503 }); });
  assert.equal((await fastFail.client.functions.invokeOptional('resolveDealerAccountNavigation', {}, opts({ monitorAfterMs: 1000 }))).status, 'failed');
  await sleep(20);
  assert.deepEqual(fastFail.actions(), []);
  assert.equal(fastFail.incidents().length, 1);
  assert.equal(fastFail.incidents()[0].operation, OPT);
});

test('ordinary 4xx responses settle as completed, not as an incident', async () => {
  const h = harness(async () => { await sleep(30); throw Object.assign(new Error('denied'), { status: 403 }); });
  assert.equal((await h.client.functions.invokeOptional('resolveDealerAccountNavigation', {}, opts())).status, 'failed');
  await sleep(20);
  assert.deepEqual(h.actions(), ['start', 'complete']);
});

test('requestDealerNavigationUrl maps outcomes and only exposes eligible urls', async () => {
  const ok = await requestDealerNavigationUrl({ invoke: async () => ({ status: 'completed', response: { data: { eligible: true, url: 'https://d.example' } } }) });
  assert.deepEqual(ok, { status: 'completed', url: 'https://d.example' });
  const ineligible = await requestDealerNavigationUrl({ invoke: async () => ({ status: 'completed', response: { data: { eligible: false, url: 'https://d.example' } } }) });
  assert.equal(ineligible.url, null);
  for (const status of ['timed_out', 'failed', 'cancelled']) {
    assert.deepEqual(await requestDealerNavigationUrl({ invoke: async () => ({ status }) }), { status, url: null });
  }
});

test('severity: optional navigation is low; every genuine operation keeps high', () => {
  assert.equal(isOptionalClientOperation(OPT), true);
  assert.equal(stallSeverity('client_request', OPT), 'low');
  assert.equal(stallSeverity('client_request', 'function:loadProject'), 'high');
  assert.equal(stallSeverity('client_request'), 'high');
  assert.equal(stallSeverity('report_export', OPT), 'high');
  assert.equal(stallSeverity('proposal_generation'), 'high');
  assert.equal(clientFailureSeverity(OPT, 'DATA_REQUEST_FAILED'), 'low');
  assert.equal(clientFailureSeverity(OPT, 'DATA_REQUEST_STALLED'), 'low');
  assert.equal(clientFailureSeverity('function:saveDesign', 'DATA_REQUEST_FAILED'), 'high');
  assert.equal(clientFailureSeverity(OPT, 'DESIGN_SAVE_FAILED'), 'high');
  assert.equal(clientFailureSeverity('data:Project.filter', 'DATA_REQUEST_STALLED'), 'high');
  assert.equal(operationInitialStage({ stage_timeline: [{ stage: OPT }], current_stage: 'completed' }), OPT);
});

test('watchdog and incident intake use the classifier; thresholds are unchanged', async () => {
  const watchdog = await readFile(new URL('../base44/functions/runSystemHealthWatchdog/entry.ts', import.meta.url), 'utf8');
  assert.match(watchdog, /stallSeverity\(op\.operation_type, operationInitialStage\(op\)\)/);
  const intake = await readFile(new URL('../base44/functions/recordClientExperienceIncident/entry.ts', import.meta.url), 'utf8');
  assert.match(intake, /clientFailureSeverity\(operation,code\)/);
  const monitor = await import('../base44/shared/systemHealth/operationMonitor.js');
  assert.deepEqual(monitor.STALL_THRESHOLDS.client_request, { suspected_ms: 120000, confirmed_ms: 180000 });
});

test('Layout and hook own an AbortController and ignore superseded lookups', async () => {
  for (const file of ['../src/Layout.jsx', '../src/components/projects/useDealerAccountNavigation.js']) {
    const src = await readFile(new URL(file, import.meta.url), 'utf8');
    assert.match(src, /new AbortController\(\)/);
    assert.match(src, /return \(\) => controller\.abort\(\)/);
    assert.match(src, /requestDealerNavigationUrl\(\{ signal: controller\.signal \}\)/);
    assert.doesNotMatch(src, /functions\.invoke\('resolveDealerAccountNavigation'/);
  }
});