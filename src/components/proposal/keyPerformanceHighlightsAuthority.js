/**
 * keyPerformanceHighlightsAuthority.js
 * ------------------------------------
 * The presentation authority for the Key Performance Highlights table.
 *
 * The Result values are never calculated here: they are read from the
 * calculated rows stored on the section (selectHighlightRows in
 * base44/shared/engineeringSnapshotEvidence.js). This module does three things,
 * all presentation:
 *
 *   1. names each row's Performance area and its source Parameter, so every row
 *      says which RP22 / RP23 parameter the result came from;
 *   2. rounds the calculated value to the Sound Proof display policy (whole
 *      degrees, whole dB, whole Hz);
 *   3. guarantees the "What the room gains" cell is populated, using the
 *      generated sentence when it is a usable one and the approved line for that
 *      parameter when it is not.
 *
 * The Design Index is never a row here (see designIndexRowAuthority).
 *
 * Pure: no React, no fetching, no side effects.
 */

import { DISPLAY_UNIT, formatResultText } from './displayValueFormat';
import { excludeClientFacingRows } from './designIndexRowAuthority';
// The canonical P19/P20 deviation display value: the one authority that floors
// a lower-is-better bass deviation for user-facing copy.
import { formatP19P20DeviationText, formatP19Display } from '@/components/utils/rp22/resolveRp22DesignValue';
// The bass-extension register is the writing authority's own (see the mirror's
// header): the depth a result reached is told in the approved words for its level.
import { bassExtensionSentence } from '@/shared/bassExtensionLanguage';
import { systemFormat } from '@/shared/systemFormat';

/** The performance areas a client-facing row may belong to, in table order. */
export const HIGHLIGHT_AREA = Object.freeze({
  VIEWING: 'Viewing Geometry',
  SPATIAL: 'Spatial Resolution',
  DYNAMIC: 'Dynamic Range',
  TIMBRE: 'Timbre Matching',
  BASS: 'Bass Performance',
});

/** Where to keep a row that does not map to a known parameter. */
const UNMAPPED_AREA = HIGHLIGHT_AREA.SPATIAL;

/**
 * How each row reads in the table: the performance area it belongs to, the
 * parameter it comes from, the unit its value is stated in, and the approved
 * sentence for what that result gives the room.
 */
