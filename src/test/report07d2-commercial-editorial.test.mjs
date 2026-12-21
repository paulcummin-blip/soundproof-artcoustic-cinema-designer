// REPORT-07D.2 — the Technical Report's commercial opening.
//
// Behavioural evidence for the four things the editorial revision claims:
//
//   1. The commercial opening authority governs the report's Design Intent and
//      nothing else: the Client Proposal writing authority and the internal
//      engineering review guidance are untouched.
//   2. The pillar commentary and the System & Products introduction respond to the
//      design's OWN evidence. Two designs with the same loudspeaker configuration
//      but different strengths produce different observations, a modest design is
//      never praised as a strong one, and a pillar with no qualifying strength
//      states that plainly instead of raising a limiting result.
//   3. Customer-facing copy carries no internal instruction, no parameter code, no
//      level and no routine negative observation.
//   4. Editorial revision and stored narrative: a deliberate regeneration writes
//      with the current authority, while reopening an unchanged design reuses the
//      accepted narrative it already has and calls no provider at all.
//
// Fixtures only: no live project, no provider, no writes, no engineering
// recalculation.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  buildDesignIntentWritingAuthority,
  buildProposalWritingAuthority,
} from '../../base44/shared/soundProofWritingAuthority.js';
import {
  REPORT_COMMERCIAL_WRITING_AUTHORITY,
  REPORT_COMMERCIAL_AUTHORITY_VERSION,
} from '../../base44/shared/reportCommercialWritingAuthority.js';
import {
  DESIGN_INTENT_CONTENT_BRIEF,
  DESIGN_INTENT_SECTION,
} from '../../base44/shared/reportDesignIntent/designIntentBrief.js';
import { buildReportDesignIntentAttempt } from '../../base44/shared/reportDesignIntent/buildReportDesignIntentAttempt.js';
import { buildProposalEvidence } from '../../base44/shared/proposalEvidence/proposalEvidenceBuilder.js';
import { contextRevision } from '../../base44/shared/designContext/designContextPersistence.js';
import { MARQUEE_GENERATED_AT as AT, marqueeVersion } from '../../test/fixtures/marqueeOriginalGuardFixture.mjs';
import { buildAdiPillarHighlights } from '../components/report/projectReport/adiPillarHighlights.js';
import { buildSystemProductsIntroduction } from '../components/report/projectReport/systemProductsIntroduction.js';

/** The marker sentence the commercial opening authority opens with. */
const COMMERCIAL_MARKER = 'COMMERCIAL INTRODUCTION, PROVED BY THE ENGINEERING';

/**
 * Every observation a client must never read in this copy: a parameter code, a
 * performance level, ASDR or grading vocabulary, and any measurement. The bare
 * words "weight" and "score" are ordinary English in client copy ("the full
 * weight of a film score") and are therefore not banned on their own; the
 * grading vocabulary they belong to is banned explicitly instead.
 */
const INTERNAL_LANGUAGE = /\bP\d{1,2}\b|\bL[1-4]\b|\bASDR\b|\bparameter\b|\bevidence\b|\bassessed\b|\bmeasured\b|\bverified\b|\bweighting\b|\bweighted\b|\bscore of\b|\d\s*dB\b/i;

/** Every routine negative observation this copy must never carry. */
const ROUTINE_NEGATIVE = /limiting|compromise|weakest|falls short|shortfall|weaker seat|trade-off/i;

// ── Engineering-summary fixtures ────────────────────────────────────────────
// The shape the published engineering summary already has: a scored parameter
// authority entry per parameter, plus the published room and seat results. The
// builder reads the same rows the report prints, so a fixture here is a design.

function authorityEntry({ key, level, scope, weight, seats = null }) {
  return { key, state: 'scored', level, scope, weight, effectiveWeight: weight, seats };
}

function seatMap(seats) {
  const map = {};
  for (const s of seats) {
    map[s.id] = { state: 'scored', level: s.level, valueFormatted: s.value || null, isPrimary: s.isPrimary === true, row: s.row };
  }
  return map;
}

