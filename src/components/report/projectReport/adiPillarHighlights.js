/**
 * adiPillarHighlights.js
 * -----------------------
 * THE authority for the Project Report's redesigned ADI Design Highlights page.
 *
 * The page now consolidates performance into the THREE RP22 pillars — Spatial
 * Resolution (P1–P11), Dynamic Range (P12–P16) and Timbre Matching (P17–P21) —
 * the same three pillars the Technical Report, the sidebar RP22 Performance
 * Overview and the Live RP22 Performance Summary all read from.
 *
 * ADAPTIVE HIGHLIGHT SELECTION
 *   Within each pillar, ADI selects the strongest, most client-relevant results
 *   from this design's own frozen engineering evidence, ranked by the SAME
 *   canonical ASDR parameter weights the Artcoustic System Design Rating uses
 *   (PARAM_WEIGHTS, read through adiHighlightImportance). Higher-weight
 *   parameters lead; within the same weight, the higher level leads. L3 and L4
 *   results are preferred; L2 is raised only when a pillar does not already carry
 *   three L3-or-better results, so a weaker design still tells a real story and a
 *   strong one is never padded. L1 and FAIL are never positive highlights.
 *
 * SEAT-SPECIFIC PARAMETERS DISPLAY ALL RESULTS
 *   A seat-scoped parameter (P1, P4, P5, P6, P9, P10, P16, P17, P20) is shown
 *   with EVERY assessed seat's own published level — primary and secondary,
 *   better-performing and limiting alike — grouped by seating row. A room-scoped
 *   parameter shows its single published result; an RSP-scoped parameter (P19)
 *   shows its reference-seat result.
 *
 * RP22 PERFORMANCE OVERVIEW TABLE
 *   The page carries a compact three-pillar / two-seating-group overview table at
 *   its foot, reusing the SAME limiting-performance authority the restored RP22
 *   Performance Overview in the System Designer uses (buildPillarOverview). The
 *   engineering summary is adapted into the shape that authority reads, so no
 *   RP22 calculation, threshold or grading is duplicated.
 *
 * WHAT MAY BE STATED
 *   Only terminal, authoritative, non-assumed and non-provisional evidence
 *   (collectEligibleEvidence). Assumed parameters (P8, P15, P21) are excluded.
 *   No weight, score, tier or ASDR language reaches the client-facing copy.
 *
 * Pure: no React, no DOM, no side effects. Read-only throughout.
 */

import {
  collectEligibleEvidence,
  levelRank,
  levelLabel,
} from './adiHighlightImportance';
import {
  PARAM_CATEGORIES,
  PARAM_CATEGORY_COLOURS,
  getHumanTitleForParam,
} from '@/components/report/technical/technicalParameterMeta';
import {
  buildPillarOverview,
  PILLAR_ORDER,
} from '@/components/rp22/performanceOverviewPillarLimits';
import { RP22_PRESENTATION_PARAMETERS } from '@/components/utils/rp22ParameterPresentation';
import { statedSummaryValue } from './projectReportPublishedValues';

/** The three pillars, in reading order, with their stable ids and colours. */
export const ADI_PILLARS = Object.freeze([
  { id: 'spatial-resolution', title: 'Spatial Resolution', colour: PARAM_CATEGORY_COLOURS['Spatial Resolution'] },
  { id: 'dynamic-range', title: 'Dynamic Range', colour: PARAM_CATEGORY_COLOURS['Dynamic Range'] },
  { id: 'timbre-matching', title: 'Timbre Matching', colour: PARAM_CATEGORY_COLOURS['Timbre Matching'] },
]);

/** The weakest level that may still be raised as a positive highlight (L2). */
const MIN_POSITIVE_LEVEL_RANK = 2;

/** The most parameters a pillar section states, so the page always fits A4. */
const MAX_PARAMS_PER_PILLAR = 4;

/** A pillar leads with its L3-or-better results; L2 fills only below this count. */
const MIN_STRONG_PER_PILLAR = 3;

/**
 * The presentation scope of one parameter: Seat, Room or RSP, read from the
 * same RP22 presentation catalog the sidebar overview and the seat-scope
 * authority read from.
 */