const ROW_PRESENTATION = Object.freeze({
  screen_size: {
    area: HIGHLIGHT_AREA.VIEWING,
    parameter: 'Screen size',
    unit: DISPLAY_UNIT.NONE,
    gain: 'Sets the screen scale that the seating layout and viewing distance were designed around.',
  },
  rp23_viewing: {
    area: HIGHLIGHT_AREA.VIEWING,
    parameter: 'RP23 viewing',
    unit: DISPLAY_UNIT.DEGREES,
    // NO ROW COUNT IS EVER CLAIMED HERE. The row's own result states the seats
    // and the angles it was calculated for; a second line asserting how many
    // rows the design has could contradict a one-row room, and did. The line
    // states the relationship between screen scale and seating distance, which
    // is true of any number of rows.
    gain: 'Shows how the screen scale works with the seating distance in this room.',
  },
  system_layout: {
    area: HIGHLIGHT_AREA.SPATIAL,
    parameter: 'Channel layout',
    unit: DISPLAY_UNIT.NONE,
    gain: 'More speaker positions around and above the seats.',
  },
  speakers: {
    area: HIGHLIGHT_AREA.SPATIAL,
    parameter: 'Speaker package',
    unit: DISPLAY_UNIT.NONE,
    gain: 'The speakers specified for each position, which is what the spatial results are delivered with.',
  },
  subwoofers: {
    area: HIGHLIGHT_AREA.BASS,
    parameter: 'Subwoofer package',
    unit: DISPLAY_UNIT.NONE,
    gain: 'The subwoofers specified, which set the low-frequency output the room gets.',
  },
  amplification: {
    area: HIGHLIGHT_AREA.DYNAMIC,
    parameter: 'Amplification',
    unit: DISPLAY_UNIT.NONE,
    gain: 'The power behind the speakers, which is what the dynamic range results are delivered with.',
  },
  seating: {
    area: HIGHLIGHT_AREA.VIEWING,
    parameter: 'Seating',
    unit: DISPLAY_UNIT.NONE,
    gain: 'The seats the design was assessed across.',
  },
  p2: {
    area: HIGHLIGHT_AREA.SPATIAL,
    parameter: 'Discrete channels',
    unit: DISPLAY_UNIT.NONE,
    gain: 'More speaker positions around and above the seats.',
  },
  p3: {
    area: HIGHLIGHT_AREA.SPATIAL,
    parameter: 'Screen speaker placement',
    unit: DISPLAY_UNIT.DEGREES,
    gain: 'Keeps the screen speakers positioned so dialogue stays anchored to the picture.',
  },
  p4: {
    area: HIGHLIGHT_AREA.SPATIAL,
    parameter: 'Screen consistency',
    unit: DISPLAY_UNIT.DB,
    gain: 'Keeps dialogue and screen effects stable across the seating area.',
  },
  p5: {
    area: HIGHLIGHT_AREA.SPATIAL,
    parameter: 'Horizontal spacing',
    unit: DISPLAY_UNIT.DEGREES,
    gain: 'Even spacing between the listener-level speakers gives smoother movement around the room.',
  },
  p6: {
    area: HIGHLIGHT_AREA.SPATIAL,
    parameter: 'Surround level consistency',
    unit: DISPLAY_UNIT.DB,
    gain: 'Keeps the surround speakers level-matched, so effects do not jump in loudness as they move around the room.',
  },
  p7: {
    area: HIGHLIGHT_AREA.SPATIAL,
    parameter: 'Front-wide position',
    unit: DISPLAY_UNIT.DEGREES,
    gain: 'Fills the gap between the screen and the side speakers, so the front stage runs without a break.',
  },
  p9: {
    area: HIGHLIGHT_AREA.SPATIAL,
    parameter: 'Overhead spacing',
    unit: DISPLAY_UNIT.DEGREES,
    gain: 'Even overhead spacing keeps sound above the seats consistent from row to row.',
  },
  p10: {
    area: HIGHLIGHT_AREA.SPATIAL,
    parameter: 'Overhead level consistency',
    unit: DISPLAY_UNIT.DB,
    gain: 'Keeps the overhead channels matched in level, so sound above the room stays even across the seats.',
  },
  p11: {
    area: HIGHLIGHT_AREA.SPATIAL,
    parameter: 'Surround speaker placement',
    unit: DISPLAY_UNIT.DEGREES,
    gain: 'Positions the surround speakers where the seating can hear them evenly, front to back.',
  },
  p12: {
    area: HIGHLIGHT_AREA.DYNAMIC,
    parameter: 'Screen-channel headroom',
    unit: DISPLAY_UNIT.DB,
    gain: 'Strong front-stage headroom for demanding soundtracks.',
  },
  p13: {
    area: HIGHLIGHT_AREA.DYNAMIC,
    parameter: 'Surround and overhead headroom',
    unit: DISPLAY_UNIT.DB,
    gain: 'Headroom across the surround channels, so effects keep their impact without strain.',
  },
  p14: {
    area: HIGHLIGHT_AREA.DYNAMIC,
    parameter: 'Bass headroom',
    unit: DISPLAY_UNIT.DB,
    gain: 'Low-frequency output supports the scale of the room.',
  },
  p16: {
    area: HIGHLIGHT_AREA.TIMBRE,
    parameter: 'Screen-channel tonal consistency',
    unit: DISPLAY_UNIT.DB,
    gain: 'Voices and effects keep a consistent tonal character across the screen channels.',
  },
  p17: {
    area: HIGHLIGHT_AREA.TIMBRE,
    parameter: 'Surround and overhead tonal consistency',
    unit: DISPLAY_UNIT.DB,
    gain: 'Surround and overhead effects keep the same tonal character as they move around and above the room.',
  },
  p18: {
    area: HIGHLIGHT_AREA.BASS,
    parameter: 'Bass extension',
    unit: DISPLAY_UNIT.HZ,
    // NO GAIN LINE OF ITS OWN. Bass extension has ONE wording ladder — the shared
    // performance-language authority's — read at the level the result states. A
    // second ladder here is exactly what let the highlights table and the comparison
    // table state the same achieved result two different ways.
  },
  p19: {
    area: HIGHLIGHT_AREA.BASS,
    parameter: 'Reference-seat bass response',
    unit: DISPLAY_UNIT.DB,
    // P19 is the response AT the reference seating position, so its gain line
    // never claims evenness across the seats: seat-to-seat balance is P20.
    gain: 'Bass balance at the reference seating position, where the response is set against the target.',
  },
  p20: {
    area: HIGHLIGHT_AREA.BASS,
    parameter: 'Seat-to-seat bass variation',
    unit: DISPLAY_UNIT.DB,
    gain: 'Consistent bass from seat to seat, so the low-frequency balance holds more evenly across the listening positions.',
  },
});

/** Used only for a row that carries no recognised parameter source. */
const FALLBACK_GAIN = 'Part of how this system performs as a whole in the room.';

/**
 * The client display value of a lower-is-better bass deviation.
 *
 * P19 and P20 are deviations where lower is better, so their canonical display
 * value is FLOORED to the whole decibel (resolveRp22DesignValue, Group D): a
 * fraction of a decibel never inflates the variation a client reads, and the
 * floor is the value the design is graded on. This formats the client-facing
 * text only — the stored engineering value is untouched, and every other
 * parameter's text is returned exactly as calculated.
 *
 * @param {number|string} parameter - the parameter id, or its key ("P20")
 * @param {string} text - the calculated result text
 * @returns {string}
 */
