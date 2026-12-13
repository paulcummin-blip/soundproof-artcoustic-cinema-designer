// SeatPriorityIllustration.jsx
// An explanatory picture only: one illustrative row of four seats, the two
// central seats Primary and the outer two Secondary, drawn with the same seat
// symbol as the System Designer plan view (RvSeatLayer): a vertical oval
// (0.10 m x 0.125 m proportions), transparent fill, the same brown outline, a
// bold 3px outline for Primary and a thin 1px outline for Secondary. The legend
// uses the identical symbol. It is not read from, and never changes, the
// designer's actual seats or priorities.

import React from "react";

// Same values as the plan-view seat oval.
const OUTLINE = "#4A230F";
const PRIMARY_STROKE = 3;
const SECONDARY_STROKE = 1;
const RX_RATIO = 0.10;
const RY_RATIO = 0.125;

// Drawing units are pixels. The oval keeps the plan's proportions.
const SEAT_SCALE = 120; // px per plan metre -> rx 12, ry 15
const RX = RX_RATIO * SEAT_SCALE;
const RY = RY_RATIO * SEAT_SCALE;
const SEAT_SPACING = 64;
const ROW = [false, true, true, false]; // Secondary, Primary, Primary, Secondary

const VIEW_W = 280;
const VIEW_H = 92;
const SCREEN_Y = 12;
const SEAT_Y = 62;

function SeatOval({ cx, cy, primary }) {
  return (
    <ellipse
      cx={cx} cy={cy} rx={RX} ry={RY}
      fill="none"
      stroke={OUTLINE}
      strokeWidth={primary ? PRIMARY_STROKE : SECONDARY_STROKE}
      vectorEffect="non-scaling-stroke"
    />
  );
}

export function SeatSymbol({ primary }) {
  const w = 2 * RX + 6;
  const h = 2 * RY + 6;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <SeatOval cx={w / 2} cy={h / 2} primary={primary} />
    </svg>
  );
}

export default function SeatPriorityIllustration() {
  const startX = VIEW_W / 2 - (1.5 * SEAT_SPACING);
  return (
    <div data-seat-priority-illustration="true">
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="mx-auto block w-full max-w-[280px]"
        role="img"
        aria-label="Example: a row of four seats, the two central seats Primary and the outer seats Secondary"
      >
        <line
          x1={VIEW_W / 2 - 100} y1={SCREEN_Y} x2={VIEW_W / 2 + 100} y2={SCREEN_Y}
          stroke="#8A7B6A" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke"
        />
        {ROW.map((primary, i) => (
          <SeatOval key={i} cx={startX + i * SEAT_SPACING} cy={SEAT_Y} primary={primary} />
        ))}
      </svg>
      <div className="mt-3 flex items-center justify-center gap-8 text-[12px] text-[#625143]" style={{ fontFamily: "Didact Gothic, sans-serif" }}>
        <span className="inline-flex items-center gap-2"><SeatSymbol primary /> Primary</span>
        <span className="inline-flex items-center gap-2"><SeatSymbol /> Secondary</span>
      </div>
    </div>
  );
}