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
  const headroom = Number(row.headroomOrShortfallDb);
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
    second = row.pass === false
      ? `This falls short of ${target}.`
      : `The design is assessed against ${target}${Number.isFinite(headroom) && headroom > 0
        ? `, with approximately ${roundWhole(headroom)} dB of predicted headroom`
        : ''}.`;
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

function p20(f, level) {
  const subs = subwooferPhrase(f.subs);
  if (!subs) return null;
  const first = `The lowest-scoring seat ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} for bass consistency between seats.`;
  const second = `With ${subs.replace(/^The /, 'the ')}, it follows their quantity, placement and optimisation across the seating area.`;
  return sentences([first, second]);
}

function p4(f, level) {
  if (!f.lcr.count) return null;
  const names = joinList(f.lcr.names);
  const first = `The lowest-scoring seat ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} for level matching between the screen channels.`;
  const second = f.lcr.identical && f.lcr.count > 1
    ? `Identical ${names} loudspeakers produce matching output from each position; remaining differences come from their distances to each seat.`
    : 'The screen channels are not a single model, so output also differs by model.';
  return sentences([first, second]);
}

function p6(f, level) {
  if (!f.surrounds.count) return null;
  const names = joinList(f.surrounds.names);
  const first = `The lowest-scoring seat ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} for level matching between the surround loudspeakers.`;
  const second = f.surrounds.identical && f.surrounds.count > 1
    ? `Identical ${names} loudspeakers produce matching output; remaining differences come from their distances to each seat.`
    : 'The surrounds are not a single model, so output also differs by model.';
  return sentences([first, second]);
}

function p10(f, level) {
  if (!f.overheads.count) return null;
  const names = joinList(f.overheads.names);
  const first = `The lowest-scoring seat ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} for level matching between the overhead loudspeakers.`;
  const second = f.overheads.identical && f.overheads.count > 1
    ? `Identical ${names} loudspeakers produce matching output; remaining differences come from their distances to each seat.`
    : 'The overheads are not a single model, so output also differs by model.';
  return sentences([first, second]);
}

function p5(f, level) {
  if (!f.surrounds.count) return null;
  const first = `The lowest-scoring seat ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} for the angle between adjacent surround loudspeakers.`;
  const second = `With ${countWord(f.surrounds.count)} surround loudspeakers, the result is set by their number and positions, not by the model.`;
  return sentences([first, second]);
}

function p9(f, level) {
  if (!f.overheads.count) return null;
  const first = `The lowest-scoring seat ${level.fail ? 'is short of Level 1' : `reaches ${levelText(level)}`} for the vertical angle between adjacent overhead loudspeakers.`;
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