function clientDeviationText(parameter, text) {
  const match = String(parameter ?? '').match(/(\d+)/);
  const id = match ? Number(match[1]) : null;
  if (id !== 19 && id !== 20) return text;
  // The figure is matched WITH the unit it is written in, and replaced whole.
  // Matching the number alone left the unit the text already carried standing
  // next to the floored figure's own unit, which is what printed "±9 dB dB".
  const deviation = String(text ?? '').match(/±\s*\d+(?:\.\d+)?\s*dB/);
  if (!deviation) return text;
  const floored = (id === 19 ? formatP19Display : formatP19P20DeviationText)(deviation[0].replace(/[^\d.]/g, ''));
  return floored ? String(text).replace(deviation[0], floored) : text;
}

/**
 * The most rows the printed table carries. The System Design Summary table is
 * one indivisible printed block — its heading, its header row and every row sit
 * on a single page — so it carries the eight most useful results and no more.
 * A concise table that holds together reads as designed; a longer one that
 * breaks across two pages reads as an accident.
 */
export const HIGHLIGHT_DISPLAY_LIMIT = 4;

/**
 * The smallest summary the table is ever trimmed to when the complete section
 * has to fit ONE sheet: the viewing geometry, the three design structures and the
 * bass result. A smaller table would stop being a summary of the design, so a
 * section that still does not fit at this size is reported rather than cut.
 */
export const HIGHLIGHT_MIN_PRINTED_ROWS = 4;

/**
 * The order rows are chosen in when a design has more results than the table
 * carries. The eight places go to the results that carry the design: the
 * viewing geometry, then the spatial results, then headroom, bass and tone.
 *
 * The screen size row and the channel layout row are deliberately not exempt:
 * the screen scale is already stated on the at-a-glance page, and P2 already
 * states how many physical speaker positions the room is built with. A row that
 * is not listed is chosen last.
 */
export const HIGHLIGHT_PRINT_PRIORITY = Object.freeze([
  'rp23_viewing',
  'p2',
  'p4',
  'p5',
  'p12',
  'p14',
  'p18',
  'p16',
  'p7',
  'p9',
  'p13',
  'p17',
  'p19',
  'p20',
  'p3',
  'p6',
  'p10',
  'p11',
  'screen_size',
  'system_layout',
]);

/**
 * The rows that are never the ones a trimmed table drops. Only the viewing
 * result qualifies: it is the client's own seat geometry, stated once in the
 * table and nowhere else. Every other row, including the screen size and the
 * channel layout, gives up its place to a more useful result when the eight
 * places are filled.
 */
export const HIGHLIGHT_ROOM_FACT_KEYS = Object.freeze([
  'rp23_viewing',
]);

/** The order the performance areas are read in, top to bottom. */
const AREA_ORDER = Object.freeze([
  HIGHLIGHT_AREA.VIEWING,
  HIGHLIGHT_AREA.SPATIAL,
  HIGHLIGHT_AREA.DYNAMIC,
  HIGHLIGHT_AREA.TIMBRE,
  HIGHLIGHT_AREA.BASS,
]);

/** Where a row sits in the print priority order. */
function printRank(key) {
  const index = HIGHLIGHT_PRINT_PRIORITY.indexOf(String(key || '').trim());
  return index === -1 ? HIGHLIGHT_PRINT_PRIORITY.length : index;
}

/** Where a row's performance area sits in the reading order. */
function areaRank(area) {
  const index = AREA_ORDER.indexOf(area);
  return index === -1 ? AREA_ORDER.length : index;
}

/**
 * The rows the table prints, trimmed to what fits one page.
 *
 * Every performance area the design was assessed in keeps its strongest row, so
 * a trimmed table still covers each area rather than only the first few results;
 * the remaining places go to the highest-priority results. The stored rows are
 * never modified, and a table that already fits is returned unchanged.
 */
export function selectTableRows(rows = [], limit = HIGHLIGHT_DISPLAY_LIMIT) {
  const ranked = rows.slice().sort((a, b) => printRank(a.key) - printRank(b.key));
  if (ranked.length <= limit) return ranked;

  const chosen = [];
  const taken = new Set();
  const take = (row) => {
    if (!row || taken.has(row.key)) return;
    taken.add(row.key);
    chosen.push(row);
  };

  // The room and system facts are carried whatever else is trimmed.
  for (const row of ranked) {
    if (chosen.length >= limit) break;
    if (HIGHLIGHT_ROOM_FACT_KEYS.includes(String(row.key))) take(row);
  }

  // One row per performance area first, so no assessed area disappears.
  const areasTaken = new Set();
  for (const row of ranked) {
    if (chosen.length >= limit) break;
    if (areasTaken.has(row.area)) continue;
    areasTaken.add(row.area);
    take(row);
  }
  for (const row of ranked) {
    if (chosen.length >= limit) break;
    take(row);
  }
  return chosen;
}

/** The shortest generated sentence treated as a real "what the room gains" cell. */
const MIN_GAIN_LENGTH = 20;