/**
 * One design: its scored parameters, its published room results and its published
 * per-seat results. `seatRows` is keyed by parameter id ('p20') exactly as the
 * publication states it.
 */
function design({ parameters = {}, roomResults = {}, seatRows = {} }) {
  const authority = {};
  const seats = {};
  for (const [key, entry] of Object.entries(parameters)) {
    const rows = seatRows[key] || null;
    authority[key] = authorityEntry({
      key,
      level: entry.level,
      scope: entry.scope,
      weight: entry.weight,
      seats: rows ? seatMap(rows.map((r) => ({ id: r.seatId, row: r.row, level: r.level, isPrimary: r.isPrimary, value: r.valueFormatted }))) : null,
    });
    if (rows) seats[key] = rows;
  }
  return {
    parameterAuthority: authority,
    roomResultsByParameter: roomResults,
    project: { reportCounts: { seatResultsByParameter: seats } },
  };
}

/** Every assessed seat of a row set, all at one level. */
function rowsAt(level, { rows = [1], perRow = 3 } = {}) {
  const out = [];
  for (const row of rows) {
    for (let column = 1; column <= perRow; column += 1) {
      out.push({ seatId: `row${row}-c${column}`, row, column, level, isPrimary: row === rows[0] && column === 2, valueFormatted: null });
    }
  }
  return out;
}

/** The three pillar commentaries of one design, keyed by pillar title. */
function commentaries(summary, sources = {}) {
  const { pillars } = buildAdiPillarHighlights({ engineeringSummary: summary, ...sources });
  return Object.fromEntries(pillars.map((pillar) => [pillar.title, pillar.commentary]));
}

/**
 * A product schedule stating the design's own layers. REPORT-07D.3: the commentary
 * requires the verified configuration for every channel group it names, so a
 * fixture that omits its surrounds, overheads or screen channels describes a design
 * that does not have them.
 */
const schedule = (subwoofers, { lcr = 3, surrounds = 4, overheads = 4 } = {}) => ({
  rows: [
    lcr ? { key: 'lcr', value: `SL-6 × ${lcr}` } : null,
    surrounds ? { key: 'surrounds', value: `C4-6 × ${surrounds}` } : null,
    overheads ? { key: 'overheads', value: `C4-6 × ${overheads}` } : null,
    subwoofers ? { key: 'subwoofers', value: subwoofers } : null,
  ].filter(Boolean),
});

// ── 1. The authority governs the report opening, and nothing else ───────────

describe('REPORT-07D.2 — the commercial authority is scoped to the report opening', () => {
  it('reaches the Design Intent writing authority', () => {
    const authority = buildDesignIntentWritingAuthority();
    assert.ok(authority.includes(COMMERCIAL_MARKER), 'the opening authority is composed in');
    assert.ok(
      authority.includes(REPORT_COMMERCIAL_WRITING_AUTHORITY.split('\n')[0]),
      'the whole authority block is carried, not a paraphrase',
    );
    // The opening authority states its precedence over design-review guidance.
    assert.match(authority, /THIS AUTHORITY GOVERNS THIS BLOCK/);
    // The three pillars keep three different jobs.
    assert.match(authority, /SPATIAL RESOLUTION: the precision, positioning and movement of sound/);
    assert.match(authority, /DYNAMIC RANGE: the contrast between quiet and demanding passages/);
    assert.match(authority, /TIMBRE MATCHING: natural and consistent sound/);
    // A routine limitation is excluded; a genuine agreed shortfall is not.
    assert.match(authority, /Never raise a routine limiting result/);
    assert.match(authority, /genuine material shortfall against a requirement the client has already agreed/);
  });

  it('leaves the Client Proposal writing authority exactly as it was', () => {
    const proposal = buildProposalWritingAuthority();
    assert.ok(!proposal.includes(COMMERCIAL_MARKER), 'the proposal is not briefed as a report opening');
    // The proposal keeps its own sales authority and its own narrative priority.
    assert.match(proposal, /SELL THE EXPERIENCE, PROVE IT WITH THE ENGINEERING/);
    assert.match(proposal, /The engineering evidence is the proof\./);
    assert.match(proposal, /THE PROPOSAL STAGE IS NOT DESIGN REVIEW/);
  });

  it('is a versioned authority, so a refinement is traceable', () => {
    assert.match(REPORT_COMMERCIAL_AUTHORITY_VERSION, /^report-commercial-writing-\d{4}-\d{2}-\d{2}$/);
    assert.ok(REPORT_COMMERCIAL_WRITING_AUTHORITY.length > 0);
    // Its own text must not carry an em dash: it is read by the writer.
    assert.ok(!REPORT_COMMERCIAL_WRITING_AUTHORITY.includes('—'));
  });
});

