// REPORT-07D.3 — commercial claim evidence integrity.
//
// Behavioural evidence for the permanent commercial claim rule:
//
//   A commercial observation is supported only by the specific engineering result
//   or verified design fact that establishes ITS OWN subject. Membership of a
//   performance pillar is not evidence for every claim relating to that pillar.
//
// The suite is organised as the review requires:
//
//   1. The four confirmed defects, each reproduced in isolation and then held to
//      its corrected behaviour.
//   2. An isolated single-parameter sweep of P1–P21 at every representative level,
//      including missing and assumed evidence, asserting the exact paragraph
//      reference selected (or none).
//   3. Combinations where one result is strong and a related result is weak or
//      unavailable.
//   4. Verified configuration gating: a claim that names a channel group needs the
//      group installed, and a front/rear bass claim needs the deployment.
//   5. Preservation of the single-row, multi-row and physical deployment
//      protections established by REPORT-07D.2R.
//   6. Completeness: every P1–P21 has a stated position, and every paragraph in
//      the eligibility matrix is reachable from its own minimum evidence.
//
// Fixtures only: no live project, no provider, no writes, no engineering
// recalculation.

import { describe, it } from 'vitest';
import assert from 'node:assert/strict';

import {
  selectPillarParagraph,
  buildPillarCommentary,
  PILLAR_ELIGIBILITY_MATRIX,
  PARAMETERS_WITHOUT_COMMERCIAL_OBSERVATION,
  PARAMETERS_AVAILABLE_TO_DESIGN_INTENT,
} from '../components/report/projectReport/adiPillarCommentary.js';
import { buildSystemProductsIntroduction } from '../components/report/projectReport/systemProductsIntroduction.js';
import { buildAdiPillarHighlights } from '../components/report/projectReport/adiPillarHighlights.js';
import { PARAM_CATEGORIES } from '../components/report/technical/technicalParameterMeta.js';
import { HIGHLIGHT_PRIORITY } from '../../base44/shared/adiReportEvidenceRules.js';

const SPATIAL = 'Spatial Resolution';
const DYNAMIC = 'Dynamic Range';
const TIMBRE = 'Timbre Matching';

/**
 * A seat-scoped result's assessed rows, in the shape the page passes to the
 * commentary: one entry per seating row, each carrying that row's own seats.
 * `seats.length` is therefore the number of ROWS assessed, never the seat count.
 */
const rowSet = (level, rowCount = 1, perRow = 3) => Array.from({ length: rowCount }, (_, r) => ({
  label: `Row ${r + 1}`,
  seats: Array.from({ length: perRow }, (_, c) => ({
    seatId: `row${r + 1}-c${c + 1}`,
    isPrimary: r === 0 && c === 1,
    level,
    value: null,
  })),
  floor: level,
}));

/** One selected parameter record, as the page builds it. */
const param = (id, level, { weight = 10, rows = null, state = 'scored', assumed = false } = {}) => ({
  id,
  level,
  weight,
  scope: rows ? 'Seat' : 'Room',
  seats: rows,
  value: null,
  state,
  ...(assumed ? { assumed: true } : {}),
});

const schedule = ({ lcr = 3, surrounds = 4, overheads = 4, subwoofers = 2, subWording = null } = {}) => ({
  rows: [
    lcr ? { key: 'lcr', value: `SL-6 × ${lcr}` } : null,
    surrounds ? { key: 'surrounds', value: `C4-6 × ${surrounds}` } : null,
    overheads ? { key: 'overheads', value: `C4-6 × ${overheads}` } : null,
    subwoofers ? { key: 'subwoofers', value: subWording ?? `SUB3-12 × ${subwoofers} (front)` } : null,
  ].filter(Boolean),
});

const FULL = schedule();

/** The paragraph reference this evidence selects in this pillar, or null. */
const ref = (pillar, params, sources = {}) => selectPillarParagraph(pillar, params, {
  productsSelected: FULL,
  ...sources,
})?.ref ?? null;

/** The commercial text this evidence produces in this pillar. */
const text = (pillar, params, sources = {}) => buildPillarCommentary(pillar, params, {
  productsSelected: FULL,
  ...sources,
});

// ── 1. The four confirmed defects ───────────────────────────────────────────

