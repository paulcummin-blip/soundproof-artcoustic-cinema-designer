import { seatGroupResults } from '../../seatGroupResults.js';
/**
 * PrintParameterProductNote
 * -------------------------
 * The selected loudspeakers and the short product-selection justification
 * printed BENEATH the engineering result on an illustrated parameter page.
 *
 * The words are not written here. They are the same verified commentary the
 * detailed RP22 engineering evidence cards already print, built by the one
 * authority for it (`buildParameterProductNarrative`) from the report's own
 * product schedule and its published engineering summary. Nothing is
 * recalculated, re-graded or inferred, and nothing is duplicated at length:
 * the compact sentence is used, because the page already states the result.
 *
 * A parameter that carries no product justification (P1, P7, the seating and
 * acoustic-treatment pages) yields nothing here, so commentary is never forced
 * onto a parameter it does not concern. Where a result depends on geometry,
 * placement or quantity rather than on the loudspeaker model, the authority's
 * own wording states that distinction — this component never overrides it.
 */

import React from 'react';

import {
  REPORT_FONT_HEADING as HEADING_FONT,
  REPORT_FONT_BODY as BODY_FONT,
  reportTypeRole,
} from '@/components/report/typography/reportTypography';
import { buildProductFacts } from '@/components/report/technical/productJustification/productFacts';
import {
  buildParameterProductNarrative,
  combinedSeatObservation,
} from '@/components/report/technical/productJustification/productNarrative';
import { bassSystemStatement, subwooferSystemLines } from './subwooferSystemNote';

/**
 * The page that assesses the subwoofer system's output and extension states the
 * system once: the products, where the schedule says they are deployed, and one
 * factual sentence about the published result. On every other page this note
 * keeps the products and the verified justification it has always printed.
 */
const SUBWOOFER_SYSTEM_PAGE = 'bass-capability';

/**
 * The parameter each illustrated page documents, in the order the page states
 * them. A page's note is the first of its parameters that carries a
 * justification. Pages with no RP22 parameter (the seating pages and the
 * acoustic-treatment page) are absent on purpose.
 */
export const PARAMETERS_BY_PAGE_TYPE = Object.freeze({
  'front-soundstage-dynamic-range': [12],
  'non-screen-dynamic-range': [13],
  'bass-capability': [14, 18],
  'bass-response': [18],
  'p19-rsp': [19],
  'per-seat-performance': [20],
  'timbre-consistency': [17],
  'best-listening-area': [4, 6, 10],
  'p5': [5],
  'p9': [9],
  'p2-system-architecture': [2],
});

export default function PrintParameterProductNote({
  pageType,
  productsSelected,
  engineeringSummary,
  bassPerformance = null,
  // ADI-WRITER-02 (defect D): true where the accepted Subwoofer System commentary
  // is printed on this same page. The factual products and deployment are still
  // stated; the deterministic explanation is not, because the page already
  // explains the system once and must not explain it twice.
  commercialCommentaryPresent = false,
}) {
  const narratives = React.useMemo(() => {
    const paramIds = PARAMETERS_BY_PAGE_TYPE[String(pageType || '')];
    if (!paramIds || !productsSelected || !engineeringSummary) return [];
    const facts = buildProductFacts(productsSelected);
    return paramIds
      .map((paramId) => buildParameterProductNarrative({
        paramId,
        facts,
        systemSummary: productsSelected,
        engineeringSummary,
      }))
      .filter((built) => built && (built.productsLine || built.compact));
  }, [pageType, productsSelected, engineeringSummary]);

  // The subwoofer system, on the page that assesses it: the models and
  // quantities, the deployment the schedule itself states, and one factual
  // sentence about the published result. Nothing is inferred from a quantity,
  // and no side is stated that the schedule does not state.
  const subwooferSystem = React.useMemo(() => {
    if (String(pageType || '') !== SUBWOOFER_SYSTEM_PAGE || !productsSelected) return null;
    const lines = subwooferSystemLines(buildProductFacts(productsSelected));
    if (!lines.count) return null;
    return {
      ...lines,
      // The factual statement is the deterministic floor. Where accepted
      // commercial commentary is printed beside this note, the explanation is
      // already made there and is not repeated here.
      statement: commercialCommentaryPresent
        ? null
        : bassSystemStatement({ bassPerformance, count: lines.count }),
    };
  }, [pageType, productsSelected, bassPerformance, commercialCommentaryPresent]);

  if (!narratives.length && !subwooferSystem) return null;

  // A page may document more than one parameter: the Best Listening Area page
  // states P4, P6 and P10 together. Their products are stated once, and the
  // related results are spoken as ONE observation — never three sentences that
  // each begin with the weakest seat (REPORT-08D).
  const productsLine = [...new Set(narratives.map((n) => n.productsLine).filter(Boolean))].join(' · ');
  const reasoning = pageType === 'p5' && seatGroupResults(engineeringSummary?.project?.reportCounts?.seatResultsByParameter?.p5).length
    ? 'The surround loudspeakers are assessed in adjacent pairs. The angle shown for each seat is the largest gap between neighbouring channels.'
    : combinedSeatObservation({
    paramIds: PARAMETERS_BY_PAGE_TYPE[String(pageType || '')] || [],
    engineeringSummary,
  }) || narratives.map((n) => n.compact).filter(Boolean).join(' ');

  return (
    <div
      className="client-report-print-product"
      data-product-note-parameter={String(pageType || '')}
      style={{
        marginTop: '3mm',
        width: '100%',
        boxSizing: 'border-box',
        // REPORT-08D. This note is the last block on an illustrated page, and the
        // page column is a fixed A4 height. It must never be compressed to make
        // the column fit: a shrunk box cuts the final line's descenders while the
        // page still shows white space beneath it. The drawing region above it
        // yields instead, and the note keeps the height its own text needs.
        flexShrink: 0,
        overflow: 'visible',
        breakInside: 'avoid',
        pageBreakInside: 'avoid',
      }}
    >
      <div
        style={{
          ...reportTypeRole('caption'),
          marginBottom: '1.2mm',
        }}
      >
        {subwooferSystem ? 'The subwoofer system' : 'Specified loudspeakers'}
      </div>
      {subwooferSystem ? (
        <>
          {subwooferSystem.productsLine && (
            <div style={reportTypeRole('productName')}>
              {subwooferSystem.productsLine}
            </div>
          )}
          {subwooferSystem.deploymentLine && (
            <div
              style={{
                ...reportTypeRole('caption'),
                marginTop: '0.8mm',
              }}
            >
              {subwooferSystem.deploymentLine}
            </div>
          )}
          {subwooferSystem.statement && (
            <div
              style={{
                ...reportTypeRole('productJustification'),
                marginTop: '1mm',
              }}
            >
              {subwooferSystem.statement}
            </div>
          )}
        </>
      ) : (
        <>
          {productsLine && (
            <div
              style={{
                ...reportTypeRole('productName'),
              }}
            >
              {productsLine}
            </div>
          )}
          {reasoning && (
            <div
              style={{
                ...reportTypeRole('productJustification'),
                marginTop: '1mm',
              }}
            >
              {reasoning}
            </div>
          )}
        </>
      )}
    </div>
  );
}