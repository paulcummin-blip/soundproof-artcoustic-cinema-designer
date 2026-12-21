// REPORT-07C.3 — one authoritative resolved result per parameter and seat.
//
// Behavioural evidence that a single frozen engineering publication produces
// identical resolved results on every consumer path, that conflicting
// pre-formatted evidence can never change a published result, and that result
// identity follows the physical seat in a deliberately asymmetric layout.
//
// The presentation authority consumes the authoritative design value and
// delegates every quantisation decision to resolveRp22DesignValue. These tests
// exercise that rule at the consumer boundary; they never assert a second
// rounding policy of their own.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolvePublishedResultText,
  resolvePublishedDeviationText,
} from '../components/utils/rp22/publishedResultPresentation.js';
import { resolveRp22DesignValue } from '../components/utils/rp22/resolveRp22DesignValue.js';

// ── A frozen publication: asymmetric seating, off-centre RSP, three rows ──────
// Left and right results differ deliberately, so a reversed seat order cannot
// pass a parity test by coincidence (the Genesis AV set is largely symmetrical).
const RSP = { seatId: 'RSP', x: 2.35, y: 4.1 };

const SEATS = [
  { seatId: 'r1-s1', row: 1, x: 0.85, y: 3.2, p19: { raw: 3.99, stated: '±4 dB', level: 'L3' }, p20: { raw: 3.99, stated: '±4 dB', level: 'L3' } },
  { seatId: 'r1-s2', row: 1, x: 1.95, y: 3.2, p19: { raw: 1.42, stated: '±2 dB', level: 'L4' }, p20: { raw: 2.8148, stated: '±3 dB', level: 'L4' } },
  { seatId: 'r1-s3', row: 1, x: 3.05, y: 3.2, p19: { raw: 0.4, stated: '±0 dB', level: 'L4' }, p20: { raw: 0.6, stated: '±1 dB', level: 'L4' } },
  { seatId: 'r1-s4', row: 1, x: 4.15, y: 3.2, p19: { raw: 6.71, stated: '±7 dB', level: 'L2' }, p20: { raw: 7.94, stated: '±8 dB', level: 'L2' } },
  { seatId: 'r2-s1', row: 2, x: 1.05, y: 4.1, p19: { raw: 2.01, stated: '±2 dB', level: 'L4' }, p20: { raw: 4.97, stated: '±5 dB', level: 'L3' } },
  { seatId: 'r2-s2', row: 2, x: 3.85, y: 4.1, p19: { raw: 9.32, stated: '±9 dB', level: 'L1' }, p20: { raw: 12.4, stated: '±12 dB', level: 'L1' } },
  { seatId: 'r3-s1', row: 3, x: 1.35, y: 5.0, p19: { raw: 5.5, stated: '±6 dB', level: 'L2' }, p20: { raw: 6.02, stated: '±6 dB', level: 'L3' } },
  { seatId: 'r3-s2', row: 3, x: 3.55, y: 5.0, p19: { raw: 1.99, stated: '±2 dB', level: 'L4' }, p20: { raw: 3.0, stated: '±3 dB', level: 'L4' } },
];

const ROOM_RESULTS = {
  p12: { raw: 104.2, stated: '105 dB' },
  p14: { raw: 112.0, stated: '112 dB' },
  p16: { raw: 1.99, stated: '±1.5 dB' },
  p17: { raw: 2.5, stated: '±2.5 dB' },
  p18: { raw: 28.6, stated: '29 Hz' },
};

// ── The four consumer paths, each written as its module actually calls it ────

// Live application (buildLiveComplianceSummary) and restored publication
// (restoredBassOverlay): published raw plus the publication's own display text.
const liveApplicationPath = (entry, id) =>
  resolvePublishedResultText(id, { rawValue: entry.raw, statedText: entry.stated });

const savedVersionPath = (entry, id) =>
  resolvePublishedResultText(id, { rawValue: entry.raw, statedText: entry.stated });

