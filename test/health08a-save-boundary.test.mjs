import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const uri = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const source = path => fs.readFile(new URL(path, import.meta.url), 'utf8');

test('missing electronic owner and owner preflight rejection report exactly one failure', async () => {
  const code = await source('../src/components/room/bass/optimiseWorkflow/electronicPersistence.js');
  const { outcomes, registerElectronicPersistence, withElectronicPersistence } = await import(uri(code.replace(
    /import .*saveReliabilityMonitor.*\n/,
    'export const outcomes = []; const beginSaveMeasurement = () => (ok, error) => outcomes.push([ok, error?.message]);\n',
  )));
  assert.throws(() => withElectronicPersistence('p', 'v', () => assert.fail()), /not ready/);
  const cleanup = registerElectronicPersistence('p', 'v', async () => { throw new Error('stale version'); });
  await assert.rejects(withElectronicPersistence('p', 'v', () => assert.fail()), /stale version/);
  cleanup();
  const ready = registerElectronicPersistence('p', 'v', async work => work());
  assert.equal(await withElectronicPersistence('p', 'v', () => 'verified'), 'verified');
  ready();
  assert.deepEqual(outcomes, [
    [false, 'The current project is not ready to save ADI settings.'],
    [false, 'stale version'], [true, undefined],
  ]);
});

test('a real manual measurement survives same-tab navigation, while an unchanged design creates no measurement', async () => {
  const code = (await source('../src/components/systemHealth/saveReliabilityMonitor.js'))
    .replace(/import .*base44Client.*\n/, 'const base44 = { functions: { invoke: async (name, body) => recorded.push(body.samples) } };\n')
    .replace(/import .*clientExperienceMonitor.*\n/, 'const frontendBuildId = null; const reportClientFailure = () => {}; const shouldDeferMonitoring = () => false;\n')
    .replace("'../../lib/rateLimitCoordination.js'", JSON.stringify(new URL('../src/lib/rateLimitCoordination.js', import.meta.url).href))
    .replace("'@/components/state/saveReliabilityEvidence'", JSON.stringify(new URL('../src/components/state/saveReliabilityEvidence.js', import.meta.url).href))
    .replace('location.hostname', '"localhost"');
  const harness = `export const recorded = [];
    const key='__health08aFixture';
    const sessionStorage = { getItem: () => globalThis[key], setItem: (_, value) => { globalThis[key] = value; } };
    let next; const setTimeout = callback => { next = callback; return 1; };
    export const deliver = () => next?.();\n`;
  try {
    const before = await import(uri(harness + code + '\n// prior page'));
    before.beginSaveMeasurement('p', 'v', 'manual', {})(true);
    assert.equal(globalThis.__health08aFixture, undefined);
    const baseline = {};
    const finish = before.beginSaveMeasurement('p', 'v', 'manual', baseline);
    const { observeSaveEvidence } = await import('../src/components/state/saveReliabilityEvidence.js');
    observeSaveEvidence(baseline, 'dispatched');
    observeSaveEvidence(baseline, 'acknowledged');
    finish(true);
    const after = await import(uri(harness + code + '\n// destination page'));
    await after.deliver();
    assert.equal(after.recorded.flat().length, 1);
    assert.equal(after.recorded[0][0].outcome, 'confirmed');
    assert.equal(after.recorded[0][0].source, 'manual');
    assert.equal(globalThis.__health08aFixture, '[]');
  } finally {
    delete globalThis.__health08aFixture;
  }
});