describe('REPORT-07D.3 · confirmed evidence-selection defects', () => {
  it('P16 alone (L4) produces no Dynamic Range claim', () => {
    // P16 is screen-channel frequency-response variance. It establishes neither
    // output capability, nor dynamic range, nor subwoofer performance, so no
    // Dynamic Range observation is supported by it.
    const params = [param(16, 'L4', { weight: 12, rows: rowSet('L4') })];
    assert.equal(ref(DYNAMIC, params), null);
    assert.equal(text(DYNAMIC, params), '');
  });

  it('P18 alone (L2) produces no tonal-matching claim', () => {
    // P18 is bass extension. It provides no evidence of loudspeaker tonal
    // matching, so with no other verified fact in the pillar the Timbre Matching
    // pillar stays silent.
    const params = [param(18, 'L2', { weight: 10 })];
    const sources = { productsSelected: schedule({ lcr: 2 }) };
    assert.equal(ref(TIMBRE, params, sources), null);
    assert.equal(text(TIMBRE, params, sources), '');
  });

  it('P18 alone (L4) claims extension only, never tonal matching', () => {
    const params = [param(18, 'L4', { weight: 10 })];
    assert.equal(ref(TIMBRE, params), 'TM-3');
    assert.doesNotMatch(text(TIMBRE, params), /tonal|character|voice/i);
  });

  it('P11 alone (L4) makes no spacing or matching claim about the surrounds', () => {
    // P11 states that the surrounds sit within their recommended zones. It does
    // not establish angular spacing (P5) or level matching (P6).
    const params = [param(11, 'L4', { weight: 10 })];
    assert.equal(ref(SPATIAL, params), 'SR-4');
    assert.doesNotMatch(text(SPATIAL, params), /spaced and matched|within their recommended|zone/i);
  });

  it('P20 alone (L4) claims seat-to-seat consistency only', () => {
    // P20 establishes seat-to-seat consistency. It does not establish extension
    // (P18), an output capability (P14) or an identical subjective weight.
    const params = [param(20, 'L4', { weight: 10, rows: rowSet('L4') })];
    assert.equal(ref(TIMBRE, params), 'TM-2');
    const copy = text(TIMBRE, params);
    assert.doesNotMatch(copy, /depth|deepest|extension|lowest octaves|same weight|weight wherever/i);
    assert.match(copy, /consistency|even/i);
  });
});

// ── 2. Isolated single-parameter sweep, P1–P21 ──────────────────────────────

