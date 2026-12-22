import { seatGroupResults } from '../../seatGroupResults.js';
/**
 * productNarrative.js
 * -------------------
 * REPORT-04. The short product-selection justification printed on a Technical
 * Report parameter card.
 *
 * Every statement is built from two things only: the products the report's own
 * product schedule states, and the parameter result the published engineering
 * snapshot states. Nothing is recalculated, regraded or inferred.
 *
 * What each parameter depends on (confirmed against the calculation code):
 *   P12 / P13   each loudspeaker's own output, its amplification and its distance
 *               to the reference position. Quantity does not raise the figure.
 *   P14         the subwoofer model, their quantity, placement and the design EQ.
 *   P16 / P17   each loudspeaker's off-axis response and how it is aimed at the
 *               seating (overheads: their tilt). Quantity does not set it.
 *   P18         the subwoofer's low-frequency output with their quantity and
 *               placement in the room.
 *   P19 / P20   subwoofer quantity, placement and optimisation.
 *   P4 / P6 / P10  matched output between channels: identical models and their
 *               distances to each seat.
 *   P5 / P9     angular spacing: the number and position of loudspeakers, never
 *               the model.
 * The copy attributes a result only to what it actually depends on, and a
 * product is never described as carrying a rating of its own.
 *
 * Each parameter returns up to three sentences. The full text is the first
 * sentence plus the supporting ones (40 to 60 words); the compact text is the
 * first sentence alone, used when a page has less room; the brief text is one short
 * line stating the published result, used when a page has the least room. A
 * justification is never reduced below the brief line (REPORT-04.1).
 */

import { readReportParameter } from '@/components/report/reportParameterEvidence';
import { capitalCountWord, countWord, joinList, productsLineFor } from './productFacts';
import { roundWhole } from '@/components/report/reportNumberPresentation';

const SCORED_STATES = new Set([null, 'scored']);

/** The parameter's published level: { n } for L1 to L4, { fail: true }, or null when not a stated result. */
export function publishedLevel(summary, id) {
  if (!summary) return null;
  const row = readReportParameter(summary, id);
  if (!row || !SCORED_STATES.has(row.state ?? null)) return null;
  const level = String(row.level ?? '').trim().toUpperCase();
  const match = level.match(/^L([1-4])$/);
  if (match) return { n: Number(match[1]) };
  // Every stated "below Level 1" result is a result: it is commented on, accurately.
  if (/^(FAIL|F|L0|0|BELOW L(EVEL )?1)$/.test(level)) return { fail: true };
  return null;
}

/** What each justified parameter measures, for the one-line brief tier. */
const BRIEF_SUBJECTS = Object.freeze({
  2: 'the speaker configuration',
  4: 'level matching between the screen channels',
  5: 'the angle between adjacent surround loudspeakers',
  6: 'level matching between the surround loudspeakers',
  8: 'the elevation-speaker rule',
  9: 'the angle between adjacent overhead loudspeakers',
  10: 'level matching between the overhead loudspeakers',
  12: 'dynamic capability for the screen channels',
  13: 'dynamic capability for the surround and overhead channels',
  14: 'LFE capability at the reference position',
  16: 'response variance across the screen channels',
  17: 'response variance across the surround and overhead channels',
  18: 'bass extension in the room',
  19: 'bass response at the reference position',
  20: 'bass consistency between seats',
});

/** The shortest statement of the published result: one printed line, never a product name alone. */
const briefStatement = (id, level) => (
  level.fail ? `Below Level 1 for ${BRIEF_SUBJECTS[id]}.` : `Level ${level.n} for ${BRIEF_SUBJECTS[id]}.`
);

const levelText = (level) => (level?.n ? `Level ${level.n}` : 'Level 1');

/** A whole level as words, including the floor below Level 1. */
const levelWord = (n) => (Number(n) > 0 ? `Level ${n}` : 'below Level 1');

