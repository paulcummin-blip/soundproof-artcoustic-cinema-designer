import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const coordinationImports = (source) => source
  .replaceAll("@/components/state/pilotRequestCoordination", new URL("../src/components/state/pilotRequestCoordination.js", import.meta.url).href)
  .replaceAll("@/lib/rateLimitCoordination", new URL("../src/lib/rateLimitCoordination.js", import.meta.url).href);

test('editor release drains all submitted saves and uses the departing fence', async () => {
  const source = await readFile(new URL('../src/components/state/editingControlStore.js', import.meta.url), 'utf8');
  const store = await import('data:text/javascript,' + encodeURIComponent(coordinationImports(source).replace(
    'import { base44 } from "@/api/base44Client";',
    'let base44; export function injectClient(client) { base44 = client; }',
  ).replace(
    /import \{ newCorrelationId[^\n]*\n/,
    'const newCorrelationId = () => "corr-test"; const reportEditingFailure = () => {};\n',
  )));
  const signals = [];
  const calls = [];
  store.injectClient({ functions: { invoke: async (_fn, body) => {
    calls.push(body);
    if (body.action === 'holder') return { data: { editing_enabled: true } };
    if (body.action === 'acquire') return { data: { acquired: true, fence: 7, expiresAt: Date.now() + 30_000 } };
    if (body.action === 'save') return new Promise(resolve => signals.push(resolve));
    if (body.action === 'release') return { data: { released: true } };
    throw new Error('Unexpected request');
  } } });
  await store.acquireEditingControl('fixture');
  const session = store.getEditingControlState().session;
  const first = store.saveSharedProject('fixture', {}, 'revision');
  const second = store.saveSharedProject('fixture', {}, 'revision');
  const release = store.releaseEditingControl('fixture');
  signals[1]({ data: { saved: true } });
  await second;
  assert.equal(calls.some(call => call.action === 'release'), false);
  assert.equal((await store.saveSharedProject('fixture', {}, 'revision')).saved, false);
  signals[0]({ data: { saved: true } });
  await first;
  await release;
  assert.deepEqual(calls.at(-1), { action: 'release', project_id: 'fixture', session, fence: 7, correlation_id: 'corr-test' });
  assert.equal(store.getEditingControlState().status, 'idle');
});