describe('REPORT-07D.3 · isolated parameter evidence', () => {
  const SEAT_PARAMS = new Set([1, 4, 5, 6, 9, 10, 16, 17, 20]);
  const paramsFor = (id, level) => [param(id, level, {
    rows: SEAT_PARAMS.has(id) ? rowSet(level) : null,
  })];

  // The exact paragraph reference one isolated result supports in its OWN pillar.
  // `null` means the parameter substantiates no commercial observation alone.
  // A single result never substantiates a claim it does not establish: no isolated
  // P12/P13/P14/P16 result selects a Dynamic Range observation, no isolated P18
  // result selects a tonal observation, and no isolated P20 result states depth.
  const SPATIAL_LAYOUT = { L1: 'SR-4', L2: 'SR-4', L3: 'SR-4', L4: 'SR-4' };
  const NO_OBSERVATION = { L1: null, L2: null, L3: null, L4: null };
  const EXPECTED = {
    1: [SPATIAL, SPATIAL_LAYOUT],
    2: [SPATIAL, SPATIAL_LAYOUT],
    3: [SPATIAL, { L1: 'SR-4', L2: 'SR-4', L3: 'SR-3', L4: 'SR-3' }],
    4: [SPATIAL, SPATIAL_LAYOUT],
    5: [SPATIAL, SPATIAL_LAYOUT],
    6: [SPATIAL, SPATIAL_LAYOUT],
    7: [SPATIAL, SPATIAL_LAYOUT],
    9: [SPATIAL, SPATIAL_LAYOUT],
    10: [SPATIAL, SPATIAL_LAYOUT],
    11: [SPATIAL, SPATIAL_LAYOUT],
    12: [DYNAMIC, NO_OBSERVATION],
    13: [DYNAMIC, NO_OBSERVATION],
    14: [DYNAMIC, NO_OBSERVATION],
    16: [DYNAMIC, NO_OBSERVATION],
    // TM-5 is a verified CONFIGURATION FACT (three screen channels of one model),
    // so it is available whenever this pillar carries a published result at all and
    // is the floor for every Timbre Matching row. It is never a claim about the
    // parameter listed, which is why the rows below still assert the specific
    // observation each parameter establishes once its own evidence reaches it.
    17: [TIMBRE, { L1: 'TM-5', L2: 'TM-5', L3: 'TM-4', L4: 'TM-4' }],
    18: [TIMBRE, { L1: 'TM-5', L2: 'TM-5', L3: 'TM-3', L4: 'TM-3' }],
    19: [TIMBRE, { L1: 'TM-5', L2: 'TM-5', L3: 'TM-5', L4: 'TM-5' }],
    20: [TIMBRE, { L1: 'TM-5', L2: 'TM-5', L3: 'TM-2', L4: 'TM-2' }],
  };

  for (const id of Object.keys(EXPECTED).map(Number)) {
    const [pillar, byLevel] = EXPECTED[id];
    for (const level of ['L1', 'L2', 'L3', 'L4']) {
      it(`P${id} at ${level} selects only the observation it establishes`, () => {
        assert.equal(
          ref(pillar, paramsFor(id, level)),
          byLevel[level],
          `P${id} at ${level} in ${pillar}`,
        );
      });
    }
  }

  it('a result handed to a pillar it does not belong to claims nothing new', () => {
    // P12 is screen output: in the spatial pillar only the layout fact is stated,
    // never an output or placement claim.
    assert.equal(ref(SPATIAL, [param(12, 'L4')]), 'SR-4');
    assert.doesNotMatch(text(SPATIAL, [param(12, 'L4')]), /output|capability|weight/i);
    // Bass results state nothing in the Dynamic Range pillar.
    assert.equal(ref(DYNAMIC, [param(18, 'L4')]), null);
    assert.equal(ref(DYNAMIC, [param(20, 'L4', { rows: rowSet('L4') })]), null);
  });

  it('assumed parameters are never commercial evidence', () => {
    // P8 upfiring/elevation, P15 background noise target, P21 early reflections.
    for (const [id, pillar] of [[8, SPATIAL], [15, DYNAMIC], [21, TIMBRE]]) {
      assert.equal(ref(pillar, [param(id, 'L4', { state: 'assumed' })]), null, `P${id} state=assumed`);
      assert.equal(ref(pillar, [param(id, 'L4', { assumed: true })]), null, `P${id} assumed=true`);
    }
  });

  it('an assumed result never displaces a supported one beside it', () => {
    const params = [param(21, 'L4', { state: 'assumed' }), param(17, 'L3', { weight: 9 })];
    assert.equal(ref(TIMBRE, params), 'TM-4');
  });

  it('missing evidence produces no commentary rather than a substitute claim', () => {
    assert.equal(ref(DYNAMIC, []), null);
    assert.equal(ref(SPATIAL, []), null);
    assert.equal(ref(TIMBRE, []), null);
  });
});

// ── 3. Strong result, related result weak or unavailable ────────────────────

