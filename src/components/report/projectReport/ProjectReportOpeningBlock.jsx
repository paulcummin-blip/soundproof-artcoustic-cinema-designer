/**
 * ProjectReportOpeningBlock.jsx
 * -----------------------------
 * The Project Report's opening statement, as composed by the report's own
 * opening authority (projectReportOpening): the project-specific headline. An
 * optional supporting line is rendered only when the caller supplies one — the
 * Project Summary states the screen, room and seating in its fact sheet instead,
 * so it never repeats them here.
 *
 * Left aligned with the rest of the page — it is the page's opening statement,
 * not a floating centred paragraph. It renders nothing when there is no headline
 * to state, so a page can never show an empty opening.
 *
 * Presentation only: the headline and the line are supplied, never composed here.
 */

import React from 'react';
import {
  REPORT_FONT_HEADING as FONT_HEADING,
  REPORT_FONT_BODY as FONT_BODY,
  REPORT_TYPE_ROLES as ROLES,
} from '@/components/report/typography/reportTypography';

const INK = '#213428';
const MUTED = '#625143';

export default function ProjectReportOpeningBlock({
  headline = null,
  supportingLine = null,
  print = false,
}) {
  if (!headline && !supportingLine) return null;

  return (
    <div style={{ textAlign: 'left', maxWidth: print ? '165mm' : 720 }}>
      {headline && (
        <h2
          style={{
            margin: print ? '0 0 2mm 0' : '0 0 6px 0',
            fontFamily: FONT_HEADING,
            // REPORT-07B.4: the project-specific headline is a SECTION HEADING.
            fontSize: print ? ROLES.sectionHeading.size : 24,
            fontWeight: ROLES.sectionHeading.weight,
            lineHeight: ROLES.sectionHeading.leading,
            letterSpacing: ROLES.sectionHeading.tracking,
            color: INK,
          }}
        >
          {headline}
        </h2>
      )}

      {supportingLine && (
        <div style={{
          margin: print ? '0 0 6mm 0' : '0 0 18px 0',
          fontFamily: FONT_BODY,
          fontSize: print ? ROLES.caption.size : 12.5,
          lineHeight: print ? ROLES.caption.leading : 1.5,
          color: MUTED,
        }}>
          {supportingLine}
        </div>
      )}
    </div>
  );
}