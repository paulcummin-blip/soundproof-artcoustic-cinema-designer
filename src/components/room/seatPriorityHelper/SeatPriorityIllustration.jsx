// SeatPriorityIllustration.jsx
// A small, static picture of two rows of four seats in the existing Sound Proof
// seat symbol: an oval with a bold outline for Primary and a standard outline for
// Secondary (same colour and widths as the System Designer plan). Illustration
// only: it is not the designer's room and carries no data.

import React from "react";

const OUTLINE = "#4A230F";
const SEAT_X = [55, 100, 145, 190];
const ROWS = [
  { y: 58, primary: [1, 2] },
  { y: 98, primary: [] },
];

function Oval({ cx, cy, primary }) {
  return (
    <ellipse
      cx={cx} cy={cy} rx={17} ry={13}
      fill={primary ? "#F2F0EC" : "#FFFFFF"}
      stroke={OUTLINE}
      strokeWidth={primary ? 3 : 1}
      vectorEffect="non-scaling-stroke"
    />
  );
}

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

export default function SeatPriorityIllustration() {
  return (
    <div data-seat-priority-illustration="true">
      <svg viewBox="0 0 245 120" className="mx-auto block w-full max-w-[260px]" role="img"
        aria-label="Two rows of four seats; two seats in the front row are drawn with a bold outline as Primary seats">
        <line x1="30" y1="14" x2="215" y2="14" stroke="#8A7B6A" strokeWidth="4" strokeLinecap="round" />
        {ROWS.map((row) => SEAT_X.map((cx, i) => (
          <Oval key={`${row.y}-${cx}`} cx={cx} cy={row.y} primary={row.primary.includes(i)} />
        )))}
      </svg>
      <div className="mt-2 flex items-center justify-center gap-6 text-[12px] text-[#625143]">
        <span className="inline-flex items-center gap-1.5"><SeatSymbol primary /> Primary</span>
        <span className="inline-flex items-center gap-1.5"><SeatSymbol /> Secondary</span>
      </div>
    </div>
  );
}