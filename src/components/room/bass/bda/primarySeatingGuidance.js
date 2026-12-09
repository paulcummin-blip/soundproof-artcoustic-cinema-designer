// primarySeatingGuidance.js
// ---------------------------------------------------------------------------
// ADI seating-priority guidance (presentation only).
//
// Recognises one situation from evidence the Stage 1 assessment already holds:
// more than two seats are Primary AND no assessed arrangement meets the Primary
// seating consistency criterion. It then explains which seats / rows limit the
// result, using the retained per-seat responses of each assessed arrangement
// and the existing official P20 seat-to-RSP assessment.
//
// It never changes a seat's priority, a criterion, a threshold, a ranking, an
// RP22 grade or any calculation. Every seat, Secondary included, stays in every
// assessment. Any improvement from re-prioritising is only ever established by
// the normal calculation and optimisation after the designer chooses.
// ---------------------------------------------------------------------------

import { resolveSeatPriority, PRIMARY } from "@/components/utils/seatPriorityAuthority";
import { computeOfficialP20Assessment } from "@/components/utils/bassAuthoritativeAssessment";
import { formatSeatLabel } from "@/components/utils/seatLabel";

const finite = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const words = (n) => NUMBER_WORDS[n] ?? String(n);
const plural = (n, one, many) => (n === 1 ? one : many);

const seatsWithPosition = (seatingPositions) =>
  (Array.isArray(seatingPositions) ? seatingPositions : []).filter((s) => s && finite(s.x) && finite(s.y));

export function primarySeatsOf(seatingPositions) {
  return seatsWithPosition(seatingPositions).filter((s) => resolveSeatPriority(s) === PRIMARY);
}

/**
 * True only when real evidence shows no assessed arrangement meets the Primary
 * criterion: every assessed arrangement carries valid evidence and a Primary
 * seating failure.
 */
export function noArrangementMeetsPrimary(options) {
  const assessed = (options || []).filter(Boolean);
  if (!assessed.length) return false;
  return assessed.every((o) => {
    const rec = o.recommendation;
    if (!o.ready || !rec || rec.status === "unable" || !rec.evidence) return false;
    const p20 = rec.evidence.p20?.primary;
    if (!p20 || !finite(p20.worstDb)) return false;
    return (rec.evidence.failures || []).some((f) => f.parameter === "P20" && f.group === "primary");
  });
}

// Per-seat predicted deviation from the RSP for one arrangement, through the
// existing official P20 assessment over its retained 20-120 Hz responses.
function perSeatDeviations(option) {
  const curves = option?.qualificationCurves;
  if (!curves?.frequencies?.length || !Array.isArray(curves.seats)) return null;
  const toCurve = (spl) => curves.frequencies.map((frequency, i) => ({ frequency, spl: spl[i] }));
  const band = option.recommendation?.band;
  const start = finite(band?.startHz) ? Number(band.startHz) : curves.frequencies[0];
  const end = finite(band?.endHz) ? Number(band.endHz) : curves.frequencies[curves.frequencies.length - 1];
  try {
    const result = computeOfficialP20Assessment({
      rspPostEqCurve: toCurve(curves.rsp),
      perSeatPostEqCurves: curves.seats.map((s) => ({ seatId: s.seatId, responseData: toCurve(s.spl) })),
      assessmentStartHz: start,
      assessmentEndHz: end,
    });
    if (!result?.available) return null;
    return new Map(result.perSeatResults.map((r) => [String(r.seatId), Number(r.variationDbRaw)]));
  } catch {
    return null;
  }
}

