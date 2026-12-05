import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  assetFetchPolicy, readAssetsCache, writeAssetsCache, invalidateAssetsCache,
  clearAssetsCache, ensureAssetsCacheInvalidation,
} from '../src/components/projectAssets/projectAssetsSessionCache.js';
import { notifyIssuedExportStored } from '../src/components/library/issuedExportSignal.js';

// Request model of one card: 2 count requests per card when counts are eager.
const countRequests = (cards, opts) => cards.reduce((n, c) => n + (assetFetchPolicy(opts(c)).eagerCounts ? 2 : 0), 0);

test('25 collapsed cards: 50 count requests before, 0 after', () => {
  const cards = Array.from({ length: 25 }, (_, i) => i);
  assert.equal(countRequests(cards, () => ({ compact: false })), 50);
  assert.equal(countRequests(cards, () => ({ compact: true })), 0);
});

test('expanding one card loads only that card', () => {
  const cards = Array.from({ length: 25 }, (_, i) => i);
  const loads = cards.filter((c) => assetFetchPolicy({ compact: true, requested: c === 7 }).loadRecords);
  assert.deepEqual(loads, [7]);
});

test('non-card surfaces still load eagerly', () => {
  assert.deepEqual(assetFetchPolicy({ compact: false }), { loadRecords: true, eagerCounts: true });
  assert.equal(assetFetchPolicy({ compact: true, alwaysLoad: true }).eagerCounts, true);
});

test('session cache reuse, per-project invalidation on asset change, TTL', () => {
  clearAssetsCache(); ensureAssetsCacheInvalidation();
  writeAssetsCache('a', { exports: [1] }); writeAssetsCache('b', { exports: [2] });
  assert.deepEqual(readAssetsCache('a'), { exports: [1] });
  notifyIssuedExportStored('a');
  assert.equal(readAssetsCache('a'), null);
  assert.deepEqual(readAssetsCache('b'), { exports: [2] });
  assert.equal(readAssetsCache('b', Date.now() + 6 * 60 * 1000), null);
  invalidateAssetsCache('b');
});

test('card wiring: no eager counts, heading has no zero, download icon kept', () => {
  const s = fs.readFileSync('src/components/projectAssets/ProjectAssetsSection.jsx', 'utf8');
  assert.match(s, /assetFetchPolicy\(\{ compact, requested, alwaysLoad \}\)/);
  assert.match(s, /!error && loadRecords \? ' \(…\)' : ''/);
  assert.match(s, /aria-label="Download all project assets"/);
  const h = fs.readFileSync('src/components/projectAssets/useProjectWorkflowAssets.js', 'utf8');
  assert.match(h, /if \(eagerCounts\) refreshCounts\(\)/);
});