// ── 2. The brief no longer instructs a negative observation ─────────────────

describe('REPORT-07D.2 — the Design Intent brief', () => {
  const brief = String(DESIGN_INTENT_CONTENT_BRIEF);

  it('asks for the cinema to be sold, proved by the engineering', () => {
    assert.match(brief, /sell this cinema/i);
    assert.match(brief, /why this particular room is worth the investment/i);
  });

  it('no longer asks for a limiting stage, a compromise or a limiting layer', () => {
    assert.ok(!/limiting screen stage/i.test(brief));
    assert.ok(!/design compromise/i.test(brief));
    assert.ok(!/limiting layer/i.test(brief));
    assert.ok(!/limitations relevant to the client/i.test(brief));
    assert.match(brief, /A routine limiting result, a weaker seat, a lower-performing parameter or a trade-off is never raised here/);
  });

  it('keeps the mandatory designer-reason coverage it always had', () => {
    assert.match(brief, /MANDATORY DESIGNER REASON COVERAGE/);
    assert.match(brief, /required_saved_reasons/);
  });
});

// ── 3. The commentary follows the design's own strengths ────────────────────

describe('REPORT-07D.2 — the pillar commentary selects from this design’s own evidence', () => {
  /** A paragraph is one complete observation, written in full, not a joined clause. */
  const assertCompleteObservation = (text, pillar) => {
    assert.ok(text, `${pillar} carries a commentary`);
    assert.ok(text.endsWith('.'), `${pillar} ends as a sentence: ${text}`);
    assert.ok((text.match(/\.\s/g) || []).length >= 1, `${pillar} is more than one bare statement: ${text}`);
  };

  /** The three closing clauses the rejected clause-assembly produced. */
  const REJECTED_CLOSINGS = /nothing pulls attention away|arrive from the same system|so a soundtrack can use the width and height of the room/i;

  it('a design whose strength is bass consistency across two rows says so, once', () => {
    const summary = design({
      parameters: {
        p20: { level: 'L4', scope: 'seat', weight: 12 },
        p18: { level: 'L4', scope: 'room', weight: 9 },
      },
      roomResults: { 18: { level: 'L4', formatted: '20 Hz' } },
      seatRows: { p20: rowsAt('L4', { rows: [1, 2] }) },
    });
    const copy = commentaries(summary, { productsSelected: schedule('SUB4-12 × 2') });
    assertCompleteObservation(copy['Timbre Matching'], 'Timbre Matching');
    assert.match(copy['Timbre Matching'], /Achieving consistent bass across two seating rows/);
    assert.match(copy['Timbre Matching'], /both rows benefiting from the depth and consistency of the twin-subwoofer system/);
    assert.ok(
      !/bass system extends low/i.test(copy['Timbre Matching']),
      'one observation is made, not two joined together',
    );
  });

  it('a design whose strength is the non-screen coverage assessment says so', () => {
    // REPORT-07D.3: P17 is the coverage assessment of the non-screen group, so the
    // observation speaks for that group and requires those channels to be installed.
    // P16 is the screen group's own variance and substantiates no dynamic-range
    // observation at all.
    const summary = design({
      parameters: {
        p17: { level: 'L4', scope: 'seat', weight: 10 },
        p16: { level: 'L3', scope: 'seat', weight: 6 },
      },
      seatRows: { p17: rowsAt('L4', { rows: [1, 2] }), p16: rowsAt('L3', { rows: [1, 2] }) },
    });
    const copy = commentaries(summary, { productsSelected: schedule('SUB4-12 × 2') });
    assertCompleteObservation(copy['Timbre Matching'], 'Timbre Matching');
    // REPORT-07D.3 FINAL: P17 establishes the COVERAGE of the non-screen group. It
    // does not establish that different loudspeaker models sound alike, so the
    // observation states coverage and makes no tonal-equivalence claim.
    assert.match(copy['Timbre Matching'], /coverage/i);
    assert.match(copy['Timbre Matching'], /both seating rows/);
    assert.doesNotMatch(copy['Timbre Matching'], /consistent tonal character|keeps its own sound/i);
    assert.doesNotMatch(copy['Timbre Matching'], /screen channels hold/i);
    assert.equal(copy['Dynamic Range'], '', 'P16 substantiates no dynamic-range claim');
  });

  it('a design whose strength is overhead positioning says so in Spatial Resolution', () => {
    const summary = design({
      parameters: {
        p10: { level: 'L4', scope: 'seat', weight: 11 },
        p9: { level: 'L4', scope: 'seat', weight: 8 },
      },
      seatRows: { p10: rowsAt('L4', { rows: [1, 2] }), p9: rowsAt('L4', { rows: [1, 2] }) },
    });
    const copy = commentaries(summary, { productsSelected: schedule('SUB4-12 × 2') });
    assertCompleteObservation(copy['Spatial Resolution'], 'Spatial Resolution');
    assert.match(copy['Spatial Resolution'], /spacing and level matching of the overhead loudspeakers/);
    assert.match(copy['Spatial Resolution'], /overhead loudspeakers/);
  });

  it('high output is described as contrast and weight, never as sound moving around the room', () => {
    const summary = design({
      parameters: {
        p12: { level: 'L4', scope: 'room', weight: 10 },
        p13: { level: 'L4', scope: 'room', weight: 9 },
        p14: { level: 'L4', scope: 'room', weight: 8 },
      },
      roomResults: {
        12: { level: 'L4', formatted: '105 dBC' },
        13: { level: 'L4', formatted: '102 dBC' },
        14: { level: 'L4', formatted: '108 dBC' },
      },
    });
    const copy = commentaries(summary, { productsSelected: schedule('SUB4-12 × 2') });
    const dynamic = copy['Dynamic Range'];
    assertCompleteObservation(dynamic, 'Dynamic Range');
    assert.match(dynamic, /change level constantly/);
    assert.match(dynamic, /demanding transient effects/);
    assert.match(dynamic, /full weight of a film score/);
    // Dynamic Range keeps its own subject: no description of sound moving around
    // the room, and no comparison of two loudspeaker groups' maximum output.
    assert.ok(!/surround|overhead|around the room|moves around/i.test(dynamic), dynamic);
    assert.ok(!/same system/i.test(dynamic), dynamic);
    assert.ok(!/non-screen|screen group|maximum output/i.test(dynamic), dynamic);
  });

  it('channel count alone is never offered as proof of precise placement', () => {
    const summary = design({
      parameters: { p2: { level: 'L4', scope: 'room', weight: 8 } },
      roomResults: { 2: { level: 'L4', formatted: '16 channels' } },
    });
    // The layout observation states the installed configuration, never precision.
    const copy = commentaries(summary, { productsSelected: schedule('SUB4-12 × 2') });
    assertCompleteObservation(copy['Spatial Resolution'], 'Spatial Resolution');
    assert.match(copy['Spatial Resolution'], /places loudspeakers around the seating/);
    assert.ok(!/precision/i.test(copy['Spatial Resolution']), copy['Spatial Resolution']);
  });

  it('a design that performs across several rows says so', () => {
    const summary = design({
      // The rows clause belongs to the front-stage observation, which is selected by
      // screen-speaker placement (P3) and states its balance across rows only where
      // screen level matching (P4) was assessed across them.
      parameters: {
        p3: { level: 'L4', scope: 'room', weight: 10 },
        p4: { level: 'L4', scope: 'seat', weight: 9 },
      },
      seatRows: { p4: rowsAt('L4', { rows: [1, 2, 3] }) },
    });
    const copy = commentaries(summary, { productsSelected: schedule('SUB4-12 × 2') });
    assertCompleteObservation(copy['Spatial Resolution'], 'Spatial Resolution');
    assert.match(copy['Spatial Resolution'], /front stage holds together across the width of the screen/);
    assert.match(copy['Spatial Resolution'], /holds across all three seating rows/);
    assert.ok(!/matched in level/i.test(copy['Spatial Resolution']), 'no joined engineering clause');
  });

  it('a modest design is described by what it contributes, never praised as a strong one', () => {
    const summary = design({
      parameters: {
        p4: { level: 'L2', scope: 'seat', weight: 9 },
        p12: { level: 'L2', scope: 'room', weight: 10 },
        p14: { level: 'L2', scope: 'room', weight: 8 },
        p17: { level: 'L2', scope: 'seat', weight: 10 },
      },
      roomResults: { 12: { level: 'L2', formatted: '96 dBC' }, 14: { level: 'L2', formatted: '101 dBC' } },
      seatRows: { p4: rowsAt('L2'), p17: rowsAt('L2') },
    });
    const copy = commentaries(summary, { productsSelected: schedule('SUB4-12 × 2') });
    assert.match(copy['Spatial Resolution'], /places loudspeakers around the seating/);
    assert.ok(!/precision/i.test(copy['Spatial Resolution']), 'no praise the evidence does not support');
    // REPORT-07D.3 FINAL: the modest dynamic observation states the design's own
    // contrast. It no longer asserts that a listening level the room "needs" has
    // been met — neither P12 nor P14 establishes the customer's requirement.
    assert.match(copy['Dynamic Range'], /reproduces the contrast/);
    assert.doesNotMatch(copy['Dynamic Range'], /ordinary listening|levels the room needs/i);
    assert.ok(!/change level constantly|full weight of a film score/i.test(copy['Dynamic Range']));
    // P17 at a modest level supports the verified identical front three, never a
    // tonal-equivalence claim.
    assert.match(copy['Timbre Matching'], /same model/);
    assert.doesNotMatch(copy['Timbre Matching'], /consistent tonal character|keeps its own sound/i);
    assert.ok(!/particularly encouraging/i.test(copy['Timbre Matching']));
    for (const [pillar, text] of Object.entries(copy)) {
      assertCompleteObservation(text, pillar);
    }
  });

  it('a pillar with no qualifying result carries no commercial sentence at all', () => {
    const summary = design({
      parameters: { p1: { level: 'L1', scope: 'seat', weight: 4 } },
      seatRows: { p1: rowsAt('L1') },
    });
    const copy = commentaries(summary);
    for (const [pillar, text] of Object.entries(copy)) {
      assert.equal(text, '', `${pillar} carries no commentary`);
    }
    for (const text of Object.values(copy)) {
      assert.ok(!/no strengths|insufficient|nothing to say|set out in the technical assessment/i.test(text));
      assert.ok(!ROUTINE_NEGATIVE.test(text));
    }
  });

  it('no paragraph closes on one of the rejected generic conclusions', () => {
    const summary = design({
      parameters: {
        p4: { level: 'L4', scope: 'seat', weight: 9 },
        p10: { level: 'L4', scope: 'seat', weight: 11 },
        p12: { level: 'L3', scope: 'room', weight: 10 },
        p17: { level: 'L3', scope: 'seat', weight: 10 },
        p20: { level: 'L4', scope: 'seat', weight: 12 },
      },
      roomResults: { 12: { level: 'L3', formatted: '102 dBC' } },
      seatRows: {
        p4: rowsAt('L4'), p10: rowsAt('L4'), p17: rowsAt('L3'), p20: rowsAt('L4', { rows: [1, 2] }),
      },
    });
    const copy = commentaries(summary, { productsSelected: schedule('SUB4-12 × 2') });
    for (const [pillar, text] of Object.entries(copy)) {
      assert.ok(!REJECTED_CLOSINGS.test(text), `${pillar} closes on a rejected conclusion: ${text}`);
    }
  });

  it('two designs with the same configuration but different strengths read differently', () => {
    // REPORT-07D.3: each design is described by the evidence it actually carries.
    // The bass design carries consistency and extension; the overhead design carries
    // angular spacing and level matching. Neither inherits the other's claim.
    const products = { productsSelected: schedule('SUB4-12 × 2') };
    const bass = commentaries(design({
      parameters: {
        p20: { level: 'L4', scope: 'seat', weight: 12 },
        p18: { level: 'L4', scope: 'room', weight: 9 },
      },
      seatRows: { p20: rowsAt('L4', { rows: [1, 2] }) },
    }), products);
    const overhead = commentaries(design({
      parameters: {
        p10: { level: 'L4', scope: 'seat', weight: 12 },
        p9: { level: 'L4', scope: 'seat', weight: 11 },
      },
      seatRows: { p10: rowsAt('L4', { rows: [1, 2] }), p9: rowsAt('L4', { rows: [1, 2] }) },
    }), products);
    assert.notEqual(bass['Timbre Matching'], overhead['Timbre Matching']);
    assert.notEqual(bass['Spatial Resolution'], overhead['Spatial Resolution']);
    assert.match(bass['Timbre Matching'], /bass/i);
    assert.doesNotMatch(overhead['Timbre Matching'], /bass/i);
    assert.match(overhead['Spatial Resolution'], /overhead loudspeakers/i);
  });
});

