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

export default function PrintParameterProductNote({ pageType, productsSelected, engineeringSummary }) {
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

  if (!narratives.length) return null;

  // A page may document more than one parameter: the Best Listening Area page
  // states P4, P6 and P10 together. Their products are stated once, and the
  // related results are spoken as ONE observation — never three sentences that
  // each begin with the weakest seat (REPORT-08D).
  const productsLine = [...new Set(narratives.map((n) => n.productsLine).filter(Boolean))].join(' · ');
  const reasoning = combinedSeatObservation({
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
        Specified loudspeakers
      </div>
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
    </div>
  );
}