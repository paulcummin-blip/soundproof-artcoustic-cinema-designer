/**
 * adiPillarCommentary.js
 * ----------------------
 * REPORT-07D.2 — THE authority for the three pillar commentaries printed on the
 * Project Report's ADI Design Highlights page.
 *
 * WHY THIS EXISTS
 *   The first implementation assembled each paragraph from an introductory
 *   statement, a list of engineering clauses and a generic closing clause. Read
 *   together, the result was mechanically joined prose that often described one
 *   pillar in another pillar's terms, and ended on conclusions the evidence did
 *   not support ("quiet scenes and the biggest moments arrive from the same
 *   system", "so nothing pulls attention away from the film").
 *
 *   This authority replaces that construction with COMPLETE, PRE-AUTHORED
 *   OBSERVATIONS. Each paragraph is written once, in full, as an experienced UK
 *   cinema designer would explain one aspect of the design to a client. Nothing
 *   is joined at runtime: the only runtime work is choosing WHICH paragraph this
 *   design's own published evidence supports, and substituting a verified
 *   configuration fact into it (the number of subwoofers, the number of seating
 *   rows that were assessed).
 *
 * WHAT SELECTS A PARAGRAPH
 *   Each pillar has an ordered list of candidate observations. The first whose
 *   eligibility condition this design's selected results satisfy is used. The
 *   conditions read the SAME selected parameters the page prints, so the copy can
 *   never describe a result the page does not show.
 *
 * THE THREE PILLARS DO THREE DIFFERENT JOBS
 *   Spatial Resolution   how precisely and how widely sound is placed.
 *   Dynamic Range        contrast, scale, weight and the demands of a soundtrack.
 *   Timbre Matching      naturalness and consistency of character.
 *   A paragraph for one pillar never borrows another pillar's subject.
 *
 * WHAT IS NEVER SAID
 *   No parameter code, no level, no weight, no score, no ASDR language, no
 *   measurement, and no routine statement of limitation. A design whose results
 *   are modest is described by what it genuinely contributes; a pillar with no
 *   qualifying result carries no commercial commentary at all rather than a
 *   sentence announcing that it has none.
 *
 * Pure: no React, no DOM, no provider call, no side effects.
 */

import { levelRank } from './adiHighlightImportance';
import { buildSpecificationConnections } from './adiDesignHighlights';

const NUMBER_WORDS = Object.freeze([
  'no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
]);

const word = (n) => NUMBER_WORDS[n] || String(n);

/** How many subwoofers the design's own schedule states, or null when it states none. */
function subwooferCount(sources) {
  const { counts } = buildSpecificationConnections({
    productsSelected: sources?.productsSelected || null,
  });
  const total = Number(counts?.subwoofers);
  return Number.isFinite(total) && total > 0 ? total : null;
}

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

/**
 * One design's commentary context: its selected parameters, the strongest
 * published level among any named group of them, and the number of seating rows
 * an individual result was assessed across.
 */