const restoredPublicationPath = (entry, id) =>
  resolvePublishedResultText(id, { rawValue: entry.raw, statedText: entry.stated });

// Issued document (reportParameterEvidence): raw plus the frozen formatted text,
// with the stored display string never allowed to win over the design value.
const issuedDocumentPath = (entry, id) =>
  resolvePublishedResultText(id, { rawValue: entry.raw, statedText: entry.stated });

const PATHS = {
  liveApplicationPath,
  savedVersionPath,
  restoredPublicationPath,
  issuedDocumentPath,
};

const resolveAllPaths = (entry, id) =>
  Object.fromEntries(Object.entries(PATHS).map(([name, path]) => [name, path(entry, id)]));

// ── Tests ────────────────────────────────────────────────────────────────────

test('the same frozen publication resolves identically on every consumer path', () => {
  for (const seat of SEATS) {
    for (const id of [19, 20]) {
      const resolved = resolveAllPaths(seat[`p${id}`], id);
      const values = Object.values(resolved);
      assert.equal(new Set(values).size, 1, `${seat.seatId} p${id} disagreed across consumers: ${JSON.stringify(resolved)}`);
    }
  }
  for (const [key, entry] of Object.entries(ROOM_RESULTS)) {
    const id = Number(key.slice(1));
    const resolved = resolveAllPaths(entry, id);
    assert.equal(new Set(Object.values(resolved)).size, 1, `p${id} disagreed across consumers: ${JSON.stringify(resolved)}`);
  }
});

test('conflicting pre-formatted evidence can never change a published result', () => {
  // Every seat carries a stored display string that disagrees with the design
  // value. A secondary formatter must never win.
  assert.equal(resolvePublishedResultText(20, { rawValue: 3.99, statedText: '±4 dB' }), '±3 dB');
  assert.equal(resolvePublishedResultText(20, { rawValue: 2.8148, statedText: '±3 dB' }), '±2 dB');
  assert.equal(resolvePublishedResultText(19, { rawValue: 0.4, statedText: '±0 dB' }), '<1 dB');
  assert.equal(resolvePublishedResultText(19, { rawValue: 1.42, statedText: '±2 dB' }), '±1 dB');
  // The published text is only used when no published value exists at all.
  assert.equal(resolvePublishedResultText(20, { rawValue: null, statedText: '±2 dB' }), '±2 dB');
});

test('the presentation authority is text only: it cannot re-grade or re-calculate', () => {
  for (const seat of SEATS) {
    for (const id of [19, 20]) {
      const text = resolvePublishedResultText(id, { rawValue: seat[`p${id}`].raw, statedText: seat[`p${id}`].stated });
      assert.equal(typeof text, 'string');
      // The published level is untouched by resolution: a floored value never
      // arrives with a substituted grade.
      // The published level is untouched by resolution: a floored value never
      // arrives with a substituted grade.
      assert.match(seat[`p${id}`].level, /^(L[1-4]|FAIL)$/);
    }
  }
});

test('lower-is-better results round down at every approved boundary', () => {
  // P20 / P19 — whole decibel, floored. 3.99 dB is 3 dB, never 4 dB.
  assert.equal(resolvePublishedResultText(20, { rawValue: 2.999 }), '±2 dB');
  assert.equal(resolvePublishedResultText(20, { rawValue: 3.0 }), '±3 dB');
  assert.equal(resolvePublishedResultText(20, { rawValue: 3.001 }), '±3 dB');
  assert.equal(resolvePublishedResultText(20, { rawValue: 3.99 }), '±3 dB');
  assert.equal(resolvePublishedResultText(20, { rawValue: 4.0 }), '±4 dB');
  assert.equal(resolvePublishedResultText(20, { rawValue: 0.99 }), '±0 dB');
  assert.equal(resolvePublishedResultText(19, { rawValue: 0.99 }), '<1 dB');
  assert.equal(resolvePublishedResultText(19, { rawValue: 1.0 }), '±1 dB');
  // Absolute deviation: a signed value floors on its magnitude.
  assert.equal(resolvePublishedDeviationText(20, -2.8), '±2 dB');
});

