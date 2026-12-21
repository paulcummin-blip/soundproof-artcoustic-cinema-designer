/**
 * adiPillarCommentary.js
 * ----------------------
 * REPORT-07D.2 — THE authority for the three pillar commentaries printed on the
 * Project Report's ADI Design Highlights page.
 * REPORT-07D.3 — evidence integrity: a paragraph is selected only by the specific
 * engineering result, or the verified design fact, that establishes the subject
 * of that paragraph's claims. Membership of a pillar is never sufficient evidence.
 *
 * WHY THIS EXISTS
 *   The first implementation assembled each paragraph from an introductory
 *   statement, a list of engineering clauses and a generic closing clause. Read
 *   together, the result was mechanically joined prose that often described one
 *   pillar in another pillar's terms, and ended on conclusions the evidence did
 *   not support.
 *
 *   This authority replaces that construction with COMPLETE, PRE-AUTHORED
 *   OBSERVATIONS. Each paragraph is written once, in full, as an experienced UK
 *   cinema designer would explain one aspect of the design to a client. Nothing
 *   is joined at runtime: the only runtime work is choosing WHICH paragraph this
 *   design's own published evidence supports, and substituting a verified
 *   configuration fact into it (the number of subwoofers, the number of seating
 *   rows that were assessed).
 *
 * THE PERMANENT COMMERCIAL CLAIM RULE (REPORT-07D.3)
 *   A commercial observation is supported only by the specific engineering result
 *   or verified design fact that establishes ITS OWN subject. Two consequences:
 *
 *     1. No paragraph may be selected by "any result in this pillar" — the broad
 *        `bestOfPillar()` conditions that let P16 substantiate output capability,
 *        P18 substantiate tonal matching, P11 substantiate surround spacing and
 *        P20 substantiate bass extension are removed.
 *     2. A paragraph that makes more than one claim requires the evidence for
 *        every claim it makes. Where that evidence is absent the paragraph is not
 *        selected: a narrower, genuinely supported observation is used instead,
 *        or the pillar carries no commercial commentary at all.
 *
 *   Where a paragraph's core subject IS supported but one of its clauses is not,
 *   the clause is removed. The seat-to-seat bass observation now states
 *   consistency alone, never depth or identical subjective weight.
 *
 *   REPORT-07D.3 FINAL — P17 SUPPORTS COVERAGE, NOT TONAL EQUIVALENCE
 *   The surround frequency-response parameter is graded by the published
 *   loudspeaker COVERAGE assessment. Coverage establishes that the intended
 *   listening area is covered. It does not establish that different loudspeaker
 *   models sound the same, that a voice keeps an identical character as it passes
 *   between channels, or that the complete system is tonally matched. The
 *   observations built on it therefore state intended coverage and nothing more,
 *   and no observation anywhere in this library claims tonal equivalence between
 *   loudspeakers.
 *
 *   The one tonal claim this library makes is a CONFIGURATION FACT, not a
 *   performance result: three identical screen loudspeakers, verified from the
 *   design's own schedule by model and quantity. It is never inferred from a
 *   coverage result.
 *
 * WHAT EACH PARAMETER ESTABLISHES
 *   P1  distance to nearest wall            no commercial observation
 *   P2  discrete speaker count              no commercial observation (count alone
 *                                           is never proof of precision)
 *   P3  screen speakers outside zones       front-stage placement
 *   P4  screen wall SPL difference          screen-channel level matching
 *   P5  horizontal speaker spacing          surround spacing
 *   P6  surround SPL difference             surround level matching
 *   P7  wide speaker deviation              front-wide placement
 *   P8  upfiring / elevation                assumed — never commercial evidence
 *   P9  vertical angle between uppers       overhead angular spacing
 *   P10 upper speaker SPL difference        overhead level matching
 *   P11 surrounds outside zones             surround position (not spacing or
 *                                           matching)
 *   P12 screen SPL capability               screen-stage output
 *   P13 non-screen SPL capability           surround and overhead output
 *   P14 LFE SPL capability                  bass output
 *   P15 background noise floor              assumed — never commercial evidence
 *   P16 screen frequency response variance  screen-group tonal consistency. No
 *                                           pillar paragraph: stated by the Design
 *                                           Intent and the product narrative where
 *                                           the published result supports it
 *   P17 surround frequency response variance the assessed COVERAGE of the non-screen
 *                                           group — never tonal equivalence between
 *                                           loudspeakers
 *   P18 bass extension                      bass extension (never tonal matching)
 *   P19 bass response vs target             reference-seat bass response. No pillar
 *                                           paragraph: stated by the Design Intent
 *                                           where the published result supports it
 *   P20 bass seat-to-seat consistency       seat-to-seat bass consistency only
 *   P21 early reflections                   assumed — never commercial evidence
 *
 * WHAT IS NEVER SAID
 *   No parameter code, no level, no weight, no score, no ASDR language, no
 *   measurement, and no routine statement of limitation. A design whose results
 *   are modest is described by what it genuinely contributes; a pillar with no
 *   supported observation carries no commercial commentary at all rather than a
 *   sentence announcing that it has none.
 *
 * Pure: no React, no DOM, no provider call, no side effects.
 */

