import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const coordinationImports = (source) => source
  .replaceAll("@/components/state/pilotRequestCoordination", new URL("../src/components/state/pilotRequestCoordination.js", import.meta.url).href)
  .replaceAll("@/lib/rateLimitCoordination", new URL("../src/lib/rateLimitCoordination.js", import.meta.url).href);
import { editingAuthority } from '../base44/functions/projectSharePilot/editingAuthority.mjs';

test('a lost acquire acknowledgement is retried with the same session and fence', async () => {
  let grant = { id: 'grant', active: true, owner: 'dealer', recipient: 'paul', fence: 4, revision: 10 };
  let writes = 0;
  const transition = editingAuthority({ compareAndSet: async (_id, revision, next) => {
    assert.equal(revision, grant.revision);
    grant = next;
    writes++;
    return true;
  } });
  const source = await readFile(new URL('../src/components/state/editingControlStore.js', import.meta.url), 'utf8');
  const store = await import('data:text/javascript,' + encodeURIComponent(coordinationImports(source).replace(
    'import { base44 } from "@/api/base44Client";',
    'let base44; export function injectClient(client) { base44 = client; }',
  ).replace(
    /import \{ newCorrelationId[^\n]*\n/,
    'const newCorrelationId = () => "corr-test"; const reportEditingFailure = () => {};\n',
  )));
  const sessions = [];
  store.injectClient({ functions: { invoke: async (_function, request) => {
    if (request.action === 'holder') return { data: { editing_enabled: true } };
    sessions.push(request.session);
    const result = await transition(grant, { ...request, actor: 'paul' });
    assert.equal(result.status, 'ok');
    if (sessions.length === 1) throw Object.assign(new Error('Unavailable'), { response: { status: 503 } });
    return { data: { acquired: true, fence: result.grant.fence, expiresAt: result.grant.holder.expiresAt } };
  } } });
  const result = await store.acquireEditingControl('project');
  assert.deepEqual(result, { acquired: true, fence: 5 });
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0], sessions[1]);
  assert.equal(writes, 1);
  assert.equal((await transition(grant, { action: 'acquire', actor: 'paul', session: 'other-tab' })).status, 'in_use');
  assert.equal((await transition(grant, { action: 'acquire', actor: 'dealer', session: sessions[0] })).status, 'in_use');
  assert.equal((await transition({ ...grant, pending: { id: 'save' } }, { action: 'acquire', actor: 'paul', session: sessions[0] })).status, 'recovery_required');
  assert.equal((await transition({ ...grant, active: false }, { action: 'acquire', actor: 'paul', session: sessions[0] })).status, 'denied');
});