function presentationScope(id) {
  const entry = RP22_PRESENTATION_PARAMETERS.find((p) => p.id === id);
  return entry?.scope || 'Room';
}

/** A parameter's assessed seat rows, grouped by physical row, worst-first. */
function seatRowsFor(summary, id) {
  const rows = summary?.project?.reportCounts?.seatResultsByParameter?.[`p${id}`] || [];
  const assessed = rows.filter((row) => levelLabel(row?.level) != null);
  if (assessed.length === 0) return [];
  // Group by the row the publication itself states; seats with no row fall back
  // to a single "Seats" group so no result is ever lost.
  const byRow = new Map();
  for (const seat of assessed) {
    const rowKey = Number.isFinite(Number(seat.row)) ? Number(seat.row) : null;
    const label = rowKey != null ? `Row ${rowKey}` : 'Seats';
    if (!byRow.has(label)) byRow.set(label, []);
    byRow.get(label).push(seat);
  }
  // Seats read in the publication's own PHYSICAL order — left to right across the
  // row, exactly as the client would sit in them. A seat's result never moves it:
  // the limiting result is stated separately (the row's floor and the parameter's
  // own level), so a row can never be re-ordered by performance.
  const physicalColumn = (seat) => {
    const column = Number(seat?.column);
    if (Number.isFinite(column)) return column;
    const fromId = String(seat?.seatId ?? '').match(/-c(\d+)/i);
    return fromId ? Number(fromId[1]) : Number.POSITIVE_INFINITY;
  };

  return [...byRow.entries()]
    .sort(([a], [b]) => {
      const rowA = Number(String(a).replace(/\D/g, ''));
      const rowB = Number(String(b).replace(/\D/g, ''));
      return (Number.isFinite(rowA) ? rowA : 0) - (Number.isFinite(rowB) ? rowB : 0);
    })
    .map(([label, seats]) => {
      const ordered = seats
        .map((seat, index) => ({ seat, index }))
        .sort((a, b) => {
          const byColumn = physicalColumn(a.seat) - physicalColumn(b.seat);
          // Ties keep the publication's own order — never a performance order.
          return byColumn !== 0 && Number.isFinite(byColumn) ? byColumn : a.index - b.index;
        })
        .map((entry) => entry.seat);
      return {
        label,
        seats: ordered.map((seat) => ({
          seatId: seat.seatId,
          isPrimary: seat.isPrimary === true,
          level: levelLabel(seat.level),
          value: seat.valueFormatted || null,
        })),
        // The row's own floor: the weakest seat in it, stated as its own result.
        floor: ordered.reduce(
          (weakest, seat) => (levelRank(seat.level) < levelRank(weakest) ? seat.level : weakest),
          ordered[0].level,
        ),
      };
    });
}

/** A room or RSP result, stated only when its own row is authoritative. */
function roomResultFor(summary, id) {
  const row = summary?.roomResultsByParameter?.[id]
    ?? summary?.roomResultsByParameter?.[String(id)]
    ?? null;
  if (!row) return null;
  const level = levelLabel(row.level);
  if (level == null) return null;
  return { level, value: statedSummaryValue(summary, id) };
}

/**
 * The parameters ADI selects for one pillar: the strongest, highest-weight
 * results this design's own evidence carries. L3 and L4 lead; L2 fills only when
 * the pillar does not already carry three L3-or-better results. L1 and FAIL are
 * never selected.
 */
function selectPillarParameters(eligible, pillarTitle) {
  const inPillar = eligible.filter((entry) => PARAM_CATEGORIES[entry.id] === pillarTitle);
  if (inPillar.length === 0) return [];

  const ranked = [...inPillar].sort((a, b) => {
    const byWeight = (Number(b.weight) || 0) - (Number(a.weight) || 0);
    if (byWeight !== 0) return byWeight;
    return levelRank(b.level) - levelRank(a.level);
  });

  const strong = ranked.filter((entry) => levelRank(entry.level) >= 3);
  const positive = ranked.filter((entry) => levelRank(entry.level) >= MIN_POSITIVE_LEVEL_RANK);

  const selected = strong.length >= MIN_STRONG_PER_PILLAR
    ? strong.slice(0, MAX_PARAMS_PER_PILLAR)
    : positive.slice(0, MAX_PARAMS_PER_PILLAR);

  return selected;
}

