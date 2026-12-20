/**
 * Rp22PerformanceCells.jsx
 * ------------------------
 * REPORT-05B. The RP22 PERFORMANCE cell of the System & Products schedule laid
 * out on a FIXED grid, so the same column is the same place on every product row.
 *
 * Each role has an ordered set of RP22 parameters (ROLE_RP22_PARAMETERS). Every
 * parameter owns one slot, by its position in that order. A slot is a fixed label
 * space followed by a fixed-size level pill, so:
 *   - "P4" and "P10" occupy label spaces of identical width, and a single-digit or
 *     double-digit identifier can never move the pill beside it;
 *   - every pill is the same size and sits on the same line as its label;
 *   - a parameter the design states no level for leaves its slot empty, so the
 *     others never slide into the wrong column.
 *
 * Presentation only. The level is the design's published result, passed through
 * the canonical grading pill untouched.
 */

import React from 'react';
import RP22GradingPill from '@/components/ui/RP22GradingPill';
import { RP22_PILL_PRINT } from '@/components/report/rp22PillAuthority';
import { ROLE_RP22_PARAMETERS } from '@/components/report/projectReport/systemRp22Performance';

const SLOTS = 4;
// REPORT-07B.4R: the printed slot is the printed pill's own box. A slot sized to
// the old 20px pill would leave the approved 8.2mm pill standing outside its row
// and overlapping the row above it, so the slot takes its height and width from
// the one pill authority and can never disagree with what it holds.
const PRINT_PILL_WIDTH = `${RP22_PILL_PRINT.widthMm}mm`;
const PRINT_PILL_HEIGHT = `${RP22_PILL_PRINT.heightMm}mm`;
const SIZES = {
  print: { label: 22, gap: 4, pill: PRINT_PILL_WIDTH, height: PRINT_PILL_HEIGHT },
  screen: { label: 28, gap: 5, pill: 40, height: 20 },
};

/** One slot's full width: the label, the gap and the pill. */
function slotWidth(size) {
  const fixed = size.label + size.gap;
  return typeof size.pill === 'number' ? `${fixed + size.pill}px` : `calc(${fixed}px + ${size.pill})`;
}

function Slot({ result, size }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: size.gap, height: size.height }}>
      <span style={{ width: size.label, flexShrink: 0, whiteSpace: 'nowrap', textAlign: 'left', lineHeight: 1 }}>
        {result ? result.label : ''}
      </span>
      {result ? (
        <RP22GradingPill
          level={result.level}
          variant="printCompact"
          style={{ width: size.pill, minWidth: size.pill, padding: 0, flexShrink: 0 }}
        />
      ) : (
        <span style={{ width: size.pill, flexShrink: 0 }} />
      )}
    </div>
  );
}

export default function Rp22PerformanceCells({ rowKey, results = [], print = false }) {
  const size = print ? SIZES.print : SIZES.screen;
  const order = ROLE_RP22_PARAMETERS[String(rowKey || '').toLowerCase()] || [];
  const slots = order.length > 0
    ? order.map((id) => results.find((result) => result.id === id) || null)
    : results;

  return (
    <div
      data-rp22-performance={rowKey}
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${SLOTS}, ${slotWidth(size)})`,
        justifyContent: 'space-between',
        alignItems: 'center',
        rowGap: print ? '1.2mm' : 6,
      }}
    >
      {slots.slice(0, SLOTS).map((result, index) => (
        <Slot key={result?.id ?? `empty-${index}`} result={result} size={size} />
      ))}
    </div>
  );
}