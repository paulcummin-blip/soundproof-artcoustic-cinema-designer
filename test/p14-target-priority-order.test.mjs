// Stage A — P14 background target priority order.
// Verifies the agreed RP22 level order for every selected level, that the
// selected target is excluded (it is the foreground calculation), that the
// Minimum/Recommended basis stays distinct and same-basis targets run first,
// and that re-ordering for a new selection never drops or duplicates a target.

import assert from 'assert';
import { orderBackgroundTargets, P14_LEVEL_PRIORITY } from '../src/components/room/bass/p14TargetPriorityOrder.js';

const BASES = ['minimum', 'recommended'];
const LEVELS = [1, 2, 3, 4];
const all = [];
for (const basis of BASES) for (const level of LEVELS) all.push({ basis, level, key: `${basis}-L${level}` });

const sameBasisLevels = (selectedKey) => {
  const sel = all.find((t) => t.key === selectedKey);
  return orderBackgroundTargets(all, selectedKey).filter((t) => t.basis === sel.basis).map((t) => t.level);
};

const EXPECTED = {
  1: [2, 3, 4],        // L1 -> L2 -> L3 -> L4
  2: [3, 1, 4],        // L2 -> L3 -> L1 -> L4
  3: [4, 2, 1],        // L3 -> L4 -> L2 -> L1
  4: [3, 2, 1],        // L4 -> L3 -> L2 -> L1
};

let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`  ok - ${name}`); }

for (const basis of BASES) {
  for (const level of LEVELS) {
    test(`${basis} L${level} selected: same-basis order follows the agreed priority`, () => {
      assert.deepStrictEqual(sameBasisLevels(`${basis}-L${level}`), EXPECTED[level]);
    });
  }
}

test('selected target is excluded and all 7 others are queued exactly once', () => {
  for (const sel of all) {
    const queue = orderBackgroundTargets(all, sel.key);
    assert.strictEqual(queue.length, 7);
    assert.ok(!queue.some((t) => t.key === sel.key));
    assert.strictEqual(new Set(queue.map((t) => t.key)).size, 7);
  }
});

test('same-basis targets are queued before the other basis; both bases stay distinct', () => {
  const queue = orderBackgroundTargets(all, 'minimum-L3');
  assert.deepStrictEqual(queue.slice(0, 3).map((t) => t.basis), ['minimum', 'minimum', 'minimum']);
  assert.deepStrictEqual(queue.slice(3).map((t) => t.basis), ['recommended', 'recommended', 'recommended', 'recommended']);
  assert.deepStrictEqual(queue.slice(3).map((t) => t.level), [3, 4, 2, 1]);
});

test('re-ordering for a promoted selection keeps every non-selected target and does not mutate input', () => {
  const before = all.map((t) => t.key).join();
  const first = orderBackgroundTargets(all, 'minimum-L2');
  const second = orderBackgroundTargets(all, 'recommended-L4');
  assert.strictEqual(all.map((t) => t.key).join(), before);
  assert.ok(first.some((t) => t.key === 'recommended-L4'));
  assert.ok(second.some((t) => t.key === 'minimum-L2'));
  assert.strictEqual(second[0].key, 'recommended-L3');
});

test('unknown or missing selection falls back to a deterministic order without throwing', () => {
  assert.strictEqual(orderBackgroundTargets(all, null).length, 8);
  assert.strictEqual(orderBackgroundTargets(undefined, 'x').length, 0);
});

test('priority table matches the agreed order', () => {
  assert.deepStrictEqual([...P14_LEVEL_PRIORITY[1]], [1, 2, 3, 4]);
  assert.deepStrictEqual([...P14_LEVEL_PRIORITY[2]], [2, 3, 1, 4]);
  assert.deepStrictEqual([...P14_LEVEL_PRIORITY[3]], [3, 4, 2, 1]);
  assert.deepStrictEqual([...P14_LEVEL_PRIORITY[4]], [4, 3, 2, 1]);
});

console.log(`\n${passed} passed`);