describe('REPORT-07D.3 · combined claims require the evidence for every claim', () => {
  it('overhead spacing without level matching makes no combined claim', () => {
    assert.equal(ref(SPATIAL, [param(9, 'L4', { weight: 12 })]), 'SR-4');
    assert.equal(ref(SPATIAL, [param(9, 'L4', { weight: 12 }), param(10, 'L2')]), 'SR-4');
    assert.equal(ref(SPATIAL, [param(9, 'L4', { weight: 12 }), param(10, 'L3')]), 'SR-1');
  });

  it('surround spacing without level matching makes no combined claim', () => {
    assert.equal(ref(SPATIAL, [param(5, 'L4', { weight: 12 })]), 'SR-4');
    assert.equal(ref(SPATIAL, [param(5, 'L4', { weight: 12 }), param(6, 'L1')]), 'SR-4');
    assert.equal(ref(SPATIAL, [param(5, 'L4', { weight: 12 }), param(6, 'L3')]), 'SR-2');
  });

  it('the front-stage seating clause needs screen level matching across rows', () => {
    const oneRow = ref(SPATIAL, [param(3, 'L3', { weight: 12 }), param(4, 'L4', { rows: rowSet('L4') })]);
    assert.equal(oneRow, 'SR-3');
    assert.doesNotMatch(text(SPATIAL, [param(3, 'L3', { weight: 12 }), param(4, 'L4', { rows: rowSet('L4') })]), /seating rows/);

    const twoRows = [param(3, 'L3', { weight: 12 }), param(4, 'L4', { rows: rowSet('L4', 2) })];
    assert.equal(ref(SPATIAL, twoRows), 'SR-3');
    assert.match(text(SPATIAL, twoRows), /both seating rows/);

    const weakMatch = [param(3, 'L3', { weight: 12 }), param(4, 'L2', { rows: rowSet('L2', 2) })];
    assert.doesNotMatch(text(SPATIAL, weakMatch), /seating rows/);
  });

  it('the front-wide clause needs wide placement AND the wide channel allocation', () => {
    const params = [param(3, 'L3', { weight: 12 }), param(7, 'L3')];
    assert.match(text(SPATIAL, params, { dolbyConfig: '9.4.6' }), /wide loudspeakers/);
    assert.doesNotMatch(text(SPATIAL, params, { dolbyConfig: '7.2.4' }), /wide loudspeakers/);
    assert.match(
      text(SPATIAL, params, { dolbyConfig: '7.2.4', sevenBedLayoutType: 'wides' }),
      /wide loudspeakers/,
    );
  });

  it('screen and non-screen output without published bass output makes no bass claim', () => {
    const params = [param(12, 'L4', { weight: 12 }), param(13, 'L4', { weight: 11 })];
    assert.equal(ref(DYNAMIC, params), null);
    assert.equal(text(DYNAMIC, params), '');
  });

  it('a strong screen stage with a weak bass result falls to the modest observation', () => {
    const params = [param(12, 'L4', { weight: 12 }), param(13, 'L4', { weight: 11 }), param(14, 'L2', { weight: 10 })];
    assert.equal(ref(DYNAMIC, params), 'DR-4');
    const noBass = [param(12, 'L4', { weight: 12 }), param(13, 'L4', { weight: 11 }), param(14, 'L1', { weight: 10 })];
    assert.equal(ref(DYNAMIC, noBass), null);
  });

  it('the complete output set selects the strong observation', () => {
    const params = [
      param(12, 'L4', { weight: 12 }), param(13, 'L4', { weight: 11 }), param(14, 'L4', { weight: 10 }),
    ];
    assert.equal(ref(DYNAMIC, params), 'DR-1');
  });

  it('bass across rows needs extension, consistency AND two assessed rows', () => {
    const twoRows = [param(20, 'L4', { weight: 12, rows: rowSet('L4', 2) }), param(18, 'L3', { weight: 9 })];
    assert.equal(ref(TIMBRE, twoRows), 'TM-1');

    const oneRow = [param(20, 'L4', { weight: 12, rows: rowSet('L4') }), param(18, 'L3', { weight: 9 })];
    assert.equal(ref(TIMBRE, oneRow), 'TM-2');

    const noExtension = [param(20, 'L4', { weight: 12, rows: rowSet('L4', 2) }), param(18, 'L2', { weight: 9 })];
    assert.equal(ref(TIMBRE, noExtension), 'TM-2');
  });

  it('tonal consistency is never inferred from a bass result', () => {
    const params = [param(17, 'L4', { weight: 12 }), param(20, 'L1', { weight: 9, rows: rowSet('L1') })];
    assert.equal(ref(TIMBRE, params), 'TM-4');
    assert.doesNotMatch(text(TIMBRE, params), /bass/i);
  });
});

// ── 4. Verified configuration gating ────────────────────────────────────────