import { levelRank } from './adiHighlightImportance';
import { buildSpecificationConnections, productEntries } from './adiDesignHighlights';

const NUMBER_WORDS = Object.freeze([
  'no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
]);

const word = (n) => NUMBER_WORDS[n] || String(n);

/** "the twin subwoofers" / "four dedicated subwoofers" — never invented, never a model. */
function subwooferPhrase(count) {
  if (count === 1) return 'the single subwoofer';
  if (count === 2) return 'the twin subwoofers';
  if (count >= 3) return `${word(count)} dedicated subwoofers`;
  return 'the subwoofers';
}

/** "the twin-subwoofer system" — the same fact, stated as the system it forms. */
function subwooferSystemPhrase(count) {
  if (count === 1) return 'the subwoofer';
  if (count === 2) return 'the twin-subwoofer system';
  if (count >= 3) return `the ${word(count)}-subwoofer system`;
  return 'the subwoofer system';
}

/** "both seating rows" / "all three seating rows" — only rows actually assessed. */
function rowPhrase(count) {
  if (count === 2) return 'both seating rows';
  if (count >= 3) return `all ${word(count)} seating rows`;
  return 'the seating';
}

/** The non-screen group the coverage assessment actually assesses. */
function layerWord(counts) {
  return (counts?.overheads || 0) > 0 ? 'surround and overhead' : 'surround';
}

/**
 * Three identical screen loudspeakers, verified from the design's own schedule:
 * exactly three screen channels, and every one of them the same stated model.
 *
 * This is a CONFIGURATION FACT, not a performance result. It is never inferred
 * from a coverage assessment, and a schedule that states three channels of two
 * different models does not satisfy it.
 */
function identicalFrontThree(productsSelected) {
  const entries = productEntries(productsSelected, 'lcr');
  const total = entries.reduce((sum, entry) => sum + entry.count, 0);
  const models = new Set(
    entries.map((entry) => String(entry.name || '').trim().toLowerCase()).filter(Boolean),
  );
  return total === 3 && models.size === 1;
}

/**
 * One design's commentary context.
 *
 * `counts` and `wides` are the VERIFIED configuration facts — the installed
 * channels the schedule states and the channel allocation the design's own format
 * establishes. A paragraph that names a channel group requires the group to be
 * installed; product role presence alone never establishes channel allocation.
 */
