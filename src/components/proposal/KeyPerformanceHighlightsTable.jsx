import React from 'react';
import RP22GradingPill from '@/components/ui/RP22GradingPill';
import { getCategoryBannerColour, PARAM_CATEGORY_BANNER_TEXT } from '@/components/report/technical/technicalParameterMeta';
import { RP22_LEVEL_DEFINITIONS } from '@/components/report/HowToReadThisReportPage';
import { selectProposalSuccesses } from '@/components/proposal/keyPerformanceHighlightsAuthority';
import { resolveComparisonDisplay } from '@/components/proposal/comparisonDisplayAuthority';
import { proposalRoleStyle } from '@/components/proposal/typography/proposalTypography';
import { excludeClientFacingRows } from '@/components/proposal/designIndexRowAuthority';
import {
  buildClientSummaryRows,
  buildHighlightDisplayRows,
  changeCellText,
  comparisonClientMeaning,
} from '@/components/proposal/keyPerformanceHighlightsAuthority';
import { curateSummaryHighlights } from '@/components/proposal/highlightsSelectionAuthority';

/**
 * KeyPerformanceHighlightsTable
 * -----------------------------
 * The measured summary table of a System Design report.
 *
 * Single Summary:      Area | Result | What it means
 * Comparison:          Performance area | Option A | Option B | What changes
 *                      (one column per selected version)
 *
 * Every cell is read from calculated Sound Proof data stored on the section:
 * for a summary the calculated rows, for a comparison the calculated comparison
 * rows (one value per version, plus the derived change). This component never
 * derives, regrades or recalculates a value. The summary's area, result and
 * client meaning come from keyPerformanceHighlightsAuthority. The parameter
 * source stays in the row data for traceability but is deliberately not printed
 * as an internal P-code column.
 *
 * The Design Index is an internal designer diagnostic, so it is never a row
 * here. A proposal generated before that rule existed still carries the row in
 * stored data, and the guard below drops it on the way to the editor, the
 * preview and the PDF. The stored record is never modified.
 *
 * Used by the Proposal Editor and by the print/PDF document, so both show
 * exactly the same table. The `kph-table` class is the print stylesheet hook.
 *
 * Props:
 * - rows: Array<{ key, area, result, what_the_room_gains }> — summary rows
 *   (what_the_room_gains is the stored key for the "What the room gains" column;
 *    rows written before the rename still carry the legacy what_you_hear key)
 * - comparisonRows: Array<{ key, area, values: string[], change: string|null }>
 * - comparisonVersions: Array<{ version_id, label, version_name }> — the option
 *   columns, in report order
 * - viewingResult: the compact per-row RP23 line ('Row 1 L4, 63° / Row 2 L3,
 *   45°') from the published per-seat angles. Stated in the Result column in
 *   place of the longer stored sentence, so the row holds one line. Null prints
 *   the stored result unchanged.
 * - className: optional wrapper class
 */

const SUMMARY_COLUMNS = [
  { key: 'area', label: 'Area', width: '23%' },
  { key: 'result', label: 'Result', width: '31%' },
  { key: 'gain', label: 'What it means', width: '46%' },
];

const CELL = 'px-3 py-2 align-top border-b border-[#EAE8E3]';
const HEAD = 'px-3 py-2 text-left text-[#213428] bg-[#F5F4F0] border-b border-[#DCDBD6]';

/**
 * The heading of one option column. The official saved version name is the
 * heading: "Option A · Level 1 version" states the position as well as the name,
 * and the position is already carried by the column order.
 */
function optionHeading(column, index) {
  return column?.version_name || column?.label || `Option ${String.fromCharCode(65 + index)}`;
}

/**
 * The short derived change a row leads its "What you gain" cell with: the
 * calculated level or measured difference when it is stated compactly, and
 * nothing when the stored change is too long to hold the column. A shared row
 * leads with nothing: its meaning line already states what both options keep,
 * and a bare "same / no change" repeated down the table says nothing.
 */
function changeLead(row) {
  if (row?.identical) return '';
  const change = String(row?.change || '').trim();
  return change && change.length <= 24 ? `${change}. ` : '';
}

// Reference text belongs to the measured sheet, outside the scored results.
function RP22LevelKey({ printed }) {
  return (
    <aside aria-label="CEDIA RP22 performance levels" className="kph-level-key"
      style={{ marginTop: '5mm', breakInside: 'avoid', color: '#3E4349' }}>
      <div style={{ ...proposalRoleStyle('label'), display: 'flex', alignItems: 'center',
        gap: '3mm', marginBottom: '2mm', color: '#213428', lineHeight: 1.25 }}>
        CEDIA RP22
        <span aria-hidden="true" style={{ flex: 1, borderTop: '1px solid #C1B6AD' }} />
      </div>
      <div style={{ ...proposalRoleStyle('caption'), display: 'grid', rowGap: '1.3mm', letterSpacing: 'normal',
        ...(printed ? { fontSize: 'var(--pp-label-size, 8.5pt)' } : {}), lineHeight: 1.35 }}>
        {RP22_LEVEL_DEFINITIONS.map(([name, meaning]) => (
          <div key={name} style={{ display: 'flex', alignItems: 'center', gap: '3mm' }}>
            <RP22GradingPill level={name.replace('Level ', 'L')} variant={printed ? 'print' : 'app'} />
            <span>{meaning}</span>
          </div>
        ))}
      </div>
    </aside>
  );
}