describe('REPORT-07D.3 · claims that name a channel group need the group installed', () => {
  it('no installed overheads means no overhead observation', () => {
    const params = [param(9, 'L4', { weight: 12 }), param(10, 'L4', { weight: 11 })];
    assert.equal(ref(SPATIAL, params, { productsSelected: schedule({ overheads: 0 }) }), 'SR-4');
  });

  it('no installed surrounds means neither a surround claim nor a layout claim', () => {
    const surround = [param(5, 'L4', { weight: 12 }), param(6, 'L4', { weight: 11 })];
    assert.equal(ref(SPATIAL, surround, { productsSelected: schedule({ surrounds: 0 }) }), null);
    // Coverage needs the group installed, so TM-4 is withheld; the front-three
    // configuration fact does not depend on it and is stated instead.
    assert.equal(ref(TIMBRE, [param(17, 'L4')], { productsSelected: schedule({ surrounds: 0 }) }), 'TM-5');
  });

  it('no installed subwoofers means no bass claim', () => {
    // P18 cannot claim extension without installed subwoofers. The pillar falls to
    // the front-three configuration fact, which makes no bass claim of any kind.
    const noSubs = schedule({ subwoofers: 0 });
    assert.equal(ref(TIMBRE, [param(18, 'L4')], { productsSelected: noSubs }), 'TM-5');
    assert.doesNotMatch(
      text(TIMBRE, [param(18, 'L4')], { productsSelected: noSubs }),
      /bass|subwoofer|octave|depth|low end/i,
    );
    assert.equal(ref(TIMBRE, [param(20, 'L4', { rows: rowSet('L4') })], { productsSelected: noSubs }), 'TM-2');
  });

  it('no schedule at all means no commentary', () => {
    const params = [param(9, 'L4', { weight: 12 }), param(10, 'L4', { weight: 11 })];
    assert.equal(selectPillarParagraph(SPATIAL, params, {})?.ref ?? null, null);
  });
});

// ── 5. Preserved REPORT-07D.2R protections ─────────────────────────────────

describe('REPORT-07D.3 · preserved structural protections', () => {
  it('a single-row design never selects the multi-row observation', () => {
    const oneRow = [param(20, 'L4', { weight: 12, rows: rowSet('L4') }), param(18, 'L4', { weight: 11 })];
    assert.equal(ref(TIMBRE, oneRow), 'TM-2');
    assert.doesNotMatch(text(TIMBRE, oneRow), /seating rows|both rows/i);
  });

  it('a multi-row design states the rows it actually assessed', () => {
    const threeRows = [param(20, 'L4', { weight: 12, rows: rowSet('L4', 3) }), param(18, 'L4', { weight: 11 })];
    assert.equal(ref(TIMBRE, threeRows), 'TM-1');
    assert.match(text(TIMBRE, threeRows), /three seating rows/);
    assert.match(text(TIMBRE, threeRows), /all three rows/);
  });

  it('a front/rear bass statement needs the deployment, never the quantity', () => {
    const fourFrontOnly = buildSystemProductsIntroduction({
      productsSelected: schedule({ subwoofers: 4, subWording: 'SUB3-12 × 4 (front)' }),
    });
    assert.doesNotMatch(fourFrontOnly, /front and the rear/i);

    const frontAndRear = buildSystemProductsIntroduction({
      productsSelected: schedule({ subwoofers: 4, subWording: 'SUB3-12 × 2 (front), SUB3-12 × 2 (rear)' }),
    });
    assert.match(frontAndRear, /front and the rear/i);
  });

  it('the subwoofer quantity phrase follows the stated quantity', () => {
    const one = [param(12, 'L3', { weight: 12 }), param(13, 'L3', { weight: 11 }), param(14, 'L3', { weight: 10 })];
    assert.match(text(DYNAMIC, one, { productsSelected: schedule({ subwoofers: 1 }) }), /the single subwoofer/);
    assert.match(text(DYNAMIC, one, { productsSelected: schedule({ subwoofers: 2 }) }), /the twin subwoofers/);
    assert.match(text(DYNAMIC, one, { productsSelected: schedule({ subwoofers: 4 }) }), /four dedicated subwoofers/);
  });
});

// ── 5b. P17 coverage, DR-4 contrast, P16/P19 availability ──────────────────