/** One selected parameter's full display record, with its scope-correct results. */
function buildParameterRecord(entry, summary) {
  const id = entry.id;
  const scope = presentationScope(id);
  const title = getHumanTitleForParam(id);
  const record = {
    id,
    key: entry.key,
    label: `P${id}`,
    title,
    scope,
    weight: entry.weight,
    level: entry.level,
    value: entry.value || null,
    seats: null,
    room: null,
  };
  if (scope === 'Seat') {
    record.seats = seatRowsFor(summary, id);
    // The parameter's own floor across every assessed seat, for the commentary.
    const allSeats = (record.seats || []).flatMap((row) => row.seats);
    record.level = allSeats.length > 0
      ? allSeats.reduce(
          (weakest, seat) => (levelRank(seat.level) < levelRank(weakest) ? seat.level : weakest),
          allSeats[0].level,
        )
      : entry.level;
  } else {
    const room = roomResultFor(summary, id);
    record.room = room;
    record.level = room?.level ?? entry.level;
    record.value = room?.value ?? entry.value ?? null;
  }
  return record;
}

/**
 * WHAT EACH SELECTED RESULT GIVES THE CLIENT, in its own pillar's terms.
 *
 * REPORT-07D.2: the commentary is a commercial explanation of the selected
 * strengths, not a report of them. Each clause is a complete statement about this
 * design, and it never names a parameter code or a level: the level is already
 * printed beside it as its own canonical pill, and the numbers belong to the
 * technical pages.
 */
const SPATIAL_CLAUSES = Object.freeze({
  1: 'the seating sits clear of the room boundaries',
  2: 'the number of discrete channels keeps effects in distinct places',
  3: 'the screen speakers sit inside their intended zones',
  4: 'the screen speakers are matched in level',
  5: 'the surround speakers are spaced evenly',
  6: 'the surround positions are matched in level',
  7: 'dedicated wide speakers carry the soundtrack out from the screen',
  8: 'the overhead speakers fill the height of the room',
  9: 'the overhead speakers are spaced evenly',
  10: 'the overhead positions are matched in level',
  11: 'the surround speakers sit inside their intended zones',
});

const DYNAMIC_CLAUSES = Object.freeze({
  12: 'the screen stage carries dialogue, music and effects at the front',
  13: 'the surround and overhead channels carry the action as it moves away from the screen',
  14: 'the subwoofers give the low end its own weight',
  16: 'the screen speakers hold a consistent tone',
});

const TIMBRE_CLAUSES = Object.freeze({
  17: 'tonal consistency holds around and above the seating',
  18: 'the bass system extends low in this room',
  19: 'the bass response is tightly controlled at the reference seat',
  20: 'bass consistency holds across the seats',
});

/**
 * THE THREE PILLARS HAVE THREE DIFFERENT JOBS (REPORT-07D.2). Spatial Resolution
 * explains the precision and movement of sound; Dynamic Range explains the scale
 * and contrast of a soundtrack rather than comparing the maximum output of two
 * speaker groups; Timbre Matching explains how natural and consistent the sound
 * stays. The lead and the closing clause are chosen by whether the design holds a
 * genuine strength in that pillar, so a competent result is described by what it
 * contributes and never by what it lacks.
 */
