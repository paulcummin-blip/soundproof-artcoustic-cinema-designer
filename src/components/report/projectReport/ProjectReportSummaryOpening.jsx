/**
 * ProjectReportSummaryOpening.jsx
 * -------------------------------
 * The Project Report's front-page Design Intent, as written by the report's own
 * intent authority (projectReportSummaryOpening).
 *
 * The designer's account of THIS cinema — the experience it is designed to
 * deliver and the reasoning behind the principal decisions — set as the page's
 * Design Intent block: left aligned with the rest of the page under its own
 * label and rule, on screen and on paper. The intent arrives as one or more
 * paragraphs, separated by a blank line, and each is set as its own paragraph. It
 * renders nothing when the report has no project-specific intent to state, so a
 * page can never show an empty line.
 *
 * Presentation only: the text is supplied, never composed here.
 */

import React from 'react';
import {
  REPORT_FONT_HEADING as FONT_HEADING,
  REPORT_FONT_BODY as FONT_BODY,
  REPORT_TYPE_ROLES as ROLES,
} from '@/components/report/typography/reportTypography';
import { PAGE_ONE_SPACING_MM } from '@/components/report/projectReport/projectReportPageBudget';

const LABEL = '#213428';
const RULE = '#DCDBD6';

export default function ProjectReportSummaryOpening({
  sentence = null,
  print = false,
  heading = 'Design Intent',
  // An optional action rendered beside the heading on screen only — used by the
  // deliberate Regenerate Design Intent control. Never rendered in print.
  headingAction = null,
}) {
  if (!sentence) return null;

  // The intent's paragraphs, separated by a blank line by its own authority.
  const paragraphs = String(sentence)
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);

  return (
    <div style={{ textAlign: 'left', maxWidth: print ? '165mm' : 720 }}>
      {heading && (
        <>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}>
            <div style={{
              fontFamily: FONT_HEADING,
              // REPORT-07B.4: "DESIGN INTENT" is a SECTION HEADING, not a small
              // metadata label — it prints at the approved section-heading size,
              // weight, tracking and colour, exactly like every other section
              // heading in the report.
              fontSize: print ? ROLES.sectionHeading.size : 10,
              fontWeight: ROLES.sectionHeading.weight,
              letterSpacing: ROLES.sectionHeading.tracking,
              lineHeight: ROLES.sectionHeading.leading,
              textTransform: 'uppercase',
              color: LABEL,
            }}>
              {heading}
            </div>
            {!print && headingAction && (
              <div style={{ flexShrink: 0 }}>{headingAction}</div>
            )}
          </div>
          <div style={{
            height: 1,
            background: RULE,
            margin: print
              ? `${PAGE_ONE_SPACING_MM.intentRuleTop}mm 0 ${PAGE_ONE_SPACING_MM.intentRuleBottom}mm 0`
              : '5px 0 10px 0',
          }} />
        </>
      )}
      {paragraphs.map((paragraph, index) => (
        <p
          key={index}
          style={{
            margin: index === 0 ? 0 : (print ? `${PAGE_ONE_SPACING_MM.paragraphGap}mm 0 0 0` : '10px 0 0 0'),
            // Body copy: the approved body size and leading, so this commentary
            // prints at the same physical size as the ADI highlights commentary
            // on the following pages.
            fontSize: print ? ROLES.body.size : 13,
            lineHeight: print ? ROLES.body.leading : 1.6,
            letterSpacing: print ? ROLES.body.tracking : undefined,
            color: '#3E4349',
            fontFamily: FONT_BODY,
          }}
        >
          {paragraph}
        </p>
      ))}
    </div>
  );
}