describe('REPORT-07D.3 · P17 supports coverage, never tonal equivalence', () => {
  it('a strong coverage result states coverage and claims no tonal equivalence', () => {
    const params = [param(17, 'L4', { weight: 12 })];
    assert.equal(ref(TIMBRE, params), 'TM-4');
    const copy = text(TIMBRE, params);
    assert.match(copy, /coverage/i);
    assert.doesNotMatch(copy, /tonal|keeps its own sound|identical|character of the loudspeakers/i);
  });

  it('a modest coverage result never becomes a tonal claim either', () => {
    const params = [param(17, 'L2', { weight: 12 })];
    const copy = text(TIMBRE, params);
    assert.doesNotMatch(copy, /consistent tonal character|keeps its own sound|hold a consistent/i);
  });

  it('the identical-front-three observation needs three channels of one verified model', () => {
    // P19 carries no paragraph of its own, so this isolates the configuration fact.
    const params = [param(19, 'L4', { weight: 12 })];
    // One model across three screen channels: the configuration fact is verified.
    assert.equal(ref(TIMBRE, params, { productsSelected: schedule({ lcr: 3 }) }), 'TM-5');
    // Two models across three channels is not an identical front three.
    const mixed = { rows: [
      { key: 'lcr', value: 'SL-6 × 2, C4-6 × 1' },
      { key: 'surrounds', value: 'C4-6 × 4' },
      { key: 'overheads', value: 'C4-6 × 4' },
      { key: 'subwoofers', value: 'SUB3-12 × 2 (front)' },
    ] };
    assert.equal(ref(TIMBRE, params, { productsSelected: mixed }), null);
    // One model, but four channels, is not the front three.
    assert.equal(ref(TIMBRE, params, { productsSelected: schedule({ lcr: 4 }) }), null);
  });

  it('the identical-front-three observation needs neither a coverage result nor installed surrounds', () => {
    // REPORT-07D.3 correction. Three identical screen loudspeakers is a verified
    // configuration fact. P17 does not establish it and surround installation does
    // not withhold it, so neither may be an eligibility dependency. The verified
    // model and quantity requirements, and the pillar's own evidence discipline,
    // are unchanged.
    const noCoverage = [param(19, 'L4', { weight: 12 })];
    const noSurrounds = schedule({ surrounds: 0, overheads: 0 });
    assert.equal(ref(TIMBRE, noCoverage, { productsSelected: noSurrounds }), 'TM-5');
    // Model and quantity are still verified without them.
    assert.equal(ref(TIMBRE, noCoverage, { productsSelected: schedule({ lcr: 4, surrounds: 0 }) }), null);
    // A pillar carrying no published result at all still reports nothing.
    assert.equal(ref(TIMBRE, [], { productsSelected: noSurrounds }), null);
  });

  it('the identical-front-three observation measures nothing', () => {
    const copy = text(TIMBRE, [param(17, 'L2', { weight: 12 })]);
    assert.doesNotMatch(copy, /tonal|matched|consistent|identical set of drivers across/i);
    assert.match(copy, /same model/);
  });
});

describe('REPORT-07D.3 · DR-4 states contrast, never an assumed listening requirement', () => {
  it('the modest dynamic observation invents no listening level or met requirement', () => {
    const params = [param(12, 'L2', { weight: 12 }), param(14, 'L2', { weight: 11 })];
    assert.equal(ref(DYNAMIC, params), 'DR-4');
    const copy = text(DYNAMIC, params);
    assert.match(copy, /contrast/i);
    assert.doesNotMatch(copy, /ordinary listening|levels the room needs|requirement|as loud as|has been met/i);
  });
});