// ── 4. Copy hygiene: no internal language, no routine negatives ─────────────

describe('REPORT-07D.2 — customer-facing copy carries no internal language', () => {
  const summary = design({
    parameters: {
      p4: { level: 'L4', scope: 'seat', weight: 9 },
      p10: { level: 'L4', scope: 'seat', weight: 11 },
      p12: { level: 'L3', scope: 'room', weight: 10 },
      p13: { level: 'L3', scope: 'room', weight: 9 },
      p14: { level: 'L3', scope: 'room', weight: 8 },
      p17: { level: 'L3', scope: 'seat', weight: 10 },
      p20: { level: 'L4', scope: 'seat', weight: 12 },
    },
    roomResults: {
      12: { level: 'L3', formatted: '102 dBC' },
      13: { level: 'L3', formatted: '102 dBC' },
      14: { level: 'L3', formatted: '105 dBC' },
    },
    seatRows: {
      p4: rowsAt('L4'), p10: rowsAt('L4'), p17: rowsAt('L3'), p20: rowsAt('L4', { rows: [1, 2] }),
    },
  });
  const copy = commentaries(summary, { productsSelected: schedule('SUB4-12 × 2') });

  it('names no parameter code, level, weight, score or measurement', () => {
    for (const [pillar, text] of Object.entries(copy)) {
      assert.ok(!INTERNAL_LANGUAGE.test(text), `${pillar} carries internal language: ${text}`);
    }
  });

  it('carries no routine negative observation', () => {
    for (const [pillar, text] of Object.entries(copy)) {
      assert.ok(!ROUTINE_NEGATIVE.test(text), `${pillar} carries a negative observation: ${text}`);
    }
  });

  it('gives each pillar its own observation rather than restating one', () => {
    const texts = Object.values(copy);
    assert.equal(new Set(texts).size, texts.length, 'no two pillars share a commentary');
  });
});

