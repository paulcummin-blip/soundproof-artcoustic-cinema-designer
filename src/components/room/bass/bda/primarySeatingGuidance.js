// primarySeatingGuidance.js
// ---------------------------------------------------------------------------
// ADI seating-priority guidance (presentation only).
//
// The designer's Primary seats are intentional design requirements. ADI
// optimises acoustic performance around them; it never redefines them to make
// an assessment easier. Reclassifying a seat changes WHO is assessed, not how
// well the room performs, so it is not an improvement and is never advised.
//
// Dealer-facing guidance is therefore withheld unless an acoustic improvement
// has actually been evaluated. The Stage 1 assessment never evaluates a seating
// change, so buildPrimarySeatingGuidance returns null: nothing is displayed.
//
// The per-seat evidence the earlier advice was built from is kept for
// engineering purposes in primarySeatDiagnostics, which also recognises
// geometrically mirrored seat pairs so equivalent seats are never separated.
//
// Nothing here changes a seat's priority, a criterion, a threshold, a ranking,
// an RP22 grade or any calculation.
// ---------------------------------------------------------------------------

import { resolveSeatPriority, PRIMARY } from "@/components/utils/seatPriorityAuthority";
import { computeOfficialP20Assessment } from "@/components/utils/bassAuthoritativeAssessment";

const finite = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));

/** Positional tolerance (m) for treating two seats as a mirrored pair. */
const MIRROR_TOLERANCE_M = 0.01;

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

/**
 * Geometrically mirrored seat pairs: same row (same longitudinal position) and
 * lateral positions symmetric about the centreline. The centreline is the room
 * centre when the width is known, otherwise the midpoint of the row.
 * @returns {Array<[object, object]>}
 */
export function mirroredSeatPairs(seats, roomWidthM = null) {
  const list = seatsWithPosition(seats);
  const width = Number(roomWidthM);
  const sameRow = (a, b) => Math.abs(Number(a.y) - Number(b.y)) <= MIRROR_TOLERANCE_M;
  const pairs = [];
  const used = new Set();
  list.forEach((a, i) => {
    if (used.has(i)) return;
    const row = list.filter((b) => sameRow(a, b));
    const centre = Number.isFinite(width) && width > 0
      ? width / 2
      : (Math.min(...row.map((b) => Number(b.x))) + Math.max(...row.map((b) => Number(b.x)))) / 2;
    const j = list.findIndex((b, k) => k > i && !used.has(k) && sameRow(a, b)
      && Math.abs(Number(a.x) + Number(b.x) - 2 * centre) <= MIRROR_TOLERANCE_M
      && Math.abs(Number(a.x) - Number(b.x)) > MIRROR_TOLERANCE_M);
    if (j >= 0) { used.add(i); used.add(j); pairs.push([a, list[j]]); }
  });
  return pairs;
}

// Mean deviation and exceedance count of each Primary seat across arrangements.
function analyseSeatDeviations(options, primary) {
  const assessed = (options || []).filter(Boolean);
  const perOption = assessed.map(perSeatDeviations);
  if (!perOption.length || perOption.some((m) => !m)) return null;
  const limit = Number(assessed[0].recommendation?.evidence?.limit);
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
  return { rows, limit };
}

/**
 * Engineering-only evidence: each Primary seat's mean predicted deviation from
 * the RSP across the assessed arrangements, how often it exceeds the
 * provisional limit, and its mirrored partner (if any). It names no seat to
 * remove and implies no benefit from re-prioritising. Null when per-seat
 * evidence is unavailable.
 */
export function primarySeatDiagnostics(options, seatingPositions, roomWidthM = null) {
  const primary = primarySeatsOf(seatingPositions);
  const analysis = primary.length ? analyseSeatDeviations(options, primary) : null;
  if (!analysis) return null;
  const pairs = mirroredSeatPairs(primary, roomWidthM);
  const partnerOf = new Map();
  pairs.forEach(([a, b]) => { partnerOf.set(a.id, b.id); partnerOf.set(b.id, a.id); });
  const byId = new Map(analysis.rows.map((r) => [r.seat.id, r]));
  return {
    limit: analysis.limit,
    seats: analysis.rows.map((r) => ({
      seatId: r.seat.id,
      meanDb: r.meanDb,
      exceeding: r.exceeding,
      mirroredPartnerId: partnerOf.get(r.seat.id) ?? null,
    })),
    mirroredPairs: pairs.map(([a, b]) => ({
      seatIds: [a.id, b.id],
      meanDifferenceDb: Math.abs(byId.get(a.id).meanDb - byId.get(b.id).meanDb),
    })),
  };
}

/**
 * Dealer-facing guidance. Always null: the Stage 1 assessment never evaluates a
 * seating change, so no actionable improvement has been demonstrated, and the
 * designer's Primary seats are never recommended away.
 * @returns {null}
 */
export function buildPrimarySeatingGuidance() {
  return null;
}

// Navigation to the existing seating-priority controls (handled by the controls panel).
export const REVIEW_PRIMARY_SEATING_EVENT = "soundproof:review-primary-seating";
export function requestReviewPrimarySeating() {
  window.dispatchEvent(new CustomEvent(REVIEW_PRIMARY_SEATING_EVENT));
}