function labelList(seats) {
  const labels = seats.map((s) => formatSeatLabel(s.id));
  if (labels.length <= 1) return labels[0] || "";
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

const capitalise = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// "Row 1, seats 2 and 3" (rows joined with "; "). Null when a seat id is not row/seat addressable.
function describeSeats(seats) {
  const byRow = new Map();
  for (const s of seats) {
    const m = String(s.id).match(/^seat-r(\d+)-c(\d+)$/);
    if (!m) return null;
    const row = Number(m[1]);
    byRow.set(row, [...(byRow.get(row) || []), Number(m[2])]);
  }
  return [...byRow.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([row, nums]) => {
      const sorted = nums.sort((a, b) => a - b).map(String);
      const list = sorted.length === 1
        ? sorted[0]
        : `${sorted.slice(0, -1).join(", ")} and ${sorted[sorted.length - 1]}`;
      return `Row ${row}, ${plural(sorted.length, "seat", "seats")} ${list}`;
    })
    .join("; ");
}

function rowsOf(seats) {
  return [...new Set(seats.map((s) => Number(s.rowNumber) || 1))].sort((a, b) => a - b);
}

/**
 * Which Primary seats limit the result, from the retained per-seat evidence.
 * A seat is limiting when it exceeds the limit in at least half of the assessed
 * arrangements. Returns null when per-seat evidence is not available.
 */
function analyseLimitingSeats(options, primary) {
  const assessed = (options || []).filter(Boolean);
  const perOption = assessed.map(perSeatDeviations);
  if (!perOption.length || perOption.some((m) => !m)) return null;
  const limit = Number(assessed[0].recommendation.evidence.limit);
  if (!finite(limit)) return null;
  const rows = primary.map((seat) => {
    const values = perOption.map((m) => m.get(String(seat.id))).filter(finite);
    if (values.length !== perOption.length) return null;
    return {
      seat,
      meanDb: values.reduce((a, b) => a + b, 0) / values.length,
      exceeding: values.filter((v) => v > limit).length,
    };
  });
  if (rows.some((r) => r === null)) return null;
  const needed = Math.ceil(perOption.length / 2);
  const limiting = rows.filter((r) => r.exceeding >= needed).sort((a, b) => b.meanDb - a.meanDb);
  return { rows, limiting, limit };
}

/**
 * @param {object[]} options          ordered Stage 1 options
 * @param {object[]} seatingPositions the design's seats (carry priority)
 * @returns {object|null} guidance, or null when it should not be offered
 */
export function buildPrimarySeatingGuidance(options, seatingPositions) {
  const primary = primarySeatsOf(seatingPositions);
  if (primary.length <= 2) return null;
  if (!noArrangementMeetsPrimary(options)) return null;

  const primaryRows = rowsOf(primary);
  const summary = `You currently have ${words(primary.length)} Primary listening ${plural(primary.length, "position", "positions")} across ${words(primaryRows.length)} seating ${plural(primaryRows.length, "row", "rows")}.`;

  const analysis = analyseLimitingSeats(options, primary);
  const advice = [];
  if (analysis && analysis.limiting.length) {
    const limiting = analysis.limiting.map((r) => r.seat);
    const limitingRows = rowsOf(limiting);
    const keep = primary.filter((s) => !limiting.includes(s));
    const where = limitingRows.length === 1 && primaryRows.length > 1
      ? ` in Row ${limitingRows[0]}`
      : "";
    advice.push(`The predicted response differs most from the RSP at ${labelList(limiting)}${where}, beyond the ±${analysis.limit} dB provisional limit in most arrangements assessed.`);
    const focus = keep.length
      ? keep
      : analysis.rows.slice().sort((a, b) => a.meanDb - b.meanDb).slice(0, 2).map((r) => r.seat);
    advice.push(`A more focused Primary listening area of ${labelList(focus)} may be easier to optimise. ${labelList(primary.filter((s) => !focus.includes(s)))} would be classified as Secondary and would continue to be fully assessed.`);
  }

  // Compact inline wording. Seats are only suggested where the per-seat evidence
  // supports it (advice is only built from that evidence).
  const allSeats = seatsWithPosition(seatingPositions);
  const allPrimary = allSeats.length === primary.length;
  const inlineSummary = `${allPrimary ? `All ${words(primary.length)} seats are` : `${capitalise(words(primary.length))} of ${words(allSeats.length)} seats are`} currently Primary. Prioritising fewer seats may allow ADI to achieve better performance where it matters most.`;
  let suggestedSeats = null;
  if (analysis && analysis.limiting.length) {
    const limiting = analysis.limiting.map((r) => r.seat);
    const keep = primary.filter((s) => !limiting.includes(s));
    const focus = keep.length
      ? keep
      : analysis.rows.slice().sort((a, b) => a.meanDb - b.meanDb).slice(0, 2).map((r) => r.seat);
    suggestedSeats = describeSeats(focus);
  }

  return {
    inlineSummary,
    suggestedSeats,
    primaryCount: primary.length,
    primaryCountWord: words(primary.length),
    rowCount: primaryRows.length,
    summary,
    advice,
    signature: guidanceSignature(options, seatingPositions),
  };
}

// Identity of the engineering inputs this guidance was raised for: the seats
// (position and priority) and the evidence key of each assessed arrangement.
export function guidanceSignature(options, seatingPositions) {
  const seats = seatsWithPosition(seatingPositions)
    .map((s) => `${s.id}:${resolveSeatPriority(s)}:${Math.round(s.x * 1000)}:${Math.round(s.y * 1000)}`)
    .sort()
    .join("|");
  const evidence = (options || []).filter(Boolean).map((o) => o.evidenceKey).sort().join("|");
  return `${seats}#${evidence}`;
}

// ── Remembered decision, per project (no project data is written) ───────────
const storageKey = (projectId) => `soundproof.primarySeatingGuidance.v1.${projectId || "none"}`;

export function hasGuidanceBeenShown(projectId, signature) {
  try { return window.localStorage.getItem(storageKey(projectId)) === signature; } catch { return false; }
}

export function rememberGuidanceShown(projectId, signature) {
  try { window.localStorage.setItem(storageKey(projectId), signature); } catch { /* storage unavailable */ }
}

// Navigation to the existing seating-priority controls (handled by the controls panel).
export const REVIEW_PRIMARY_SEATING_EVENT = "soundproof:review-primary-seating";
export function requestReviewPrimarySeating() {
  window.dispatchEvent(new CustomEvent(REVIEW_PRIMARY_SEATING_EVENT));
}