/**
 * ProjectReportProducts.jsx
 * -------------------------
 * The Project Report's Systems / Products Selected schedule: the complete
 * equipment specification for the design version the report documents, stated
 * deliberately — what each role is, the model and quantity specified for it,
 * and the engineering job that layer performs in THIS design.
 *
 * The schedule is the report's own canonical product derivation (the same rows
 * the Technical Report and the frozen Engineering Snapshot state), so the
 * consolidated report cannot name a different package from the one the design
 * was priced and specified from. The RP22 PERFORMANCE beside each role lists the
 * RP22 parameters that role takes part in, each with the level the design's
 * published engineering result states, on fixed columns (Rp22PerformanceCells).
 * It is the room and system design's result, never a rating of the product itself.
 *
 * REPORT-05B: the schedule renders as a set of COMPLETE sections — its heading
 * block, then one section per product row — as siblings of the page's own flow,
 * so a long schedule can continue on a second page without a row being cut.
 */

import React from 'react';
import Rp22PerformanceCells from '@/components/report/projectReport/Rp22PerformanceCells';
import {
  REPORT_FONT_HEADING,
} from '@/components/report/typography/reportTypography';

/** One row's models, each on its own line: "SUB4-12 × 2 (front)". */
function modelLines(value) {
  return String(value || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * The role a schedule row is stated under. The row's own canonical label is used
 * as it stands, except where 'LCR' would imply one identical package across left,
 * centre and right: where the screen channels are mixed models or role-specific
 * cabinets, the row states the role instead — "Screen channels" — and the model
 * column names each product it is specified for.
 */
function roleLabel(row) {
  const area = String(row?.area || '');
  const isScreenChannelRow = String(row?.key || '').toLowerCase() === 'lcr'
    || area.toUpperCase() === 'LCR';
  if (!isScreenChannelRow) return area;
  return modelLines(row?.value).length > 1 ? 'Screen channels' : area;
}

/**
 * The RP22 PERFORMANCE column's own width: wide enough for four parameter
 * references with their level pills (the subwoofer row) on one line.
 */
// Wide enough for the four slots of the RP22 performance cell, whose pills are
// the approved printed size (11.2 × 8.2mm): 4 × (label 22px + gap 4px + 11.2mm)
// is 72.3mm, so a 72mm column would have clipped the last slot.
export const RP22_COLUMN_PRINT = '74mm';
export const RP22_COLUMN_SCREEN = 300;

export default function ProjectReportProducts({ rows = [], performance = {}, print = false }) {
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const cellStyle = {
    fontSize: print ? 9 : 12,
    color: '#3E4349',
    lineHeight: 1.35,
  };

  const headingStyle = {
    fontFamily: REPORT_FONT_HEADING,
    fontSize: print ? 7 : 9,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: '#625143',
  };

  return (
    <>
      <div data-print-head="schedule" data-print-group="schedule" data-print-keep-with-next="">
        <div style={{
          fontFamily: REPORT_FONT_HEADING,
          fontSize: print ? 7.5 : 10,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: '#625143',
        }}>
          System specification
        </div>
        <div style={{
          height: 1,
          background: '#DCDBD6',
          margin: print ? '2mm 0 3mm 0' : '5px 0 10px 0',
        }} />

        <div style={{
          display: 'flex',
          gap: 12,
          padding: print ? '0 0 1.6mm 0' : '0 0 8px 0',
          borderBottom: '1px solid #21342830',
        }}>
          <div style={{ width: print ? '34mm' : 150, flexShrink: 0, ...headingStyle }}>Role</div>
          <div style={{ flex: 1, minWidth: 0, ...headingStyle }}>Model &amp; quantity</div>
          <div style={{ width: print ? RP22_COLUMN_PRINT : RP22_COLUMN_SCREEN, flexShrink: 0, ...headingStyle }}>
            RP22 Performance
          </div>
        </div>
      </div>

      {rows.map((row) => {
        const models = modelLines(row.value);
        const results = Array.isArray(performance?.[row.key]) ? performance[row.key] : [];
        return (
          <div
            key={row.key || row.area}
            data-print-group="schedule"
            style={{
              display: 'flex',
              gap: 12,
              padding: print ? '2.2mm 0' : '10px 0',
              borderBottom: '1px solid #E5E5E5',
            }}
          >
            <div style={{
              width: print ? '34mm' : 150,
              flexShrink: 0,
              fontFamily: REPORT_FONT_HEADING,
              fontSize: print ? 7.5 : 10,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#213428',
              lineHeight: 1.4,
            }}>
              {roleLabel(row).toUpperCase()}
            </div>
            <div style={{ flex: 1, minWidth: 0, ...cellStyle }}>
              {models.length > 0
                ? models.map((line) => <div key={line}>{line}</div>)
                : '—'}
            </div>
            <div style={{
              width: print ? RP22_COLUMN_PRINT : RP22_COLUMN_SCREEN,
              flexShrink: 0,
              fontSize: print ? 8 : 11,
              color: results.length > 0 ? '#3E4349' : '#625143',
              lineHeight: 1.35,
            }}>
              {results.length > 0
                ? <Rp22PerformanceCells rowKey={row.key} results={results} print={print} />
                : '—'}
            </div>
          </div>
        );
      })}
    </>
  );
}