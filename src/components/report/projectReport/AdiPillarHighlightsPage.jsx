import InlineSeatGrades from '../client/InlineSeatGrades';
/**
 * AdiPillarHighlightsPage
 * ------------------------
 * PAGE 2 of the consolidated Project Report: the redesigned ADI Design Highlights.
 *
 * The page consolidates this design's performance into the THREE RP22 pillars —
 * Spatial Resolution, Dynamic Range and Timbre Matching — each with the
 * adaptively-selected parameters ADI ranked strongest from the design's own
 * frozen engineering evidence. Seat-specific parameters show every assessed
 * seat's own published level; room and RSP parameters show their single result.
 * A compact RP22 Performance Overview table sits at the foot of the page.
 *
 * The page preserves the report's existing design, typography, colours and green
 * vertical divider lines: each pillar carries a coloured bar on its left edge,
 * the same brand tones the Technical Report's category dividers use. Every level
 * is the shared canonical RP22GradingPill.
 *
 * Presentation only: no calculation, no grading, no invented claim. The content
 * arrives from buildAdiPillarHighlights; nothing is composed here.
 */

import React from 'react';
import { getCategoryColour } from '@/components/report/technical/technicalParameterMeta';
import AdiPillarParameterRow from './AdiPillarParameterRow';
import AdiPillarOverviewTable from './AdiPillarOverviewTable';
import { ADI_PILLARS } from './adiPillarHighlights';
import {
  REPORT_FONT_HEADING as FONT_HEADING,
  REPORT_FONT_BODY as FONT_BODY,
  reportTypeRole,
} from '@/components/report/typography/reportTypography';

const INK = '#213428';
const MUTED = '#625143';
const RULE = '#DCDBD6';

export default function AdiPillarHighlightsPage({ highlights = null, print = false }) {
  const pillars = highlights?.pillars || ADI_PILLARS;
  const overview = highlights?.overview || null;
  const list = (Array.isArray(pillars) ? pillars : []).filter(Boolean);
  if (list.length === 0) return null;

  // REPORT-05B: in print the page is a flow of COMPLETE sections — the heading,
  // each pillar, then the RP22 Performance Overview — spaced by one gap, so an
  // overfull page continues on a second page whole sections at a time.
  const containerStyle = print
    ? { width: '100%', fontFamily: FONT_BODY, display: 'flex', flexDirection: 'column', gap: '4mm' }
    : {
        padding: '28px 30px',
        background: '#FFFFFF',
        borderRadius: 16,
        border: '1px solid #DCDBD6',
        boxShadow: '0 2px 12px rgba(0, 0, 0, 0.06)',
        fontFamily: FONT_BODY,
      };

  const pillarGap = print ? '3mm' : 14;
  const pillarSections = list.map((pillar) => (
    <PillarSection key={pillar.id} pillar={pillar} print={print} />
  ));

  return (
    <div style={containerStyle} {...(print ? { 'data-print-flow': '' } : {})}>
      <div className="client-report-print-heading" data-print-heading="">
        <h1
          className="client-report-print-heading__title"
          data-print-heading-title=""
          style={{
            margin: print ? 0 : '0 0 8px 0',
            fontFamily: FONT_HEADING,
            fontSize: print ? undefined : 18,
            fontWeight: 400,
            letterSpacing: '0.08em',
            color: INK,
          }}
        >
          ADI Design Highlights
        </h1>
        <p
          className={print ? 'client-report-print-heading__subtitle' : undefined}
          data-print-heading-subtitle=""
          style={print ? undefined : {
            margin: 0,
            fontFamily: FONT_BODY,
            fontSize: 11,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: MUTED,
          }}
        >
          Selected from this design's published RP22 results, grouped by performance pillar
        </p>
      </div>

      {print ? pillarSections : (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: pillarGap,
          marginTop: 14,
        }}>
          {pillarSections}
        </div>
      )}

      <AdiPillarOverviewTable overview={overview} print={print} flow={print} />
    </div>
  );
}

function PillarSection({ pillar, print = false }) {
  // REPORT-07: the printed page takes every size from the approved report type
  // hierarchy by ROLE, so a pillar heading prints at the same physical size as
  // every other section heading in the report, and its commentary is body copy
  // — the same physical size as the Design Intent commentary on page 1.
  // REPORT-07B.4: the WHOLE recipe is taken (size, weight, tracking, leading and
  // case), so an equivalent role cannot differ in tracking or leading.
  const titleStyle = print
    ? reportTypeRole('sectionHeading')
    : { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: 400, letterSpacing: '0.01em', lineHeight: 1.2, color: INK };
  const commentaryStyle = print
    ? reportTypeRole('body')
    : { fontFamily: FONT_BODY, fontSize: 12, lineHeight: 1.45, color: '#3E4349' };

  return (
    <div style={{
      display: 'flex',
      gap: print ? '2.5mm' : 10,
    }}>
      {/* Green vertical divider — the same brand tone the Technical Report
          category dividers use. */}
      <div style={{
        width: print ? '1.2mm' : 3,
        flexShrink: 0,
        alignSelf: 'stretch',
        background: getCategoryColour(pillar.title),
        borderRadius: 2,
      }} />

      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{
          ...titleStyle,
          color: getCategoryColour(pillar.title),
          marginBottom: print ? '1.5mm' : 6,
        }}>
          {pillar.title}
        </div>

        {pillar.hasEvidence ? (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {pillar.parameters.map((parameter) => (
              <AdiPillarParameterRow
                key={parameter.key}
                parameter={parameter}
                print={print}
              />
            ))}
          </div>
        ) : (
          <div style={{
            ...commentaryStyle,
            fontStyle: 'italic',
            color: MUTED,
            padding: print ? '1mm 0' : '4px 0',
          }}>
            No terminal result was published for this pillar.
          </div>
        )}

        {/* A pillar with no qualifying result carries no commercial sentence at
            all: the page prints its results and its overview row and stops. It
            never announces that a pillar has nothing worth saying. */}
        {pillar.commentary ? (
          <div style={{
            ...commentaryStyle,
            marginTop: print ? '1.5mm' : 6,
          }}>
            <InlineSeatGrades text={pillar.commentary} />
          </div>
        ) : null}
      </div>
    </div>
  );
}