function buildContext(parameters, sources) {
  const byId = new Map(parameters.map((entry) => [Number(entry.id), entry]));
  const rankOf = (entry) => levelRank(entry?.level);

  const { counts } = buildSpecificationConnections({
    productsSelected: sources?.productsSelected || null,
  });
  const total = Number(counts?.subwoofers);
  const subwoofers = Number.isFinite(total) && total > 0 ? total : null;

  // The design's stated channel allocation: a 9-channel bed carries front wides,
  // and a 7-channel bed carries them only when the design chose wides.
  const layout = String(sources?.dolbyConfig || '').trim().split(/[.\s_]+/)[0];
  const bed = layout !== '' && Number.isFinite(Number(layout)) ? Number(layout) : null;
  const wides = bed != null && (bed >= 9 || (bed === 7 && String(sources?.sevenBedLayoutType || 'rears') === 'wides'));

  return {
    parameters,
    counts,
    subwoofers,
    wides,
    /** Verified: three screen channels, all the same stated model. */
    frontThree: identicalFrontThree(sources?.productsSelected),
    /** This parameter's published level rank, or 0 when it carries no result. */
    level: (id) => rankOf(byId.get(id)),
    /** Every named parameter must reach its own minimum. */
    all: (list) => list.every(([id, min]) => rankOf(byId.get(id)) >= min),
    /** How many seating rows a seat-scoped result was assessed across. */
    rows: (ids) => ids.reduce((most, id) => Math.max(most, (byId.get(id)?.seats || []).length), 0),
  };
}

/**
 * SPATIAL RESOLUTION — where sound comes from, and how convincingly it moves.
 * Channel count is never offered as proof of precision: a design that qualifies
 * on channel count alone falls through to the layout observation, which states
 * what the room offers without claiming accuracy the placement results do not
 * support.
 */
const SPATIAL_RESOLUTION = Object.freeze([
  {
    ref: 'SR-1',
    id: 'overhead_placement',
    // Angular spacing (P9) AND level matching (P10): the paragraph claims both,
    // and neither result establishes the other. The overheads must be installed.
    when: (ctx) => ctx.counts.overheads >= 1 && ctx.all([[9, 3], [10, 3]]),
    text: () => 'Effects that belong above the listener arrive from above. The overhead loudspeakers are '
      + 'placed and matched so that rain, aircraft and the height layer of a modern soundtrack have a '
      + 'position of their own in the room rather than being pulled towards the screen, and that sense of '
      + 'height holds across the seating.',
  },
  {
    ref: 'SR-2',
    id: 'surround_placement',
    // Horizontal spacing (P5) AND level matching (P6). P11 states that the
    // surrounds sit within their zones; it does not establish either claim.
    when: (ctx) => ctx.counts.surrounds >= 1 && ctx.all([[5, 3], [6, 3]]),
    text: () => 'The soundtrack is not confined to the picture. The surround loudspeakers are spaced and '
      + 'matched so that effects move out into the room and around the seating, which is what turns a well '
      + 'recorded mix into something you sit inside rather than watch.',
  },
  {
    ref: 'SR-3',
    id: 'front_soundstage',
    // Screen-speaker placement (P3). The wides clause needs front-wide placement
    // (P7) AND the channel allocation that installs them; the seating clause needs
    // screen-channel level matching (P4) assessed across two or more rows.
    when: (ctx) => ctx.counts.lcr >= 1 && ctx.level(3) >= 3,
    text: (ctx) => {
      const wides = ctx.wides && ctx.level(7) >= 3;
      const rows = ctx.rows([4]);
      return 'The front of the room is where a soundtrack does most of its work. The screen loudspeakers '
        + 'are placed so that dialogue stays anchored to the picture and the front stage holds together '
        + 'across the width of the screen'
        + (wides
          ? ', with dedicated wide loudspeakers carrying the soundtrack out towards the side walls.'
          : '.')
        + (ctx.level(4) >= 3 && rows >= 2
          ? ` The same balance holds across ${rowPhrase(rows)}, so dialogue stays centred wherever you sit.`
          : '');
    },
  },
  {
    ref: 'SR-4',
    id: 'layout',
    // A design-fact observation, not a performance claim: it needs only the
    // verified configuration that loudspeakers are installed around the seating.
    when: (ctx) => ctx.counts.surrounds >= 1,
    text: () => 'This design places loudspeakers around the seating rather than at the front alone. That '
      + 'gives effects somewhere to go when the soundtrack moves away from the picture, which is what '
      + 'separates a cinema from a large television.',
  },
]);

/**
 * DYNAMIC RANGE — contrast, scale, weight and the demands of a film soundtrack.
 * Never a description of sound moving around the room, and never a comparison of
 * the maximum output of two loudspeaker groups. Every observation here states
 * output, so every one requires published output evidence for each layer it names:
 * P12 the screen stage, P13 the surround and overhead layers, P14 the bass, and
 * installed subwoofers for any statement about the low end.
 */
