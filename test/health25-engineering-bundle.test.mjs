import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { SUBWOOFER_BASS_CAPABILITIES as bank } from '../base44/shared/subwooferBassCapabilities.js';
import { SUBWOOFER_BASS_CAPABILITIES as clientBank } from '../src/components/data/subwooferBassCapabilities.js';
import { normaliseModelKey as modelKey } from '../base44/shared/modelKeyNormaliser.js';
import { normaliseModelKey as clientModelKey } from '../src/components/utils/modelKeyNormaliser.js';

const entry = 'base44/functions/publishEngineering/entry.ts';
test('Engineering verification only bundles server-safe local dependencies', async () => {
  const graph = await build({ entryPoints: [entry], bundle: true, write: false,
    metafile: true, format: 'esm', platform: 'neutral', packages: 'external' });
  for (const name of Object.keys(graph.metafile.inputs)) {
    assert.match(name, /^base44\/(?:shared|functions\/publishEngineering)\//);
  }
  for (const name of ['modelKeyNormaliser','subwooferBassCapabilities']) {
    assert.ok(graph.metafile.inputs['base44/shared/' + name + '.js']);
  }
});
test('Product verification and designer use the very same definitions', () => {
  assert.equal(clientBank, bank);
  assert.equal(modelKey, clientModelKey);
  for (const key of Object.keys(bank)) assert.ok(Object.hasOwn(bank, modelKey(key.toUpperCase())));
  const source = readFileSync(entry,'utf8');
  const guard = source.slice(source.indexOf('const installed ='),source.indexOf('// Read only until'));
  assert.match(guard,/UNKNOWN_SUBWOOFER_PRODUCT_GEOMETRY/);
  assert.match(guard,/status: 422/);
  for (const bad of ['','Unknown QA cabinet','SUB99-12']) assert.ok(!Object.hasOwn(bank,modelKey(bad)));
});