function buildContext(parameters, sources) {
  const byId = new Map(parameters.map((entry) => [Number(entry.id), entry]));
  const rankOf = (entry) => levelRank(entry?.level);

  return {
    parameters,
    subwoofers: subwooferCount(sources),
    /** The strongest level among the named parameters this pillar selected. */
    best: (ids) => ids.reduce((strongest, id) => Math.max(strongest, rankOf(byId.get(id))), 0),
    /** How many seating rows a seat-scoped result was assessed across. */
    rows: (ids) => ids.reduce((most, id) => Math.max(most, (byId.get(id)?.seats || []).length), 0),
    /** The strongest level among every parameter this pillar selected. */
    bestOfPillar: () => parameters.reduce((strongest, entry) => Math.max(strongest, rankOf(entry)), 0),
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
    id: 'overhead_placement',
    when: (ctx) => ctx.best([9, 10]) >= 3,
    text: () => 'Effects that belong above the listener arrive from above. The overhead loudspeakers are '
      + 'placed and matched so that rain, aircraft and the height layer of a modern soundtrack have a '
      + 'position of their own in the room rather than being pulled towards the screen, and that sense of '
      + 'height holds across the seating.',
  },
  {
    id: 'surround_placement',
    when: (ctx) => ctx.best([5, 6, 11]) >= 3,
    text: () => 'The soundtrack is not confined to the picture. The surround loudspeakers are spaced and '
      + 'matched so that effects move out into the room and around the seating, which is what turns a well '
      + 'recorded mix into something you sit inside rather than watch.',
  },
  {
    id: 'front_soundstage',
    when: (ctx) => ctx.best([3, 4, 7]) >= 3,
    text: (ctx) => {
      const wides = ctx.best([7]) >= 3;
      const rows = ctx.rows([3, 4]);
      return 'The front of the room is where a soundtrack does most of its work. The screen loudspeakers '
        + 'are placed so that dialogue stays anchored to the picture and the front stage holds together '
        + 'across the width of the screen'
        + (wides
          ? ', with dedicated wide loudspeakers carrying the soundtrack out towards the side walls.'
          : '.')
        + (rows >= 2
          ? ` The same balance holds across ${rowPhrase(rows)}, so dialogue stays centred wherever you sit.`
          : '');
    },
  },
  {
    id: 'layout',
    when: (ctx) => ctx.bestOfPillar() >= 2,
    text: () => 'This design places loudspeakers around the seating rather than at the front alone. That '
      + 'gives effects somewhere to go when the soundtrack moves away from the picture, which is what '
      + 'separates a cinema from a large television.',
  },
]);

/**
 * DYNAMIC RANGE — contrast, scale, weight and the demands of a film soundtrack.
 * Never a description of sound moving around the room, and never a comparison of
 * the maximum output of two loudspeaker groups.
 */
const DYNAMIC_RANGE = Object.freeze([
  {
    id: 'contrast_and_weight',
    when: (ctx) => ctx.best([12, 13]) >= 4,
    text: (ctx) => 'Film soundtracks change level constantly, often moving from a quiet exchange of dialogue '
      + 'to a full action sequence within a few seconds, and this system is specified to follow that contrast '
      + 'rather than flatten it. The screen loudspeakers and ' + subwooferPhrase(ctx.subwoofers) + ' give the '
      + 'design the output to reproduce demanding transient effects and the full weight of a film score, with '
      + 'the bass handled by loudspeakers specified for that job alone.',
  },
  {
    id: 'scale',
    when: (ctx) => ctx.best([12, 13]) >= 3,
    text: (ctx) => 'Film soundtracks ask for considerable changes in level, from the quietest dialogue to the '
      + 'full weight of an action sequence, and this system is specified to reproduce that range. The screen '
      + 'loudspeakers carry the front of the soundtrack and ' + subwooferPhrase(ctx.subwoofers) + ' give the '
      + 'low end the weight the score and effects need.',
  },
  {
    id: 'capability',
    when: (ctx) => ctx.bestOfPillar() >= 3,
    text: (ctx) => 'This system is specified to handle the demands of a modern soundtrack, so loud passages and '
      + 'deep effects are reproduced with the weight the mix asks for rather than being held back. '
      + 'The subwoofers are there to give the low end a foundation of its own, which is what carries the '
      + 'excitement of a big sequence.',
  },
  {
    id: 'range',
    when: (ctx) => ctx.bestOfPillar() >= 2,
    text: (ctx) => 'This system covers the range of levels the room needs at ordinary listening levels, '
      + 'reproducing the contrast between quiet dialogue and the louder passages of a soundtrack. The screen '
      + 'loudspeakers carry the front of the soundtrack and ' + subwooferPhrase(ctx.subwoofers) + ' give the '
      + 'low end its own weight.',
  },
]);

/**
 * TIMBRE MATCHING — naturalness and consistency. The bass observations state
 * PREDICTED seat-to-seat consistency, which is what the bass assessment provides,
 * and the coverage observations stay on tonal character, which is what the
 * coverage assessment provides. The two are never blended into one claim.
 */