const DYNAMIC_RANGE = Object.freeze([
  {
    ref: 'DR-1',
    id: 'contrast_and_weight',
    when: (ctx) => ctx.subwoofers != null && ctx.all([[12, 4], [13, 4], [14, 3]]),
    text: (ctx) => 'Film soundtracks change level constantly, often moving from a quiet exchange of dialogue '
      + 'to a full action sequence within a few seconds, and this system is specified to follow that contrast '
      + 'rather than flatten it. The screen loudspeakers and ' + subwooferPhrase(ctx.subwoofers) + ' give the '
      + 'design the output to reproduce demanding transient effects and the full weight of a film score, with '
      + 'the bass handled by loudspeakers specified for that job alone.',
  },
  {
    ref: 'DR-2',
    id: 'scale',
    when: (ctx) => ctx.subwoofers != null && ctx.all([[12, 3], [13, 3], [14, 3]]),
    text: (ctx) => 'Film soundtracks ask for considerable changes in level, from the quietest dialogue to the '
      + 'full weight of an action sequence, and this system is specified to reproduce that range. The screen '
      + 'loudspeakers carry the front of the soundtrack and ' + subwooferPhrase(ctx.subwoofers) + ' give the '
      + 'low end the weight the score and effects need.',
  },
  {
    ref: 'DR-3',
    id: 'capability',
    // "Loud passages and deep effects" needs both a layer that carries the loud
    // passages (P12 or P13) and published bass output (P14).
    when: (ctx) => ctx.subwoofers != null
      && ctx.level(14) >= 3
      && (ctx.level(12) >= 3 || ctx.level(13) >= 3),
    text: () => 'This system is specified to handle the demands of a modern soundtrack, so loud passages and '
      + 'deep effects are reproduced with the weight the mix asks for rather than being held back. '
      + 'The subwoofers are there to give the low end a foundation of its own, which is what carries the '
      + 'excitement of a big sequence.',
  },
  {
    ref: 'DR-4',
    id: 'range',
    // Screen output (P12) and bass output (P14) at a modest level. Neither result
    // establishes the customer's intended listening level, so this observation
    // states the design's own contrast and never asserts that a requirement has
    // been met.
    when: (ctx) => ctx.subwoofers != null && ctx.all([[12, 2], [14, 2]]),
    text: (ctx) => 'This system reproduces the contrast at the heart of a film soundtrack, between quiet '
      + 'dialogue and the louder passages around it. The screen loudspeakers carry the front of the '
      + 'soundtrack and ' + subwooferPhrase(ctx.subwoofers) + ' give the low end its own weight.',
  },
]);

/**
 * TIMBRE MATCHING — naturalness and consistency. The bass observations state
 * PREDICTED seat-to-seat consistency, which is what the bass assessment provides,
 * and the coverage observations stay on tonal character, which is what the
 * coverage assessment provides. The two are never blended into one claim, and no
 * observation speaks for a channel group the assessment did not assess.
 */