/**
 * REPORT-08D. A seat-scoped result is one observation about the WHOLE seating
 * area, not a repeated remark about the weakest seat.
 *
 * The published per-seat rows are the only input: how many positions were
 * assessed, the level at each of them, and whether the reference position is
 * one of them. Nothing is recalculated or regraded, and no seat is named that
 * the published evidence does not identify.
 *
 * The sentences this produces state the achievement directly when every
 * assessed position reaches the same level, and state the actual range when the
 * levels differ — so a design that holds Level 4 everywhere says so, and a
 * design that does not is described accurately rather than led by its weakest
 * seat. Minimum-level reporting is unchanged wherever it is formally required
 * (the engineering summaries and the parameter cards read their own authority).
 */
const SEAT_LEVEL_VALUE = (value) => {
  const text = String(value ?? '').trim().toUpperCase();
  const match = text.match(/^L([1-4])$/);
  if (match) return Number(match[1]);
  if (/^(FAIL|F|L0|0|BELOW L(EVEL )?1)$/.test(text)) return 0;
  return null;
};

/** { count, min, max, referenceLevel } from the published per-seat rows, or null. */
export function seatLevelDistribution(summary, id) {
  const rows = summary?.project?.reportCounts?.seatResultsByParameter?.[`p${Number(id)}`];
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const assessed = rows
    .map((row) => ({
      level: SEAT_LEVEL_VALUE(row?.level),
      isReference: row?.isPrimary === true,
    }))
    .filter((entry) => entry.level !== null);
  if (assessed.length === 0) return null;
  const levels = assessed.map((entry) => entry.level);
  const reference = assessed.find((entry) => entry.isReference);
  return {
    count: assessed.length,
    min: Math.min(...levels),
    max: Math.max(...levels),
    referenceLevel: reference ? reference.level : null,
  };
}

/**
 * The subject of one seat-scoped parameter, as it is spoken about:
 * `subject`/`verb` lead a uniform result, `noun` names the measurement itself
 * when the result varies across the seating area.
 */
const SEAT_SCOPED_SUBJECTS = Object.freeze({
  4: { subject: 'The screen loudspeakers', verb: 'achieve', forNoun: 'level matching between the screen channels', noun: 'level matching between the screen channels' },
  5: { subject: 'The angle between adjacent surround loudspeakers', verb: 'reaches', forNoun: null, noun: 'the angle between adjacent surround loudspeakers' },
  6: { subject: 'The surround loudspeakers', verb: 'achieve', forNoun: 'level matching between the surround loudspeakers', noun: 'level matching between the surround loudspeakers' },
  9: { subject: 'The vertical angle between adjacent overhead loudspeakers', verb: 'reaches', forNoun: null, noun: 'the vertical angle between adjacent overhead loudspeakers' },
  10: { subject: 'The overhead loudspeakers', verb: 'achieve', forNoun: 'level matching between the overhead loudspeakers', noun: 'level matching between the overhead loudspeakers' },
  20: { subject: 'Bass consistency between seats', verb: 'reaches', forNoun: null, noun: 'bass consistency between seats' },
});

/** "five listening positions", "one listening position". */
const positionsPhrase = (count) => `${countWord(count)} listening position${count === 1 ? '' : 's'}`;

/**
 * One coherent observation of a seat-scoped result.
 *
 * @returns {string|null} the sentence, or null when the parameter is not
 *   seat-scoped or its published per-seat evidence is absent (the caller then
 *   keeps its own wording rather than inventing a distribution).
 */
