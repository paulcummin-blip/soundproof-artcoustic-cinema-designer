/**
 * REPORT-07D.2R — editorial review harness.
 *
 * Renders the ACTUAL implemented deterministic authorities for eight review
 * fixtures and prints, verbatim, the commentary the application produces. It
 * also runs the two structural guarantees the review asks for:
 *
 *   - no multi-row observation can be selected for a single-row design;
 *   - the front/rear subwoofer statement needs the schedule's own deployment
 *     wording and can never be produced from quantity alone.
 *
 * Read-only: no provider call, no entity write, no engineering recalculation.
 */

import { buildAdiPillarHighlights } from '../src/components/report/projectReport/adiPillarHighlights.js';
import { buildSystemProductsIntroduction } from '../src/components/report/projectReport/systemProductsIntroduction.js';

const entry = ({ key, level, weight, scope, seats = null }) => ({
  key, state: 'scored', level, scope, weight, effectiveWeight: weight, seats,
});

const seatMap = (seats) => {
  const map = {};
  for (const s of seats) {
    map[s.id] = { state: 'scored', level: s.level, valueFormatted: null, isPrimary: s.isPrimary === true, row: s.row };
  }
  return map;
};

function design({ parameters = {}, roomResults = {}, seatRows = {} }) {
  const authority = {};
  const seats = {};
  for (const [key, e] of Object.entries(parameters)) {
    const rows = seatRows[key] || null;
    authority[key] = entry({
      key,
      level: e.level,
      scope: e.scope || (rows ? 'seat' : 'room'),
      weight: e.weight ?? 10,
      seats: rows ? seatMap(rows) : null,
    });
    if (rows) seats[key] = rows;
  }
  return {
    parameterAuthority: authority,
    roomResultsByParameter: roomResults,
    project: { reportCounts: { seatResultsByParameter: seats } },
  };
}

function rowsAt(level, { rows = [1], perRow = 3 } = {}) {
  const out = [];
  for (const row of rows) {
    for (let column = 1; column <= perRow; column += 1) {
      out.push({ seatId: `row${row}-c${column}`, row, column, level, isPrimary: row === rows[0] && column === 2, valueFormatted: null });
    }
  }
  return out;
}

const schedule = ({ lcr = 3, surrounds = 2, overheads = 2, subwoofers = 1, subWording = null }) => ({
  rows: [
    lcr ? { key: 'lcr', value: `SL-6 × ${lcr}` } : null,
    surrounds ? { key: 'surrounds', value: `C4-6 × ${surrounds}` } : null,
    overheads ? { key: 'overheads', value: `C4-6 × ${overheads}` } : null,
    subwoofers ? { key: 'subwoofers', value: subWording ?? `SUB3-12 × ${subwoofers} (front)` } : null,
  ].filter(Boolean),
});

// ── The eight review fixtures ───────────────────────────────────────────────
// Each is an illustrative design stated by its own configuration. None is a
// dealer project; Osprey House is not among them.

