import React from 'react';
import { REPORT_BRANDING, REPORT_PRINT_HEADER, REPORT_STRAPLINE, reportHeaderMetadata } from '@/components/report/reportPrintHeader';
import {
  REPORT_FONT_HEADING,
  REPORT_FONT_BODY,
  REPORT_TRACKING_HEADING,
  REPORT_LEADING_HEADING,
  REPORT_MASTHEAD_TITLE_LEAD,
  reportTypeSize,
} from '@/components/report/typography/reportTypography';
import { useStraplineLogoWidth } from '@/components/report/useStraplineLogoWidth';

/**
 * The shared first-page report masthead — identical for the Technical Report
 * and the Visual Report, on screen and in the exported PDF:
 *
 *   1. Sound Proof logo      matched 1:1 to the first strapline, centred
 *   2. Brand strapline       two uppercase positioning lines
 *   3. Small rule            short divider between the strapline and the title
 *   4. Report title          the document's main headline (header role)
 *   5. Project metadata      one smaller, calm line beneath the title
 *   6. Divider line          the header's own rule, closing the masthead
 *
 * The title is the only headline here: everything after it is section content.
 */
export default function ReportPrintHeader({
  title,
  project,
  meta,
  className = '',
  // How much presence the document's title carries. The consolidated Project
  // Report's opening page asks for 'lead': the title is set at the stronger
  // masthead size, and the branding above it — the rule between the strapline
  // and the title, and the space that closes the masthead — is given more room,
  // so the branding and the document's own title read as two clearly separate
  // statements rather than one crowded block. Every other report leaves this
  // unset and prints the standard masthead exactly as it always has.
  titlePresence = 'standard',
}) {
  const header = REPORT_PRINT_HEADER;
  const BRAND = REPORT_BRANDING;
  const { straplineRef, logoWidthPx } = useStraplineLogoWidth();
  // The logo is 1:1 with the FIRST strapline ("Professional Home Cinema
  // Engineering"), measured here and again at print time, so the two edges
  // always agree. Height stays proportional via the logo's fixed aspect ratio.
  // Until the measurement resolves, the branding spec's mm width applies.
  const logoStyle = logoWidthPx
    ? { width: `${logoWidthPx}px`, height: `${logoWidthPx / header.logoAspectRatio}px` }
    : undefined;
  const lead = titlePresence === 'lead';
  // REPORT-07B.4: the masthead carries the DOCUMENT TITLE, so it prints at the
  // one approved document-title size. The lead setting states the same size
  // (REPORT_MASTHEAD_TITLE_LEAD is that role's size) and differs only in the
  // space around the branding, so the document title never prints at two sizes.
  const titleSize = lead ? REPORT_MASTHEAD_TITLE_LEAD : reportTypeSize('documentTitle');
  const metaSize = reportTypeSize('caption');
  const ruleGapMm = lead ? 5.5 : 3;
  const titleGapMm = lead ? 3 : header.titleGapMm;
  const mastheadGapMm = lead ? 5 : header.bottomGapMm;
  // The project's own metadata line, unless the report supplies its own.
  const metaLine = meta || reportHeaderMetadata(project);

  return (
    <div className={`sound-proof-print-header ${className}`}>
      <style>{`
        .sound-proof-print-header {
          text-align: center; break-inside: avoid;
          padding-bottom: ${header.dividerGapMm}mm;
          border-bottom: 1px solid #DCDBD6; margin-bottom: ${mastheadGapMm}mm;
        }
        .sound-proof-print-header > img {
          width: ${BRAND.logoWidthMm}mm;
          height: ${BRAND.logoWidthMm / BRAND.logoAspectRatio}mm;
          max-width: none !important; object-fit: contain; display: block;
          margin: 0 auto ${BRAND.logoGapMm}mm !important;
        }
        .sound-proof-print-header > .sound-proof-print-header__strapline {
          font-family: ${REPORT_FONT_BODY} !important;
          font-size: ${BRAND.titleSizePt}pt !important; font-weight: ${BRAND.titleWeight} !important;
          letter-spacing: ${BRAND.titleTrackingEm}em !important; line-height: 1.25 !important;
          text-transform: uppercase !important; color: #1B1A1A !important; margin: 0 !important;
        }
        .sound-proof-print-header > .sound-proof-print-header__strapline--sub {
          font-size: ${BRAND.subSizePt}pt !important; font-weight: ${BRAND.subWeight} !important;
          letter-spacing: ${BRAND.subTrackingEm}em !important; color: #625143 !important;
          line-height: 1.25 !important; margin: ${BRAND.subGapMm}mm 0 0 0 !important;
        }
        .sound-proof-print-header > .sound-proof-print-header__rule {
          width: 17mm; height: 1px; background: #C1B6AD;
          margin: ${BRAND.separationMm}mm auto 3mm;
        }
        .sound-proof-print-header > .sound-proof-print-header__title {
          font-family: ${REPORT_FONT_HEADING} !important;
          font-size: ${titleSize} !important;
          font-weight: 400 !important; line-height: ${REPORT_LEADING_HEADING} !important;
          letter-spacing: ${REPORT_TRACKING_HEADING} !important;
          text-transform: uppercase !important; color: var(--brand-green, #213428) !important;
          margin: 0 0 ${header.titleGapMm}mm !important;
        }
        .sound-proof-print-header > .sound-proof-print-header__meta {
          font-family: ${REPORT_FONT_BODY} !important; font-size: ${metaSize} !important;
          letter-spacing: 0.05em !important; line-height: 1.4 !important;
          color: #625143; margin: 0; text-align: center;
        }
      `}</style>
      <img src={header.logoUrl} alt="Sound Proof" style={logoStyle} />
      <div className="sound-proof-print-header__strapline"><span ref={straplineRef} style={{ display: 'inline-block', whiteSpace: 'nowrap' }}>{REPORT_STRAPLINE.title}</span></div>
      <div className="sound-proof-print-header__strapline sound-proof-print-header__strapline--sub"><span style={{ display: 'inline-block', whiteSpace: 'nowrap' }}>{REPORT_STRAPLINE.sub}</span></div>
      <div className="sound-proof-print-header__rule" />
      <div className="sound-proof-print-header__title">{title}</div>
      {metaLine ? <div className="sound-proof-print-header__meta">{metaLine}</div> : null}
    </div>
  );
}