const TIMBRE_MATCHING = Object.freeze([
  {
    ref: 'TM-1',
    id: 'bass_across_rows',
    // "Depth and consistency" needs extension (P18) AND consistency (P20), across
    // two or more assessed rows, with subwoofers installed.
    when: (ctx) => ctx.subwoofers != null
      && ctx.all([[18, 3], [20, 3]])
      && ctx.rows([20]) >= 2,
    text: (ctx) => {
      const rows = ctx.rows([20]);
      return `Achieving consistent bass across ${rows === 2 ? 'two seating rows' : `${word(rows)} seating rows`} `
        + 'is one of the more demanding aspects of designing a cinema of this kind. The predicted results for '
        + 'this room are particularly encouraging, with ' + (rows === 2 ? 'both rows' : `all ${word(rows)} rows`)
        + ' benefiting from the depth and consistency of ' + subwooferSystemPhrase(ctx.subwoofers) + '.';
    },
  },
  {
    ref: 'TM-2',
    id: 'bass_consistency',
    // P20 establishes seat-to-seat consistency and nothing else. This observation
    // therefore states consistency alone: it does not claim bass depth (P18), an
    // output capability (P14) or an identical subjective weight at every seat.
    when: (ctx) => ctx.level(20) >= 3,
    text: () => 'The predicted bass response holds its consistency across the seating, so the low end of the '
      + 'soundtrack stays even from seat to seat instead of favouring one position in the room. That evenness '
      + 'is what keeps the bass balanced wherever you are sitting.',
  },
  {
    ref: 'TM-3',
    id: 'bass_extension',
    // Extension (P18) with subwoofers installed. P18 says nothing about tonal
    // matching, so this observation never does either.
    when: (ctx) => ctx.subwoofers != null && ctx.level(18) >= 3,
    text: () => 'The bass system reaches down into the lowest octaves of a soundtrack, so the deepest effects and '
      + 'the foundation of a score are reproduced rather than implied. That depth is what gives an explosion its '
      + 'weight and a large orchestra its solidity.',
  },
  {
    ref: 'TM-4',
    id: 'tonal_character',
    // P17 is the COVERAGE assessment of the non-screen group. Coverage establishes
    // that the intended listening area is covered. It does not establish that
    // different loudspeaker models sound alike, that a voice keeps an identical
    // character between channels, or that the system is tonally matched — so this
    // observation states coverage, and claims no tonal equivalence at all.
    when: (ctx) => ctx.counts.surrounds >= 1 && ctx.level(17) >= 3,
    text: (ctx) => {
      const layer = layerWord(ctx.counts);
      const rows = ctx.rows([17]);
      return `The ${layer} loudspeakers are arranged so that their coverage extends across `
        + (rows >= 2 ? rowPhrase(rows) : 'the seating')
        + ' rather than being concentrated towards one part of the room. That coverage is assessed seat by '
        + 'seat, so what arrives from the side of the room is a considered part of the design rather than a '
        + 'by-product of where the loudspeakers happened to fit.';
    },
  },
  {
    ref: 'TM-5',
    id: 'character',
    // A CONFIGURATION FACT, not a performance result: three screen channels, all the
    // same verified model. It is never inferred from the coverage assessment, and a
    // schedule stating two different models across three channels does not qualify.
    // The paragraph explains why that arrangement is worth having; it measures
    // nothing and claims no equivalence between any other loudspeakers.
    //
    // The configuration fact stands on its own: it needs no coverage result (P17)
    // and no installed surrounds, because neither establishes nor withholds it. The
    // pillar's own evidence discipline still applies upstream — selectPillarParagraph
    // reports no paragraph at all unless this pillar carries a published, non-assumed
    // result — so a design with nothing assessed here stays silent.
    when: (ctx) => ctx.frontThree,
    text: () => 'The three screen loudspeakers are the same model, so the front of the soundtrack is '
      + 'reproduced by an identical set of drivers from the left of the screen to the right. Keeping the '
      + 'front three identical is the conventional arrangement for a cinema, and it is what allows the front '
      + 'stage to be designed as a single continuous presentation rather than three separate loudspeakers.',
  },
]);

const PILLAR_PARAGRAPHS = Object.freeze({
  'spatial-resolution': SPATIAL_RESOLUTION,
  'dynamic-range': DYNAMIC_RANGE,
  'timbre-matching': TIMBRE_MATCHING,
});

/**
 * WHICH OBSERVATION LEADS, when a pillar holds more than one genuine strength.
 * The page prints its strongest, highest-weight result first, so the paragraph
 * describes that same result's subject first rather than whichever candidate
 * happens to sit at the top of the list. A pillar's remaining candidates are
 * still tried in order when the leading subject has nothing to say.
 */
const PREFERRED_BY_LEADING_PARAMETER = Object.freeze({
  9: 'overhead_placement',
  10: 'overhead_placement',
  5: 'surround_placement',
  6: 'surround_placement',
  11: 'surround_placement',
  3: 'front_soundstage',
  4: 'front_soundstage',
  7: 'front_soundstage',
  12: 'contrast_and_weight',
  13: 'contrast_and_weight',
  14: 'capability',
  20: 'bass_across_rows',
  18: 'bass_extension',
  17: 'tonal_character',
});

