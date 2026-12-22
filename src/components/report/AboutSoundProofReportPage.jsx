/**
 * AboutSoundProofReportPage
 * -------------------------
 * Shared closing page for the Visual Report and Technical Report.
 * Renders the canonical "About Sound Proof" content from PublicationContent.
 * Falls back to the application default if no custom content is published.
 *
 * Print-safe: the parent wrapper provides the page frame and page-break
 * rules. This component fills the available space with the content.
 *
 * MANDATORY closing page of both reports, and always print-ready. The copy it
 * renders comes from a single authority (aboutSoundProofCopy): the published
 * copy when it says something, otherwise the built-in copy bundled with the app.
 * The fallback is available synchronously, so the page always has complete copy
 * to print — it is never blank, never a "Loading…" sheet, and never omitted.
 */
import React from "react";
import { LOGO_URL } from "@/components/report/ReportCover";
import { usePublicationContent } from "@/components/publicationContent/usePublicationContent";
import PublicationContentHtml from "@/components/publicationContent/PublicationContentHtml";
import { reportAboutHtml } from "@/components/publicationContent/aboutSoundProofCopy";

const BRAND_GREEN = "#213428";
const TEXT_DARK = "#1B1A1A";

import {
  REPORT_FONT_BODY as FONT_BODY,
  reportSectionHeadingStyle,
} from '@/components/report/typography/reportTypography';

export default function AboutSoundProofReportPage({ variant = "full", html: providedHtml }) {
  if (providedHtml !== undefined) {
    return <AboutSoundProofView variant={variant} html={providedHtml} />;
  }
  return <ConnectedAboutSoundProof variant={variant} />;
}

/**
 * Reads the canonical content itself. The copy is never awaited: the hook seeds
 * the bundled fallback and the page resolves published-copy-or-fallback, so this
 * form has complete copy on its very first render.
 */
function ConnectedAboutSoundProof({ variant }) {
  const { html } = usePublicationContent("about_sound_proof");
  return <AboutSoundProofView variant={variant} html={html} />;
}

function AboutSoundProofView({ variant = "full", html }) {
  // compact = the Visual Report's brand closing section: logo, heading and the
  // published copy. The copy is always ONE clean column of simple paragraphs —
  // never a newspaper-style multi-column block — so it reads as ordinary
  // professional report text on screen and in the PDF alike. The compact variant
  // only narrows the column and tightens the heading rhythm.
  //
  // The rhythm is deliberately tight: modest paragraph spacing, a comfortable
  // line height and collapsed spacer blocks, so the whole article fits one A4
  // report page instead of drifting down the sheet.
  const compact = variant === "compact";

  // The copy to print: the published copy when it says something, otherwise the
  // built-in fallback. This page is mandatory, so it never resolves to nothing —
  // there is no waiting state and nothing empty to place on paper.
  const copy = reportAboutHtml(html);

  // Longer custom articles paginate by heading in the Technical Report.
  // Keep the logo and rule on the first sheet only.
  const firstOnly = compact ? {} : { "data-print-first-only": "true" };
  const printFlow = compact ? {} : { "data-print-flow": "true" };
  const printTitle = compact ? {} : { "data-print-heading-title": "true" };

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-start",
        padding: compact ? "0 0 3mm 0" : "8mm 12mm",
        boxSizing: "border-box",
        background: "#FFFFFF",
        fontFamily: FONT_BODY,
        breakInside: "avoid",
        pageBreakInside: "avoid",
      }}
    >
      {/* Logo — centred, restrained */}
      <img
        {...firstOnly}
        src={LOGO_URL}
        alt="Sound Proof"
        style={{
          maxWidth: compact ? "100mm" : "150mm",
          width: compact ? "38%" : "50%",
          height: "auto",
          maxHeight: compact ? "12mm" : "17mm",
          objectFit: "contain",
          marginBottom: compact ? "2.5mm" : "3.5mm",
        }}
      />

      {/* Thin brand-colour line */}
      <div
        {...firstOnly}
        style={{
          width: compact ? "40mm" : "55mm",
          height: "1.5px",
          background: BRAND_GREEN,
          marginBottom: compact ? "3mm" : "3.5mm",
        }}
      />

      {/* Heading — marked so the Technical Report's one section-heading rule
          sets the gap below it in the printed PDF as well as on screen. */}
      <h1
        {...printTitle}
        data-report-section-heading="true"
        style={reportSectionHeadingStyle(compact ? "13pt" : "15pt", {
          color: TEXT_DARK,
          margin: compact ? "0 0 3mm 0" : "0 0 3.5mm 0",
          textAlign: compact ? "left" : "center",
        })}
      >
        About Sound Proof
      </h1>

      {/* Body copy — the copy authority's answer: published copy, or the
          built-in fallback. Always present, so there is no waiting state to be
          printed. */}
      <div
          className="about-sound-proof-copy"
          style={{
            maxWidth: compact ? "150mm" : "160mm",
            width: "100%",
          }}
        >
          {/* Paragraph rhythm. The published copy arrives as plain <p> blocks and
              the app's base stylesheet zeroes their margins, so the page states
              them here: one clean column, comfortable measure, the modest
              spacing of ordinary report body text. */}
          <style>{`
            .about-sound-proof-copy h2 {
              color: #213428; font-size: 12pt; line-height: 1.25; font-weight: 600;
              margin: 5mm 0 1.6mm; break-after: avoid;
            }
            .about-sound-proof-copy [data-print-flow] > h2:first-child { margin-top: 0 !important; }
            .about-sound-proof-copy p { margin: 0 0 2.4mm 0; }
            .about-sound-proof-copy p { break-inside: avoid; }
            .about-sound-proof-copy p:last-child { margin-bottom: 0; }
            /* The published copy carries <p><br></p> spacer blocks between
               paragraphs. They are blank lines, not content, so they are
               collapsed here — the page then reads as one continuous piece of
               report text instead of paragraph / large gap / paragraph. The copy
               itself is never rewritten. */
            .about-sound-proof-copy p:empty,
            .about-sound-proof-copy p:has(> br:only-child) { display: none; }
          `}</style>
          <PublicationContentHtml
            {...printFlow}
            html={copy}
            variant="print"
            style={{ width: "100%", fontSize: "9.5pt", lineHeight: 1.55 }}
          />
      </div>
    </div>
  );
}