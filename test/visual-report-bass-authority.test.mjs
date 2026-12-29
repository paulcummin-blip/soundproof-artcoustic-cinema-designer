// The consolidated Technical Report reads published results, never a raw bass contract.
import './_alias-register.mjs';
import assert from 'node:assert/strict';
const { selectClientBassPerformance } = await import('../src/components/report/client/selectClientBassPerformance.js');

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

const SEATING = [
  { id: 'seat-1', label: 'Front centre' },
  { id: 'seat-2', label: 'Rear left' },
  { id: 'seat-3', label: 'Rear right' },
];
const P20 = [
  { seatId: 'seat-1', priority: 'primary', level: 'L1', value: 8.82 },
  { seatId: 'seat-2', priority: 'secondary', level: 'L4', value: 0.15 },
  { seatId: 'seat-3', priority: 'secondary', level: 'L1', value: 8.5 },
];
const SUMMARY = {
  roomResultsByParameter: {
    14: { level: 'L3', selectedLevel: 3, requestedTargetDb: 115, achievedCapabilityDb: 118.8,
      headroomOrShortfallDb: 3.8, pass: true, isAuthoritative: true },
    18: { level: 'L2', value: 26.2, isAuthoritative: true },
    19: { level: 'L2', value: 4.95, worstFrequencyHz: 35, isAuthoritative: true },
  },
  parameterSummaries: { project: { p20: { level: 'L1' } } },
  project: { reportCounts: { seatResultsByParameter: {
    p19: [{ seatId: 'seat-2', level: 'L4', value: 0.15 }], p20: P20,
  } } },
};
const read = (summary = SUMMARY) => selectClientBassPerformance(summary, SEATING);

test('P14 states the published target level and separately preserves predicted capability and attainment', () => {
  const { p14 } = read();
  assert.equal(p14.achievedLevel, 'L3');
  assert.equal(p14.selectedLevel, 'L3');
  assert.equal(p14.requestedTargetDb, 115);
  assert.equal(p14.achievedCapabilityDb, 118.8);
  assert.equal(p14.headroomOrShortfallDb, 3.8);
  assert.equal(p14.pass, true);
  const failed = read({ roomResultsByParameter: { 14: { ...SUMMARY.roomResultsByParameter[14],
    achievedCapabilityDb: 114, headroomOrShortfallDb: -1, pass: false } } }).p14;
  assert.equal(failed.selectedLevel, 'L3');
  assert.equal(failed.pass, false);
});

test('P18 takes the published extension and grade as stated', () => {
  const { p18 } = read();
  assert.equal(p18.achievedLevel, 'L2');
  assert.equal(p18.achievedHz, 26.2);
  assert.equal(p18.publicationVerified, true);
});

test('P19 preserves the published RSP result and ignores legacy per-seat grades', () => {
  const { p19 } = read();
  assert.equal(p19.scope, 'rsp');
  assert.equal(p19.rspResult.level, 'L2');
  assert.equal(p19.rspResult.deviationDb, 4.95);
  assert.equal(p19.rspResult.worstFrequencyHz, 35);
  assert.equal(p19.perSeatResults, undefined);
});

test('P20 preserves published grades, raw values and Primary/Secondary seat identity', () => {
  const { p20, seatLabelMap } = read();
  assert.equal(p20.achievedLevel, 'L1');
  assert.deepEqual(p20.perSeatResults.map(r => [r.seatId, r.priority, r.isPrimary, r.level, r.variationDbRaw]),
    P20.map(r => [r.seatId, r.priority, r.priority === 'primary', r.level, r.value]));
  assert.equal(seatLabelMap.get('seat-2'), 'Rear left');
});

test('the report never re-grades raw values or presents missing results as zero', () => {
  assert.equal(read({}), null);
  const result = read({ ...SUMMARY, roomResultsByParameter: {
    14: { ...SUMMARY.roomResultsByParameter[14], achievedCapabilityDb: null, headroomOrShortfallDb: null },
    18: { level: 'L2', value: 17 }, 19: { level: 'L2', value: 0.15 },
  }, project: { reportCounts: { seatResultsByParameter: { p20: [
    { ...P20[0], value: null }, { ...P20[1], value: 8.82 }, { ...P20[2], value: 0 },
  ] } } } });
  assert.equal(result.p14.achievedCapabilityDb, null);
  assert.equal(result.p14.headroomOrShortfallDb, null);
  assert.equal(result.p18.achievedLevel, 'L2');
  assert.equal(result.p19.rspResult.level, 'L2');
  assert.deepEqual(result.p20.perSeatResults.map(r => r.variationDbRaw), [null, 8.82, 0]);
  assert.deepEqual(result.p20.perSeatResults.map(r => r.level), ['L1', 'L4', 'L1']);
});

let passed = 0;
let failed = 0;
for (const { name, fn } of tests) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}: ${err.message}`);
    failed++;
  }
}
console.log(`\n${passed}/${tests.length} passed, ${failed} failed`);
if (failed > 0) process.exit(1);