const FIXTURES = [
  {
    id: 'F1',
    name: '5.1.2 compact, single row',
    config: { dolby: '5.1.2', rows: 1, seatsPerRow: [5], subwoofers: 1, deployment: 'front only', overheads: 2 },
    summary: design({
      parameters: { p2: { level: 'L3', weight: 12 }, p3: { level: 'L3', weight: 11 }, p5: { level: 'L3', weight: 10 }, p9: { level: 'L3', weight: 9 }, p12: { level: 'L3', weight: 12 }, p17: { level: 'L3', weight: 10 }, p18: { level: 'L3', weight: 9 }, p20: { level: 'L2', weight: 9 } },
      seatRows: { p3: rowsAt('L3', { perRow: 5 }), p5: rowsAt('L3', { perRow: 5 }), p9: rowsAt('L3', { perRow: 5 }), p17: rowsAt('L3', { perRow: 5 }), p20: rowsAt('L2', { perRow: 5 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 2, overheads: 2, subwoofers: 1 }),
  },
  {
    id: 'F2',
    name: '5.2.4 compact, two rows',
    config: { dolby: '5.2.4', rows: 2, seatsPerRow: [3, 3], subwoofers: 2, deployment: 'front pair', overheads: 4 },
    summary: design({
      parameters: { p2: { level: 'L3', weight: 12 }, p3: { level: 'L3', weight: 11 }, p5: { level: 'L3', weight: 10 }, p9: { level: 'L3', weight: 9 }, p12: { level: 'L2', weight: 12 }, p17: { level: 'L3', weight: 10 }, p18: { level: 'L3', weight: 9 }, p20: { level: 'L2', weight: 9 } },
      seatRows: { p3: rowsAt('L3', { rows: [1, 2] }), p5: rowsAt('L3', { rows: [1, 2] }), p9: rowsAt('L3', { rows: [1, 2] }), p17: rowsAt('L3', { rows: [1, 2] }), p20: rowsAt('L2', { rows: [1, 2] }) },
    }),
    products: schedule({ lcr: 3, surrounds: 2, overheads: 4, subwoofers: 2 }),
  },
  {
    id: 'F3',
    name: '7.1.4 family, single row',
    config: { dolby: '7.1.4', rows: 1, seatsPerRow: [7], subwoofers: 1, deployment: 'front only', overheads: 4 },
    summary: design({
      parameters: { p2: { level: 'L4', weight: 12 }, p3: { level: 'L4', weight: 11 }, p5: { level: 'L3', weight: 10 }, p7: { level: 'L3', weight: 10 }, p9: { level: 'L4', weight: 9 }, p12: { level: 'L3', weight: 12 }, p17: { level: 'L4', weight: 10 }, p18: { level: 'L3', weight: 9 }, p20: { level: 'L3', weight: 9 } },
      seatRows: { p3: rowsAt('L4', { perRow: 7 }), p5: rowsAt('L3', { perRow: 7 }), p7: rowsAt('L3', { perRow: 7 }), p9: rowsAt('L4', { perRow: 7 }), p17: rowsAt('L4', { perRow: 7 }), p20: rowsAt('L3', { perRow: 7 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 4, overheads: 4, subwoofers: 1 }),
  },
  {
    id: 'F4',
    name: '7.2.4 family, two rows',
    config: { dolby: '7.2.4', rows: 2, seatsPerRow: [4, 4], subwoofers: 2, deployment: 'front pair', overheads: 4 },
    summary: design({
      parameters: { p4: { level: 'L4', weight: 11 }, p10: { level: 'L3', weight: 12 }, p3: { level: 'L4', weight: 10 }, p6: { level: 'L3', weight: 10 }, p12: { level: 'L3', weight: 12 }, p18: { level: 'L4', weight: 9 }, p20: { level: 'L4', weight: 9 }, p17: { level: 'L3', weight: 10 } },
      seatRows: { p4: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p10: rowsAt('L3', { rows: [1, 2], perRow: 4 }), p3: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p6: rowsAt('L3', { rows: [1, 2], perRow: 4 }), p20: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p17: rowsAt('L3', { rows: [1, 2], perRow: 4 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 4, overheads: 4, subwoofers: 2 }),
  },
  {
    id: 'F5',
    name: '7.2.4 family, two rows, front and rear bass',
    config: { dolby: '7.2.4', rows: 2, seatsPerRow: [4, 4], subwoofers: 4, deployment: 'front and rear', overheads: 4 },
    summary: design({
      parameters: { p10: { level: 'L4', weight: 12 }, p4: { level: 'L4', weight: 11 }, p3: { level: 'L4', weight: 10 }, p6: { level: 'L4', weight: 10 }, p12: { level: 'L4', weight: 12 }, p20: { level: 'L4', weight: 9 }, p18: { level: 'L4', weight: 9 }, p17: { level: 'L4', weight: 10 } },
      seatRows: { p10: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p4: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p3: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p6: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p20: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p17: rowsAt('L4', { rows: [1, 2], perRow: 4 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 4, overheads: 4, subwoofers: 4, subWording: 'SUB3-12 × 2 (front), SUB3-12 × 2 (rear)' }),
  },
  {
    id: 'F6',
    name: '9.4.6 dedicated, three rows',
    config: { dolby: '9.4.6', rows: 3, seatsPerRow: [4, 4, 4], subwoofers: 4, deployment: 'front and rear', overheads: 6 },
    summary: design({
      parameters: { p10: { level: 'L4', weight: 12 }, p9: { level: 'L4', weight: 11 }, p2: { level: 'L4', weight: 11 }, p13: { level: 'L4', weight: 12 }, p12: { level: 'L4', weight: 12 }, p17: { level: 'L4', weight: 10 }, p20: { level: 'L4', weight: 9 }, p18: { level: 'L4', weight: 9 } },
      seatRows: { p10: rowsAt('L4', { rows: [1, 2, 3], perRow: 4 }), p9: rowsAt('L4', { rows: [1, 2, 3], perRow: 4 }), p13: rowsAt('L4', { rows: [1, 2, 3], perRow: 4 }), p17: rowsAt('L4', { rows: [1, 2, 3], perRow: 4 }), p20: rowsAt('L4', { rows: [1, 2, 3], perRow: 4 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 6, overheads: 6, subwoofers: 4, subWording: 'SUB3-12 × 2 (front), SUB3-12 × 2 (rear)' }),
  },
  {
    id: 'F7',
    name: '9.4.6 dedicated, single row (multi-row control)',
    config: { dolby: '9.4.6', rows: 1, seatsPerRow: [5], subwoofers: 2, deployment: 'front pair', overheads: 6 },
    summary: design({
      parameters: { p10: { level: 'L4', weight: 12 }, p9: { level: 'L4', weight: 11 }, p13: { level: 'L4', weight: 12 }, p17: { level: 'L4', weight: 10 }, p20: { level: 'L4', weight: 9 }, p18: { level: 'L4', weight: 9 }, p12: { level: 'L4', weight: 12 } },
      seatRows: { p10: rowsAt('L4', { perRow: 5 }), p9: rowsAt('L4', { perRow: 5 }), p13: rowsAt('L4', { perRow: 5 }), p17: rowsAt('L4', { perRow: 5 }), p20: rowsAt('L4', { perRow: 5 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 6, overheads: 6, subwoofers: 2 }),
  },
  {
    id: 'F8',
    name: '5.1.4 modest, single row (no qualifying result)',
    config: { dolby: '5.1.4', rows: 1, seatsPerRow: [5], subwoofers: 1, deployment: 'front only', overheads: 4 },
    summary: design({
      parameters: { p2: { level: 'L1', weight: 12 }, p3: { level: 'L1', weight: 11 }, p5: { level: 'L1', weight: 10 }, p9: { level: 'L1', weight: 9 }, p12: { level: 'L1', weight: 12 }, p17: { level: 'L1', weight: 10 }, p18: { level: 'L1', weight: 9 }, p20: { level: 'L1', weight: 9 } },
      seatRows: { p3: rowsAt('L1', { perRow: 5 }), p5: rowsAt('L1', { perRow: 5 }), p9: rowsAt('L1', { perRow: 5 }), p17: rowsAt('L1', { perRow: 5 }), p20: rowsAt('L1', { perRow: 5 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 2, overheads: 4, subwoofers: 1 }),
  },
];

const out = { fixtures: [], productsVariants: [], checks: [] };

for (const f of FIXTURES) {
  const { pillars } = buildAdiPillarHighlights({ engineeringSummary: f.summary, productsSelected: f.products });
  const seatCount = f.config.seatsPerRow.reduce((a, b) => a + b, 0);
  out.fixtures.push({
    id: f.id,
    name: f.name,
    config: f.config,
    seats: seatCount,
    rows: f.config.rows,
    subwoofers: f.config.subwoofers,
    deployment: f.config.deployment,
    pillars: pillars.map((p) => ({
      title: p.title,
      parameters: (p.parameters || []).map((row) => row.id),
      commentary: p.commentary || '',
    })),
    systemProducts: buildSystemProductsIntroduction({ productsSelected: f.products }),
  });
}

// ── System & Products wording options ──────────────────────────────────────
const PRODUCT_CASES = [
  ['Full dedicated system, front and rear bass', schedule({ lcr: 3, surrounds: 6, overheads: 6, subwoofers: 4, subWording: 'SUB3-12 × 2 (front), SUB3-12 × 2 (rear)' })],
  ['Full dedicated system, front bass only', schedule({ lcr: 3, surrounds: 6, overheads: 6, subwoofers: 4 })],
  ['Screen and surrounds, front bass only', schedule({ lcr: 3, surrounds: 4, overheads: 0, subwoofers: 2 })],
  ['Screen only with one subwoofer', schedule({ lcr: 3, surrounds: 0, overheads: 0, subwoofers: 1 })],
  ['No products stated', { rows: [] }],
];
for (const [label, products] of PRODUCT_CASES) {
  out.productsVariants.push({ label, text: buildSystemProductsIntroduction({ productsSelected: products }) });
}

// ── Structural checks ──────────────────────────────────────────────────────
const MULTI_ROW = /seating rows|both rows|all (two|three|four) rows/i;
for (const f of out.fixtures) {
  if (f.rows !== 1) continue;
  for (const p of f.pillars) {
    out.checks.push({
      check: `${f.id} single row: ${p.title} carries no multi-row observation`,
      pass: !MULTI_ROW.test(p.commentary),
    });
  }
}
const fourFrontOnly = buildSystemProductsIntroduction({ productsSelected: schedule({ lcr: 3, surrounds: 6, overheads: 6, subwoofers: 4 }) });
out.checks.push({
  check: 'four subwoofers with no rear deployment states no front/rear claim',
  pass: !/front and the rear/i.test(fourFrontOnly || ''),
});
const frontRear = buildSystemProductsIntroduction({ productsSelected: schedule({ lcr: 3, surrounds: 6, overheads: 6, subwoofers: 4, subWording: 'SUB3-12 × 2 (front), SUB3-12 × 2 (rear)' }) });
out.checks.push({
  check: 'front and rear deployment wording produces the front/rear statement',
  pass: /front and the rear/i.test(frontRear || ''),
});
out.checks.push({
  check: 'a design with no qualifying result carries no commercial commentary',
  pass: out.fixtures.find((f) => f.id === 'F8').pillars.every((p) => p.commentary === ''),
});

import { writeFileSync } from 'node:fs';
writeFileSync('tmp-acceptance/report07d2r-library.json', JSON.stringify(out, null, 2));

for (const f of out.fixtures) {
  console.log(`\n${f.id} — ${f.name} | ${f.config.dolby} | rows ${f.rows} | seats ${f.seats} | subs ${f.subwoofers} | ${f.deployment}`);
  for (const p of f.pillars) console.log(`  [${p.title}]\n  ${p.commentary || '(no commentary)'}`);
  console.log(`  [System & Products]\n  ${f.systemProducts}`);
}
console.log('\nCHECKS');
for (const c of out.checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.check}`);