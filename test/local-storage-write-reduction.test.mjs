// Local storage reliability: identical content causes no repeated writes, changed content
// is still saved, recovery and handoff evidence stay available, retention can never remove
// recovery data or the active design, and the installation option is no longer offered.
// Run: node --import ./test/_mount-loader.mjs --test test/local-storage-write-reduction.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();
let setCalls = 0;
const localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { setCalls += 1; store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};
globalThis.window = {
  location: { search: '?projectId=p1', href: 'http://localhost/?projectId=p1', pathname: '/RoomDesigner' },
  localStorage,
  addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true,
};
globalThis.localStorage = localStorage;
if (typeof globalThis.CustomEvent === 'undefined') globalThis.CustomEvent = class { constructor(t, o) { this.type = t; this.detail = o?.detail; } };

const { saveAutosave, loadAutosave, clearAutosave, isAutosavePayloadValid } = await import('@/components/utils/sessionAutosave');
const { publishDesignReviewHandoff, readDesignReviewHandoff, storageKey } = await import('@/components/state/designReviewHandoff');
const { pruneHandoffCache, HANDOFF_STORAGE_PREFIX, HANDOFF_RETAINED_ENTRIES } = await import('@/components/state/handoffRetention');

const reset = () => { store.clear(); setCalls = 0; globalThis.window.__ROOM_DESIGNER_ASDR_BY_VERSION__ = {}; };
const design = (extra = {}) => ({ roomDims: { widthM: 4, lengthM: 6, heightM: 2.6 }, seatingPositions: [{ id: 's1', x: 1, y: 2 }], ...extra });
const snapshot = (vid, extra = {}) => ({
  projectId: 'p1', versionId: vid, showAsdr: true, calculationFingerprint: `fp-${vid}`,
  seatingPositions: [{ id: 's1' }], analysisResult: { assessed: true }, ...extra,
});

test('recovery copy: identical content is not written again, changed content is', () => {
  reset();
  assert.equal(saveAutosave(design(), 'v1', 'p1'), 'written');
  assert.equal(setCalls, 1);
  const first = store.get('b44_roomdesigner_autosave_v3:v1');
  assert.equal(saveAutosave(design(), 'v1', 'p1'), 'unchanged');
  assert.equal(saveAutosave(design(), 'v1', 'p1'), 'unchanged');
  assert.equal(setCalls, 1, 'identical payloads must not replace the stored value');
  assert.equal(store.get('b44_roomdesigner_autosave_v3:v1'), first);

  assert.equal(saveAutosave(design({ seatingPositions: [{ id: 's1', x: 1.5, y: 2 }] }), 'v1', 'p1'), 'written');
  assert.equal(setCalls, 2);
  assert.equal(loadAutosave('v1', 'p1').payload.seatingPositions[0].x, 1.5);
});

test('recovery copy: a removed record is written again, and versions never share a copy', () => {
  reset();
  saveAutosave(design(), 'v1', 'p1');
  clearAutosave('v1', 'p1');
  assert.equal(loadAutosave('v1', 'p1'), null);
  assert.equal(saveAutosave(design(), 'v1', 'p1'), 'written');
  saveAutosave(design({ seatingPositions: [] }), 'v2', 'p1');
  assert.equal(loadAutosave('v1', 'p1').payload.seatingPositions.length, 1);
  assert.equal(loadAutosave('v2', 'p1').payload.seatingPositions.length, 0);
  assert.equal(isAutosavePayloadValid(loadAutosave('v1', 'p1').payload, 'v1', 'p1'), true);
});

test('handoff: republishing an identical result does not replace the stored copy', () => {
  reset();
  publishDesignReviewHandoff(snapshot('v1'));
  assert.equal(setCalls, 1);
  publishDesignReviewHandoff(snapshot('v1'));
  publishDesignReviewHandoff(snapshot('v1'));
  assert.equal(setCalls, 1);
});

