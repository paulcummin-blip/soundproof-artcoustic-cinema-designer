// Stage1SeatMarks.jsx
// A single green consistency tick shared by seats and legend. Below-target
// seats (Primary or Secondary) remain unmarked. Strokes stay crisp at any scale.

import React from "react";

export const MEETS_COLOUR = "#3F6B52";

const STROKE = { fill: "none", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", vectorEffect: "non-scaling-stroke" };

/** Unit-sized mark centred on the origin (spans about -1..1). */
export function SeatMark({ kind }) {
  return kind === "meets"
    ? <polyline points="-0.8,0.05 -0.2,0.65 0.85,-0.65" stroke={MEETS_COLOUR} {...STROKE} />
    : null;
}

/** Inline mark for the legend. */
export function SeatMarkIcon({ kind }) {
  return (
    <svg viewBox="-1.1 -1.1 2.2 2.2" className="inline-block h-3.5 w-3.5 align-[-2px]" aria-hidden="true">
      <SeatMark kind={kind} />
    </svg>
  );
}