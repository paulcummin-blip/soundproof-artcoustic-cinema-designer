// Stage1SeatMarks.jsx
// The two seat indicators, drawn from one set of unit shapes so a seat and the
// legend can never differ. Strokes are fixed pixel widths (non-scaling) so the
// marks stay crisp whatever the room scale. Green tick = meets target; amber
// exclamation = below target. No other seat colours are used.

import React from "react";

export const MEETS_COLOUR = "#3F6B52";
export const BELOW_COLOUR = "#B7791F";

const STROKE = { fill: "none", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", vectorEffect: "non-scaling-stroke" };

/** Unit-sized mark centred on the origin (spans about -1..1). */
export function SeatMark({ kind }) {
  if (kind === "meets") {
    return <polyline points="-0.8,0.05 -0.2,0.65 0.85,-0.65" stroke={MEETS_COLOUR} {...STROKE} />;
  }
  return (
    <>
      <line x1="0" y1="-0.85" x2="0" y2="0.2" stroke={BELOW_COLOUR} {...STROKE} />
      <circle cx="0" cy="0.72" r="0.2" fill={BELOW_COLOUR} />
    </>
  );
}

/** Inline mark for the legend. */
export function SeatMarkIcon({ kind }) {
  return (
    <svg viewBox="-1.1 -1.1 2.2 2.2" className="inline-block h-3.5 w-3.5 align-[-2px]" aria-hidden="true">
      <SeatMark kind={kind} />
    </svg>
  );
}