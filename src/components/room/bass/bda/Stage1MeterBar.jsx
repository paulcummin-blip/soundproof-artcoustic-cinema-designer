// Stage1MeterBar.jsx
// A restrained horizontal bar for one recorded dB value in the Detailed acoustic
// analysis. The length is the value on a scale shared by the row; an optional
// tick marks the provisional limit. It is a reading aid, not a score: the tone
// follows the existing result and no new criterion is introduced.
// good = very good (green), acceptable = within limits (dark), improve = outside
// the acceptable limits (muted red).

import React from "react";

const TONE_COLOR = {
  good: "#3F6B52",
  acceptable: "#3E4349",
  improve: "#9C4A42",
  neutral: "#A89B8A",
};

export default function Stage1MeterBar({ value, max, limit = null, tone = "neutral" }) {
  const pct = (v) => `${Math.max(0, Math.min(100, (Number(v) / max) * 100))}%`;
  return (
    <div className="relative mt-1 h-1.5 w-full rounded-full bg-[#EFEDE8]" aria-hidden="true">
      <div className="h-full rounded-full" style={{ width: pct(value), background: TONE_COLOR[tone] || TONE_COLOR.neutral }} />
      {limit !== null && (
        <span className="absolute -top-[2px] h-[10px] w-px bg-[#8A7B6A]" style={{ left: pct(limit) }} />
      )}
    </div>
  );
}