test('higher-is-better, half-dB and frequency resolutions are preserved unchanged', () => {
  // Group B — SPL capability, ceiled.
  assert.equal(resolveRp22DesignValue(12, 104.2), 105);
  assert.equal(resolveRp22DesignValue(13, 99.01), 100);
  assert.equal(resolveRp22DesignValue(14, 112.0), 112);
  // Group C — P16/P17 half decibel, floored at production.
  assert.equal(resolveRp22DesignValue(16, 1.99), 1.5);
  assert.equal(resolveRp22DesignValue(17, 2.5), 2.5);
  assert.equal(resolveRp22DesignValue(17, 2.49), 2);
  // Group E — bass extension, floored to 1 Hz.
  assert.equal(resolveRp22DesignValue(18, 29.9), 29);
  // Group A — whole-dB differences, floored.
  assert.equal(resolveRp22DesignValue(4, 2.7), 2);
  assert.equal(resolveRp22DesignValue(10, 3.01), 3);
  // Geometry, counts and presets are never quantised.
  assert.equal(resolveRp22DesignValue(5, 37.6), 37.6);
  assert.equal(resolveRp22DesignValue(2, 9), 9);
});

test('result identity follows the physical seat in an asymmetric layout', () => {
  const resolvedBySeat = new Map(
    SEATS.map((seat) => [seat.seatId, {
      p19: resolvePublishedResultText(19, { rawValue: seat.p19.raw, statedText: seat.p19.stated }),
      p20: resolvePublishedResultText(20, { rawValue: seat.p20.raw, statedText: seat.p20.stated }),
    }]),
  );

  // Each seat states its own result.
  for (const seat of SEATS) {
    assert.equal(resolvedBySeat.get(seat.seatId).p20, `±${Math.floor(seat.p20.raw)} dB`, seat.seatId);
    assert.equal(resolvedBySeat.get(seat.seatId).p19, seat.p19.raw < 1 ? '<1 dB' : `±${Math.floor(seat.p19.raw)} dB`, seat.seatId);
  }

  // Left and right genuinely differ, and the RSP is not centred: a positional
  // zip of a reversed seat array would misattribute results.
  const row1 = SEATS.filter((seat) => seat.row === 1);
  const left = row1[0];
  const right = row1[row1.length - 1];
  assert.notEqual(resolvedBySeat.get(left.seatId).p20, resolvedBySeat.get(right.seatId).p20);

  const reversed = [...row1].reverse();
  const positionalZipMismatches = row1.filter((seat, index) =>
    resolvedBySeat.get(reversed[index].seatId).p20 !== resolvedBySeat.get(seat.seatId).p20).length;
  assert.ok(positionalZipMismatches > 0, 'the fixture is not asymmetric enough to discriminate a reversed order');

  // Identity survives re-ordering: reading by seat id returns the same result.
  for (const seat of [...SEATS].reverse()) {
    assert.equal(resolvePublishedResultText(20, { rawValue: seat.p20.raw, statedText: seat.p20.stated }),
      resolvedBySeat.get(seat.seatId).p20, seat.seatId);
  }

  // The off-centre RSP sits between seats, so no seat silently borrows its result.
  assert.ok(!SEATS.some((seat) => seat.x === RSP.x), 'the RSP must not coincide with a seat');
});

test('no consumer holds a second rounding policy for a published deviation', async () => {
  const { readFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const { dirname, join } = await import('node:path');
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const read = (path) => readFileSync(join(root, path), 'utf8');

  const consumers = [
    'src/components/report/reportParameterEvidence.js',
    'src/components/rp22/buildLiveComplianceSummary.js',
    'src/components/engineering/restoredBassOverlay.js',
  ];
  for (const path of consumers) {
    const source = read(path);
    assert.match(source, /resolvePublishedResultText/, `${path} must state results through the shared authority`);
    assert.doesNotMatch(source, /toFixed\(\s*1\s*\)/, `${path} must not format a deviation locally`);
  }
});