export default function KeyPerformanceHighlightsTable({
  rows,
  comparisonRows,
  comparisonVersions,
  comparisonExpected = false,
  proposalComparisonTable = null,
  viewingResult = null,
  snapshot = null,
  printed = false,
  className = '',
}) {
  const display = resolveComparisonDisplay(comparisonRows, comparisonVersions, proposalComparisonTable);
  const options = display.versions;
  // The internal Design Index and the assumed parameters (P8, P15, P21) are
  // never client-facing rows.
  const visibleComparisonRows = excludeClientFacingRows(display.rows);
  const comparison = options.length >= 2 && visibleComparisonRows.length > 0;
  // A comparison whose table could not be built says so on the page. A heading
  // with nothing under it reads as a section that failed silently, which is
  // exactly what it would be.
  const comparisonUnavailable = !comparison && (comparisonExpected || options.length >= 2);

  if (comparisonUnavailable) {
    return (
      <div className={className}>
        <p className="text-[#8A8477]" style={proposalRoleStyle('body')}>
          Comparison evidence requires regeneration. Create a new comparison revision from both versions; the existing report is unchanged.
        </p>
      </div>
    );
  }

  if (comparison) {
    // Every assessed area is carried, so a comparison of two fully assessed
    // designs carries more rows than the single-report table. The rows tighten
    // rather than the table being cut: it stays one printed block on one page,
    // and no assessed area is dropped to make it fit.
    const dense = visibleComparisonRows.length > 10;
    const cell = dense ? 'px-2 py-1 align-top border-b border-[#EAE8E3]' : CELL;
    return (
      <div className={className}>
        <table className="kph-table w-full border-collapse">
          <thead>
            <tr>
              <th className={HEAD} style={proposalRoleStyle('label')}>Performance area</th>
              {options.map((column, index) => (
                <th key={column.version_id || index} className={HEAD} style={proposalRoleStyle('label')}>
                  {optionHeading(column, index)}
                </th>
              ))}
              <th className={HEAD} style={proposalRoleStyle('label')}>What you gain</th>
            </tr>
          </thead>
          <tbody>
            {visibleComparisonRows.map((row, index) => (
              <tr key={row.key || index}>
                <td className={`${cell} text-[#1B1A1A]`} style={proposalRoleStyle('body')}>{row.area}</td>
                {options.map((column, optionIndex) => (
                  <td
                    key={`${row.key || index}:${column.version_id || optionIndex}`}
                    className={`${cell} text-[#3E4349]`}
                    style={proposalRoleStyle('body')}
                  >
                    {row.values?.[optionIndex] || '—'}
                  </td>
                ))}
                <td className={`${cell} text-[#625143]`} style={proposalRoleStyle('body')}>
                  {changeLead(row)}{comparisonClientMeaning(row)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

      </div>
    );
  }

  // The summary table states what this design does well, not everything that was
  // assessed: the design's own facts, then the results that earned a highlight by
  // their ASDR importance, their area's relevance and the result they reached.
  // The selection is a presentation decision — the stored rows are never modified.
  const frozenSummary = buildClientSummaryRows(snapshot);
  const selected = selectProposalSuccesses(snapshot);
  const list = selected !== null ? selected : frozenSummary.length > 0
    ? frozenSummary
    : buildHighlightDisplayRows(curateSummaryHighlights(rows), { viewingResult });
  if (list.length === 0) return null;

  return (
    <div className={className}>
      <style>{['Spatial Resolution','Dynamic Range','Timbre Matching'].map(area =>
        `.kph-table tr[data-row-area="${area}"] + tr[data-row-area="${area}"] .kph-category {display:none !important;}`
      ).join('\n')}</style>
      <table className="kph-table kph-table--summary w-full border-collapse">
        <thead>
          <tr>
            {SUMMARY_COLUMNS.map((column) => (
              <th
                key={column.key}
                className={HEAD}
                style={{ ...proposalRoleStyle('label'), width: column.width }}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.flatMap((row,i) => [
            row.category && row.category !== list[i-1]?.category ?
              <tr key={'heading-'+row.category} data-highlight-heading="true"><th colSpan={3} style={{textAlign:'left',background:getCategoryBannerColour(row.category),color:PARAM_CATEGORY_BANNER_TEXT,printColorAdjust:'exact',WebkitPrintColorAdjust:'exact',letterSpacing:'0.09em',textTransform:'uppercase',padding:'1.25mm 2mm',fontSize:'10pt',fontWeight:600}}>{row.category}</th></tr> : null,
            // The row's own identity travels with it, so the measured compositor
            // can decide which rows a one-sheet summary carries without this
            // component knowing anything about the sheet it is printed on.
            <tr key={row.key} data-row-key={row.key} data-row-area={row.category || row.area} data-success-score={row.category ? row.score : undefined}>
              <td className={`${CELL} text-[#1B1A1A]`} style={proposalRoleStyle('body')}>
                
                {row.area}
              </td>
              {/* The result states the parameter it came from, beside the level and
                  the figure: one entry per line, so a row that carries three
                  results reads as three stated results rather than one anonymous
                  run of levels. */}
              <td className={`${CELL} text-[#1B1A1A] whitespace-pre-line`} style={proposalRoleStyle('body')}>{row.level && selected !== null ? <span style={{display:'inline-flex',alignItems:'center',gap:'0.4em',flexWrap:'wrap'}}><span>P{row.id}</span><RP22GradingPill level={row.level} variant={printed ? 'print' : 'app'} /><span>{row.result}</span></span> : row.result}</td>
              <td className={`${CELL} text-[#625143]`} style={proposalRoleStyle('body')}>{row.gain}</td>
            </tr>
          ])}
        </tbody>
      </table>
      {selected !== null && list.some(row => row.level) && <RP22LevelKey printed={printed} />}
    </div>
  );
}