/**
 * The most characters a stored "What the room gains" sentence may carry and
 * still print. The column holds two printed lines at the table's size: a longer
 * sentence would wrap to three or four and make the table taller than the page
 * it has to share with its heading, so it is replaced by the approved line for
 * that parameter. The stored sentence is never modified - only what prints.
 */
const MAX_PRINTED_GAIN = 96;

/** A result at RP22 Level 1 or Level 2 is stated plainly, never as a strength. */
const LOW_GRADE = /\bL[12]\b/i;

/**
 * Whether a printed row states a Level 1 or Level 2 result — a real limitation of
 * this design rather than one of its strengths. Read from the row as it prints,
 * so the one-sheet summary keeps a limitation while it still has anything else to
 * withdraw, and never trims the table down to its best grades.
 */
export function statesSignificantLimitation(text) {
  return LOW_GRADE.test(String(text == null ? '' : text));
}

/** Wording that would oversell a Level 1 or Level 2 result. */
const OVERSELL = /\b(excellent|outstanding|exceptional|superb|perfect|flawless|remarkable|impeccable|class[- ]leading|reference[- ]grade|unmatched|ideal)\b/i;

/**
 * The rows whose approved line is a claim about evenness across the seating
 * area. Such a claim is only made when the result itself states a level that
 * supports it: a design whose bass consistency was not assessed at Level 3 or
 * Level 4 is never described as consistent seat to seat.
 */
const CONSISTENCY_ROW_KEYS = Object.freeze(['p4', 'p6', 'p10', 'p19', 'p20']);

/** A result that states a level the evenness claim can stand on. */
const SUPPORTED_GRADE = /\bL[34]\b/i;

/**
 * The honest line for a Level 1 or Level 2 result. A low result is a real part
 * of the design, so it is stated as what it is and what limits it, never as a
 * strength and never as an apology.
 */
const MODEST_GAIN = Object.freeze({
  p2: 'The channel count follows the system format the room is designed to, so movement is built from the positions this room allows.',
  p3: 'The screen speakers sit where the room and the screen allow, so dialogue stays anchored to the picture.',
  p4: 'Screen level consistency is set by the room and the screen wall, so the front stage holds together without being perfectly even seat to seat.',
  p5: 'The spacing between the listener-level speakers is set by the practical speaker positions and the seat geometry rather than by the channel count.',
  p6: 'The surround speakers are matched in level as far as the seating positions and the room allow.',
  p7: 'The front wide positions bridge the screen and the side speakers as far as the room geometry allows.',
  p9: 'Overhead spacing is set by the ceiling height and the seating layout, so sound above the seats is even rather than ideal.',
  p10: 'The overhead channels are kept close in level as the ceiling layout allows, rather than identical at every seat.',
  p11: 'The surround speakers sit where the seating can hear them, within what the room allows.',
  p12: 'Screen-channel headroom covers the playback level this room is designed for, so dialogue and effects stay clean and unforced at the listening level the design assumes.',
  // A modest result is stated as what it gives the room. It is never stated as
  // what the design lacks, and never by measuring it against another layer: a
  // highlight that explains a shortfall is not a highlight.
  p13: 'The surround channels bring the effects around the audience their own working headroom.',
  p14: 'The subwoofer system gives the room its low-frequency output, sized to the soundtrack and to the level this design assumes.',
  p16: 'The screen channels keep a broadly consistent tonal character, with some variation across the screen.',
  p17: 'Surround and overhead tone stays reasonably consistent, with some variation as effects move around the room.',
  // P18 is deliberately absent: bass extension is never stated from a hedge. It is
  // told in the shared register at the level the result states (bassExtensionSentence),
  // so a moderate result is stated as the depth it gives the soundtrack and the copy
  // never tells the client what the system does not reach.
  // P19 is the response AT the reference seating position: its line never
  // claims evenness across the seats, which is P20's result to state.
  p19: 'Bass response is set at the reference seating position, with the variation the response shows there.',
  p20: 'Bass level varies between seats as the room and the subwoofer positions allow.',
});

/**
 * The client meaning of a comparison row — what the area gives the room, in the
 * approved words for that parameter.
 *
 * The comparison table states values only, so this column is what the client
 * reads them by. It follows the same honesty rule as the single-report table: a
 * row either version carries at Level 1 or Level 2 is described by the modest
 * line for that parameter, never by a line that reads as a strength.
 *
 * @param {{ key?: string, values?: string[] }} row
 * @returns {string}
 */
/**
 * What the change column says for one comparison row.
 *
 * An area every version shares is stated plainly as unchanged. A change is
 * stated only where it was derived from two comparable values; otherwise the
 * row points the client at the values rather than inventing a change, and never
 * claims there is none.
 */
export function changeCellText(row, optionCount) {
  if (row?.identical === true) return 'No change';
  if (row?.change) return String(row.change);
  return Number(optionCount) === 2 ? 'Values differ' : 'See values';
}

