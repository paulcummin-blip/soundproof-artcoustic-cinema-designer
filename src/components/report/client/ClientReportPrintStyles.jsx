/**
 * ClientReportPrintStyles
 * -----------------------
 * Scoped print styles for the Client Visual Report PDF export.
 *
 * The print layout uses three explicit document regions per page:
 *   1. Header  (page 1 only — logo, title, project meta)
 *   2. Drawing (heading + SVG — SVG scales via CSS to fill the region)
 *   3. Result  (level badge, label, explanation, supporting text)
 *
 * The SVG is the primary scaling authority. It scales via CSS
 * (width:100%; height:100%; preserveAspectRatio) to fill the drawing
 * region — no JS transform on the whole card.
 *
 * Uses scoped classes:
 *   client-report-screen-only  — visible on screen, hidden in print
 *   client-report-print-only   — hidden on screen, visible in print
 *   client-report-page         — one A4 page wrapper
 *   client-report-page__header / __screen-visual / __print-content
 */

import React from "react";
import {
  buildReportTypographyCss,
  REPORT_PROFILES,
  REPORT_TRACKING_HEADING,
  REPORT_LEADING_HEADING,
  reportTypeSize,
} from "@/components/report/typography/reportTypography";
import { REPORT_BRANDING, reportBrandingPx } from '@/components/report/reportPrintHeader';