export function seatScopedObservation(paramId, level, summary) {
  const spoken = SEAT_SCOPED_SUBJECTS[Number(paramId)];
  if (!spoken) return null;
  const groups = seatGroupResults(summary?.project?.reportCounts?.seatResultsByParameter?.['p' + Number(paramId)]);
  if (groups.length) return 'P' + paramId + ' — ' + groups.map(g => g.label + ' ' + g.result).join(' · ') + '.';
  const distribution = seatLevelDistribution(summary, paramId);
  // No published per-seat evidence: state the published level once, plainly.
  if (!distribution) {
    const single = level.fail ? 'does not reach Level 1' : `reaches ${levelText(level)}`;
    return spoken.forNoun
      ? `${spoken.subject} ${level.fail ? 'do not reach Level 1' : `${spoken.verb} ${levelText(level)}`} for ${spoken.forNoun}.`
      : `${spoken.subject} ${single}.`;
  }
  const { count, min, max, referenceLevel } = distribution;
  if (min === max) {
    const forPhrase = spoken.forNoun ? ` for ${spoken.forNoun}` : '';
    return `${spoken.subject} ${spoken.verb} ${levelWord(max)}${forPhrase} across all ${positionsPhrase(count)}.`;
  }
  const lead = spoken.forNoun
    ? `${spoken.forNoun.charAt(0).toUpperCase()}${spoken.forNoun.slice(1)}`
    : spoken.subject;
  const atReference = referenceLevel === max && max !== min
    ? `, with the reference position at ${levelWord(max)}`
    : '';
  return `${lead} ranges from ${levelWord(min)} to ${levelWord(max)} across the ${positionsPhrase(count)}${atReference}.`;
}

/**
 * REPORT-08D. Several related results on ONE page, as one coherent observation.
 *
 * A page that documents the three level-matching parameters must not print
 * three sentences that each begin with the weakest seat. Each parameter's own
 * seat-scoped observation is built from its published per-seat evidence, and
 * they are then spoken as one passage: uniform results are stated first, and
 * the parameter whose result varies across the seating area closes the passage
 * as its subordinate clause.
 *
 * @returns {string|null} the passage, or null when the ids are not a group this
 *   authority speaks for (the caller then falls back to per-parameter text).
 */
export function combinedSeatObservation({ paramIds, engineeringSummary }) {
  const ids = (Array.isArray(paramIds) ? paramIds : []).map(Number);
  if (ids.length < 2) return null;
  if (!ids.every((id) => SEAT_SCOPED_SUBJECTS[id])) return null;
  const built = ids
    .map((id) => {
      const level = publishedLevel(engineeringSummary, id);
      if (!level) return null;
      const sentence = seatScopedObservation(id, level, engineeringSummary);
      const distribution = seatLevelDistribution(engineeringSummary, id);
      return sentence ? { sentence, varies: !distribution || distribution.min !== distribution.max } : null;
    })
    .filter(Boolean);
  if (built.length < 2) return null;
  // Uniform results lead; the result that varies closes the passage.
  const ordered = [...built.filter((entry) => !entry.varies), ...built.filter((entry) => entry.varies)];
  const bare = (entry) => entry.sentence.replace(/\.$/, '');
  const head = ordered.slice(0, -1).map(bare).join('. ');
  const last = ordered[ordered.length - 1];
  if (last.varies) {
    const clause = bare(last).replace(/^([A-Z])/, (letter) => letter.toLowerCase());
    return `${head}, while ${clause}.`;
  }
  return `${head}. ${bare(last)}.`;
}

const roomRow = (summary, id) => summary?.roomResultsByParameter?.[id] ?? null;

const sentences = (list) => list.filter(Boolean);

const subwooferPhrase = (subs) => {
  if (!subs?.count) return '';
  if (subs.identical) {
    const name = subs.names[0];
    return subs.count === 1 ? `The ${name} subwoofer` : `The ${countWord(subs.count)} ${name} subwoofers`;
  }
  return `The ${countWord(subs.count)} subwoofers`;
};

const layerPhrase = (layer, noun) => (layer?.count ? `${joinList(layer.names)} ${noun}` : '');

/**
 * P12 — the approved benchmark wording:
 * "The EVOLVE 3-1 is well suited to this cinema, achieving Level 2 dynamic
 *  capability for the screen channels. Using three identical loudspeakers…"
 */