export function comparisonClientMeaning(row) {
  if (row?.client_meaning) return row.client_meaning;
  const key = String(row?.key || '').trim();
  if (key === 'p17' && row?.identical !== true) return 'A lower achieved level is a real trade-off in surround and overhead tonal consistency, even when output capability is higher.';
  const equipmentMeaning = { lcr: 'The screen-speaker specification sets front-stage capability.', surrounds: 'These speakers carry effects around the listening area.', overheads: 'These speakers carry the height layer.', subwoofers: 'The count and model change the bass system; output is compared in P14.', system_layout: 'The channel format defines the sound positions.' };
  if (equipmentMeaning[key]) return equipmentMeaning[key];
  if (key === 'p20') return 'Measured seat-to-seat variation; lower variation means less difference between seats.';
  if (key === 'p19') return 'Deviation from the bass target at the reference seating position.';
  const approved = ROW_PRESENTATION[key]?.gain || FALLBACK_GAIN;
  const stated = (Array.isArray(row?.values) ? row.values : []).map((value) => String(value)).join(' ');
  // BASS EXTENSION HAS ONE LADDER: the shared performance-language authority's, read at
  // the level the result states. It is resolved before the level rules below, because
  // those rules change how strongly an area is described, never this wording — so a
  // Level 3 or Level 4 result is stated in the authority's own strong sentence and a
  // moderate one in its own approved sentence, whichever path the row takes.
  if (key === 'p18') return bassExtensionSentence(stated);
  const low = LOW_GRADE.test(stated);
  // The same rule as the single-report table: a Level 1 or Level 2 result is
  // never described as a strength, and an evenness claim needs a stated level
  // that supports it.
  const unsupportedClaim = CONSISTENCY_ROW_KEYS.includes(key) && !SUPPORTED_GRADE.test(stated);
  if (!(low || unsupportedClaim)) return approved;
  return MODEST_GAIN[key] || approved;
}

/** The performance area for a row. */
export function highlightAreaFor(key, fallbackArea = null) {
  const presentation = ROW_PRESENTATION[String(key || '').trim()];
  if (presentation) return presentation.area;
  return fallbackArea || UNMAPPED_AREA;
}

/** The parameter source label for a row, e.g. "P5 horizontal spacing". */
export function highlightParameterFor(key, fallbackArea = null) {
  const presentation = ROW_PRESENTATION[String(key || '').trim()];
  if (presentation) return presentation.parameter;
  return fallbackArea || 'Design result';
}

/**
 * Four client-facing headlines from the exact frozen snapshot used by this proposal.
 * No value is calculated or regraded here: related current parameters are grouped
 * so the table tells the design story once instead of becoming a miniature report.
 *
 * Each result states the parameter it came from, beside the result: "P12 L4 ·
 * 110 dBC" says which level and which figure belong to which parameter. This table
 * is the ONLY place a P-code is printed — it is what tells the reader what each
 * result represents — and no P-code ever enters the document's prose.
 */
/**
 * The Spatial Resolution sentence, written ONLY from the saved design: the P2
 * result's own speaker count (an integrated soundbar's three LCR channels count
 * as three discrete channels), falling back to the saved channel layout, and the
 * saved seating row count. Nothing is assumed: an unknown quantity is left out.
 */
export function spatialGainSentence(snapshot, p2Row) {
  const fromP2 = /(\d+)\s*speakers?/i.exec(String(p2Row?.formatted_value ?? p2Row?.value ?? ''));
  const stored = Number(snapshot?.system?.channel_layout?.total_discrete);
  const count = fromP2 ? Number(fromP2[1]) : (Number.isFinite(stored) && stored > 0 ? stored : null);
  const rows = Number(snapshot?.room?.seating?.row_count);
  const hasRows = Number.isFinite(rows) && rows > 0;
  const seating = !hasRows ? 'the seating area' : rows === 1 ? 'the seating row' : rows===2?'both seating rows':`all ${rows} seating rows`;
  const where = proposalLayers(snapshot).overhead ? 'around and above' : 'around';
  if (!count) return `Discrete speaker positions place sound ${where} ${seating}.`;
  return `${count} discrete speaker positions place sound ${where} ${seating}.`;
}

import { PARAM_WEIGHTS, ASSUMED_PARAMETER_KEYS } from '@/shared/canonicalParameterWeights';

const benefits = {
  1: 'Distance from the walls helps keep nearby reflections from colouring dialogue.',
  2: 'Individual effects can be heard in distinct positions, even in a busy scene.',
  3: 'The front loudspeakers help place sound where the action appears on screen.',
  4: 'The balance between the front loudspeakers helps keep dialogue centred.',
  5: 'Sound can move smoothly around you as the action moves off screen.',
  6: 'A nearby surround speaker is less likely to draw attention to itself.',
  7: 'Sounds can move smoothly from the edge of the picture to your side.',
  9: 'You can follow the direction of a sound as it moves overhead.',
  10: 'Overhead effects have a similar presence across the seating.',
  11: 'Speaker placement helps you follow the action as it moves through the room.',
  12: 'The front loudspeakers can reproduce powerful musical passages with clarity and composure.',
  13: 'Effects beyond the screen can carry real impact at the reference seat.',
  14: 'The bass system has the power to deliver low frequencies with considerable impact.',
  16: 'A familiar voice should sound much the same from one seat to the next.',
  17: 'The tone of the surrounding sound changes little as you move between seats.',
  18: 'Bass extends deep enough to give film soundtracks a real physical presence.',
  19: 'At the reference seat, a bass line sounds even as the notes change.',
  20: 'Listeners across the assessed seats hear much the same depth and weight of bass.'
};