const TIMBRE_MATCHING = Object.freeze([
  {
    id: 'bass_across_rows',
    when: (ctx) => ctx.best([20]) >= 3 && ctx.rows([20]) >= 2,
    text: (ctx) => {
      const rows = ctx.rows([20]);
      return `Achieving consistent bass across ${rows === 2 ? 'two seating rows' : `${word(rows)} seating rows`} `
        + 'is one of the more demanding aspects of designing a cinema of this kind. The predicted results for '
        + 'this room are particularly encouraging, with ' + (rows === 2 ? 'both rows' : `all ${word(rows)} rows`)
        + ' benefiting from the depth and consistency of ' + subwooferSystemPhrase(ctx.subwoofers) + '.';
    },
  },
  {
    id: 'bass_consistency',
    when: (ctx) => ctx.best([20]) >= 3,
    text: () => 'The predicted bass response holds its depth and consistency across the seating, so the low '
      + 'end of the soundtrack stays even from seat to seat instead of favouring one position in the room. '
      + 'That evenness is what lets a deep effect land with the same weight wherever you are sitting.',
  },
  {
    id: 'bass_extension',
    when: (ctx) => ctx.best([18]) >= 3,
    text: () => 'The bass system reaches down into the lowest octaves of a soundtrack, so the deepest effects and '
      + 'the foundation of a score are reproduced rather than implied. That depth is what gives an explosion its '
      + 'weight and a large orchestra its solidity.',
  },
  {
    id: 'tonal_character',
    when: (ctx) => ctx.best([17]) >= 3,
    text: (ctx) => {
      const rows = ctx.rows([17]);
      return 'Voices stay natural as the soundtrack moves from the screen to the surrounds and overhead. The '
        + 'loudspeakers hold a consistent tonal character across ' + (rows >= 2 ? rowPhrase(rows) : 'the seating')
        + ', so a voice or an instrument keeps its own sound as the mix passes it between channels.';
    },
  },
  {
    id: 'character',
    when: (ctx) => ctx.bestOfPillar() >= 2,
    text: () => 'The loudspeakers share a consistent tonal character, so the soundtrack keeps its balance as it '
      + 'moves between the screen, the surrounds and the overheads. That consistency is what keeps a voice '
      + 'sounding like the same person from one side of the room to the other.',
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
  16: 'capability',
  20: 'bass_across_rows',
  18: 'bass_extension',
  17: 'tonal_character',
});

/**
 * One pillar's commercial commentary for this design, or '' when the design holds
 * no qualifying result in that pillar. An empty commentary is deliberate: the page
 * then prints the pillar's results and its overview row with no commercial
 * sentence at all, rather than announcing a shortfall in prose.
 *
 * @param {string} pillarTitle — 'Spatial Resolution' | 'Dynamic Range' | 'Timbre Matching'
 * @param {Array} parameters — the parameter records the page prints for this pillar
 * @param {Object} [sources] — { productsSelected } for the verified configuration facts
 * @returns {string}
 */
export function buildPillarCommentary(pillarTitle, parameters, sources = {}) {
  const key = String(pillarTitle || '').toLowerCase().replace(/\s+/g, '-');
  const candidates = PILLAR_PARAGRAPHS[key];
  const selected = Array.isArray(parameters) ? parameters.filter(Boolean) : [];
  if (!candidates || selected.length === 0) return '';

  const ctx = buildContext(selected, sources);
  const preferred = PREFERRED_BY_LEADING_PARAMETER[Number(selected[0]?.id)];
  const ordered = preferred
    ? [...candidates].sort((a, b) => (a.id === preferred ? -1 : 0) - (b.id === preferred ? -1 : 0))
    : candidates;
  const match = ordered.find((candidate) => candidate.when(ctx));
  return match ? match.text(ctx).trim() : '';
}

export default buildPillarCommentary;