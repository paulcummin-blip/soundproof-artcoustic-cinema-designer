/**
 * ProjectReportFactsGrid.jsx
 * --------------------------
 * The Project Report's key facts, laid out in two columns so the page reads as a
 * designed fact sheet rather than a single long list.
 *
 * The columns are supplied already grouped (the room the design is built in, and
 * the system it specifies) and every fact keeps the label and value it already
 * had; this component only lays them out. Nothing is graded, recalculated or
 * inferred, and a fact with no value states the report's own dash.
 *
 * Presentation only.
 */

import React from 'react';
import {
  REPORT_FONT_HEADING as FONT_HEADING,
  REPORT_FONT_BODY as FONT_BODY,
  REPORT_TYPE_ROLES as ROLES,
} from '@/components/report/typography/reportTypography';
import { PAGE_ONE_SPACING_MM } from '@/components/report/projectReport/projectReportPageBudget';

const DASH = '—';
const LABEL = '#213428';
const VALUE = '#3E4349';
const RULE = '#E5E5E5';

function FactCell({ fact, print }) {
  return (
    <div style={{
      // REPORT-07B.4R: the fact sheet is balanced on the approved measures — a
      // caption label over a specification value, with room between rows for the
      // grid to read as a designed sheet rather than a list. The row's padding and
      // the label's gap are the page-1 authority's own figures, so the page's
      // measured height and the estimate that guards it are the same arithmetic.
      padding: print ? `${PAGE_ONE_SPACING_MM.factCellPad}mm 0` : '9px 0',
      borderBottom: `1px solid ${RULE}`,
    }}>
      <div style={{
        fontFamily: FONT_HEADING,
        fontSize: print ? ROLES.caption.size : 10,
        fontWeight: ROLES.caption.weight,
        letterSpacing: ROLES.caption.tracking,
        lineHeight: ROLES.caption.leading,
        textTransform: 'uppercase',
        color: LABEL,
        marginBottom: print ? `${PAGE_ONE_SPACING_MM.factLabelGap}mm` : 4,
      }}>
        {fact.label}
      </div>
      <div style={{
        fontFamily: FONT_BODY,
        fontSize: print ? ROLES.tableContent.size : 12,
        // The value prints at the table-content role's own leading, so the row
        // height the authority estimates is the row height the page lays out.
        lineHeight: print ? ROLES.tableContent.leading : 1.4,
        color: VALUE,
      }}>
        {fact.value || DASH}
      </div>
    </div>
  );
}

export default function ProjectReportFactsGrid({ columns = [], print = false }) {
  const groups = (Array.isArray(columns) ? columns : [])
    .map((column) => (Array.isArray(column) ? column.filter(Boolean) : []))
    .filter((column) => column.length > 0);

  if (groups.length === 0) return null;

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: groups.length > 1 ? '1fr 1fr' : '1fr',
      columnGap: print ? '8mm' : 28,
      alignItems: 'start',
      fontFamily: FONT_BODY,
    }}>
      {groups.map((column, index) => (
        <div key={`fact-column-${index}`}>
          {column.map((fact) => (
            <FactCell key={fact.label} fact={fact} print={print} />
          ))}
        </div>
      ))}
    </div>
  );
}