import { PILLAR_ORDER as overviewOrder, PILLAR_RANGES as overviewRanges } from '@/components/rp22/performanceOverviewPillarLimits';

// Use only the proposal's frozen system. The middle format digit is bass,
// never height. A missing layout cannot substantiate overhead effects.
function proposalLayers(snapshot) {
  const system = snapshot?.system || {};
  const layout = system.channel_layout || {};
  const format = systemFormat({ layout: system.configuration?.dolby_config });
  const [bed, , upper = '0'] = format ? format.split('.') : [];
  const roles = new Set((Array.isArray(system.product_roles) ? system.product_roles : [])
    .filter(r => r?.enabled !== false && Number(r?.quantity ?? 1) > 0 &&
      !/^(off|none)$/i.test(String(r?.model_key || r?.model_label || '')))
    .map(r => String(r?.role || '').toLowerCase()));
  const count = (value, fallback) => value == null || value === '' ? fallback : Number(value);
  const beds = count(layout.bed_channels, format ? Number(bed) : null);
  const heights = count(layout.overhead_channels, format ? Number(upper) : null);
  const overhead = heights == null ? roles.has('overhead') : heights > 0;
  const surround = beds == null ? roles.has('surround') || roles.has('rear_surround') : beds >= 4;
  const wide = beds == null ? roles.has('front_wide') : beds > 3 && (roles.has('front_wide') || (beds >= 9 && roles.size === 0));
  const groups = [surround && 'surround', wide && 'wide', overhead && 'overhead'].filter(Boolean);
  const label = groups.length > 1 ? groups.slice(0, -1).join(', ') + ' and ' + groups.at(-1) : groups[0];
  return { overhead, surround, wide, label: label && label[0].toUpperCase() + label.slice(1) };
}

export function selectProposalSuccesses(snapshot) {
  const rp = snapshot?.rp22;
  if (!Array.isArray(rp?.parameter_headlines)) return null;
  const grade = value => Number(/^L?([1-4])$/i.exec(String(value ?? '').trim())?.[1] || 0);
  const candidates = new Map();
  const layers = proposalLayers(snapshot);
  const names = {
    1: 'Seating clearance',
    11: layers.label + ' speaker placement',
    12: 'Screen output',
    13: layers.label + ' output',
    14: 'Bass output',
    17: layers.label + ' tonal consistency',
  };
  for (const r of rp.parameter_headlines) {
    const id = Number(r?.parameter_id), key = 'p' + id;
    if ((id === 9 || id === 10) && !layers.overhead) continue;
    if (id === 7 && !layers.wide) continue;
    if ((id === 5 || id === 6) && snapshot.system && !layers.surround) continue;
    if ([11, 13, 17].includes(id) && !layers.label) continue;
    const n = grade(r?.level || r?.achieved_level);
    const target = grade(r?.target_level ?? rp.target_level ?? snapshot.target_level);
    if (!n || n < target || !PARAM_WEIGHTS[key] || ASSUMED_PARAMETER_KEYS.includes(key)
        || r.assumed || r.is_assumed || r.applicable === false || r.meets_target === false
        || /assumed|unavailable|unassessed|not.applicable|pending|failed/i.test(r.state || '')) continue;
    const level = 'L' + n;
    const value = clientDeviationText(id, String(r.formatted_value ?? r.value ?? '').trim());
    const gain = id === 11 && /^0(?:\.0+)?$/.test(value)
      ? 'Each speaker in this group sits within its recommended zone to help place sounds accurately.'
      : benefits[id];
    candidates.set(id, {key,id,level,n,area: names[id] || ROW_PRESENTATION[key]?.parameter || r.title || 'Seating',
      result: value, gain, score: PARAM_WEIGHTS[key] * 10 + n});
  }
  const list = [...candidates.values()];
  // One project-wide eligibility floor. Weight takes precedence over grade inside each pillar.
  const floor = Math.max(1, Math.max(0,...list.map(r=>r.n)) - 2);
  return overviewOrder.flatMap(category => {
      const [first,last] = overviewRanges[category];
      const group = list.filter(r => r.id >= first && r.id <= last);
      return group.filter(r => r.n >= floor)
        .sort((a,b) => b.score - a.score || b.n - a.n || a.id - b.id)
        .slice(0,4)
        // Selection uses achievement and weight. The client reads the selected set in RP22 order.
        .sort((a,b) => a.id - b.id).map(r => ({...r, category}));
    });
}