describe('REPORT-07D.3 · P16 and P19 keep their place in commercial observation', () => {
  const summary = () => ({
    parameterAuthority: {
      p16: { key: 'p16', state: 'scored', level: 'L4', scope: 'seat', weight: 12, effectiveWeight: 12, seats: {
        'row1-c1': { state: 'scored', level: 'L4', valueFormatted: null, isPrimary: true, row: 1 },
      } },
      p19: { key: 'p19', state: 'scored', level: 'L4', scope: 'rsp', weight: 11, effectiveWeight: 11, seats: null },
      p12: { key: 'p12', state: 'scored', level: 'L3', scope: 'room', weight: 12, effectiveWeight: 12, seats: null },
      p20: { key: 'p20', state: 'scored', level: 'L3', scope: 'seat', weight: 10, effectiveWeight: 10, seats: {
        'row1-c1': { state: 'scored', level: 'L3', valueFormatted: null, isPrimary: true, row: 1 },
      } },
    },
    roomResultsByParameter: {
      12: { level: 'L3' },
      19: { level: 'L4' },
    },
    project: { reportCounts: { seatResultsByParameter: {
      p16: [{ seatId: 'row1-c1', row: 1, column: 1, level: 'L4', isPrimary: true }],
      p20: [{ seatId: 'row1-c1', row: 1, column: 1, level: 'L3', isPrimary: true }],
    } } },
  });

  it('both keep their published pillar classification', () => {
    assert.equal(PARAM_CATEGORIES[16], DYNAMIC);
    assert.equal(PARAM_CATEGORIES[19], TIMBRE);
  });

  it('both remain in their pillar result list on the page', () => {
    const { pillars } = buildAdiPillarHighlights({ engineeringSummary: summary(), productsSelected: FULL });
    const byTitle = Object.fromEntries(pillars.map((p) => [p.title, p]));
    assert.ok(byTitle[DYNAMIC].parameters.some((p) => p.id === 16), 'P16 left the Dynamic Range list');
    assert.ok(byTitle[TIMBRE].parameters.some((p) => p.id === 19), 'P19 left the Timbre Matching list');
  });

  it('neither substantiates a pillar paragraph', () => {
    assert.equal(ref(DYNAMIC, [param(16, 'L4', { weight: 12, rows: rowSet('L4') })]), null);
    // With no identical front three to state, P19 alone substantiates nothing.
    assert.equal(
      ref(TIMBRE, [param(19, 'L4', { weight: 12 })], { productsSelected: schedule({ lcr: 2 }) }),
      null,
    );
  });

  it('both are declared available to the Design Intent', () => {
    assert.ok(PARAMETERS_AVAILABLE_TO_DESIGN_INTENT[16]);
    assert.ok(PARAMETERS_AVAILABLE_TO_DESIGN_INTENT[19]);
  });

  it('the report evidence path still carries both', () => {
    assert.ok(HIGHLIGHT_PRIORITY.includes('p16'));
    assert.ok(HIGHLIGHT_PRIORITY.includes('p19'));
  });
});

// ── 6. Completeness of the matrix ──────────────────────────────────────────

