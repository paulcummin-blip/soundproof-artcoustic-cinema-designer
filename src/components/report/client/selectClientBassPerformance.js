/**
 * Passive Visual Report bass adapter.
 *
 * P14/P18 room results, the RSP-only P19 result, P20 seat results and the
 * published grades are copied exclusively from the published engineering
 * summary. In particular, P20 can never be reintroduced as FAIL by reading the
 * raw bass contract, and P19 is never built from per-seat rows: P19 is RSP-only.
 */

import { formatP19Display } from '@/components/utils/rp22/resolveRp22DesignValue';
import { statedFrequencyHz } from "@/components/utils/rp22/statedFrequencyAuthority";

function finite(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function selectClientBassPerformance(engineeringSummary, seatingPositions) {
  if (!engineeringSummary) return null;

  const roomResults = engineeringSummary.roomResultsByParameter || {};
  const summaries = engineeringSummary.parameterSummaries || {};
  const reportCounts = engineeringSummary.project?.reportCounts || {};
  const p14Result = roomResults[14] || null;
  const p18Result = roomResults[18] || null;
  const p20Rows = reportCounts.seatResultsByParameter?.p20 || [];

  const p14 = p14Result ? {
    achievedCapabilityDb: finite(p14Result.achievedCapabilityDb),
    achievedLevel: p14Result.level ?? null,
    rawAchievedLevel: p14Result.level ?? null,
    selectedLevel: p14Result.selectedLevel ?? p14Result.level ?? null,
    requestedTargetDb: finite(p14Result.requestedTargetDb ?? p14Result.value),
    headroomOrShortfallDb: finite(p14Result.headroomOrShortfallDb),
    pass: p14Result.pass ?? null,
    targetBasis: p14Result.targetBasis || null,
    targetBasisLabel: p14Result.targetBasisLabel || (p14Result.targetBasis === "recommended" ? "Recommended" : "Minimum"),
    publicationVerified: p14Result.isAuthoritative === true,
  } : null;

  const p18 = p18Result ? {
    achievedLevel: p18Result.level ?? null,
    // The published extension is the result's own value. The stated design
    // frequency is read only when a saved publication carries no numeric
    // value at all, so the P18 result box can never render empty while the
    // publication still states a frequency.
    achievedHz: finite(p18Result.value ?? p18Result.rawValue ?? p18Result.designHz),
    designHz: finite(p18Result.designHz),
    targetBasis: p18Result.targetBasis || null,
    targetBasisLabel: p18Result.targetBasisLabel || (p18Result.targetBasis === "recommended" ? "Recommended" : "Minimum"),
    publicationVerified: p18Result.isAuthoritative === true,
  } : null;

  // P19 is RSP-only: the published RSP room result IS the whole assessment. P19
  // has no per-seat result, so no per-seat P19 row is carried here — a legacy
  // per-seat P19 row in older data is never read, required or presented.
  const p19Room = roomResults[19] || null;
  const p19Text = formatP19Display(p19Room?.rawValue ?? p19Room?.value, p19Room?.formatted ?? p19Room?.valueText);
  const p19 = p19Room ? {
    achievedLevel: p19Room?.level ?? summaries.project?.p19?.level ?? null,
    achievedVariationDb: finite(p19Room?.value ?? p19Room?.rawValue),
    displayedValue: p19Text,
    targetBasis: null,
    scope: "rsp",
    publicationVerified: p19Room.isAuthoritative === true,
    // The single published RSP result, in the shape the P19 page reads.
    rspResult: {
      level: p19Room.level ?? null,
      deviationDb: finite(p19Room.value ?? p19Room.rawValue),
      displayedValue: p19Text,
      // Stated only when the saved evidence carries a real frequency — a legacy
      // 0 is absent, and the page then states no frequency at all.
      worstFrequencyHz: statedFrequencyHz(p19Room.worstFrequencyHz),
    },
  } : null;

  const p20 = p20Rows.length ? {
    achievedLevel: summaries.project?.p20?.level ?? null,
    achievedVariationDb: null,
    targetBasis: null,
    publicationVerified: true,
    perSeatResults: p20Rows.map((row) => ({
      seatId: row.seatId,
      isPrimary: row.priority === "primary",
      priority: row.priority,
      // This level is the canonical design-rating authority. P20 has no FAIL.
      level: row.level,
      variationDbRaw: finite(row.value),
      displayedValue: row.valueFormatted,
      worstFrequencyHz: finite(row.worstFrequencyHz),
    })),
  } : null;

  const hasAssessed = [
    p14?.achievedLevel,
    p18?.achievedLevel,
    p19?.achievedLevel,
    p20?.achievedLevel,
  ].some((level) => level != null && level !== "N/A" && level !== "—" && level !== "not_applicable");
  if (!hasAssessed) return null;

  const seatLabelMap = new Map();
  (Array.isArray(seatingPositions) ? seatingPositions : []).forEach((seat, index) => {
    seatLabelMap.set(seat?.id || `seat-${index}`, seat?.label || `Seat ${index + 1}`);
  });

  return {
    p14,
    p18,
    p19,
    p20,
    seatLabelMap,
    publicationVerified: true,
  };
}