const PILLAR_COMMENTARY = Object.freeze({
  'spatial-resolution': {
    clauses: SPATIAL_CLAUSES,
    lead: {
      strong: 'Sound is placed with real precision in this cinema.',
      sound: 'The layout gives effects clear positions in this room.',
    },
    tail: {
      strong: 'so a soundtrack can use the width and height of the room',
      sound: 'so the sound follows the picture rather than sitting at the front of the room',
    },
    empty: 'The detail behind Spatial Resolution is set out in the technical assessment that follows.',
  },
  'dynamic-range': {
    clauses: DYNAMIC_CLAUSES,
    lead: {
      strong: 'This system has the scale a film soundtrack asks for.',
      sound: 'This system covers the range a film soundtrack asks for.',
    },
    tail: {
      strong: 'so quiet scenes and the biggest moments arrive from the same system',
      sound: 'so dialogue and demanding passages arrive from the same system',
    },
    empty: 'The detail behind Dynamic Range is set out in the technical assessment that follows.',
  },
  'timbre-matching': {
    clauses: TIMBRE_CLAUSES,
    lead: {
      strong: 'The sound stays natural as it moves around this cinema.',
      sound: 'The sound keeps its character as it moves around this cinema.',
    },
    tail: {
      strong: 'so nothing pulls attention away from the film',
      sound: 'so the loudspeakers stay out of the way of the film',
    },
    empty: 'The detail behind Timbre Matching is set out in the technical assessment that follows.',
  },
});

const capitalise = (text) => (text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : text);

/**
 * One pillar's short, honest, commercial commentary: what its selected strengths
 * mean for this room, stated without weights, scores, ASDR language, parameter
 * codes or levels. Only results that are genuinely strengths are named, so the
 * commentary never carries a routine weakest-result sentence.
 */
function buildPillarCommentary(pillarTitle, parameters) {
  const pillar = PILLAR_COMMENTARY[String(pillarTitle || '').toLowerCase().replace(/\s+/g, '-')];
  const selected = Array.isArray(parameters) ? parameters.filter(Boolean) : [];
  if (!pillar) return '';
  if (selected.length === 0) return pillar.empty;

  const strongest = selected.reduce(
    (best, entry) => Math.max(best, levelRank(entry.level)),
    0,
  );
  const register = strongest >= 3 ? 'strong' : 'sound';
  const named = selected
    .filter((entry) => levelRank(entry.level) >= (strongest >= 3 ? 3 : strongest))
    .slice(0, 2)
    .map((entry) => pillar.clauses[entry.id])
    .filter(Boolean);

  const lead = pillar.lead[register];
  if (named.length === 0) return lead;
  const body = named.length === 1 ? named[0] : `${named[0]} and ${named[1]}`;
  return `${lead} ${capitalise(body)}, ${pillar.tail[register]}.`;
}

/**
 * Adapt the published engineering summary into the shape the shared
 * limiting-performance authority (buildPillarOverview) reads, so the overview
 * table reuses the SAME scope and worst-level logic as the System Designer's
 * RP22 Performance Overview without duplicating any calculation.
 */
function engineeringSummaryToOverviewInput(summary) {
  if (!summary) return null;
  const seatResults = summary?.project?.reportCounts?.seatResultsByParameter || {};
  const roomResults = summary?.roomResultsByParameter || null;
  if (!roomResults && Object.keys(seatResults).length === 0) return null;
  return {
    reportCounts: { seatResultsByParameter: seatResults },
    roomResultsByParameter: roomResults || {},
  };
}

/**
 * The redesigned ADI Design Highlights page's content: the three RP22 pillars,
 * each with its adaptively-selected parameters and their full per-seat results,
 * plus the compact RP22 Performance Overview table.
 *
 * @param {Object} sources — engineeringSummary, productsSelected, dolbyConfig
 * @returns {{ pillars: Array, overview: Object|null }}
 */
export function buildAdiPillarHighlights(sources = {}) {
  const { engineeringSummary } = sources;
  const evidence = collectEligibleEvidence(engineeringSummary);
  const eligible = evidence.eligible || [];

  const pillars = ADI_PILLARS.map((pillar) => {
    const selected = selectPillarParameters(eligible, pillar.title);
    const parameters = selected
      .map((entry) => buildParameterRecord(entry, engineeringSummary))
      .filter((p) => p != null);
    return {
      id: pillar.id,
      title: pillar.title,
      colour: pillar.colour,
      parameters,
      commentary: buildPillarCommentary(pillar.title, parameters),
      hasEvidence: parameters.length > 0,
    };
  });

  const overviewInput = engineeringSummaryToOverviewInput(engineeringSummary);
  const overview = overviewInput ? buildPillarOverview(overviewInput) : null;

  return { pillars, overview };
}

export default buildAdiPillarHighlights;