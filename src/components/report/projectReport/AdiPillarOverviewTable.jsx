/**
 * AdiPillarOverviewTable
 * ----------------------
 * The RP22 Performance Overview table at the foot of the redesigned ADI Design
 * Highlights page: the three RP22 pillars (Spatial Resolution, Dynamic Range,
 * Timbre Matching) with a Primary Seating and Secondary Seating level pill each.
 *
 * Each pill reports the WORST valid assessed RP22 level within that pillar for
 * the relevant seating group — the limiting level. It reuses the SAME
 * limiting-performance authority the restored RP22 Performance Overview in the
 * System Designer uses (buildPillarOverview), projected from the published
 * engineering summary, so no calculation, threshold or grading is duplicated.
 *
 * Scope is preserved in the projection:
 *   Seat-scoped  → worst level among the relevant seat group.
 *   Room-scoped   → counts for both groups (room-wide, never RSP-only).
 *   RSP-scoped (P19) → Primary group only, never attributed to secondary.
 * A pillar with no assessed parameter for a group renders a neutral dash.
 *
 * ── TYPOGRAPHY ────────────────────────────────────────────────────────────
 * REPORT-07B.5. This table is a SECTION of the page it sits on, not a footnote
 * beneath the pillars, so its type comes from the SAME authority the pillar
 * sections use:
 *
 *   section heading   reportTypeRole('sectionHeading')  — the identical call the
 *                     pillar headings make, so the two can never diverge in size,
 *                     weight, tracking, leading or case
 *   table content     reportTypeRole('tableContent')
 *   column headings   reportTypeRole('tableHeading')
 *
 * Each role is taken WHOLE. The component states no point size of its own and
 * borrows no size from another role, which is what previously let this table
 * read as fine print while the pillars above it read as headings.
 *
 * Presentation only. Print-friendly: uses the printCompact pill variant, whose
 * label size is the approved performance-pill role.
 */

import React from 'react';
import RP22GradingPill from '@/components/ui/RP22GradingPill';
import {
  REPORT_FONT_HEADING as FONT_HEADING,
  REPORT_FONT_BODY as FONT_BODY,
  reportTypeRole,
} from '@/components/report/typography/reportTypography';
import {
  PARAM_CATEGORY_COLOURS,
} from '@/components/report/technical/technicalParameterMeta';
import { PILLAR_ORDER } from '@/components/rp22/performanceOverviewPillarLimits';

const INK = '#213428';
const MUTED = '#625143';
const RULE = '#DCDBD6';

const DASH = '—';

export default function AdiPillarOverviewTable({ overview = null, print = false, flow = false }) {
  if (!overview) return null;

  // The section heading takes the SAME role recipe the pillar headings take.
  const headingStyle = print
    ? reportTypeRole('sectionHeading')
    : {
        fontFamily: FONT_HEADING, fontSize: 16, fontWeight: 400,
        letterSpacing: '0.01em', lineHeight: 1.2, textTransform: 'uppercase', color: INK,
      };
  const columnHeadingStyle = print
    ? reportTypeRole('tableHeading')
    : {
        fontFamily: FONT_BODY, fontSize: 8.5, fontWeight: 600,
        letterSpacing: '0.08em', lineHeight: 1.25, textTransform: 'uppercase', color: MUTED,
      };
  const cellStyle = print
    ? reportTypeRole('tableContent')
    : { fontFamily: FONT_BODY, fontSize: 10, lineHeight: 1.35, color: '#3E4349' };

  // Deliberate page use: every row is the same height and every cell is centred
  // on it, so the three pillars read as one evenly-set table rather than as three
  // tightly packed lines.
  const rowHeight = print ? '9.5mm' : 30;
  const cellPad = print ? '2.4mm 2mm' : '6px 4px';

  return (
    <div data-print-overview="" style={{
      // In the print flow the page's own gap spaces this section from the one above.
      marginTop: flow ? 0 : (print ? '3mm' : 14),
      borderTop: `2px solid ${INK}`,
      paddingTop: print ? '3.5mm' : 10,
    }}>
      <div style={{
        ...headingStyle,
        marginBottom: print ? '2.5mm' : 8,
      }}>
        RP22 Performance Overview
      </div>

      <table style={{
        width: '100%',
        borderCollapse: 'collapse',
        fontFamily: FONT_BODY,
      }}>
        <thead>
          <tr>
            <th style={{
              ...columnHeadingStyle,
              textAlign: 'left',
              padding: cellPad,
              borderBottom: `1px solid ${RULE}`,
            }}>
              Pillar
            </th>
            <th style={{
              ...columnHeadingStyle,
              textAlign: 'center',
              padding: cellPad,
              width: '25%',
              textWrap: 'balance',
              borderBottom: `1px solid ${RULE}`,
            }}>
              Primary Seats no lower than
            </th>
            <th style={{
              ...columnHeadingStyle,
              textAlign: 'center',
              padding: cellPad,
              width: '25%',
              textWrap: 'balance',
              borderBottom: `1px solid ${RULE}`,
            }}>
              Secondary Seats no lower than
            </th>
          </tr>
        </thead>
        <tbody>
          {PILLAR_ORDER.map((pillar) => {
            const data = overview[pillar] || { primary: {}, secondary: {} };
            const colour = PARAM_CATEGORY_COLOURS[pillar] || INK;
            const primaryLevel = data.primary?.level || null;
            const secondaryLevel = data.secondary?.level || null;
            return (
              <tr key={pillar} style={{ height: rowHeight }}>
                <td style={{
                  ...cellStyle,
                  padding: cellPad,
                  verticalAlign: 'middle',
                  borderBottom: `1px solid ${RULE}`,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: print ? '1.5mm' : 6 }}>
                    <span style={{
                      display: 'inline-block',
                      width: print ? '1.5mm' : 6,
                      height: print ? '1.5mm' : 6,
                      borderRadius: 9999,
                      background: colour,
                      flexShrink: 0,
                    }} />
                    <span style={{
                      ...cellStyle,
                      fontFamily: FONT_HEADING,
                      color: colour,
                      whiteSpace: 'nowrap',
                    }}>
                      {pillar}
                    </span>
                  </div>
                </td>
                <td style={{
                  padding: cellPad,
                  verticalAlign: 'middle',
                  textAlign: 'center',
                  borderBottom: `1px solid ${RULE}`,
                }}>
                  <RP22GradingPill
                    level={primaryLevel || DASH}
                    variant={print ? 'printCompact' : 'report'}
                  />
                </td>
                <td style={{
                  padding: cellPad,
                  verticalAlign: 'middle',
                  textAlign: 'center',
                  borderBottom: `1px solid ${RULE}`,
                }}>
                  <RP22GradingPill
                    level={secondaryLevel || DASH}
                    variant={print ? 'printCompact' : 'report'}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}