// ── 5. System & Products explains roles and deployment, never performance ────

describe('REPORT-07D.2 — the System & Products introduction', () => {
  // The schedule's own stated form: one row per layer, exactly as the report
  // prints it (reportProductsSelected).
  const productsSelected = {
    rows: [
      { key: 'lcr', value: 'Q8-5 × 3' },
      { key: 'surrounds', value: 'Q6-3 × 4' },
      { key: 'overheads', value: 'Spitfire Cloud × 4' },
      { key: 'subwoofers', value: 'SUB4-12 × 2 (front), SUB4-12 × 2 (rear)' },
    ],
  };

  it('explains why the specified roles and the bass deployment are worth having', () => {
    const text = buildSystemProductsIntroduction({ productsSelected });
    assert.ok(text, 'a design with products carries an introduction');
    assert.match(text, /Q8-5 for all three screen channels.*same loudspeaker design/i);
    assert.match(text, /Q6-3 surrounds and Spitfire Cloud overheads.*rain overhead/i);
    assert.match(text, /between the front and the rear/i);
  });

  it('states no level, figure, parameter code or measured claim', () => {
    const text = buildSystemProductsIntroduction({ productsSelected });
    assert.ok(!INTERNAL_LANGUAGE.test(text), `internal language in the introduction: ${text}`);
    assert.ok(!/\d+\s*(dB|Hz|°)/i.test(text), 'no figure is stated');
  });

  it('does not repeat a pillar observation', () => {
    const text = buildSystemProductsIntroduction({ productsSelected });
    const summary = design({
      parameters: { p20: { level: 'L4', scope: 'seat', weight: 12 } },
      seatRows: { p20: rowsAt('L4', { rows: [1, 2] }) },
    });
    // A pillar with no qualifying result carries no commentary, so only the
    // paragraphs this design actually states are compared.
    for (const commentary of Object.values(commentaries(summary)).filter(Boolean)) {
      assert.ok(!text.includes(commentary), 'the products page never restates a pillar commentary');
    }
  });

  it('states nothing at all when the design lists no products', () => {
    assert.equal(buildSystemProductsIntroduction({ productsSelected: null }), null);
  });
});

