/**
 * AsdrContributionFooter.jsx
 * -------------------------
 * ASDR-01.1 — renders the display lines produced by
 * asdrContributionLines(): the earned contribution first, then the additive
 * credit basis when one applies.
 *
 * Presentation only. It never calculates, caps or adjusts a contribution.
 */

import React from 'react';

export default function AsdrContributionFooter({ lines = null, gap = '0.5mm' }) {
  if (!Array.isArray(lines) || lines.length === 0) return null;
  return (
    <>
      {lines.map((line, index) => (
        <div
          key={line}
          data-asdr-contribution-line={index === 0 ? 'contribution' : 'breakdown'}
          style={index === 0 ? undefined : { marginTop: gap }}
        >
          {line}
        </div>
      ))}
    </>
  );
}