function p12(f, level) {
  const names = joinList(f.lcr.names);
  const many = f.lcr.names.length > 1;
  // Manufacturer sheet SPITFIRE Q4-3. The published assessment supplies the grade.
  if (f.lcr.identical && f.lcr.count > 1 && /^(?:artcoustic )?(?:spitfire )?q ?4-3$/i.test(names.trim()) && !level.fail && level.n) {
    return sentences(['At the reference seat, the Spitfire Q4-3 arrays are predicted to achieve ' + levelText(level) + ' for screen-channel output.']);
  }
  const first = level.fail
    ? `The ${names} ${many ? 'do' : 'does'} not reach Level 1 dynamic capability for the screen channels at the reference position.`
    : `The ${names} ${many ? 'are' : 'is'} well suited to this cinema, achieving ${levelText(level)} dynamic capability for the screen channels.`;
  let second = null;
  if (f.lcr.identical && f.lcr.count > 1 && !f.lcr.hasCentreCabinets) {
    second = `Using ${countWord(f.lcr.count)} identical loudspeakers across the front soundstage helps maintain a consistent tonal character, with clear, natural dialogue and the dynamic capability to deliver the impact and scale of a cinema soundtrack.`;
  } else if (f.lcr.identical && f.lcr.count > 1) {
    second = 'Identical loudspeakers across the front soundstage help maintain a consistent tonal character, with clear, natural dialogue and the dynamic capability to deliver the impact and scale of a cinema soundtrack.';
  } else if (!f.lcr.identical) {
    second = 'The front soundstage is not built from a single model, so tonal character and output are not identical across the screen channels.';
  }
  return sentences([first, second]);
}

function p13(f, level) {
  const layers = [layerPhrase(f.surrounds, 'surrounds'), layerPhrase(f.overheads, 'overheads')].filter(Boolean);
  if (!layers.length) return null;
  const subject = `The ${joinList(layers)}`;
  const first = level.fail
    ? `${subject} do not reach Level 1 dynamic capability for the surround and overhead channels at the reference position.`
    : `${subject} deliver ${levelText(level)} dynamic capability for the surround and overhead channels at the reference position.`;
  const second = f.surrounds.identical && f.surrounds.count > 1
    ? `Using ${countWord(f.surrounds.count)} identical surround loudspeakers keeps level and tonal character even around the seating.`
    : null;
  const third = 'The figure follows each loudspeaker\u2019s own output, its amplification and its distance to the reference position.';
  return sentences([first, second, third]);
}

function p14(f, level, summary) {
  const subs = subwooferPhrase(f.subs);
  if (!subs) return null;
  const row = roomRow(summary, 14) || {};
  const capability = Number(row.achievedCapabilityDb);
  const requested = Number(row.requestedTargetDb);
  const selected = Number(row.selectedLevel);
  const hasCapability = Number.isFinite(capability);
  let first;
  if (hasCapability) {
    // The published P14 result is the grade of the selected target. Predicted
    // available capability is stated separately, with its conditions, and is
    // never presented as a competing performance level for the same assessment.
    first = `${subs} ${f.subs.count === 1 && f.subs.identical ? 'gives' : 'give'} a predicted post-EQ capability of ${roundWhole(capability)} dBC at the reference position, calculated from the specified subwoofers at their designed positions.`;
  } else {
    first = level.fail
      ? `${subs} ${f.subs.count === 1 ? 'does' : 'do'} not reach the Level 1 LFE capability at the reference position.`
      : `${subs} support the ${levelText(level)} LFE capability assessed at the reference position.`;
  }
  let second = null;
  if (Number.isFinite(requested) && selected >= 1 && selected <= 4) {
    const target = `the selected Level ${selected} target of ${roundWhole(requested)} dBC`;
    // REPORT-08E. The published capability has already had the positive
    // equalisation demand and the applicable safety margin deducted, so the
    // difference between it and the target is never stated as headroom: naming
    // it would count the same allowance twice (permanent requirement, register
    // section 4). The paragraph states the target and whether it was met.
    second = row.pass === false
      ? `This falls short of ${target}.`
      : `The design meets ${target}.`;
  }
  const third = 'Output reflects the subwoofer model, their quantity and their placement.';
  return sentences([first, second, third]);
}