/**
 * THE ELIGIBILITY MATRIX, as data.
 *
 * One row per paragraph: the stable reference, the specific parameters that must
 * carry a result, the minimum level each must reach, the verified configuration
 * fact the paragraph needs, the claim it makes, and what happens when that
 * evidence is missing. Read by the regression suite and printed in the editorial
 * library, so the documented matrix and the implemented one cannot diverge.
 */
export const PILLAR_ELIGIBILITY_MATRIX = Object.freeze([
  { ref: 'SR-1', id: 'overhead_placement', pillar: 'Spatial Resolution', requires: [[9, 3], [10, 3]], configuration: ['overheads'], claim: 'overhead angular spacing and level matching, held across the assessed seats', whenMissing: 'narrower observation or none' },
  { ref: 'SR-2', id: 'surround_placement', pillar: 'Spatial Resolution', requires: [[5, 3], [6, 3]], configuration: ['surrounds'], claim: 'surround spacing and level matching, effects moving around the seating', whenMissing: 'narrower observation or none' },
  { ref: 'SR-3', id: 'front_soundstage', pillar: 'Spatial Resolution', requires: [[3, 3]], optional: [[7, 3, 'wides clause'], [4, 3, 'rows clause']], configuration: ['lcr'], claim: 'screen-speaker placement within the front-stage zones', whenMissing: 'narrower observation or none' },
  { ref: 'SR-4', id: 'layout', pillar: 'Spatial Resolution', requires: [], configuration: ['surrounds'], claim: 'loudspeakers are installed around the seating (design fact, no performance claim)', whenMissing: 'none' },
  { ref: 'DR-1', id: 'contrast_and_weight', pillar: 'Dynamic Range', requires: [[12, 4], [13, 4], [14, 3]], configuration: ['subwoofers'], claim: 'screen, non-screen and bass output together reproducing contrast and weight', whenMissing: 'narrower observation or none' },
  { ref: 'DR-2', id: 'scale', pillar: 'Dynamic Range', requires: [[12, 3], [13, 3], [14, 3]], configuration: ['subwoofers'], claim: 'the system reproducing the range of levels a soundtrack asks for', whenMissing: 'narrower observation or none' },
  { ref: 'DR-3', id: 'capability', pillar: 'Dynamic Range', requires: [[14, 3]], either: [[12, 3], [13, 3]], configuration: ['subwoofers'], claim: 'loud passages and deep effects reproduced with the weight the mix asks for', whenMissing: 'narrower observation or none' },
  { ref: 'DR-4', id: 'range', pillar: 'Dynamic Range', requires: [[12, 2], [14, 2]], configuration: ['subwoofers'], claim: 'the design reproducing the contrast between quiet dialogue and louder passages (never an assumed listening requirement)', whenMissing: 'none' },
  { ref: 'TM-1', id: 'bass_across_rows', pillar: 'Timbre Matching', requires: [[18, 3], [20, 3]], rows: 2, configuration: ['subwoofers'], claim: 'predicted depth and consistency of bass across two or more seating rows', whenMissing: 'TM-2, TM-3 or none' },
  { ref: 'TM-2', id: 'bass_consistency', pillar: 'Timbre Matching', requires: [[20, 3]], claim: 'predicted seat-to-seat bass consistency only', whenMissing: 'none' },
  { ref: 'TM-3', id: 'bass_extension', pillar: 'Timbre Matching', requires: [[18, 3]], configuration: ['subwoofers'], claim: 'bass extension into the lowest octaves', whenMissing: 'none' },
  { ref: 'TM-4', id: 'tonal_character', pillar: 'Timbre Matching', requires: [[17, 3]], configuration: ['surrounds'], claim: 'the assessed coverage of the non-screen group reaching the seating (never tonal equivalence between loudspeakers)', whenMissing: 'TM-5 or none' },
  { ref: 'TM-5', id: 'character', pillar: 'Timbre Matching', requires: [], configuration: ['identicalFrontThree'], claim: 'three identical screen loudspeakers, verified by model and quantity in the schedule (design fact: no parameter result and no surround installation required)', whenMissing: 'none' },
]);

