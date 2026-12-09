/**
 * Passive P1 Visual Report selector.
 *
 * Reads exact per-seat P1 rows from the published engineering summary and joins
 * them to geometry. Wall-distance zones remain presentation-only.
 *
 * Each seat carries both the RAW published level (levelLabel — the pill's
 * colour authority) and the report's own wording for it (pillText), so a
 * failure reads "Below L1" in the pill exactly as the boundary-zone legend
 * names it, without a second name for the same state.
 */
import { groupSeatsIntoRows } from "./seatRowGrouping";
import { activeLength } from "@/components/utils/activeLengthText";

const LEVEL_LABELS = {
  L4: "L4",
  L3: "L3",
  L2: "L2",
  L1: "L1",
  FAIL: "Below L1",
};
const LEVEL_RANK = { L4: 4, L3: 3, L2: 2, L1: 1, FAIL: 0 };

function normalizeSeat(seat) {
  if (!seat) return null;
  const x = Number(seat.x ?? seat.position?.x);
  const y = Number(seat.y ?? seat.position?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { id: seat.id || `seat-${x.toFixed(2)}-${y.toFixed(2)}`, x, y };
}

export function selectClientRecommendedSeatingPosition({ engineeringSummary, seatingPositions, rsp }) {
  const published = engineeringSummary?.project?.reportCounts?.seatResultsByParameter?.p1 || [];
  const resultBySeat = new Map(published.map((result) => [String(result.seatId), result]));

  const seats = (Array.isArray(seatingPositions) ? seatingPositions : [])
    .map((raw) => {
      const base = normalizeSeat(raw);
      if (!base) return null;
      const result = resultBySeat.get(String(base.id));
      if (!result || result.status !== "scored") return null;
      const levelRaw = result.level || null;
      const distanceM = Number.isFinite(Number(result.value)) ? Number(result.value) : null;
      return {
        ...base,
        isPrimary: result.isPrimary === true,
        distanceM,
        formatted: result.valueFormatted || (distanceM == null ? null : activeLength(distanceM)),
        level: LEVEL_LABELS[levelRaw] || null,
        levelRaw,
        levelLabel: levelRaw,
        pillText: LEVEL_LABELS[levelRaw] || null,
        rank: LEVEL_RANK[levelRaw] ?? -1,
      };
    })
    .filter(Boolean);

  // The seat arrangement the client sees in the seating plan, so the result is
  // read in the same physical shape — never a linear Seat 1 … Seat N list.
  const rows = groupSeatsIntoRows(seats);

  return { seats, rows, rsp, hasAny: seats.length > 0 };
}

export default selectClientRecommendedSeatingPosition;