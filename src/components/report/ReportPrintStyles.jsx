import React from 'react';
import {
    REPORT_FONT_BODY,
    REPORT_SECTION_HEADING_GAP_PX,
    REPORT_SECTION_HEADING_GAP_PRINT,
} from '@/components/report/typography/reportTypography';

export default function ReportPrintStyles() {
    return (
        <style>{`
            @media print {
                /* Global typography: the shared report system sets the body
                   face for every element that does not declare its own family.
                   An element carrying an explicit font-family (the Didact Gothic
                   headings, the Didact Gothic body copy) keeps it, so a
                   heading is never flattened to the body face. */
                *:not([style*="font-family"]) {
                    font-family: ${REPORT_FONT_BODY} !important;
                }
                
                html, body {
                    height: auto !important;
                    overflow: visible !important;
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

                .overflow-hidden,
                [class~="overflow-hidden"] {
                    overflow: visible !important;
                }

                .flex-1,
                [class~="flex-1"] {
                    height: auto !important;
                    min-height: 0 !important;
                    max-height: none !important;
                }

                .plan-fitbox{
                  break-inside: avoid !important;
                  page-break-inside: avoid !important;
                  width: 186mm !important;
                  margin: 0 auto !important;
                }

                #pdf-room-plan,
                #pdf-room-plan-dims,
                #pdf-room-plan-positions {
                  break-inside: avoid !important;
                  page-break-inside: avoid !important;
                }

                .plan-fitbox > img{
                  display: block !important;
                  width: 100% !important;
                  height: auto !important;
                }

                #pdf-cover .rp22-param-card,
                #pdf-cover .rp22-seat-card {
                  min-height: 0 !important;
                  height: auto !important;
                }

                #pdf-cover .rp22-param-card-inner {
                  padding-top: 5mm !important;
                  padding-bottom: 5mm !important;
                }

                #pdf-cover .rp22-param-title {
                  margin-bottom: 1.5mm !important;
                }

                #pdf-cover .rp22-param-subtitle {
                  margin-bottom: 3mm !important;
                }

                #pdf-cover .rp22-param-divider {
                  margin: 3mm 0 !important;
                }

                #pdf-cover .rp22-param-value {
                  margin-top: 1mm !important;
                }

                #pdf-cover .rp22-cover-card {
                  padding-top: 9mm !important;
                  padding-bottom: 9mm !important;
                }

                #pdf-cover .rp22-cover-stack {
                  gap: 4mm !important;
                }

                /* ── One section-heading rhythm ────────────────────────────
                   Every Technical Report section heading carries the
                   data-report-section-heading marker and takes the gap below
                   it from ONE rule, declared at the very end of this
                   stylesheet so no component-level heading margin can outrank
                   it. The same gap is declared for the screen surface near the
                   top of the sheet, so the preview shows what the PDF carries. */

                html, body, #root, #__next {
                    background: #FFFFFF !important;
                }
                
                .min-h-screen {
                    background: #FFFFFF !important;
                    padding: 0 !important;
                }
                
                .print-root, .print-container, .print-only, section {
                    background: #FFFFFF !important;
                    box-shadow: none !important;
                    border: none !important;
                }

                #root, #__next, .min-h-screen, .screen-only, .print-only {
                    height: auto !important;
                    min-height: 0 !important;
                    overflow: visible !important;
                }

                body {
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }

                @page {
                    size: A4 portrait;
                    margin: 12mm;
                }

                .print-page-break-after {
                    break-after: page;
                    page-break-after: always;
                }
                .print-page-break-before {
                    break-before: page;
                    page-break-before: always;
                }
                
                .print-avoid-break {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                }
                
                .print-summary .print-avoid-break {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                }

                /* Strengthen parameter card integrity — never split a card across pages */
                .rp22-report .rp22-params-grid,
                .rp22-report [style*="grid-template-columns"] {
                    break-inside: auto;
                    page-break-inside: auto;
                    overflow: visible;
                }

                .rp22-report .rp22-card-wrap,
                .rp22-report .rp22-param-card,
                .rp22-report .rp22-seat-card,
                .rp22-report .print-avoid-break {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                    -webkit-column-break-inside: avoid !important;
                    overflow: visible !important;
                }

                .rp22-report .rp22-card-wrap > * {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                }
                
                .print-only .rounded-xl,
                .print-only .rounded-xl * {
                    overflow: visible !important;
                    max-height: none !important;
                }

                /* App-shell brand front matter — the dealer hero banner image
                   and the Artcoustic brand bar belong to the app chrome, never
                   to the Technical Report document. The report begins with its
                   own cover page, so no leading brand page is emitted. */
                [data-dealer-hero="true"],
                [data-brand-bar="true"] {
                    display: none !important;
                }

                .screen-only,
                .no-print,
                nav,
                header,
                aside,
                footer,
                .b44-sidebar,
                .b44-topbar,
                [class*="sidebar"],
                [class*="SideBar"],
                [class*="TopBar"],
                [class*="navbar"],
                [class*="NavBar"],
                [class*="toolbar"],
                [class*="ToolBar"],
                [class*="api"],
                [class*="Api"],
                #root > div > div:first-child {
                    display: none !important;
                }

                .app-shell-sidebar,
                [data-app-shell-sidebar="true"] {
                    display: none !important;
                    width: 0 !important;
                    height: 0 !important;
                    min-width: 0 !important;
                    overflow: hidden !important;
                }

                .app-shell-main {
                    display: block !important;
                    width: 100% !important;
                    min-width: 0 !important;
                    flex: none !important;
                }

                .print-only {
                    display: block !important;
                    width: 100% !important;
                }

                .print-root {
                    width: 100% !important;
                    margin: 0 !important;
                    padding: 0 !important;
                }
                
                .print-only .card,
                .print-only .card * {
                    overflow: visible !important;
                    max-height: none !important;
                }

                /* ── Print parameter pagination: 3 cards per page ── */
                .rp22-report .rp22-params-print-groups {
                    display: block !important;
                    gap: 0 !important;
                }
                .rp22-report .rp22-param-page {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                    display: flex;
                    flex-direction: column;
                    gap: 10mm;
                    box-sizing: border-box;
                    justify-content: center;
                    min-height: 311mm;
                }
                .rp22-report .rp22-param-page:first-child {
                    min-height: 294mm;
                }
                .rp22-report .rp22-param-page + .rp22-param-page {
                    break-before: page;
                    page-break-before: always;
                }

                /* Bass response graph pages — one full-width graph per printed page,
                   with the heading, legend and explanation kept with the graph. */
                .rp22-report .rp22-bass-graph-page {
                    break-before: page;
                    page-break-before: always;
                    break-inside: avoid;
                    page-break-inside: avoid;
                }
                .rp22-report .rp22-bass-graph-page svg {
                    width: 100% !important;
                    height: auto !important;
                }

                /* Override inline min-heights to fit 3 cards per page */
                .rp22-report .rp22-param-page .rp22-card-wrap > div,
                .rp22-report .rp22-param-page .rp22-card-wrap > div > div {
                    min-height: 0 !important;
                }

                /* Compact padding for print */
                .rp22-report .rp22-param-page .rp22-card-wrap > div > div {
                    padding-left: 5mm !important;
                    padding-right: 5mm !important;
                }
                .rp22-report .rp22-param-page .rp22-card-wrap > div > div:first-child {
                    padding-top: 2.5mm !important;
                    padding-bottom: 0 !important;
                }
                .rp22-report .rp22-param-page .rp22-card-wrap > div > div:nth-child(2) {
                    padding-top: 1mm !important;
                    padding-bottom: 0 !important;
                }
                .rp22-report .rp22-param-page .rp22-card-wrap > div > div:last-child {
                    padding-top: 0 !important;
                    padding-bottom: 2.5mm !important;
                }

                /* REPORT-07B.4R: the parameter card's description prints at the
                   approved body role (11pt / 1.4) from the card itself. The former
                   forced 8.5pt declaration is removed: a card's justification is body
                   copy, the page budget already measures it at that size, and an
                   overfull parameter page reflows through the continuation authority
                   rather than the type being shrunk below the approved hierarchy. */

                /* ── Technical Report redesigned parameter pages (Stage A) ── */
                .rp22-report .tech-params-print-groups {
                    display: block !important;
                    background: #F1F0EE !important;
                    padding: 0 !important;
                }

                .rp22-report .tech-param-page {
                    break-inside: auto !important;
                    page-break-inside: auto !important;
                    min-height: 268mm !important;
                    padding: 6mm 4mm 4mm 4mm !important;
                    box-sizing: border-box !important;
                    background: #F1F0EE !important;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }

                .rp22-report .tech-param-page--first {
                    min-height: 250mm !important;
                }

                /* Stage B — Technical Report overview & summary pages */
                .rp22-report .tech-overview-page,
                .rp22-report .tech-summary-page {
                    background: #F1F0EE !important;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }

                .rp22-report .tech-param-page:not(:last-child) {
                    break-after: page;
                    page-break-after: always;
                }

                /* ── Category banner ──
                   Every category run prints the same full-width banner — its
                   canonical name, bold, on its own section-identity colour —
                   with no second, smaller variant for a run that began on an
                   earlier page. The banner travels with its own cards, so it
                   can never be stranded at the foot of a page, and its
                   restrained height plus the reclaimed heading gap keep all
                   three cards inside the fixed A4 frame. */
                .rp22-report .tech-param-segment {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                }

                .rp22-report .tech-param-page--multi .tech-param-page__cards {
                    gap: 1.5mm !important;
                }

                .rp22-report .tech-param-page--multi .tech-param-card {
                    padding: 1.4mm 3mm !important;
                }

                .rp22-report .tech-param-category-banner {
                    padding: 0.7mm 3.5mm !important;
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                }

                .rp22-report .tech-param-card {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }

                /* Keep the ASDR scorecard and all recommendation cards on one print page
                   for the standard active-parameter set. If a larger scorecard must flow,
                   it may break only between complete category groups. */
                .rp22-report .tech-asdr-scorecard {
                    padding: 6mm 10mm 3mm 10mm !important;
                }

                .rp22-report .tech-asdr-categories {
                    break-inside: auto !important;
                    page-break-inside: auto !important;
                }

                .rp22-report .tech-asdr-category-section {
                    margin-bottom: 3mm !important;
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                }

                .rp22-report .tech-asdr-seating-summary {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                }

                .rp22-report .tech-asdr-recommendations {
                    margin-top: 2mm !important;
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                }

                .rp22-report .tech-asdr-recommendation-card {
                    padding: 3mm 4mm !important;
                }

                .rp22-report .tech-param-page,
                .rp22-report .tech-param-page * {
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }

                /* Seat-result pills are NOT resized here. Every printed pill takes
                   its physical box and type from the shared pill authority
                   (src/components/report/rp22PillAuthority.js), so a local rule
                   can no longer make the same level print at a second size. */
            }

            @media screen {
                .print-only { display: none !important; }
            }

            .screen-only { display: block; }

            /* ── The same section-heading rhythm on screen ─────────────────
               The gap below a marked section heading is declared in px for the
               preview, taken from the one shared authority, so the spacing the
               designer reviews is the spacing the exported PDF carries. */
            .rp22-report [data-report-section-heading="true"] {
                margin-bottom: ${REPORT_SECTION_HEADING_GAP_PX}px !important;
            }

            .print-root {
                background: #FFFFFF;
            }

            .print-container {
                width: 100%;
                max-width: 100%;
                margin: 0;
                padding: 0;
                font-family: 'Didact Gothic', 'Century Gothic', sans-serif;
            }

            .rp22-report .rp22-params-grid {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 10mm;
                align-items: start;
            }

            @media print {
                html, body {
                    height: auto !important;
                    overflow: visible !important;
                }

                .rp22-report,
                .rp22-report * {
                    overflow: visible !important;
                    max-height: none !important;
                }

                .rp22-report,
                .rp22-report .print-summary,
                .rp22-report .print-root,
                .rp22-report .print-pages,
                .rp22-report [class*="scroll"],
                .rp22-report [class*="Scroll"],
                .rp22-report [class*="container"],
                .rp22-report [class*="Container"] {
                    height: auto !important;
                    min-height: 0 !important;
                    max-height: none !important;
                    overflow: visible !important;
                    position: static !important;
                }

                .rp22-report .rp22-params-grid {
                    grid-template-columns: 1fr !important;
                    break-inside: auto;
                    page-break-inside: auto;
                }

                .rp22-report {
                    padding-bottom: 12mm;
                }

                .rp22-report .rp22-seat-card,
                .rp22-report .rp22-param-card {
                    height: auto !important;
                    min-height: 0 !important;
                    max-height: none !important;
                }

                .rp22-report .rp22-seat-card *,
                .rp22-report .rp22-param-card * {
                    max-height: none !important;
                }

                .rp22-report .card-content,
                .rp22-report .CardContent,
                .rp22-report [class*="CardContent"] {
                    height: auto !important;
                    min-height: 0 !important;
                }

                .rp22-report .rp22-cards-grid {
                    display: grid !important;
                    grid-template-columns: 1fr 1fr !important;
                    gap: 7mm 7mm !important;
                    align-items: start !important;
                    align-content: start !important;
                    grid-auto-rows: auto !important;
                }

                .rp22-report .rp22-card-wrap {
                    display: block !important;
                    width: 100% !important;
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                    -webkit-column-break-inside: avoid !important;
                }

                .rp22-report .rp22-param-card,
                .rp22-report .rp22-seat-card {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                    -webkit-column-break-inside: avoid !important;
                }

                .rp22-report .rp22-break-avoid {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                }

                .rp22-report .rp22-break-ok {
                    break-inside: auto !important;
                    page-break-inside: auto !important;
                }
            }

            .break-inside-avoid-page,
            .page-break-inside-avoid {
                break-inside: avoid !important;
                page-break-inside: avoid !important;
            }

            @media print {
                .break-inside-avoid-page,
                .page-break-inside-avoid {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                }

                .report-counts-dashboard {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                }
            }

            .rp22-report .rp22-param-card {
                border: 1.5px solid #D9D5CE;
                border-radius: 10px;
                background: #FFFFFF;
                box-shadow: none;
                overflow: visible;
                break-inside: avoid;
                page-break-inside: avoid;
                position: relative;
                display: flex;
                flex-direction: column;
            }

            .rp22-report .rp22-param-card-inner {
                padding: 5mm 7mm;
                flex: 1;
                display: flex;
                flex-direction: column;
            }

            .rp22-report .rp22-param-title {
                font-size: 11.5pt;
                font-weight: 700;
                line-height: 1.25;
                margin: 0 0 1.5mm 0;
                color: #1B1A1A;
            }

            .rp22-report .rp22-param-subtitle {
                font-size: 9pt;
                color: #3E4349;
                margin: 0 0 3mm 0;
                line-height: 1.4;
            }

            .rp22-report .rp22-param-divider {
                height: 1px;
                background: #EEEAE3;
                margin: 3mm 0;
            }

            .rp22-report .rp22-level-pill {
                position: absolute;
                right: 7mm;
                bottom: 7mm;
            }

            .rp22-report .rp22-param-content {
                flex: 1;
                font-size: 9.5pt;
                color: #3E4349;
                line-height: 1.5;
            }

            .rp22-report .rp22-param-value {
                font-size: 11pt;
                font-weight: 700;
                color: #1B1A1A;
                margin-top: 1mm;
            }

            @media print {
              /* ── Canonical block pagination contract ──────────────────────
                 A4 portrait with 12 mm page margins leaves 273 mm of usable
                 height. Every major report block is measured by
                 useReportBlockPagination before print and is kept atomic. */
              .rp22-report {
                padding-bottom: 0 !important;
              }

              .rp22-report .report-page-block {
                box-sizing: border-box !important;
                width: 100% !important;
                break-inside: avoid-page !important;
                page-break-inside: avoid !important;
                -webkit-column-break-inside: avoid !important;
                position: relative !important;
              }

              .rp22-report .report-page-block[data-report-page-start="true"],
              .rp22-report .report-force-new-page {
                break-before: page !important;
                page-break-before: always !important;
              }

              /* The cover is already the first printable block. Starting it with a
                 forced page break creates an orphan leading page in Chromium. */
              .rp22-report .report-page-block--cover[data-report-page-start="true"] {
                break-before: auto !important;
                page-break-before: auto !important;
              }

              .rp22-report .report-page-block--cover,
              .rp22-report .report-page-block--summary,
              .rp22-report .report-drawing-page {
                min-height: 272mm !important;
                height: 272mm !important;
                max-height: 272mm !important;
                overflow: hidden !important;
              }

              /* One page frame and one contain algorithm for every engineering drawing.
                 The content rectangle is fixed; media scales by the smaller width/height
                 ratio, keeps its aspect ratio, and is centred on both axes. */
              .rp22-report .report-drawing-page.standard-drawing-page {
                width: 100% !important;
                height: 272mm !important;
                padding: 8mm 10mm !important;
                box-sizing: border-box !important;
                display: grid !important;
                grid-template-rows: auto minmax(0, 1fr) !important;
                gap: 6mm !important;
                overflow: hidden !important;
                background: #FFFFFF !important;
              }

              .rp22-report .standard-drawing-page__header {
                height: auto !important;
                min-height: 18mm !important;
                display: flex !important;
                align-items: flex-start !important;
                justify-content: space-between !important;
                gap: 8mm !important;
                padding: 0 0 3mm 0 !important;
                border-bottom: 0.45mm solid #1B1A1A !important;
                box-sizing: border-box !important;
                overflow: hidden !important;
              }

              .rp22-report .standard-drawing-page__heading {
                min-width: 0 !important;
              }

              /* REPORT-07B.4R: a drawing sheet's title is a PAGE HEADING, so it takes
                 the approved page-heading role (18pt, weight 400, +0.08em tracking,
                 uppercase) instead of a local 16pt bold declaration. It is allowed to
                 wrap: the header row grows to fit it and the drawing keeps the rest of
                 the fixed content rectangle, so a long sheet title reflows the drawing
                 and is never clipped or shrunk. */
              .rp22-report .standard-drawing-page__title {
                font-family: var(--report-font-heading), 'Century Gothic', sans-serif !important;
                font-size: var(--report-page-heading-size) !important;
                font-weight: 400 !important;
                letter-spacing: 0.08em !important;
                line-height: 1.15 !important;
                text-transform: uppercase !important;
                color: #1B1A1A !important;
                white-space: normal !important;
              }

              .rp22-report .standard-drawing-page__project {
                margin-top: 1.5mm !important;
                font-size: var(--report-caption-size) !important;
                line-height: 1.2 !important;
                color: #625143 !important;
                white-space: nowrap !important;
              }

              .rp22-report .standard-drawing-page__metadata {
                flex: 0 0 auto !important;
                display: flex !important;
                justify-content: flex-end !important;
                gap: 7mm !important;
                text-align: right !important;
              }

              .rp22-report .standard-drawing-page__metadata > div {
                display: flex !important;
                flex-direction: column !important;
                gap: 0.8mm !important;
              }

              .rp22-report .standard-drawing-page__metadata span {
                font-size: var(--report-caption-size) !important;
                line-height: 1.2 !important;
                color: #625143 !important;
                text-transform: uppercase !important;
                letter-spacing: 0.04em !important;
              }

              .rp22-report .standard-drawing-page__metadata strong {
                font-size: var(--report-table-content-size) !important;
                line-height: 1.2 !important;
                color: #1B1A1A !important;
                white-space: nowrap !important;
              }

              .rp22-report .standard-drawing-page__frame {
                width: 100% !important;
                height: 100% !important;
                min-width: 0 !important;
                min-height: 0 !important;
                box-sizing: border-box !important;
                border: 0.25mm solid #D9D5CE !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                overflow: hidden !important;
                break-inside: avoid-page !important;
                page-break-inside: avoid !important;
              }

              .rp22-report .standard-drawing-page__content {
                width: 100% !important;
                height: 100% !important;
                min-width: 0 !important;
                min-height: 0 !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                overflow: hidden !important;
              }

              /* The PDF rasteriser paints the whole image box. Constrain both
                 axes but let the intrinsic ratio size the box itself. */
              .rp22-report .standard-drawing-page__image {
                display: block !important;
                flex: none !important;
                width: auto !important;
                height: auto !important;
                max-width: 100% !important;
                max-height: 100% !important;
                margin: auto !important;
                object-fit: contain !important;
                object-position: center center !important;
              }

              .rp22-report .standard-drawing-page__content > :not(.standard-drawing-page__image) {
                width: 100% !important;
                max-width: 100% !important;
                max-height: 100% !important;
                margin: auto !important;
                overflow: hidden !important;
              }

              .rp22-report .standard-drawing-page__content svg {
                display: block !important;
                width: 100% !important;
                height: auto !important;
                max-width: 100% !important;
                max-height: 100% !important;
                margin: auto !important;
                object-fit: contain !important;
              }

              /* REPORT-09B: the report's print-wide "overflow: visible" must not undo the
                 approved artwork crop, which is the nested drawing's own clipped box.
                 Artwork that declares its own overflow keeps it. */
              .rp22-report #pdf-elevation-front svg svg:not([style*="overflow"]),
              .rp22-report #pdf-elevation-left svg svg:not([style*="overflow"]),
              .rp22-report #pdf-elevation-right svg svg:not([style*="overflow"]) {
                overflow: hidden !important;
              }

              .rp22-report #pdf-elevation-front .standard-drawing-page__content > div,
              .rp22-report #pdf-elevation-left .standard-drawing-page__content > div,
              .rp22-report #pdf-elevation-right .standard-drawing-page__content > div {
                padding: 0 !important;
                background: #FFFFFF !important;
              }

              .rp22-report #pdf-elevation-left button,
              .rp22-report #pdf-elevation-right button {
                display: none !important;
              }

              .rp22-report #pdf-screen-wall-construction .standard-drawing-page__content > div,
              .rp22-report #pdf-screen-wall-construction svg {
                width: 100% !important;
                height: 100% !important;
              }

              .rp22-report .tech-param-report-heading {
                flex: 0 0 auto !important;
                margin: 0 0 1mm 0 !important;
              }

              /* REPORT-07: the title's family, size, weight, tracking and leading
                 are stated once, by the canonical report typography block below
                 (page-heading role). This rule carries only the brand colour, so
                 no second set of type values can compete with the authority. */
              .rp22-report .tech-param-report-title {
                color: #213428 !important;
              }

              .rp22-report .tech-param-report-subtitle {
                margin-top: 0.5mm !important;
                color: #625143 !important;
                font-size: var(--report-caption-size) !important;
                letter-spacing: 0.08em !important;
                text-transform: uppercase !important;
              }

              /* The three-card parameter frame keeps the same content budget.
                 The group heading's canonical gap (4.8 mm) is reclaimed to
                 within 0.1 mm from the frame's own padding (3 mm top and
                 2.5 mm bottom, both empty space above and below the cards),
                 so no card can be pushed out of the page. */
              .rp22-report .tech-param-page,
              .rp22-report .tech-param-page--first {
                min-height: 272mm !important;
                height: 272mm !important;
                max-height: 272mm !important;
                padding: 0.8mm 2.5mm 0 2.5mm !important;
                overflow: hidden !important;
                break-inside: avoid-page !important;
                page-break-inside: avoid !important;
              }

              .rp22-report .tech-param-page__cards {
                min-height: 0 !important;
                justify-content: flex-start !important;
                gap: 2mm !important;
              }

              .rp22-report .tech-param-page__cards > div,
              .rp22-report .tech-param-page__cards .tech-param-card {
                break-inside: avoid-page !important;
                page-break-inside: avoid !important;
                -webkit-column-break-inside: avoid !important;
              }

              /* Oversize is diagnostic only. Drawings and three-card parameter
                 groups use fixed A4 frames after their contents are fitted. */
              .rp22-report [data-report-block-oversize="true"] {
                outline: none !important;
              }

              #pdf-cover,
              #pdf-room-parameters,
              #pdf-seat-parameters,
              #pdf-room-plan,
              #pdf-room-plan-dims,
              #pdf-room-plan-positions {
                zoom: 1 !important;
              }
            }

            @media print {
              .rp22-report .rp22-card-wrap,
              .rp22-report .print-avoid-break {
                break-inside: avoid !important;
                page-break-inside: avoid !important;
              }

              .rp22-report .rp22-param-card,
              .rp22-report .rp22-seat-card {
                break-inside: avoid !important;
                page-break-inside: avoid !important;
              }

              .rp22-report .rp22-param-card,
              .rp22-report .rp22-seat-card,
              .rp22-report .rp22-param-card *,
              .rp22-report .rp22-seat-card * {
                  overflow: visible !important;
                  max-height: none !important;
              }
              }

              /* ── Canonical report typography ──────────────────────────────
                 The Technical Report consumes the shared typography system
                 (mounted by the report root as <ReportTypographyStyles />).
                 The page frames here are fixed-height, so where a frame
                 cannot carry the canonical size it keeps a smaller size but
                 the same family, tracking, case and hierarchy. */
              .rp22-report .standard-drawing-page__title,
              .rp22-report .tech-param-report-title {
              font-family: var(--report-font-heading) !important;
              font-weight: 300 !important;
              letter-spacing: var(--report-heading-tracking) !important;
              line-height: var(--report-heading-leading) !important;
              text-transform: uppercase !important;
              }

              .rp22-report .standard-drawing-page__title {
              font-size: var(--report-header-size) !important;
              }

              .rp22-report .tech-param-report-title {
              font-size: var(--report-page-heading-size) !important;
              }

              .rp22-report .tech-param-report-subtitle,
              .rp22-report .standard-drawing-page__metadata span {
              font-family: var(--report-font-body) !important;
              letter-spacing: var(--report-heading-tracking) !important;
              line-height: var(--report-heading-leading) !important;
              text-transform: uppercase !important;
              }

              .rp22-report .rp22-param-subtitle,
              .rp22-report .rp22-param-content,
              .rp22-report .standard-drawing-page__project {
              font-family: var(--report-font-body) !important;
              letter-spacing: var(--report-body-tracking) !important;
              line-height: var(--report-body-leading) !important;
              text-transform: none !important;
              }

              /* ── Canonical section-heading rhythm (authoritative) ─────────
                 ONE gap below every Technical Report section heading: the
                 page-1 RP22 and RP23 intros, the Project & System Overview,
                 RP22 Performance Summary and Design Rating headings, the
                 parameter group heading, the bass graph headings and the About
                 Sound Proof heading. Declared last in this stylesheet, in its
                 own print block, so it outranks every earlier heading margin —
                 the compact ones included. A marked heading is also a document
                 heading, so the chrome rule that hides header elements never
                 swallows one. */
              @media print {
                .rp22-report [data-report-section-heading="true"] {
                  margin-bottom: ${REPORT_SECTION_HEADING_GAP_PRINT} !important;
                }

                /* A marked heading that happens to be a header element is a
                   document heading, not app chrome: the chrome-hiding rule
                   above must not swallow it. Every other marked heading keeps
                   its own display, so no heading row is flattened. */
                .rp22-report header[data-report-section-heading="true"] {
                  display: block !important;
                }

                /* Where a divider line follows the heading, the line takes the
                   same gap above it as the copy takes below it. */
                .rp22-report .rp22-bass-graph-page > header {
                  padding-bottom: ${REPORT_SECTION_HEADING_GAP_PRINT} !important;
                }
              }
              `}</style>
              );
              }