/**
 * The parameters that support NO commercial observation in this library, with the
 * reason. Complete for P1–P21 so every parameter has a stated position.
 */
export const PARAMETERS_WITHOUT_COMMERCIAL_OBSERVATION = Object.freeze({
  1: 'distance to nearest wall: no commercial observation exists for it',
  2: 'discrete speaker count: channel count is never proof of precision',
  8: 'assumed parameter: never commercial evidence',
  11: 'surround zone position: supports no spacing or matching claim; SR-4 states the layout only',
  15: 'assumed parameter: never commercial evidence',
  16: 'no dedicated pillar paragraph: the screen-group tonal result is stated by the Design Intent and the product narrative where the published result supports it',
  19: 'no dedicated pillar paragraph: the reference-seat bass result is stated by the Design Intent where the published result supports it',
  21: 'assumed parameter: never commercial evidence',
});

/**
 * The parameters that carry NO pillar paragraph but are NOT excluded from
 * commercial observation. Each keeps its published pillar classification, keeps
 * appearing in that pillar's result list on the page, and remains available to
 * the Design Intent narrative and the product narrative, which read the published
 * result directly and state it at the strength it reached. Neither is forced into
 * a pillar paragraph it does not substantiate.
 */
export const PARAMETERS_AVAILABLE_TO_DESIGN_INTENT = Object.freeze({
  16: 'screen-group tonal consistency: available to the Design Intent and product narrative at its published scope, never used as output or dynamic-range evidence',
  19: 'reference-seat bass response: available to the Design Intent at its RSP scope, never used as an extension or seat-consistency claim',
});

/** An assumed parameter is never evidence of predicted performance. */
function isAssumed(entry) {
  return entry?.assumed === true || String(entry?.state || '').toLowerCase() === 'assumed';
}

/**
 * The observation this design's evidence supports for one pillar, with its stable
 * reference, or null when nothing in the pillar is supported.
 *
 * @param {string} pillarTitle — 'Spatial Resolution' | 'Dynamic Range' | 'Timbre Matching'
 * @param {Array} parameters — the parameter records the page prints for this pillar
 * @param {Object} [sources] — { productsSelected, dolbyConfig, sevenBedLayoutType }
 * @returns {{ ref: string, id: string, text: string } | null}
 */
export function selectPillarParagraph(pillarTitle, parameters, sources = {}) {
  const key = String(pillarTitle || '').toLowerCase().replace(/\s+/g, '-');
  const candidates = PILLAR_PARAGRAPHS[key];
  const selected = (Array.isArray(parameters) ? parameters : []).filter((entry) => entry && !isAssumed(entry));
  if (!candidates || selected.length === 0) return null;

  const ctx = buildContext(selected, sources);
  const preferred = PREFERRED_BY_LEADING_PARAMETER[Number(selected[0]?.id)];
  const ordered = preferred
    ? [...candidates].sort((a, b) => (a.id === preferred ? -1 : 0) - (b.id === preferred ? -1 : 0))
    : candidates;
  const match = ordered.find((candidate) => candidate.when(ctx));
  return match ? { ref: match.ref, id: match.id, text: match.text(ctx).trim() } : null;
}

/**
 * One pillar's commercial commentary for this design, or '' when the design holds
 * no supported observation in that pillar. An empty commentary is deliberate: the
 * page then prints the pillar's results and its overview row with no commercial
 * sentence at all, rather than announcing a shortfall in prose.
 *
 * @param {string} pillarTitle — 'Spatial Resolution' | 'Dynamic Range' | 'Timbre Matching'
 * @param {Array} parameters — the parameter records the page prints for this pillar
 * @param {Object} [sources] — { productsSelected, dolbyConfig, sevenBedLayoutType }
 * @returns {string}
 */
export function buildPillarCommentary(pillarTitle, parameters, sources = {}) {
  return selectPillarParagraph(pillarTitle, parameters, sources)?.text || '';
}

export default buildPillarCommentary;