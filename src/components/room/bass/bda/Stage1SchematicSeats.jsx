// Seat centres and individual assessments stay exact at both plan sizes.
import React from "react";
import { resolveSeatPriority, PRIMARY } from "@/components/utils/seatPriorityAuthority";
import { seatAssessmentTitle } from "./stage1SeatAssessment";


const SEAT_RX_M = 0.17;
const SEAT_RY_M = 0.215;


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
            fill="#FFFFFF" fillOpacity={0.55} stroke={isPrimary ? "#1B1A1A" : "#89847E"}
            strokeWidth={isPrimary ? 1.5 : 0.9} vectorEffect="non-scaling-stroke"
          />
        </g>
      );
    });
}