export function buildClientSummaryRows(snapshot) {
  const headlines = Array.isArray(snapshot?.rp22?.parameter_headlines)
    ? snapshot.rp22.parameter_headlines
    : [];
  const byId = new Map(headlines.map((row) => [Number(row?.parameter_id), row]));
  // The result AS IT PRINTS: the parameter's identity, then the level it reached,
  // then the calculated figure. The identity leads, because the level and the
  // figure are meaningless without knowing which parameter they belong to.
  const stated = (id) => {
    const row = byId.get(id);
    if (!row) return null;
    const level = String(row.level || row.achieved_level || '').trim();
    // A P19/P20 deviation is stated at the canonical floored display value;
    // every other parameter's calculated text is carried exactly as it stands.
    const value = clientDeviationText(id, String(row.formatted_value ?? row.value ?? '').trim());
    return [`P${id}${level ? ` ${level}` : ''}`, value].filter(Boolean).join(' · ');
  };
  const layout = snapshot?.system?.configuration?.dolby_config || null;
  const subwooferCount = snapshot?.system?.channel_layout?.subwoofer_count;
  const format = systemFormat({ layout, subwooferCount });
  const p2 = stated(2);
  const grade = id => String(byId.get(id)?.level || byId.get(id)?.achieved_level || '').trim().toUpperCase();
  const below = id => grade(id)==='FAIL';
  const limits = [[12,'screen channels'],[13,byId.get(13)?.limiting_speaker_group==='OH'?'overhead channels':'surround and overhead group'],[14,'bass system']].filter(([id])=>below(id)).map(([,label])=>label);
  const bassLimits = [below(18)&&'The deepest notes lose weight.', below(19)&&'Some notes stand out at the reference seat.',below(20)&&'Bass varies noticeably between seats.'].filter(Boolean);
  const dynamic = [12, 13, 14].map(stated).filter(Boolean);
  const timbre = [16, 17].map(stated).filter(Boolean);
  const bass = [18, 19, 20].map(stated).filter(Boolean);
  if (!format || !p2 || dynamic.length !== 3 || timbre.length !== 2 || bass.length !== 3) return [];

  return [
    {
      key: 'client_system_spatial',
      area: 'System / Spatial Resolution',
      parameter: 'System format and discrete channels',
      // The system format, then the parameter that states how many discrete
      // positions it is built from. One entry per line, so neither result hides
      // inside the other.
      result: [`${format}`, `${p2}`].join('\n'),
      gain: spatialGainSentence(snapshot, byId.get(2)),
    },
    {
      key: 'client_dynamic',
      area: 'Dynamic Range',
      parameter: 'Screen · surround/overhead · bass',
      // One parameter per line: P12 screen, P13 surround/overhead, P14 bass.
      result: dynamic.join('\n'),
      gain: limits.length ? 'On loud passages, the '+limits.join(' and ')+' fall'+(limits.length===1&&!limits[0].endsWith('channels')?'s':'')+' short of the Level 1 peak output target.' :
        'The figures show how loudly each part of the system can reproduce short peaks at the reference position.',
    },
    {
      key: 'client_timbre',
      area: 'Timbre Matching',
      parameter: 'Screen · surround/overhead',
      result: timbre.join('\n'),
      gain: below(16)||below(17) ? 'The tonal balance can change as sound moves between speakers in the affected group.' :
        'Voices and effects retain a consistent tonal character within each assessed speaker group.',
    },
    {
      key: 'client_bass',
      area: 'Bass Performance',
      parameter: 'Extension · reference-seat response · seat-to-seat variation',
      result: bass.join('\n'),
      gain: bassLimits.length ? bassLimits.join(' ') : 'The first figure shows how low the bass reaches. The next two describe its balance at the reference seat and variation between seats.',
      limitation: true,
    },
  ];
}

/** A generated "What the room gains" cell, or null when it is not usable. */
function usableGain(row) {
  const raw = row?.what_the_room_gains ?? row?.what_you_hear ?? '';
  const text = String(raw).trim();
  if (text.length < MIN_GAIN_LENGTH) return null;
  return text;
}

/**
 * The rows the table renders.
 *
 * @param {Array} rows - calculated highlight rows from the section metadata
 * @param {{ limit?: number, viewingResult?: string|null }} [options]
 *   viewingResult — the compact per-row RP23 line ('Row 1 L4, 63° / Row 2 L3,
 *   45°'), built from the published per-seat angles by the same authority the
 *   reports read. It states in one line the geometry the stored sentence
 *   describes, so the Result column stays narrow. Nothing is derived here: when
 *   no compact line is supplied the stored result prints as it always has.
 * @returns {Array<{ key, area, parameter, result, gain }>} display rows
 */