// ── 6. Editorial revision and stored narrative ──────────────────────────────

describe('REPORT-07D.2 — a deliberate regeneration uses the current authority, an unchanged design does not', () => {
  const pack = () => buildProposalEvidence({ versions: [marqueeVersion()], generatedAt: AT });

  /** The accepted narrative wording the validator already accepts. */
  const ACCEPTED_TEXT = 'This cinema is arranged around a large television and a single loudspeaker system. '
    + 'The display occupies the front wall, the viewing position is set so the distance suits its scale, '
    + 'and the screen channels, the surrounds and the rear subwoofer pair work together as one system. '
    + 'The arrangement keeps dialogue, music and effects in their proper places around the listener.';

  const CLAIM_IDS = [
    'claim_p4_primary_performance_01',
    'claim_p6_primary_performance_01',
    'claim_p20_primary_consistency_01',
    'claim_p4_secondary_performance_01',
    'claim_p6_secondary_performance_01',
  ];

  function draft() {
    return {
      contract_version: 2,
      pack_fingerprint: pack().pack_fingerprint,
      sections: [{ section: DESIGN_INTENT_SECTION, text: ACCEPTED_TEXT, claim_ids: CLAIM_IDS }],
    };
  }

  /** The saved project, version, report, library and design context. */
  function harness() {
    const contextRecord = {
      id: 'ctx',
      project_id: 'p1',
      version_id: 'a',
      context_items: [],
    };
    const rows = {
      Project: [{ id: 'p1', name: 'Test', account_id: 'acct' }],
      ProjectVersion: [{ id: 'a', project_id: 'p1', version_name: 'Original Design' }],
      ReportSnapshot: [{
        id: 's1',
        project_id: 'p1',
        version_id: 'a',
        report_type: 'project',
        status: 'current',
        generated_at: AT,
        payload: { pages: [], design_intent: null },
        source_fingerprints: {
          engineeringFingerprint: 'eng:original-design',
          calculationFingerprint: 'calc:original-design',
          seatPriorityFingerprint: 'seat:original-design',
        },
      }],
      ProposalAsset: [],
      SystemConfig: [{ id: 'cfg', gpt_proposal_writer: { enabled: true, accounts: [], emails: [] } }],
      DesignContext: [contextRecord],
    };
    const entities = new Proxy({}, {
      get: (_, name) => ({
        get: async (id) => (rows[name] || []).find((row) => row.id === id),
        filter: async (query) => ({
          items: (rows[name] || []).filter((row) => Object.entries(query)
            .every(([key, value]) => (value && value.$in ? value.$in.includes(row[key]) : row[key] === value))),
        }),
      }),
    });
    return {
      rows,
      contextRevision: contextRevision(contextRecord),
      run: (invokeLLM, extra = {}) => ({
        entities,
        authorityEntities: entities,
        invokeLLM,
        projectId: 'p1',
        versionId: 'a',
        isMasterAdmin: true,
        user: { email: 'admin@example.com' },
        now: AT,
        evidenceReader: async () => [marqueeVersion()],
        ...extra,
      }),
    };
  }

  it('a deliberate regeneration writes with the current commercial authority', async () => {
    const h = harness();
    const prompts = [];
    const outcome = await buildReportDesignIntentAttempt(h.run(async (request) => {
      prompts.push(request);
      return draft();
    }));

    assert.equal(outcome.ok, true, 'the attempt ran');
    assert.equal(outcome.attempt.ok, true, 'the draft was accepted');
    assert.equal(prompts.length, 1, 'exactly one provider call');
    // The current editorial revision is what the regenerated copy is written with.
    assert.ok(prompts[0].prompt.includes(COMMERCIAL_MARKER), 'the regeneration prompt carries the current authority');
    // Nothing was saved by the attempt itself.
    assert.equal(h.rows.ReportSnapshot[0].payload.design_intent, null, 'the attempt cannot write');
  });

  it('reopening the unchanged design reuses the accepted narrative and calls no provider', async () => {
    const h = harness();

    // 1. A narrative is generated for this design and saved beside its report.
    const first = await buildReportDesignIntentAttempt(h.run(async () => draft()));
    assert.equal(first.attempt.ok, true);
    h.rows.ReportSnapshot[0].payload.design_intent = first.attempt.record;

    // 2. The design is reopened unchanged: the stored narrative is restored.
    let calls = 0;
    const reopened = await buildReportDesignIntentAttempt(h.run(
      async () => { calls += 1; return draft(); },
      { reuseVerified: true, expectedContextRevision: h.contextRevision },
    ));

    assert.equal(reopened.ok, true);
    assert.equal(reopened.attempt.reused, true, 'the accepted narrative is reused');
    assert.equal(calls, 0, 'no provider call when an unchanged design is reopened');
    assert.equal(reopened.attempt.text, ACCEPTED_TEXT, 'the stored narrative is the one shown');
    assert.equal(
      h.rows.ReportSnapshot[0].payload.design_intent,
      first.attempt.record,
      'the stored narrative is not rewritten on open',
    );
  });

  it('a deliberate regeneration is never served the stored narrative', async () => {
    const h = harness();
    const first = await buildReportDesignIntentAttempt(h.run(async () => draft()));
    h.rows.ReportSnapshot[0].payload.design_intent = first.attempt.record;

    // The deliberate Regenerate path: no reuse is requested, so the writer runs.
    let calls = 0;
    const regenerated = await buildReportDesignIntentAttempt(h.run(async () => {
      calls += 1;
      return draft();
    }));

    assert.equal(calls, 1, 'the deliberate regeneration calls the provider');
    assert.notEqual(regenerated.attempt.reused, true, 'the stored narrative is not reused');
    assert.equal(regenerated.attempt.ok, true, 'the fresh draft is accepted');
  });

  it('the stored narrative keeps its own provenance, and a designer edit is distinguishable', async () => {
    const h = harness();
    const first = await buildReportDesignIntentAttempt(h.run(async () => draft()));
    const record = first.attempt.record;

    // The record states which writer, contract and validator produced it, so a
    // narrative is never anonymous.
    assert.ok(record.prompt_version, 'the prompt version is recorded');
    assert.ok(record.validator_fingerprint, 'the validator release is recorded');
    assert.ok(record.input_fingerprint, 'the input identity is recorded');
    assert.equal(record.status, 'accepted');

    // A designer's own edit is marked as such and keeps the generated wording for
    // recovery, so an edited narrative is never mistaken for a generated one.
    const editPath = readFileSync('src/components/report/projectReport/useEditDesignIntent.js', 'utf8');
    assert.match(editPath, /edit_source: 'manual'/, 'a designer edit is marked manual');
    assert.match(editPath, /original_generated_text/, 'the generated wording is retained for recovery');
  });
});