describe('REPORT-07D.3 · the eligibility matrix is complete and reachable', () => {
  it('every paragraph in the matrix is reachable from its own minimum evidence', () => {
    const evidence = {
      'SR-1': [SPATIAL, [param(9, 'L3', { weight: 12 }), param(10, 'L3', { weight: 11 })]],
      'SR-2': [SPATIAL, [param(5, 'L3', { weight: 12 }), param(6, 'L3', { weight: 11 })]],
      'SR-3': [SPATIAL, [param(3, 'L3', { weight: 12 })]],
      'SR-4': [SPATIAL, [param(1, 'L2', { weight: 12 })]],
      'DR-1': [DYNAMIC, [param(12, 'L4', { weight: 12 }), param(13, 'L4', { weight: 11 }), param(14, 'L3', { weight: 10 })]],
      'DR-2': [DYNAMIC, [param(12, 'L3', { weight: 12 }), param(13, 'L3', { weight: 11 }), param(14, 'L3', { weight: 10 })]],
      'DR-3': [DYNAMIC, [param(14, 'L3', { weight: 12 }), param(12, 'L3', { weight: 11 })]],
      'DR-4': [DYNAMIC, [param(12, 'L2', { weight: 12 }), param(14, 'L2', { weight: 11 })]],
      'TM-1': [TIMBRE, [param(20, 'L3', { weight: 12, rows: rowSet('L3', 2) }), param(18, 'L3', { weight: 9 })]],
      'TM-2': [TIMBRE, [param(20, 'L3', { weight: 12, rows: rowSet('L3') })]],
      'TM-3': [TIMBRE, [param(18, 'L3', { weight: 12 })]],
      'TM-4': [TIMBRE, [param(17, 'L3', { weight: 12 })]],
      'TM-5': [TIMBRE, [param(17, 'L2', { weight: 12 })]],
    };
    for (const row of PILLAR_ELIGIBILITY_MATRIX) {
      const entry = evidence[row.ref];
      assert.ok(entry, `no minimum evidence declared for ${row.ref}`);
      assert.equal(ref(entry[0], entry[1]), row.ref, `${row.ref} is not reachable`);
    }
    assert.equal(Object.keys(evidence).length, PILLAR_ELIGIBILITY_MATRIX.length);
  });

  it('every P1–P21 has a stated position: required by a paragraph or explicitly unsupported', () => {
    const required = new Set();
    for (const row of PILLAR_ELIGIBILITY_MATRIX) {
      for (const [id] of row.requires || []) required.add(id);
      for (const [id] of row.optional || []) required.add(id);
      for (const [id] of row.either || []) required.add(id);
    }
    for (let id = 1; id <= 21; id += 1) {
      const stated = required.has(id) || PARAMETERS_WITHOUT_COMMERCIAL_OBSERVATION[id];
      assert.ok(stated, `P${id} has no stated commercial position`);
    }
  });

  it('paragraph references are unique and stable', () => {
    const refs = PILLAR_ELIGIBILITY_MATRIX.map((row) => row.ref);
    assert.equal(new Set(refs).size, refs.length);
    assert.deepEqual(refs, [
      'SR-1', 'SR-2', 'SR-3', 'SR-4', 'DR-1', 'DR-2', 'DR-3', 'DR-4',
      'TM-1', 'TM-2', 'TM-3', 'TM-4', 'TM-5',
    ]);
  });

  it('a complete design still receives commentary through the page builder', () => {
    const authority = (key, level, weight, seats) => ({
      key, state: 'scored', level, scope: seats ? 'seat' : 'room', weight, effectiveWeight: weight, seats,
    });
    const seatMap = (level, rows = 1, perRow = 5) => {
      const map = {};
      for (let r = 1; r <= rows; r += 1) {
        for (let c = 1; c <= perRow; c += 1) {
          map[`row${r}-c${c}`] = { state: 'scored', level, valueFormatted: null, isPrimary: r === 1 && c === 3, row: r };
        }
      }
      return map;
    };
    const summary = {
      parameterAuthority: {
        p9: authority('p9', 'L3', 12, seatMap('L3')),
        p10: authority('p10', 'L3', 11, seatMap('L3')),
        p12: authority('p12', 'L3', 12, null),
        p13: authority('p13', 'L3', 11, null),
        p14: authority('p14', 'L3', 10, null),
        p17: authority('p17', 'L3', 12, seatMap('L3')),
      },
      roomResultsByParameter: {},
      project: {
        reportCounts: {
          seatResultsByParameter: {
            p9: Array.from({ length: 5 }, (_, i) => ({ seatId: `row1-c${i + 1}`, row: 1, column: i + 1, level: 'L3', isPrimary: i === 2 })),
            p10: Array.from({ length: 5 }, (_, i) => ({ seatId: `row1-c${i + 1}`, row: 1, column: i + 1, level: 'L3', isPrimary: i === 2 })),
            p17: Array.from({ length: 5 }, (_, i) => ({ seatId: `row1-c${i + 1}`, row: 1, column: i + 1, level: 'L3', isPrimary: i === 2 })),
          },
        },
      },
    };
    const { pillars } = buildAdiPillarHighlights({ engineeringSummary: summary, productsSelected: FULL });
    const byTitle = Object.fromEntries(pillars.map((p) => [p.title, p]));
    assert.ok(byTitle[SPATIAL].commentary.length > 0, 'spatial commentary is missing');
    assert.ok(byTitle[DYNAMIC].commentary.length > 0, 'dynamic commentary is missing');
    assert.ok(byTitle[TIMBRE].commentary.length > 0, 'timbre commentary is missing');
    assert.equal(selectPillarParagraph(SPATIAL, byTitle[SPATIAL].parameters, { productsSelected: FULL })?.ref, 'SR-1');
    assert.equal(selectPillarParagraph(DYNAMIC, byTitle[DYNAMIC].parameters, { productsSelected: FULL })?.ref, 'DR-2');
    assert.equal(selectPillarParagraph(TIMBRE, byTitle[TIMBRE].parameters, { productsSelected: FULL })?.ref, 'TM-4');
  });
});