export function buildHighlightDisplayRows(rows, options = {}) {
  const limit = Number.isFinite(options.limit) ? options.limit : HIGHLIGHT_DISPLAY_LIMIT;
  const compactViewing = String(options.viewingResult || '').trim();
  const display = excludeClientFacingRows(rows)
    .filter((row) => row && (row.area || row.result || row.key))
    .map((row, index) => {
      const key = String(row.key || `row_${index}`);
      const presentation = ROW_PRESENTATION[key] || null;
      // The deviation floor is applied before the unit rounding, so a P19/P20
      // deviation is never pulled back up by the generic whole-dB rule.
      const calculated = formatResultText(clientDeviationText(key, row.result), presentation?.unit ?? DISPLAY_UNIT.NONE);
      const result = key === 'rp23_viewing' && compactViewing ? compactViewing : calculated;
      const generated = usableGain(row);
      const approved = presentation?.gain || FALLBACK_GAIN;
      // A generated sentence prints only when it is short enough to hold the
      // column at one or two lines. A longer one is replaced by the approved
      // line for the parameter, so no single row can stretch the table off the
      // page it shares with its heading. The stored sentence is never changed.
      const short = Boolean(generated) && generated.length <= MAX_PRINTED_GAIN;
      const proposed = short ? generated : approved;
      // A Level 1 or Level 2 result is stated plainly: a sentence that reads as a
      // strength, or one long enough to need trimming, gives way to the honest
      // line for that parameter.
      // A row's grade is read from its structured level when it carries one,
      // and from its stated result otherwise: a result stated as a number is
      // still a Level 1 or Level 2 result when the row's level says so.
      const stated = `${row.level || ''} ${row.result || ''}`;
      const lowGrade = LOW_GRADE.test(stated);
      // A result that does not state a level at all supports no claim about
      // evenness, so none is made: the row is described by the honest line for
      // its parameter until its own report states a level that backs the claim.
      const consistencyClaimUnsupported = CONSISTENCY_ROW_KEYS.includes(key)
        && !SUPPORTED_GRADE.test(stated);
      const oversold = OVERSELL.test(proposed);
      return {
        key,
        area: highlightAreaFor(key, row.area),
        parameter: highlightParameterFor(key, row.area),
        result,
        // The column is never blank: the approved line for the parameter stands
        // in whenever the generated sentence is missing or too thin to use.
        // A bass-extension row is the exception that has no approved line of its own:
        // it is stated in the shared register at the level its own result states, so
        // the table never carries a second wording for the same achieved result.
        gain: key === 'p18'
          ? bassExtensionSentence(stated)
          : (consistencyClaimUnsupported || (lowGrade && (!short || oversold)))
            ? (MODEST_GAIN[key] || proposed)
            : proposed,
      };
    })
    .filter((row) => Boolean(row.area && (row.result || row.parameter)));

  // The table reads by performance area, strongest result first within an area.
  return selectTableRows(display, limit).sort(
    (a, b) => (areaRank(a.area) - areaRank(b.area)) || (printRank(a.key) - printRank(b.key))
  );
}

/**
 * Which row the curated summary withdraws next, when the complete section has to
 * fit one sheet and its padding has already been tightened.
 *
 * The order is the client's own order of interest, and it is never the highest
 * grade that decides:
 *
 *   1. a row that repeats a point the table already makes — a second result in
 *      one performance area — goes before a row that states a new one,
 *      bass capability giving way before the areas the client reads first;
 *   2. then the result that says least about this design: bass capability, then
 *      timbre matching, then dynamic range, then spatial resolution, with the
 *      viewing geometry — the client's own seat geometry — going last;
 *   3. a row that states a real limitation is kept while any other row remains
 *      to withdraw, so the summary is never trimmed down to its best grades.
 *
 * The withdrawn rows are a presentation decision only: the stored rows, the
 * section and the Project Report that carries every result are untouched.
 *
 * @param {Array<{ key?: string, area?: string, limitation?: boolean }>} rows
 *   the rows currently printed
 * @returns {string|null} the key of the row to withdraw, or null when none remains
 */
export function nextHighlightRowToDrop(rows = []) {
  const list = (Array.isArray(rows) ? rows : []).filter((row) => row && (row.key || row.area));
  if (list.length === 0) return null;
  const counts = new Map();
  list.forEach((row) => {
    const area = String(row.area || '');
    counts.set(area, (counts.get(area) || 0) + 1);
  });
  // A row that states a real limitation is part of the design's story, so it is
  // only ever withdrawn when there is nothing else left to withdraw.
  const spare = list.filter((row) => !row.limitation);
  const pool = spare.length > 0 ? spare : list;
  // Within one performance area the least valuable result goes first, and
  // between areas the one the client reads last.
  const leastValuable = (candidates) => candidates
    .slice()
    .sort((a, b) => (areaRank(b.area) - areaRank(a.area)) || (printRank(b.key) - printRank(a.key)))[0] || null;
  const repeated = pool.filter((row) => counts.get(String(row.area || '')) > 1);
  if (repeated.length > 0) return String(leastValuable(repeated).key);
  // Then the area that carries least of this design's story.
  return String(leastValuable(pool).key);
}

export default buildHighlightDisplayRows;