function p16(f, level) {
  const names = joinList(f.lcr.names);
  const first = `Seat-to-seat frequency response variance across the screen channels ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} with the ${names}.`;
  const second = 'The result is set by the off-axis response of each loudspeaker and how it is aimed at the seating, not by quantity.';
  return sentences([first, second]);
}

function p17(f, level) {
  const layers = [layerPhrase(f.surrounds, 'surrounds'), layerPhrase(f.overheads, 'overheads')].filter(Boolean);
  if (!layers.length) return null;
  const first = `Seat-to-seat frequency response variance across the surround and overhead channels ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} with the ${joinList(layers)}.`;
  const second = f.overheads.count
    ? 'It follows each loudspeaker\u2019s off-axis response and how it is aimed at the seating, including the tilt of the overheads.'
    : 'It follows each loudspeaker\u2019s off-axis response and how it is aimed at the seating.';
  return sentences([first, second]);
}

function p18(f, level, summary) {
  const subs = subwooferPhrase(f.subs);
  if (!subs) return null;
  const row = roomRow(summary, 18) || {};
  const value = row.valueText || row.formatted || null;
  const first = value
    ? `${subs} extend the in-room response down to ${String(value)} (\u22123 dB), ${level.fail ? 'short of Level 1' : `reaching ${levelText(level)}`}.`
    : `${subs} ${level.fail ? 'do not reach Level 1' : `support ${levelText(level)}`} bass extension in the room.`;
  const second = 'Extension comes from the low-frequency output of the subwoofer model together with their quantity and placement in the room.';
  return sentences([first, second]);
}