export default function ClientReportPrintStyles() {
  return (
    <style>{`
      /* ── First-page masthead — the report's own first page header. Shown on
         screen and in the PDF alike, with the logo and both straplines taking
         the one shared branding spec (REPORT_BRANDING / reportBrandingPx), so
         every report surface opens the same way. ── */
      .client-report-page__header {
        text-align: center;
        padding-bottom: 4mm;
        border-bottom: 1px solid #DCDBD6;
        margin-bottom: 6mm;
      }

      .client-report-page__header img {
        width: ${REPORT_BRANDING.logoWidthMm}mm;
        max-width: 100%;
        height: auto;
        object-fit: contain;
        display: block;
        margin: 0 auto ${REPORT_BRANDING.logoGapMm}mm;
      }

      /* The two brand positioning lines the Technical Report cover carries,
         above the small rule and the report headline. The first line is the
         block's width authority; the second sits smaller and lighter. */
      .client-report-page__header-strapline {
        font-size: ${reportBrandingPx.titleSize}px;
        font-weight: 600;
        letter-spacing: ${REPORT_BRANDING.titleTrackingEm}em;
        line-height: 1.25;
        text-transform: uppercase;
        color: #1B1A1A;
        font-family: "Didact Gothic", "Century Gothic", sans-serif;
        margin: 0;
      }

      .client-report-page__header-strapline--sub {
        font-size: ${reportBrandingPx.subSize}px;
        font-weight: ${REPORT_BRANDING.subWeight};
        letter-spacing: ${REPORT_BRANDING.subTrackingEm}em;
        line-height: 1.25;
        color: #625143;
        margin-top: ${reportBrandingPx.subGap}px;
      }

      .client-report-page__header-rule {
        width: 64px;
        height: 1px;
        background-color: #C1B6AD;
        margin: ${reportBrandingPx.separation}px auto 11px;
      }

      /* The report title is the masthead's headline — the same treatment the
         Technical Report gives "RP22 Compliance Report", at the one approved
         DOCUMENT TITLE size (REPORT-07B.4). */
      .client-report-page__header-title {
        font-size: ${reportTypeSize('documentTitle')};
        font-weight: 400;
        color: #213428;
        font-family: "Didact Gothic", "Century Gothic", sans-serif;
        text-transform: uppercase;
        letter-spacing: ${REPORT_TRACKING_HEADING};
        line-height: ${REPORT_LEADING_HEADING};
        margin: 0 0 2mm 0;
      }

      /* Project metadata — one calm, centred, secondary line under the headline. */
      .client-report-page__header-meta {
        font-size: ${REPORT_PROFILES.a4.meta};
        color: #625143;
        font-family: "Didact Gothic", "Century Gothic", sans-serif;
        letter-spacing: 0.05em;
        line-height: 1.4;
        text-align: center;
        margin-top: 1mm;
      }

      .client-report-page__header-meta span {
        white-space: nowrap;
      }

      /* ── Screen: hide print-only elements ── */
      .client-report-print-only {
        display: none !important;
      }

      /* ── Screen: spacing between pages ── */
      .client-report-page + .client-report-page {
        margin-top: 24px;
      }

      /* ── Top-spacing grid ────────────────────────────────────────────────
         ONE top grid for every client-facing page, on screen and on paper: the
         first page's masthead and every continuation page's heading region begin
         the same distance below the page frame's top line, so page 1's opening
         spread and every Visual page that follows it start on the same line. ── */
      .client-report-page {
        padding-top: var(--client-report-top-grid, 6mm);
        box-sizing: border-box;
      }

      /* ── Pre-print measurement phase: body class added before window.print() ── */
      body.client-report-printing {
        background: #FFFFFF !important;
      }

      body.client-report-printing .client-report-screen-only {
        display: none !important;
      }

      body.client-report-printing .client-report-print-only {
        display: block !important;
      }

      body.client-report-printing .client-report-page__header.client-report-print-only {
        display: block !important;
      }

      body.client-report-printing .client-report-print-root {
        display: block !important;
      }

      /* Hide app sidebar during client report print */
      body.client-report-printing aside {
        display: none !important;
      }

      /* ── Print layout rules (active during measurement AND print) ── */
      body.client-report-printing .client-report-page {
        width: 186mm !important;
        height: 271mm !important;
        min-height: 271mm !important;
        box-sizing: border-box !important;
        /* Top-spacing grid — kept identical to the @media print block below. */
        padding-top: var(--client-report-top-grid, 6mm) !important;
        display: grid !important;
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto 1fr;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
        page-break-after: always;
        break-after: page;
        overflow: hidden !important;
        position: relative;
        background: #FFFFFF !important;
      }

      body.client-report-printing .client-report-page:last-child {
        page-break-after: auto !important;
        break-after: auto !important;
      }

      /* ── Pages with no printable composition ──────────────────────────────
         A report page the wrapper cannot compose for paper (for example a
         screen-only summary) carries no content on the printed page. Left in
         the print layout it would print as an empty A4 shell — a blank page.
         It is removed from the print layout entirely; the on-screen report is
         unaffected and the page still appears there. */
      body.client-report-printing .client-report-page--no-print {
        display: none !important;
      }

      /* ── Header (first page only) ── */
      body.client-report-printing .client-report-page__header {
        grid-row: 1;
        align-self: start;
        max-height: none;
        overflow: visible;
        padding-bottom: 0;
        border-bottom: 0;
        margin-bottom: 0;
      }

      body.client-report-printing .client-report-page__header img {
        width: ${REPORT_BRANDING.logoWidthMm}mm;
        max-width: 100%;
        height: auto;
        object-fit: contain;
        margin-bottom: ${REPORT_BRANDING.logoGapMm}mm;
        margin-left: auto;
        margin-right: auto;
        display: block;
      }

      body.client-report-printing .client-report-page__header-title {
        font-size: 15pt;
        font-weight: 600;
        color: #213428;
        font-family: "Didact Gothic", "Century Gothic", sans-serif;
        margin: 0 0 1.5mm 0;
        letter-spacing: 0.01em;
      }

      body.client-report-printing .client-report-page__header-meta {
        font-size: 9pt;
        color: #625143;
        font-family: "Didact Gothic", "Century Gothic", sans-serif;
        line-height: 1.5;
      }

      body.client-report-printing .client-report-page__header-meta span {
        white-space: nowrap;
      }

      /* ── Screen visual — hidden in print ── */
      body.client-report-printing .client-report-page__screen-visual {
        display: none !important;
      }

      /* ── Print content — flex column: heading, drawing, result ── */
      /* REPORT-05B.1: the page's one column is its printable width, and a drawing wider than
         it is scaled down to it (aspect ratio kept), never allowed to widen the column. The
         media rules use :where(), so any drawing that sizes itself keeps its own sizing. */
      :where(body.client-report-printing .client-report-page__print-content) :where(svg, img) {
        max-width: 100%;
      }
      :where(body.client-report-printing .client-report-page__print-content) img {
        height: auto;
      }

      body.client-report-printing .client-report-page__print-content {
        min-width: 0;
        grid-row: 2;
        display: flex !important;
        flex-direction: column;
        min-height: 0;
        width: 100%;
        height: 100%;
      }

      /* ── Heading region ── */
      body.client-report-printing .client-report-print-heading {
        flex-shrink: 0;
        padding-bottom: 3mm;
      }

      body.client-report-printing .client-report-print-heading__title {
        margin: 0;
        font-size: var(--report-page-heading-size);
        font-weight: 300;
        color: #213428;
        letter-spacing: 0.01em;
        font-family: "Didact Gothic", "Century Gothic", sans-serif;
      }

      body.client-report-printing .client-report-print-heading__subtitle {
        margin: 2mm 0 0 0;
        font-size: 9pt;
        color: #625143;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        font-family: "Didact Gothic", "Century Gothic", sans-serif;
        text-align: left;
        overflow-wrap: break-word;
        word-break: break-word;
        max-width: 100%;
      }

      /* The first-page Design Summary heading is centred so it sits in line with
         the centred report masthead above it. Every other section heading keeps
         its left alignment. Typography, tracking, colour and spacing are
         unchanged — only its horizontal position on the page. */
      body.client-report-printing .client-report-print-heading--centered {
        text-align: center;
      }

      /* ── Drawing region — capped illustration height (REPORT-06) ──
         A parameter illustration occupies at most 55% of the printable
         content area, so the result, its supporting detail and the product
         justification beneath it always have room. The drawing keeps its own
         aspect ratio and stays centred inside that box: the space it gives up
         is simply not used, so no geometry, dimension or label is ever
         stretched, cropped or clipped to make it fit. */
      body.client-report-printing .client-report-print-drawing {
        flex: 1 1 auto;
        max-height: 55%;
        min-height: 0;
        display: flex !important;
        align-items: center;
        justify-content: center;
        width: 100%;
      }

      /* A result stack, not an illustration (the P14/P18 page), keeps the
         height its own content needs and is never capped. */
      body.client-report-printing .client-report-print-drawing--flow {
        flex: 0 0 auto;
        max-height: none;
      }

      body.client-report-printing .client-report-print-svg {
        width: 100%;
        height: 100%;
        max-width: 100%;
        max-height: 100%;
      }

      /* ── Support region — content-sized, sits between drawing and result ── */
      body.client-report-printing .client-report-print-support {
        flex-shrink: 0;
        display: flex !important;
        flex-direction: column;
        align-items: center;
        width: 100%;
        box-sizing: border-box;
        margin-bottom: 4mm;
      }

      /* A page whose support region IS its content (Per-Seat Performance) takes
         the page's remaining height instead of overflowing it. The seat cards
         are laid out by their own layout authority; this only gives them the
         room the page has left, which the heading and the splitter above already
         budgeted. Nothing is scaled: the cards keep their approved size. */
      body.client-report-printing .client-report-print-support--content {
        flex: 1 1 auto;
        min-height: 0;
        justify-content: flex-start;
      }

      /* ── Product note — the page's last block ──
         REPORT-08D. The illustrated page is a fixed A4 height, and this note is
         its final block. It used to be the only item in that column that could
         shrink, so a longer note was compressed below the height its own text
         needs: the last line's descenders were cut by the note's own box while
         the page still showed white space beneath it. The note now keeps the
         height its content needs, and the drawing region above it gives up the
         space instead, so nothing is clipped and no type, page or guard changes. */
      body.client-report-printing .client-report-print-product {
        flex: 0 0 auto;
        overflow: visible;
      }

      /* ── Result region — sits directly beneath the drawing ── */
      body.client-report-printing .client-report-print-result {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 12px 16px;
        background: #F1F0EE;
        border-radius: 8px;
        border-width: 1px;
        border-style: solid;
        margin-top: 3mm;
        width: 100%;
        box-sizing: border-box;
      }

      body.client-report-printing .client-report-print-result__badge {
        width: 40px;
        height: 40px;
        border-radius: 6px;
        border-width: 2px;
        border-style: solid;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 14pt;
        font-weight: 700;
        font-family: "Didact Gothic", "Century Gothic", sans-serif;
        flex-shrink: 0;
      }

      body.client-report-printing .client-report-print-result__content {
        flex: 1;
      }

      body.client-report-printing .client-report-print-result__label {
        font-size: 12pt;
        font-weight: 600;
        color: #213428;
        margin-bottom: 2mm;
      }

      body.client-report-printing .client-report-print-result__explanation {
        font-size: 10pt;
        color: #3E4349;
        line-height: 1.4;
        margin-bottom: 2mm;
      }

      body.client-report-printing .client-report-print-result__supporting {
        font-size: 9pt;
        color: #625143;
      }

      body.client-report-printing .client-report-page,
      body.client-report-printing .client-report-page * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }

      /* ── Print media query ── */
      @media print {
        @page {
          size: A4 portrait;
          margin: 12mm;
        }

        body {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          background: #FFFFFF !important;
        }

        /* Hide screen-only elements */
        .client-report-screen-only {
          display: none !important;
        }

        /* Show print-only elements */
        .client-report-print-only {
          display: block !important;
        }

        /* Header: block (overrides generic print-only block) */
        .client-report-page__header.client-report-print-only {
          display: block !important;
        }

        /* Hide app sidebar, nav */
        aside,
        nav {
          display: none !important;
        }

        /* Reset root layout constraints */
        html,
        body,
        #root {
          height: auto !important;
          overflow: visible !important;
          background: #FFFFFF !important;
        }

        main,
        main * {
          overflow: visible !important;
          max-height: none !important;
        }

        main {
          display: block !important;
          height: auto !important;
          min-height: 0 !important;
        }

        .overflow-hidden {
          overflow: visible !important;
        }

        .flex-1 {
          height: auto !important;
          min-height: 0 !important;
          max-height: none !important;
        }

        .min-h-screen {
          min-height: 0 !important;
          padding: 0 !important;
          background: #FFFFFF !important;
        }

        /* Reset client report root */
        .client-report-root {
          min-height: 0 !important;
          background: #FFFFFF !important;
        }

        /* Reset body container — remove screen styling */
        .client-report-body {
          padding: 0 !important;
          max-width: none !important;
          margin: 0 !important;
          background: #FFFFFF !important;
        }

        /* Remove screen spacing between pages */
        .client-report-page + .client-report-page {
          margin-top: 0 !important;
        }

        /* ── A4 page frame ── */
        .client-report-page {
          width: 186mm !important;
          height: 271mm !important;
          min-height: 271mm !important;
          box-sizing: border-box !important;
          /* Top-spacing grid — kept identical to the measurement block above. */
          padding-top: var(--client-report-top-grid, 6mm) !important;
          display: grid !important;
          grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto 1fr;
          break-inside: avoid !important;
          page-break-inside: avoid !important;
          page-break-after: always;
          break-after: page;
          overflow: hidden !important;
          position: relative;
          background: #FFFFFF !important;
        }

        .client-report-page:last-child {
          page-break-after: auto !important;
          break-after: auto !important;
        }

        /* ── Pages with no printable composition ──────────────────────────
           A page with no printable content is dropped from the print layout,
           so the export never contains its empty page shell as a blank page. */
        .client-report-page--no-print {
          display: none !important;
        }

        /* ── Header (first page only) ── */
        .client-report-page__header {
          grid-row: 1;
          align-self: start;
          max-height: none;
          overflow: visible;
          padding-bottom: 0;
          border-bottom: 0;
          margin-bottom: 0;
        }

        .client-report-page__header img {
          width: ${REPORT_BRANDING.logoWidthMm}mm;
          max-width: 100%;
          height: auto;
          object-fit: contain;
          margin-bottom: ${REPORT_BRANDING.logoGapMm}mm;
          margin-left: auto;
          margin-right: auto;
          display: block;
        }

        .client-report-page__header-title {
          font-size: 15pt;
          font-weight: 600;
          color: #213428;
          font-family: "Didact Gothic", "Century Gothic", sans-serif;
          margin: 0 0 1.5mm 0;
          letter-spacing: 0.01em;
        }

        .client-report-page__header-meta {
          font-size: 9pt;
          color: #625143;
          font-family: "Didact Gothic", "Century Gothic", sans-serif;
          line-height: 1.5;
        }

        .client-report-page__header-meta span {
          white-space: nowrap;
        }

        /* ── Screen visual — hidden in print ── */
        .client-report-page__screen-visual {
          display: none !important;
        }

        /* ── Print content — flex column: heading, drawing, result ── */
        /* REPORT-05B.1: same printable-width rule as the measurement layout above. */
        :where(.client-report-page__print-content) :where(svg, img) {
          max-width: 100%;
        }
        :where(.client-report-page__print-content) img {
          height: auto;
        }

        .client-report-page__print-content {
          min-width: 0;
          grid-row: 2;
          display: flex !important;
          flex-direction: column;
          min-height: 0;
          width: 100%;
          height: 100%;
        }

        /* ── Heading region ── */
        .client-report-print-heading {
          flex-shrink: 0;
          padding-bottom: 2mm;
        }

        .client-report-print-heading__title {
          margin: 0;
          font-size: var(--report-page-heading-size);
          font-weight: 300;
          color: #213428;
          letter-spacing: 0.01em;
          font-family: "Didact Gothic", "Century Gothic", sans-serif;
        }

        .client-report-print-heading__subtitle {
          margin: 2mm 0 0 0;
          font-size: 9pt;
          color: #625143;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          font-family: "Didact Gothic", "Century Gothic", sans-serif;
          text-align: left;
          overflow-wrap: break-word;
          word-break: break-word;
          max-width: 100%;
        }

        /* The first-page Design Summary heading is centred so it sits in line
           with the centred report masthead above it. Every other section heading
           keeps its left alignment. */
        .client-report-print-heading--centered {
          text-align: center;
        }

        /* ── Drawing region — capped illustration height (REPORT-06) ──
           Same 55% cap as the screen composition, so the printed page and the
           preview agree: illustration above, result and product justification
           beneath, nothing stretched and nothing clipped. */
        .client-report-print-drawing {
          flex: 1 1 auto;
          max-height: 55%;
          min-height: 0;
          display: flex !important;
          align-items: center;
          justify-content: center;
          width: 100%;
        }

        /* A result stack, not an illustration (the P14/P18 page), keeps the
           height its own content needs and is never capped. */
        .client-report-print-drawing--flow {
          flex: 0 0 auto;
          max-height: none;
        }

        .client-report-print-svg {
          width: 100%;
          height: 100%;
          max-width: 100%;
          max-height: 100%;
        }

        /* ── Support region — content-sized, sits between drawing and result ── */
        .client-report-print-support {
          flex-shrink: 0;
          display: flex !important;
          flex-direction: column;
          align-items: center;
          width: 100%;
          box-sizing: border-box;
          margin-bottom: 4mm;
        }

        /* A page whose support region IS its content (Per-Seat Performance). */
        .client-report-print-support--content {
          flex: 1 1 auto;
          min-height: 0;
          justify-content: flex-start;
        }

        /* ── Product note — the page's last block (REPORT-08D) ── */
        .client-report-print-product {
          flex: 0 0 auto;
          overflow: visible;
        }

        /* ── Result region — sits directly beneath the drawing ── */
        .client-report-print-result {
          flex-shrink: 0;
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 12px 16px;
          background: #F1F0EE;
          border-radius: 8px;
          border-width: 1px;
          border-style: solid;
          margin-top: 3mm;
          width: 100%;
          box-sizing: border-box;
        }

        .client-report-print-result__badge {
          width: 40px;
          height: 40px;
          border-radius: 6px;
          border-width: 2px;
          border-style: solid;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 14pt;
          font-weight: 700;
          font-family: "Didact Gothic", "Century Gothic", sans-serif;
          flex-shrink: 0;
        }

        .client-report-print-result__content {
          flex: 1;
        }

        .client-report-print-result__label {
          font-size: 12pt;
          font-weight: 600;
          color: #213428;
          margin-bottom: 2mm;
        }

        .client-report-print-result__explanation {
          font-size: 10pt;
          color: #3E4349;
          line-height: 1.4;
          margin-bottom: 2mm;
        }

        .client-report-print-result__supporting {
          font-size: 9pt;
          color: #625143;
        }

        /* ── Preserve approved fonts and colours ── */
        * {
          font-family: "Didact Gothic", "Century Gothic", sans-serif !important;
        }

        .client-report-page__header-title,
        .client-report-print-heading__title,
        .client-report-print-result__badge,
        h1,
        h2,
        h3 {
          font-family: var(--report-font-heading), "Century Gothic", sans-serif !important;
        }

        /* Ensure backgrounds and colours print exactly */
        .client-report-page,
        .client-report-page * {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
      }

      /* ── Canonical report typography ─────────────────────────────────
         Every family and type ratio in the Visual Report comes from the
         shared typography system. This block is the last word on type:
         it outranks the layout rules above on specificity, so headings
         are Didact Gothic and body copy is
         Didact Gothic, at the fixed title / header / subheader / body
         relationship. */
${buildReportTypographyCss({ scope: ".client-report-page", profile: "a4", prefix: "body.client-report-printing " })}

      /* ── The role table is the last word on printed type ────────────────
         REPORT-07B.4: every printed role on this surface states its APPROVED
         size through the shared role tokens, so the document title, page
         headings, section headings, body copy, captions and the emphasised
         result print at the same physical size here as they do on the Technical
         Report's own pages. No rule below states a point size of its own. */
      body.client-report-printing .client-report-page .client-report-page__header-title {
        font-family: var(--report-font-heading) !important;
        font-size: var(--report-document-title-size) !important;
        font-weight: 400 !important;
        letter-spacing: var(--report-heading-tracking) !important;
        line-height: var(--report-heading-leading) !important;
        text-transform: uppercase !important;
        color: #213428 !important;
      }

      /* A page's own heading — "PROJECT SUMMARY", "ADI DESIGN HIGHLIGHTS", every
         RP22 category page. One role, one size, on every page. */
      body.client-report-printing .client-report-page .client-report-print-heading__title {
        font-family: var(--report-font-heading) !important;
        font-size: var(--report-page-heading-size) !important;
        font-weight: 400 !important;
        letter-spacing: var(--report-heading-tracking) !important;
        line-height: var(--report-heading-leading) !important;
        text-transform: uppercase !important;
        color: #213428 !important;
      }

      /* A result block's label is a section heading, exactly like the Design
         Intent and performance-pillar headings it sits beside. */
      body.client-report-printing .client-report-page .client-report-print-result__label {
        font-family: var(--report-font-heading) !important;
        font-size: var(--report-section-heading-size) !important;
        font-weight: 400 !important;
        letter-spacing: var(--report-heading-tracking) !important;
        line-height: var(--report-heading-leading) !important;
        text-transform: uppercase !important;
        color: #213428 !important;
      }

      /* The one emphasised number on a result block. */
      body.client-report-printing .client-report-page .client-report-print-result__badge {
        font-family: var(--report-font-heading) !important;
        font-size: var(--report-key-result-size) !important;
        font-weight: 700 !important;
      }

      /* Secondary labels, metadata and supporting lines — one caption role. */
      body.client-report-printing .client-report-page .client-report-print-heading__subtitle,
      body.client-report-printing .client-report-page .client-report-page__header-meta,
      body.client-report-printing .client-report-page .client-report-print-result__supporting {
        font-family: var(--report-font-body) !important;
        font-size: var(--report-caption-size) !important;
        letter-spacing: var(--report-body-tracking) !important;
        line-height: 1.35 !important;
        text-transform: none !important;
      }

      /* Engineering commentary and explanation — body copy, the same size as
         every other paragraph in the report. */
      body.client-report-printing .client-report-page .client-report-print-result__explanation {
        font-family: var(--report-font-body) !important;
        font-size: var(--report-body-size) !important;
        letter-spacing: var(--report-body-tracking) !important;
        line-height: var(--report-body-leading) !important;
        text-transform: none !important;
      }
    `}</style>
  );
}