test('handoff: a changed result is saved and valid evidence stays readable after a cold load', () => {
  reset();
  publishDesignReviewHandoff(snapshot('v1'));
  publishDesignReviewHandoff(snapshot('v1', { calculationFingerprint: 'fp-changed' }));
  assert.equal(setCalls, 2);
  globalThis.window.__ROOM_DESIGNER_ASDR_BY_VERSION__ = {};
  const stored = readDesignReviewHandoff('p1', 'v1');
  assert.equal(stored.calculationFingerprint, 'fp-changed');
  assert.equal(stored.analysisResult.assessed, true);
  assert.ok(Number(stored.publishedAt) > 0, 'the stored handoff still carries its publication time');
  assert.equal(readDesignReviewHandoff('p1', 'other-version'), null, 'a handoff never answers for another version');
});

test('retention: only the oldest handoff entries beyond the cap are retired', () => {
  reset();
  const total = HANDOFF_RETAINED_ENTRIES + 3;
  for (let i = 0; i < total; i += 1) {
    store.set(storageKey('p1', `old${i}`), JSON.stringify({ projectId: 'p1', versionId: `old${i}`, publishedAt: 1000 + i }));
  }
  store.set('b44_roomdesigner_autosave_v3:old0', '{"savedAt":1,"payload":{}}');
  store.set('soundproof:other-record', 'keep');
  const active = storageKey('p1', 'old1');
  const removed = pruneHandoffCache(active);
  const remaining = [...store.keys()].filter((k) => k.startsWith(HANDOFF_STORAGE_PREFIX));
  assert.equal(remaining.length, HANDOFF_RETAINED_ENTRIES);
  assert.ok(store.has(active), 'the active working design is never retired');
  assert.ok(store.has(storageKey('p1', 'old0')), 'a version holding a recovery copy is never retired');
  assert.ok(!removed.includes(storageKey('p1', 'old0')));
  assert.ok(store.has('soundproof:other-record'));
  assert.ok(store.has('b44_roomdesigner_autosave_v3:old0'), 'recovery copies are never touched');
});

test('retention: with every older entry protected nothing is removed', () => {
  reset();
  for (let i = 0; i < HANDOFF_RETAINED_ENTRIES + 2; i += 1) {
    store.set(storageKey('p1', `v${i}`), JSON.stringify({ publishedAt: i }));
    store.set(`b44_roomdesigner_autosave_v3:v${i}`, '{"savedAt":1,"payload":{}}');
  }
  assert.deepEqual(pruneHandoffCache(storageKey('p1', 'v0')), []);
  assert.equal([...store.keys()].filter((k) => k.startsWith(HANDOFF_STORAGE_PREFIX)).length, HANDOFF_RETAINED_ENTRIES + 2);
});

test('retention: publishing a new version retires old handoff copies without touching recovery data', () => {
  reset();
  for (let i = 0; i < HANDOFF_RETAINED_ENTRIES; i += 1) {
    store.set(storageKey('p1', `h${i}`), JSON.stringify({ projectId: 'p1', versionId: `h${i}`, publishedAt: 100 + i }));
  }
  store.set('b44_roomdesigner_autosave_v3:h0', '{"savedAt":1,"payload":{"unsaved":true}}');
  publishDesignReviewHandoff(snapshot('fresh'));
  assert.ok(store.has(storageKey('p1', 'fresh')));
  assert.ok(store.has(storageKey('p1', 'h0')), 'the version with unsaved work keeps its handoff');
  assert.ok(!store.has(storageKey('p1', 'h1')), 'the oldest unprotected entry is retired');
  assert.equal(store.get('b44_roomdesigner_autosave_v3:h0'), '{"savedAt":1,"payload":{"unsaved":true}}');
});

test('installation: the sidebar no longer offers or mounts Install Sound Proof', () => {
  const layout = fs.readFileSync(new URL('../src/Layout.jsx', import.meta.url), 'utf8');
  assert.ok(!/Install Sound Proof/.test(layout));
  assert.ok(!/InstallSoundProofDialog/.test(layout));
  assert.ok(!/installAction/.test(layout));
  const referencing = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (/\.(jsx?|mjs)$/.test(entry.name) && !path.includes('/components/install/')
        && /beforeinstallprompt|useInstallPrompt|InstallSoundProofDialog/.test(fs.readFileSync(path, 'utf8'))) referencing.push(path);
    }
  };
  walk(new URL('../src', import.meta.url).pathname);
  assert.deepEqual(referencing, []);
});