/**
 * REPORT-07D.2R / 07D.3 — editorial review harness.
 *
 * Renders the ACTUAL implemented deterministic authorities for eight review
 * fixtures and prints, verbatim, the commentary the application produces, with the
 * paragraph reference that produced it.
 *
 * REPORT-07D.3: each fixture now carries the COMPLETE evidence its design
 * publishes. A design with surrounds and subwoofers publishes P12, P13 and P14
 * together, and a design with paired placement measures publishes both halves
 * (P9/P10 overheads, P5/P6 surrounds). A fixture that published only one half of a
 * pair could not be held to the corrected eligibility rule, which requires the
 * evidence for every claim a paragraph makes.
 *
 * F7 is a 9.2.4 design: a 9.4.6 format carries four subwoofers, and this fixture
 * states two, so the format label was corrected to the physical deployment the
 * fixture actually describes. Its purpose is unchanged: a full-capability
 * SINGLE-ROW design, which must select no multi-row observation.
 *
 * Read-only: no provider call, no entity write, no engineering recalculation.
 */

import { buildAdiPillarHighlights } from '../components/report/projectReport/adiPillarHighlights.js';
import { selectPillarParagraph } from '../components/report/projectReport/adiPillarCommentary.js';
import { buildSystemProductsIntroduction } from '../components/report/projectReport/systemProductsIntroduction.js';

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
      parameters: { p9: { level: 'L3', weight: 12 }, p10: { level: 'L3', weight: 11 }, p5: { level: 'L3', weight: 10 }, p6: { level: 'L3', weight: 10 }, p12: { level: 'L3', weight: 12 }, p13: { level: 'L3', weight: 11 }, p14: { level: 'L3', weight: 10 }, p17: { level: 'L3', weight: 12 }, p18: { level: 'L3', weight: 11 }, p20: { level: 'L2', weight: 10 } },
      seatRows: { p9: rowsAt('L3', { perRow: 5 }), p10: rowsAt('L3', { perRow: 5 }), p5: rowsAt('L3', { perRow: 5 }), p6: rowsAt('L3', { perRow: 5 }), p17: rowsAt('L3', { perRow: 5 }), p20: rowsAt('L2', { perRow: 5 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 2, overheads: 2, subwoofers: 1 }),
  },
  {
    id: 'F2',
    name: '5.2.4 compact, two rows',
    config: { dolby: '5.2.4', rows: 2, seatsPerRow: [3, 3], subwoofers: 2, deployment: 'front pair', overheads: 4 },
    summary: design({
      parameters: { p9: { level: 'L3', weight: 12 }, p10: { level: 'L3', weight: 11 }, p5: { level: 'L3', weight: 10 }, p6: { level: 'L3', weight: 10 }, p12: { level: 'L2', weight: 12 }, p13: { level: 'L2', weight: 11 }, p14: { level: 'L2', weight: 10 }, p17: { level: 'L3', weight: 12 }, p18: { level: 'L3', weight: 11 }, p20: { level: 'L2', weight: 10 } },
      seatRows: { p9: rowsAt('L3', { rows: [1, 2] }), p10: rowsAt('L3', { rows: [1, 2] }), p5: rowsAt('L3', { rows: [1, 2] }), p6: rowsAt('L3', { rows: [1, 2] }), p17: rowsAt('L3', { rows: [1, 2] }), p20: rowsAt('L2', { rows: [1, 2] }) },
    }),
    products: schedule({ lcr: 3, surrounds: 2, overheads: 4, subwoofers: 2 }),
  },
  {
    id: 'F3',
    name: '7.1.4 family, single row',
    config: { dolby: '7.1.4', rows: 1, seatsPerRow: [7], subwoofers: 1, deployment: 'front only', overheads: 4 },
    summary: design({
      parameters: { p5: { level: 'L3', weight: 12 }, p6: { level: 'L3', weight: 11 }, p11: { level: 'L3', weight: 10 }, p9: { level: 'L3', weight: 9 }, p12: { level: 'L3', weight: 12 }, p13: { level: 'L3', weight: 11 }, p14: { level: 'L3', weight: 10 }, p17: { level: 'L4', weight: 12 }, p18: { level: 'L3', weight: 11 }, p20: { level: 'L3', weight: 10 } },
      seatRows: { p5: rowsAt('L3', { perRow: 7 }), p6: rowsAt('L3', { perRow: 7 }), p11: rowsAt('L3', { perRow: 7 }), p9: rowsAt('L3', { perRow: 7 }), p17: rowsAt('L4', { perRow: 7 }), p20: rowsAt('L3', { perRow: 7 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 4, overheads: 4, subwoofers: 1 }),
  },
  {
    id: 'F4',
    name: '7.2.4 family, two rows',
    config: { dolby: '7.2.4', rows: 2, seatsPerRow: [4, 4], subwoofers: 2, deployment: 'front pair', overheads: 4 },
    summary: design({
      parameters: { p10: { level: 'L3', weight: 12 }, p9: { level: 'L3', weight: 11 }, p4: { level: 'L4', weight: 10 }, p6: { level: 'L3', weight: 9 }, p12: { level: 'L3', weight: 12 }, p13: { level: 'L3', weight: 11 }, p14: { level: 'L3', weight: 10 }, p17: { level: 'L3', weight: 12 }, p18: { level: 'L4', weight: 11 }, p20: { level: 'L4', weight: 10 } },
      seatRows: { p10: rowsAt('L3', { rows: [1, 2], perRow: 4 }), p9: rowsAt('L3', { rows: [1, 2], perRow: 4 }), p4: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p6: rowsAt('L3', { rows: [1, 2], perRow: 4 }), p17: rowsAt('L3', { rows: [1, 2], perRow: 4 }), p20: rowsAt('L4', { rows: [1, 2], perRow: 4 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 4, overheads: 4, subwoofers: 2 }),
  },
  {
    id: 'F5',
    name: '7.2.4 family, two rows, front and rear bass',
    config: { dolby: '7.2.4', rows: 2, seatsPerRow: [4, 4], subwoofers: 4, deployment: 'front and rear', overheads: 4 },
    summary: design({
      parameters: { p9: { level: 'L4', weight: 13 }, p10: { level: 'L4', weight: 12 }, p4: { level: 'L4', weight: 11 }, p3: { level: 'L4', weight: 10 }, p12: { level: 'L4', weight: 12 }, p13: { level: 'L4', weight: 11 }, p14: { level: 'L4', weight: 10 }, p17: { level: 'L4', weight: 12 }, p20: { level: 'L4', weight: 11 }, p18: { level: 'L4', weight: 10 } },
      seatRows: { p9: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p10: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p4: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p3: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p17: rowsAt('L4', { rows: [1, 2], perRow: 4 }), p20: rowsAt('L4', { rows: [1, 2], perRow: 4 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 4, overheads: 4, subwoofers: 4, subWording: 'SUB3-12 × 2 (front), SUB3-12 × 2 (rear)' }),
  },
  {
    id: 'F6',
    name: '9.4.6 dedicated, three rows',
    config: { dolby: '9.4.6', rows: 3, seatsPerRow: [4, 4, 4], subwoofers: 4, deployment: 'front and rear', overheads: 6 },
    summary: design({
      parameters: { p10: { level: 'L4', weight: 12 }, p9: { level: 'L4', weight: 11 }, p2: { level: 'L4', weight: 11 }, p13: { level: 'L4', weight: 12 }, p12: { level: 'L4', weight: 12 }, p14: { level: 'L4', weight: 11 }, p17: { level: 'L4', weight: 10 }, p20: { level: 'L4', weight: 9 }, p18: { level: 'L4', weight: 9 } },
      seatRows: { p10: rowsAt('L4', { rows: [1, 2, 3], perRow: 4 }), p9: rowsAt('L4', { rows: [1, 2, 3], perRow: 4 }), p13: rowsAt('L4', { rows: [1, 2, 3], perRow: 4 }), p17: rowsAt('L4', { rows: [1, 2, 3], perRow: 4 }), p20: rowsAt('L4', { rows: [1, 2, 3], perRow: 4 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 6, overheads: 6, subwoofers: 4, subWording: 'SUB3-12 × 2 (front), SUB3-12 × 2 (rear)' }),
  },
  {
    id: 'F7',
    name: '9.2.4 dedicated, single row (multi-row control)',
    config: { dolby: '9.2.4', rows: 1, seatsPerRow: [5], subwoofers: 2, deployment: 'front pair', overheads: 4 },
    summary: design({
      parameters: { p10: { level: 'L4', weight: 12 }, p9: { level: 'L4', weight: 11 }, p4: { level: 'L4', weight: 10 }, p6: { level: 'L4', weight: 9 }, p12: { level: 'L4', weight: 12 }, p13: { level: 'L4', weight: 11 }, p14: { level: 'L4', weight: 10 }, p17: { level: 'L4', weight: 12 }, p20: { level: 'L4', weight: 11 }, p18: { level: 'L4', weight: 10 } },
      seatRows: { p10: rowsAt('L4', { perRow: 5 }), p9: rowsAt('L4', { perRow: 5 }), p4: rowsAt('L4', { perRow: 5 }), p6: rowsAt('L4', { perRow: 5 }), p17: rowsAt('L4', { perRow: 5 }), p20: rowsAt('L4', { perRow: 5 }) },
    }),
    products: schedule({ lcr: 3, surrounds: 6, overheads: 4, subwoofers: 2 }),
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
    pillars: pillars.map((p) => {
      const selected = selectPillarParagraph(p.title, p.parameters || [], { productsSelected: f.products });
      return {
        title: p.title,
        parameters: (p.parameters || []).map((row) => row.id),
        ref: selected?.ref ?? null,
        commentary: p.commentary || '',
      };
    }),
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
out.checks.push({
  check: 'F7 states a format whose subwoofer count matches its deployment',
  pass: Number(String(out.fixtures.find((f) => f.id === 'F7').config.dolby).split('.')[1]) === out.fixtures.find((f) => f.id === 'F7').subwoofers,
});

import { writeFileSync } from 'node:fs';
writeFileSync('tmp-acceptance/report07d2r-library.json', JSON.stringify(out, null, 2));

for (const f of out.fixtures) {
  console.log(`\n${f.id} — ${f.name} | ${f.config.dolby} | rows ${f.rows} | seats ${f.seats} | subs ${f.subwoofers} | ${f.deployment}`);
  for (const p of f.pillars) console.log(`  [${p.title}${p.ref ? ` · ${p.ref}` : ''}]\n  ${p.commentary || '(no commentary)'}`);
  console.log(`  [System & Products]\n  ${f.systemProducts}`);
}
console.log('\nCHECKS');
for (const c of out.checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.check}`);