function p19(f, level) {
  const subs = subwooferPhrase(f.subs);
  if (!subs) return null;
  const first = `Bass response below the transition frequency at the reference position ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`}.`;
  const second = `With ${subs.replace(/^The /, 'the ')}, it is shaped by their quantity, placement and optimisation.`;
  return sentences([first, second]);
}

function p20(f, level, summary) {
  const subs = subwooferPhrase(f.subs);
  if (!subs) return null;
  const first = seatScopedObservation(20, level, summary)
    || `The lowest-scoring seat ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} for bass consistency between seats.`;
  const second = `With ${subs.replace(/^The /, 'the ')}, it follows their quantity, placement and optimisation across the seating area.`;
  return sentences([first, second]);
}

function p4(f, level, summary) {
  if (!f.lcr.count) return null;
  const names = joinList(f.lcr.names);
  const first = seatScopedObservation(4, level, summary)
    || `The lowest-scoring seat ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} for level matching between the screen channels.`;
  const second = f.lcr.identical && f.lcr.count > 1
    ? `Identical ${names} loudspeakers produce matching output from each position; remaining differences come from their distances to each seat.`
    : 'The screen channels are not a single model, so output also differs by model.';
  return sentences([first, second]);
}

function p6(f, level, summary) {
  if (!f.surrounds.count) return null;
  const names = joinList(f.surrounds.names);
  const first = seatScopedObservation(6, level, summary)
    || `The lowest-scoring seat ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} for level matching between the surround loudspeakers.`;
  const second = f.surrounds.identical && f.surrounds.count > 1
    ? `Identical ${names} loudspeakers produce matching output; remaining differences come from their distances to each seat.`
    : 'The surrounds are not a single model, so output also differs by model.';
  return sentences([first, second]);
}

function p10(f, level, summary) {
  if (!f.overheads.count) return null;
  const names = joinList(f.overheads.names);
  const first = seatScopedObservation(10, level, summary)
    || `The lowest-scoring seat ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} for level matching between the overhead loudspeakers.`;
  const second = f.overheads.identical && f.overheads.count > 1
    ? `Identical ${names} loudspeakers produce matching output; remaining differences come from their distances to each seat.`
    : 'The overheads are not a single model, so output also differs by model.';
  return sentences([first, second]);
}

function p5(f, level, summary) {
  if (!f.surrounds.count) return null;
  const first = seatScopedObservation(5, level, summary)
    || `The lowest-scoring seat ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} for the angle between adjacent surround loudspeakers.`;
  const second = `With ${countWord(f.surrounds.count)} surround loudspeakers, the result is set by their number and positions, not by the model.`;
  return sentences([first, second]);
}

function p9(f, level, summary) {
  if (!f.overheads.count) return null;
  const first = seatScopedObservation(9, level, summary)
    || `The lowest-scoring seat ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} for the vertical angle between adjacent overhead loudspeakers.`;
  const second = `With ${countWord(f.overheads.count)} overhead loudspeakers, the result is set by their number and positions, not by the model.`;
  return sentences([first, second]);
}

function p2(f, level) {
  const speakers = f.lcr.count + f.surrounds.count + f.overheads.count;
  if (!speakers) return null;
  const subCount = f.subs.count;
  const subText = subCount ? ` and ${countWord(subCount)} ${subCount === 1 ? 'subwoofer' : 'subwoofers'}` : '';
  const first = `${capitalCountWord(speakers)} discrete loudspeakers${subText} are specified for this layout${level.fail ? ', which is below Level 1 for the speaker configuration' : `, assessed at ${levelText(level)} for the speaker configuration`}.`;
  return sentences([first]);
}

function p8(f, level) {
  if (!f.overheads.count) return null;
  const first = `The overhead layer uses ${joinList(f.overheads.items.map((item) => `${item.name} \u00d7 ${item.count}`))}${level.fail ? ', which is below Level 1 under the elevation-speaker rule' : `, assessed at ${levelText(level)} under the elevation-speaker rule`}.`;
  return sentences([first]);
}

const BUILDERS = Object.freeze({
  2: { build: p2, layers: ['lcr', 'surrounds', 'overheads', 'subs'] },
  4: { build: p4, layers: ['lcr'] },
  5: { build: p5, layers: ['surrounds'] },
  6: { build: p6, layers: ['surrounds'] },
  8: { build: p8, layers: ['overheads'] },
  9: { build: p9, layers: ['overheads'] },
  10: { build: p10, layers: ['overheads'] },
  12: { build: p12, layers: ['lcr'] },
  13: { build: p13, layers: ['surrounds', 'overheads'] },
  14: { build: p14, layers: ['subs'] },
  16: { build: p16, layers: ['lcr'] },
  17: { build: p17, layers: ['surrounds', 'overheads'] },
  18: { build: p18, layers: ['subs'] },
  19: { build: p19, layers: ['subs'] },
  20: { build: p20, layers: ['subs'] },
});

/** The parameters that carry a product justification. */
export const PRODUCT_JUSTIFIED_PARAMETERS = Object.freeze(Object.keys(BUILDERS).map(Number));

/**
 * The justification for one parameter, or null when the parameter has none or
 * its result is not a stated, scored result in the published snapshot.
 *
 * @returns {null | { productsLine: string|null, full: string, compact: string, brief: string }}
 */
export function buildParameterProductNarrative({ paramId, facts, systemSummary, engineeringSummary }) {
  const entry = BUILDERS[Number(paramId)];
  if (!entry || !facts || !engineeringSummary) return null;
  const level = publishedLevel(engineeringSummary, Number(paramId));
  if (!level) return null;
  const list = entry.build(facts, level, engineeringSummary);
  if (!list || !list.length) return null;
  const productsLine = entry.layers.length ? productsLineFor(systemSummary, entry.layers) : '';
  return {
    productsLine: productsLine || null,
    full: list.join(' '),
    compact: list[0],
    brief: briefStatement(Number(paramId), level),
  };
}