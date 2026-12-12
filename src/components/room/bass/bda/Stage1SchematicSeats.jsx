// Stage1SchematicSeats.jsx
// Seats in the Stage 1 layout schematic, drawn in the existing Sound Proof
// seating convention: an oval at the seat's actual room coordinates, a bold
// outline for Primary seats and a standard outline for Secondary seats (same
// colour and widths as the System Designer plan). The oval is drawn larger than
// the physical seat so a mark stays legible at card size; its centre is exact.
// A seat is marked only when its own assessment exists.

import React from "react";
import { resolveSeatPriority, PRIMARY } from "@/components/utils/seatPriorityAuthority";
import { SEAT_STATE, seatAssessmentTitle } from "./stage1SeatAssessment";
import { SeatMark } from "./Stage1SeatMarks";

const SEAT_RX_M = 0.2;
const SEAT_RY_M = 0.25;
const MARK_SCALE_M = 0.12;

export default function Stage1SchematicSeats({ seats, assessment }) {
  return (seats || [])
    .filter((seat) => Number.isFinite(seat?.x) && Number.isFinite(seat?.y))
    .map((seat, i) => {
      const result = seat.id != null ? assessment?.get(String(seat.id)) : null;
      const isPrimary = resolveSeatPriority(seat) === PRIMARY;
      return (
        <g key={seat.id || i} data-seat-assessment={result?.state || "none"}>
          <title>{seatAssessmentTitle(`Seat ${i + 1}`, result)}</title>
          <ellipse
            cx={seat.x} cy={seat.y} rx={SEAT_RX_M} ry={SEAT_RY_M}
            fill="#FFFFFF" fillOpacity={0.55} stroke="#4A230F"
            strokeWidth={isPrimary ? 3 : 1} vectorEffect="non-scaling-stroke"
          />
          {result && (
            <g transform={`translate(${seat.x} ${seat.y}) scale(${MARK_SCALE_M})`}>
              <SeatMark kind={result.state === SEAT_STATE.MEETS ? "meets" : "below"} />
            </g>
          )}
        </g>
      );
    });
}