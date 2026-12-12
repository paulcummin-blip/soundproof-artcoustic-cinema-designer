// SeatPriorityIllustration.jsx
// The designer's own seating, drawn in the existing Sound Proof seat symbol: an
// oval at each seat's real room position, a bold outline for Primary and a
// standard outline for Secondary (same colour and widths as the System Designer
// plan and the Stage 1 layout schematic). Rows, seat counts, positions and
// priorities are read from the project's seats; nothing is invented.

import React from "react";
import { resolveSeatPriority, PRIMARY } from "@/components/utils/seatPriorityAuthority";

const OUTLINE = "#4A230F";
const SEAT_RX_M = 0.2;
const SEAT_RY_M = 0.25;
const PAD_M = 0.45;
const MIN_WIDTH_M = 2.2;
const SCREEN_GAP_M = 0.45;

export function SeatSymbol({ primary }) {
  return (
    <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
      <ellipse
        cx="11" cy="7" rx="9" ry="5.5"
        fill={primary ? "#F2F0EC" : "#FFFFFF"} stroke={OUTLINE}
        strokeWidth={primary ? 3 : 1} vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const finite = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));

export default function SeatPriorityIllustration({ seats }) {
  const placed = (Array.isArray(seats) ? seats : []).filter((s) => s && finite(s.x) && finite(s.y));
  if (!placed.length) return null;

  const xs = placed.map((s) => Number(s.x));
  const ys = placed.map((s) => Number(s.y));
  const minX = Math.min(...xs) - SEAT_RX_M;
  const maxX = Math.max(...xs) + SEAT_RX_M;
  const spanX = Math.max(maxX - minX, MIN_WIDTH_M - 2 * PAD_M);
  const centreX = (minX + maxX) / 2;
  const vbX = centreX - spanX / 2 - PAD_M;
  const vbW = spanX + 2 * PAD_M;
  const minY = Math.min(...ys) - SEAT_RY_M;
  const maxY = Math.max(...ys) + SEAT_RY_M;
  const screenY = minY - SCREEN_GAP_M;
  const vbY = screenY - 0.15;
  const vbH = maxY + PAD_M - vbY;
  const rows = new Set(placed.map((s) => Number(s.rowNumber) || 1)).size;
  const primaryCount = placed.filter((s) => resolveSeatPriority(s) === PRIMARY).length;

  return (
    <div data-seat-priority-illustration="true">
      <svg
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        className="mx-auto block w-full max-w-[260px]"
        style={{ maxHeight: 190 }}
        role="img"
        aria-label={`Your seating: ${rows} ${rows === 1 ? "row" : "rows"}, ${placed.length} seats, ${primaryCount} Primary`}
      >
        <line
          x1={centreX - spanX / 2} y1={screenY} x2={centreX + spanX / 2} y2={screenY}
          stroke="#8A7B6A" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke"
        />
        {placed.map((seat, i) => {
          const primary = resolveSeatPriority(seat) === PRIMARY;
          return (
            <ellipse
              key={seat.id ?? i}
              cx={Number(seat.x)} cy={Number(seat.y)} rx={SEAT_RX_M} ry={SEAT_RY_M}
              fill={primary ? "#F2F0EC" : "#FFFFFF"}
              stroke={OUTLINE}
              strokeWidth={primary ? 3 : 1}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </svg>
      <div className="mt-2 flex items-center justify-center gap-6 text-[12px] text-[#625143]">
        <span className="inline-flex items-center gap-1.5"><SeatSymbol primary /> Primary</span>
        <span className="inline-flex items-center gap-1.5"><SeatSymbol /> Secondary</span>
      </div>
    </div>
  );
}