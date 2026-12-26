/**
 * ProposalPackStyles
 * ------------------
 * The designed layout of the client specification pack.
 *
 * Artcoustic visual rules applied here:
 *   - restrained palette: #1B1A1A ink, #F8F8F7 and #F1F0EE surfaces, #DCDBD6
 *     rules, #625143 warm accent, #213428 deep green, #3E4349 body ink
 *   - Didact Gothic / Century Gothic headings, uppercase and tracked
 *   - Didact Gothic body copy
 *   - generous spacing, no decoration for its own sake
 *
 * Sizes and families are marked !important so the pack's own type scale wins
 * over the generic report roles, while every family stays the brand family.
 * Declarations are doubled for screen (design review) and print (export).
 */

import React from 'react';
import { REPORT_TYPE_ROLES } from '@/components/report/typography/reportTypography';
import { proposalPackPageBreakCss } from './proposalPageBreakRules';

export default function ProposalPackStyles() {
  return (
    <style>{`
      .proposal-print-portal {
        --pp-ink: #1B1A1A;
        --pp-paper: #FFFFFF;
        --pp-surface: #F8F8F7;
        --pp-surface-2: #F1F0EE;
        --pp-rule: #DCDBD6;
        --pp-stone: #C1B6AD;
        --pp-warm: #625143;
        --pp-brown: #4A230F;
        --pp-green: #213428;
        --pp-slate: #3E4349;
        --pp-heading: var(--report-font-heading, "Didact Gothic", "Century Gothic", sans-serif);
        --pp-body: var(--report-font-body, "Didact Gothic", "Century Gothic", sans-serif);

        /* ── ONE SECTION SPACING RHYTHM ─────────────────────────────────────
           Every sheet of the pack is composed to these four steps, so the space
           around a section is one deliberate decision rather than a value tuned
           per section:

             --pp-gap-section   a paragraph → the next major section's eyebrow
             --pp-gap-eyebrow   the eyebrow ("The Sound Experience") → the heading
             --pp-gap-rule      the heading → the rule that closes it
             --pp-gap-divider   that rule → the content it introduces

           Each step is applied as PADDING on the block that FOLLOWS it, so the
           gap is part of that block's own measured height: a sheet allocation
           can never close it up, and copy that runs a line longer, wraps
           differently, or a photograph taller than expected simply pushes what
           follows further down the sheet. Nothing here is positioned absolutely
           and no gap is ever compressed to keep a composition on one sheet: a
           composition that no longer fits continues on the next sheet instead. */
        --pp-gap-section: 14mm;
        --pp-gap-eyebrow: 6mm;
        --pp-gap-rule: 4mm;
        --pp-gap-divider: 10mm;
      }

      /* ── Page header: number, kicker, tracked title, lead, rule. The rule is
         followed by a generous gap, so the body of every page sits placed rather
         than pushed up under the heading. ── */
      .proposal-print-portal .pp-header {
        margin: 0 0 14mm;
      }
      .proposal-print-portal .pp-header__meta {
        display: flex;
        align-items: baseline;
        gap: 4mm;
        margin-bottom: 5mm;
      }
      .proposal-print-portal .pp-header__number {
        font-family: var(--pp-heading) !important;
        font-size: 9pt !important;
        letter-spacing: 0.18em !important;
        color: var(--pp-warm) !important;
      }
      .proposal-print-portal .pp-header__kicker {
        font-family: var(--pp-heading) !important;
        font-size: 8pt !important;
        letter-spacing: 0.22em !important;
        text-transform: uppercase !important;
        color: var(--pp-stone) !important;
      }
      .proposal-print-portal .pp-header__title {
        font-family: var(--pp-heading) !important;
        font-size: 20pt !important;
        font-weight: 300 !important;
        letter-spacing: 0.08em !important;
        line-height: 1.2 !important;
        text-transform: uppercase !important;
        color: var(--pp-ink) !important;
        margin: 0 !important;
      }
      .proposal-print-portal .pp-header__lead {
        font-family: var(--pp-body) !important;
        font-size: 11pt !important;
        line-height: 1.55 !important;
        color: var(--pp-slate) !important;
        margin: 4mm 0 0 !important;
        max-width: 150mm;
      }
      .proposal-print-portal .pp-header__rule {
        height: 1px;
        background: var(--pp-rule);
        margin-top: 7mm;
      }

      /* ── Fact cards ── */
      .proposal-print-portal .pp-cards {
        display: grid;
        gap: 4mm;
      }
      .proposal-print-portal .pp-cards--3 { grid-template-columns: repeat(3, 1fr); }
      .proposal-print-portal .pp-cards--2 { grid-template-columns: repeat(2, 1fr); }
      .proposal-print-portal .pp-card {
        background: var(--pp-surface);
        border: 1px solid var(--pp-rule);
        padding: 4.5mm 5mm;
        min-width: 0;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .proposal-print-portal .pp-card--wide { grid-column: 1 / -1; }
      .proposal-print-portal .pp-card__label {
        font-family: var(--pp-heading) !important;
        font-size: 7.5pt !important;
        letter-spacing: 0.2em !important;
        text-transform: uppercase !important;
        color: var(--pp-warm) !important;
      }
      .proposal-print-portal .pp-card__value {
        font-family: var(--pp-body) !important;
        font-size: 11pt !important;
        line-height: 1.3 !important;
        color: var(--pp-ink) !important;
        margin-top: 2.5mm;
        /* A value that states several facts (the speaker families) keeps its
           own line breaks; every other value stays on one line. */
        white-space: pre-line;
        overflow-wrap: normal;
      }
      .proposal-print-portal .pp-card__hint {
        font-family: var(--pp-body) !important;
        font-size: 8.5pt !important;
        line-height: 1.4 !important;
        color: var(--pp-slate) !important;
        margin-top: 1.8mm;
      }

      /* ── At a glance: the fact groups and their headings ── */
      .proposal-print-portal .pp-facts-group {
        margin-top: 7mm;
      }
      .proposal-print-portal .pp-facts-group__title {
        font-family: var(--pp-heading) !important;
        font-size: 8.5pt !important;
        letter-spacing: 0.2em !important;
        text-transform: uppercase !important;
        color: var(--pp-green) !important;
        margin: 0 0 3mm !important;
      }
      /* A card stating two labelled figures (the screen) holds both on one line
         rather than wrapping mid-phrase. */
      .proposal-print-portal .pp-card--span2 { grid-column: span 2; }

      /* Reading flow: nothing that introduces content is left alone at the foot
         of a page, a table header never prints without its rows, and a paragraph
         never splits into a stranded line. A section too long for its page is
         shortened in its copy, not allowed to overflow. */
      .proposal-print-portal .pp-header,
      .proposal-print-portal .pp-block__title,
      .proposal-print-portal .pp-facts-group__title,
      .proposal-print-portal .pp-decision__title,
      .proposal-print-portal .pp-body > h1,
      .proposal-print-portal .pp-body > h2,
      .proposal-print-portal .pp-body > h3 { break-after: avoid; page-break-after: avoid; }
      .proposal-print-portal .pp-body { orphans: 3; widows: 3; }
      /* The evidence table continues between whole rows when it needs a second
         sheet — never as a heading with no rows under it. The table's own header
         repeats on the continuation, and no row is ever cut. */
      .proposal-print-portal .kph-table thead { break-after: avoid; page-break-after: avoid; }
      .proposal-print-portal .kph-table tr { break-inside: avoid; page-break-inside: avoid; }
      .proposal-print-portal .pp-highlights__intro { break-after: avoid; page-break-after: avoid; }
      .proposal-print-portal .pp-decision { break-inside: avoid; page-break-inside: avoid; }
      .proposal-print-portal .pp-decision__title { font-family: var(--pp-heading); font-size: 9pt; letter-spacing: .08em; text-transform: uppercase; color: var(--pp-warm); margin: 0 0 2mm; }
      .proposal-print-portal .pp-decision__choice { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6mm; margin-top: 6mm; break-inside: avoid; }
      .proposal-print-portal .pp-decision__choice-item { border-top: 2px solid var(--pp-green); padding-top: 3mm; break-inside: avoid; }
      .proposal-print-portal .pp-decision__choice-item dt { font-family: var(--pp-heading); font-size: 8pt; letter-spacing: .08em; text-transform: uppercase; color: var(--pp-warm); margin: 0; }
      .proposal-print-portal .pp-decision__choice-item dd { margin: 1.5mm 0 0; font-family: var(--pp-body); font-size: 10pt; line-height: 1.35; color: var(--pp-ink); }
      .proposal-print-portal .pp-decision__same { margin-top: 6mm; }
      .proposal-print-portal .pp-comparison-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6mm; margin-top: 6mm; break-inside: avoid; }
      .proposal-print-portal .pp-comparison-option { border-top: 2px solid var(--pp-green); padding-top: 4mm; }
      .proposal-print-portal .pp-comparison-option__row { padding: 1.8mm 0; border-bottom: 1px solid var(--pp-rule); }
      .proposal-print-portal .pp-comparison-option__row dt { font-family: var(--pp-heading); font-size: 7.5pt; color: var(--pp-warm); }
      .proposal-print-portal .pp-comparison-option__row dd { margin: 1mm 0 0; font-family: var(--pp-body); font-size: 10pt; line-height: 1.25; color: var(--pp-ink); }

      /* ── Metric (evidence) cards ── */
      .proposal-print-portal .pp-metrics {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 4mm;
        margin-top: 7mm;
      }
      .proposal-print-portal .pp-metric {
        background: var(--pp-paper);
        border: 1px solid var(--pp-rule);
        border-left: 3px solid var(--pp-green);
        padding: 5mm;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .proposal-print-portal .pp-metric__parameter {
        font-family: var(--pp-heading) !important;
        font-size: 8pt !important;
        letter-spacing: 0.16em !important;
        text-transform: uppercase !important;
        color: var(--pp-warm) !important;
      }
      .proposal-print-portal .pp-metric__result {
        font-family: var(--pp-heading) !important;
        font-size: 17pt !important;
        font-weight: 300 !important;
        letter-spacing: 0.04em !important;
        color: var(--pp-ink) !important;
        margin-top: 2.5mm;
      }
      .proposal-print-portal .pp-metric__gain {
        font-family: var(--pp-body) !important;
        font-size: 9pt !important;
        line-height: 1.45 !important;
        color: var(--pp-slate) !important;
        margin-top: 3mm;
      }

      /* ── Tables ── */
      .proposal-print-portal .pp-table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 4mm;
      }
      .proposal-print-portal .pp-table th {
        text-align: left;
        font-family: var(--pp-heading) !important;
        font-size: 8pt !important;
        letter-spacing: 0.16em !important;
        text-transform: uppercase !important;
        color: var(--pp-warm) !important;
        background: var(--pp-surface) !important;
        padding: 3mm !important;
        border-bottom: 1px solid var(--pp-rule);
      }
      .proposal-print-portal .pp-table td {
        font-family: var(--pp-body) !important;
        font-size: 10pt !important;
        color: var(--pp-slate) !important;
        padding: 3mm !important;
        border-bottom: 1px solid var(--pp-surface-2);
        vertical-align: top;
      }
      .proposal-print-portal .pp-table__strong { color: var(--pp-ink) !important; }
      .proposal-print-portal .pp-table tr {
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .proposal-print-portal .pp-table thead { display: table-header-group; }
      /* The At a Glance package table: the same table, set compactly, so the
         system package shares the glance page with the fact cards instead of
         pushing the page over and leaving a sheet half empty. */
      .proposal-print-portal .pp-table--compact {
        table-layout: fixed;
        margin-top: 3mm;
      }
      .proposal-print-portal .pp-table--compact th {
        padding: 1.8mm 3mm !important;
        font-size: 7.5pt !important;
      }
      .proposal-print-portal .pp-table--compact td {
        padding: 1.8mm 3mm !important;
        font-size: 9pt !important;
        line-height: 1.35 !important;
      }
      .proposal-print-portal .pp-table--compact tr:last-child td { border-bottom: none; }

      /* ── Blocks, notes, chips ── */
      .proposal-print-portal .pp-block {
        margin-top: 8mm;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .proposal-print-portal .pp-block__title {
        font-family: var(--pp-heading) !important;
        font-size: 10pt !important;
        letter-spacing: 0.16em !important;
        text-transform: uppercase !important;
        color: var(--pp-green) !important;
        margin: 0 0 2mm !important;
      }
      .proposal-print-portal .pp-notes { margin-top: 7mm; }
      .proposal-print-portal .pp-note {
        margin: 4mm 0 0 !important;
        padding: 4mm 5mm !important;
        background: var(--pp-surface-2) !important;
        border-left: 3px solid var(--pp-warm);
        font-family: var(--pp-body) !important;
        font-size: 9.5pt !important;
        line-height: 1.5 !important;
        color: var(--pp-slate) !important;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .proposal-print-portal .pp-note__title {
        font-family: var(--pp-heading) !important;
        font-size: 8.5pt !important;
        letter-spacing: 0.14em !important;
        text-transform: uppercase !important;
        color: var(--pp-green) !important;
        margin-bottom: 2mm;
      }
      .proposal-print-portal .pp-note__text {
        margin: 0 !important;
        font-family: var(--pp-body) !important;
        font-size: 9.5pt !important;
        color: var(--pp-slate) !important;
      }
      .proposal-print-portal .pp-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 2mm;
      }
      .proposal-print-portal .pp-chip {
        border: 1px solid var(--pp-rule);
        background: var(--pp-paper);
        padding: 1.8mm 3mm;
        font-family: var(--pp-body) !important;
        font-size: 8.5pt !important;
        color: var(--pp-slate) !important;
      }

      /* ── Method: what makes great cinema sound ──
         An editorial grid rather than three narrow columns. Every row states one
         quality: its heading and opening sentence in the left column, the
         explanation beside it in the right, on one alignment for the whole page
         so the eye reads down the labels and across the prose. Generous space
         between rows and a clear three-level hierarchy: heading, opening
         sentence, explanation. Green is spent twice only, on the row headings
         and on the closing rule, and nothing is decorative.
         The whole page is ONE A4 sheet (register section 22): the rows move as
         one block, so these gaps must leave clear room at the foot. ── */
      body.proposal-export-mode .proposal-print-portal .pp-page--method {
        padding: 14mm 16mm !important;
        --pp-body-leading: 1.42;
      }
         .proposal-print-portal .pp-page--method .pp-header {
         margin-bottom: 4mm;
         }
         .proposal-print-portal .pp-page--method .pp-header__rule {
         margin-top: 4.5mm;
         }
      .proposal-print-portal .pp-method__intro {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6mm;
        margin-bottom: 3.5mm;
      }
      .proposal-print-portal .pp-method__intro p {
        font-family: var(--pp-body) !important;
        font-size: 11pt !important;
        line-height: 1.5 !important;
        color: var(--pp-slate) !important;
        margin: 0 !important;
      }
      .proposal-print-portal .pp-method__row {
        display: grid;
        grid-template-columns: 40mm 1fr;
        gap: 5mm;
        border-top: 1px solid var(--pp-rule);
        padding-top: 2.4mm;
        margin-top: 2.6mm;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .proposal-print-portal .pp-method__row:first-child {
        margin-top: 0;
      }
      .proposal-print-portal .pp-method__heading {
        font-family: var(--pp-heading) !important;
        font-size: 9.5pt !important;
        font-weight: 300 !important;
        letter-spacing: 0.12em !important;
        text-transform: uppercase !important;
        color: var(--pp-green) !important;
        margin: 0 !important;
      }
      .proposal-print-portal .pp-method__lede {
        font-family: var(--pp-heading) !important;
        font-size: 11pt !important;
        line-height: 1.3 !important;
        color: var(--pp-ink) !important;
        margin: 2.5mm 0 0 !important;
      }
      .proposal-print-portal .pp-method__body {
        min-width: 0;
        font-family: var(--pp-body) !important;
        font-size: var(--pp-body-size) !important;
        line-height: var(--pp-body-leading) !important;
        color: var(--pp-slate) !important;
      }
      .proposal-print-portal .pp-method__body p {
        margin: 0 0 1.4mm !important;
      }
      .proposal-print-portal .pp-method__body p:last-child {
        margin-bottom: 0 !important;
      }
      /* The rule separates the closing statement. Keep its text on the same scale. */
      .proposal-print-portal .pp-method__row--closing {
        border-top: 2px solid var(--pp-green);
        padding-top: 3.2mm;
        margin-top: 2.6mm;
      }
      .proposal-print-portal .pp-method__row--closing .pp-method__body {
        font-size: var(--pp-body-size) !important;
        line-height: var(--pp-body-leading) !important;
        color: var(--pp-ink) !important;
      }
      .proposal-print-portal .pp-method__row--closing .pp-method__body p {
        margin-bottom: 2mm !important;
      }

      /* ── Image pages: the hero image leads, with deliberate space above and
         below it, and the supporting images sit under it rather than beside it.
         ── */
      .proposal-print-portal .pp-gallery {
        margin-top: 6mm;
      }
      /* A gallery of the designer's own photographs reads as one full-width
         column, and the gap between photographs is the only spacing in it. That
         keeps the measured sheet and the printed sheet identical whatever the
         sheet carries: one photograph, or two that genuinely fit together. */
      .proposal-print-portal .pp-gallery--natural {
        display: flex;
        flex-direction: column;
        gap: 8mm;
      }
      .proposal-print-portal .pp-gallery__hero {
        margin: 0 0 8mm;
      }
      .proposal-print-portal .pp-gallery__support {
        margin-bottom: 2mm;
      }

      /* ── A sheet of the designer's supporting images ──────────────────────
         The images the designer marked Detail or Cropped Detail are supporting
         evidence, never the page hero. The sheet composes them at the supporting
         share of the content column, side by side, each shown whole at its own
         proportions and each keeping its own caption. A detail is never promoted
         to the full content width, and a sheet that genuinely cannot hold its
         details is continued rather than resized against the choice. */
      .proposal-print-portal .pp-gallery--supporting {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        gap: 6mm;
        margin-top: 6mm;
      }
      .proposal-print-portal .pp-gallery--supporting .pp-gallery__figure--supporting {
        width: 40%;
        flex: 0 0 40%;
        margin: 0;
      }
      .proposal-print-portal .pp-page--images .pp-header {
        margin-bottom: 6mm;
      }

      /* ── Editorial image ── */
      .proposal-print-portal .pp-editorial {
        margin: 8mm 0 0;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .proposal-print-portal .pp-editorial img {
        display: block;
        width: 100%;
        height: 88mm;
        object-fit: cover;
        background: var(--pp-surface);
      }

      /* ── Prose column: never a full-width wall of text. One type scale for
         every narrative page, so no section reads narrower, larger or tighter
         than its neighbour. ── */
      .proposal-print-portal {
        --pp-body-size: ${REPORT_TYPE_ROLES.body.size};
        --pp-body-leading: 1.55;
        --pp-paragraph-gap: 4.2mm;
      }
      .proposal-print-portal .pp-body {
        max-width: 148mm;
        font-family: var(--pp-body) !important;
        font-size: var(--pp-body-size) !important;
        line-height: var(--pp-body-leading) !important;
        color: var(--pp-slate) !important;
      }
      .proposal-print-portal .pp-body > *:first-child { margin-top: 0; }
      .proposal-print-portal .pp-body p {
        margin: 0 0 var(--pp-paragraph-gap) !important;
      }
      .proposal-print-portal .pp-body p:last-child { margin-bottom: 0 !important; }
      .proposal-print-portal .pp-body h2,
      .proposal-print-portal .pp-body h3 {
        margin: 0 0 3mm !important;
        break-after: avoid;
        page-break-after: avoid;
      }

      /* ── The Design Overview / Why This Specification page ──
         The System Design Summary continues on its second sheet with Design
         Overview and Why This Specification, and at the pack's default paragraph
         gap those paragraphs grouped too tightly: each block's own heading sat
         directly against the last line of the block above it. On THIS page the
         paragraph rhythm is 6mm — the leading inside a paragraph, the type size
         and the wording are untouched — and the step between the two blocks is
         one deliberate 10mm, the same step the pack already uses between two
         compositions, so the second heading is never crowded by the first
         block's last paragraph.
         Scoped to this page's own copy: every other sheet keeps the pack's single
         paragraph rhythm, so nothing else is re-paginated. Both sections stay on
         one A4 sheet, which measurement at the pack's own type metrics confirms
         with room to spare. */
      .proposal-print-portal .pp-page--system_design_summary [data-editorial-composition="continuing"] .pp-body p {
        margin: 0 0 6mm !important;
      }
      .proposal-print-portal .pp-page--system_design_summary [data-editorial-composition="continuing"] .pp-body p:last-child {
        margin-bottom: 0 !important;
      }
      .proposal-print-portal .pp-page--system_design_summary [data-editorial-composition="continuing"] .pp-body + .pp-body {
        margin-top: 10mm;
      }

      /* ── Editorial flow: sections that share a sheet ──
         Consecutive narrative sections are composed into one sheet frame, so a
         short structure section continues under the section before it instead of
         taking a sheet of its own. The section that opens the sheet carries the
         page number; a section continuing on it keeps its own heading and
         hierarchy without stating a second number on the same sheet. */
      .proposal-print-portal .pp-page--flow .pp-header {
        margin-bottom: 10mm;
      }
      /* A section continuing on a sheet the section before it opened is still a
         NEW major section, so it takes the full section step above it. The step
         is padding, not a margin: the gap is then part of the block that is
         measured, so a sheet allocation can never place the heading against the
         copy above it, and a longer paragraph above pushes it further down
         instead of crowding it. */
      .proposal-print-portal .pp-header--continued {
        margin-top: 0;
        padding-top: var(--pp-gap-section);
      }
      .proposal-print-portal .pp-header--continued .pp-header__title {
        font-size:var(--pp-section-size) !important;
      }
      .proposal-print-portal .pp-header--continued .pp-header__rule {
        margin-top: 5mm;
      }

      /* ── Editorial compositions ──
         A section's copy is composed in the blocks the document reads it in: the
         opening composition carries the section's own heading, the photograph that
         leads it and its first block, and the rest of the copy continues in one
         further composition. They are measured as one unit each, so a sheet break
         can only fall between them — never midway through a paragraph — and the
         space between two compositions that do share a sheet reads as one
         deliberate step. */
      .proposal-print-portal .pp-composition {
        display: flow-root;
      }
      .proposal-print-portal .pp-composition + .pp-composition {
        margin-top: 10mm;
      }

      /* ── The three design structures: ONE connected editorial section ──
         Spatial Resolution, Dynamic Range and Timbre Matching are read as one
         account under one shared heading. One hierarchy and one rhythm: the shared
         heading, then each structure's own heading and its complete explanation,
         then the photograph that supports it. The structures are the same editorial
         weight as each other, so none of them reads as an unrelated page. */
      /* The group opens a major section of the sheet, so it takes the full
         section step above it — wherever it follows something on the sheet it
         shares. The step is padding on the group itself, so it is measured with
         the group and can never be closed up by an allocation; where the group
         opens a sheet of its own, the sheet's own top margin is the space above
         it and no second gap is added. */
      .proposal-print-portal .pp-pillars:not(:first-child) {
        padding-top: var(--pp-gap-section);
      }
      /* The eyebrow that names the group, and the controlled step down to the
         heading it introduces. */
      .proposal-print-portal .pp-pillars__title {
        font-family: var(--pp-heading) !important;
        font-size: 9pt !important;
        font-weight: 300 !important;
        letter-spacing: 0.24em !important;
        text-transform: uppercase !important;
        color: var(--pp-warm) !important;
        margin: 0 0 var(--pp-gap-eyebrow) !important;
        padding-bottom: 3mm;
        border-bottom: 1px solid var(--pp-rule);
        break-after: avoid;
        page-break-after: avoid;
      }
      /* A structure's own heading inside the group: the step above it is the one
         the boundary already carries, and the heading keeps the group's own
         step down to its rule and then to the copy the rule introduces — the
         same three steps as every other section of the pack. */
      .proposal-print-portal .pp-pillar .pp-header--continued {
        margin-top: 0;
        padding-top: 0;
      }
      .proposal-print-portal .pp-pillar .pp-header {
        margin-bottom: var(--pp-gap-divider);
      }
      .proposal-print-portal .pp-pillar .pp-header__title {
        font-size: 14pt !important;
      }
      .proposal-print-portal .pp-pillar .pp-header__rule {
        margin-top: 4mm;
      }
      /* Structures after the first are separated by space alone. The structure
         above has already finished a complete explanation and the next one opens
         with its own heading, so a hairline across the boundary drew a line under
         the copy rather than dividing anything. The gap is padding, never a
         margin: it is part of the measured height of the structure it introduces,
         so the allocation can never place a structure against the space above it,
         and it is the same on every boundary so the group keeps one rhythm. */
      .proposal-print-portal .pp-pillar + .pp-pillar {
        margin-top: 0;
        padding-top: 11mm;
      }
      .proposal-print-portal .pp-pillar .pp-body {
        max-width: 148mm;
      }
      /* The photograph that supports a structure's explanation follows it, at a
         deliberate distance. Padding, not a margin and never a negative offset:
         the gap is measured with the photograph, so a sheet break can neither
         close it up nor let the two touch. */
      .proposal-print-portal .pp-pillar .pp-media {
        margin-top: 0;
        padding-top: 10mm;
      }
      /* The accent that stands BESIDE the first paragraph is not a photograph
         following an explanation, so the distance above is not its to take: it
         shares the copy's own vertical start and the two columns begin on the
         same line. The row is top-aligned (flex-start), the copy column's first
         child carries no top margin, and this accent carries no margin or
         padding of its own — so the top of the photograph and the top of the
         first paragraph are one and the same line. Nothing about the frame is
         touched: width, height, flex share and the focal crop are unchanged, so
         no source is stretched or distorted. */
      .proposal-print-portal .pp-pillar .pp-media-row .pp-media {
        margin-top: 0;
        padding-top: 0;
      }

      /* ── Closing note ──
         A short factual source note closes the page it belongs to instead of
         taking a sheet of its own for a few sentences. */
      .proposal-print-portal .pp-endnote {
        margin-top: 9mm;
        padding-top: 5mm;
        border-top: 1px solid var(--pp-rule);
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .proposal-print-portal .pp-endnote__title {
        font-family: var(--pp-heading) !important;
        font-size: 7.5pt !important;
        letter-spacing: 0.2em !important;
        text-transform: uppercase !important;
        color: var(--pp-warm) !important;
        margin: 0 0 2mm !important;
      }
      .proposal-print-portal .pp-endnote__body {
        max-width: 148mm;
        font-family: var(--pp-body) !important;
        font-size: 9.5pt !important;
        line-height: 1.5 !important;
        color: var(--pp-slate) !important;
      }
      .proposal-print-portal .pp-endnote__body p {
        margin: 0 0 2.5mm !important;
      }
      .proposal-print-portal .pp-endnote__body p:last-child {
        margin-bottom: 0 !important;
      }

      /* ── Print page behaviour ──
         One authority for every print page break (proposalPageBreakRules.js): a
         heading always keeps the first block that belongs to it, a designed block
         or table is never split, a fact group stays with its own heading, a table
         never starts a page away from the heading it belongs to, and each
         one-page section — At a Glance, Key Performance Highlights, an imagery
         page — is read as one thing. Nothing is left carrying a heading alone and
         no page is stranded by a block pushed onto the next. */
      @media print {
${proposalPackPageBreakCss()}

        /* ── Project Images — image-led, one dominant image per page ── */
        body.proposal-export-mode .proposal-print-portal .pp-page--images {
          break-inside: avoid;
          page-break-inside: avoid;
        }
        body.proposal-export-mode .proposal-print-portal .pp-gallery {
          display: flex;
          flex-direction: column;
          gap: 0;
        }
        body.proposal-export-mode .proposal-print-portal .pp-gallery__figure {
          margin: 0;
        }
        body.proposal-export-mode .proposal-print-portal .pp-gallery__figure img {
          display: block;
          width: 100%;
          object-fit: cover;
          background: var(--pp-surface-2);
        }
        body.proposal-export-mode .proposal-print-portal .pp-gallery__caption {
          margin: 1.5mm 0 0 !important;
        }
        body.proposal-export-mode .proposal-print-portal .pp-gallery__support {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 6mm;
        }
        /* The supporting images keep their own proportions on the sheet: they are
           shown whole at the supporting share of the content width, never cropped
           to a fixed frame and never promoted to the full width. */
        body.proposal-export-mode .proposal-print-portal .pp-gallery--supporting {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          gap: 6mm;
        }
        body.proposal-export-mode .proposal-print-portal .pp-gallery--supporting .pp-gallery__figure--supporting {
          width: 40%;
          flex: 0 0 40%;
          margin: 0;
        }
        body.proposal-export-mode .proposal-print-portal .pp-gallery--supporting .pp-gallery__figure--supporting img {
          width: 100%;
          height: auto;
          max-height: 74mm;
          object-fit: contain;
          background: transparent;
        }
        /* The image heights are a page budget, not a preference: the page frame
           is 297mm with 12mm above and 14mm below, the heading takes about 30mm,
           and what is left is shared out so the hero image is 55 to 65 per cent
           of the image area and nothing is ever pushed onto a second page. */
        /* Three images: a full-width hero image with two supporting images below
           it. The hero is the subject of the page and keeps deliberate space
           under it; the two supporting images sit beneath it without competing. */
        body.proposal-export-mode .proposal-print-portal .pp-gallery--3 .pp-gallery__hero img {
          height: 132mm;
        }
        body.proposal-export-mode .proposal-print-portal .pp-gallery--3 .pp-gallery__support img {
          height: 84mm;
        }
        /* Four images: the hero image full width, with three supporting images
           in one row beneath it. */
        body.proposal-export-mode .proposal-print-portal .pp-gallery--4 .pp-gallery__hero img {
          height: 128mm;
        }
        body.proposal-export-mode .proposal-print-portal .pp-gallery--4 .pp-gallery__support {
          grid-template-columns: repeat(3, 1fr);
        }
        body.proposal-export-mode .proposal-print-portal .pp-gallery--4 .pp-gallery__support img {
          height: 68mm;
        }
        /* Two images: a dominant image with one supporting image below it. */
        body.proposal-export-mode .proposal-print-portal .pp-gallery--2 .pp-gallery__hero img {
          height: 150mm;
        }
        body.proposal-export-mode .proposal-print-portal .pp-gallery--2 .pp-gallery__support {
          grid-template-columns: 1fr;
        }
        body.proposal-export-mode .proposal-print-portal .pp-gallery--2 .pp-gallery__support img {
          height: 56mm;
        }
        /* One image: it is the page. */
        body.proposal-export-mode .proposal-print-portal .pp-gallery--1 .pp-gallery__hero img {
          height: 200mm;
        }
        /* The natural gallery keeps that gap whatever it carries, so a sheet that
           carries a single photograph is composed to the same measurement the
           compositor allocated it by. */
        body.proposal-export-mode .proposal-print-portal .pp-gallery--natural {
          gap: 8mm;
        }
      }
      /* Client proposal editorial sheets. Shared by review and print before measurement. */
      body.proposal-export-mode .proposal-print-portal .pp-page.pp-page--system_design_summary:not(.pp-page--continuation) {
        background-color: #f1eee8 !important;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page.pp-page--system_design_summary .pp-header__title,
      body.proposal-export-mode .proposal-print-portal .pp-page.pp-page--overall_design .pp-header__title {
        font-size:var(--pp-title-size) !important;
        letter-spacing: .085em !important;
        line-height: 1.14 !important;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page.pp-page--system_design_summary .pp-header__title {
        color:#53232d !important;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page.pp-page--system_design_summary .pp-header__kicker {
        color:#795f54 !important;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page:is(.pp-page--spatial_resolution,.pp-page--dynamic_range,.pp-page--timbre_matching) .pp-header__title {
        font-size:var(--pp-title-size) !important; letter-spacing:.105em !important;
        color:#522730 !important;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page:is(.pp-page--spatial_resolution,.pp-page--dynamic_range,.pp-page--timbre_matching) .pp-header__rule,
      body.proposal-export-mode .proposal-print-portal .pp-page--system_design_summary .pp-header__rule {
        width: 23mm; height: 1px; background-color:#937968 !important;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page:is(.pp-page--spatial_resolution,.pp-page--dynamic_range,.pp-page--timbre_matching) .pp-body {
        margin-left:auto; max-width: 143mm;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page.pp-page--overall_design {
        background-color:#242321 !important;
        --pp-ink:#fffdfa; --pp-slate:#f4f1eb; --pp-warm:#d8caba; --pp-stone:#d8caba;
        print-color-adjust: exact; -webkit-print-color-adjust: exact;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page.pp-page--overall_design .pp-body,
      body.proposal-export-mode .proposal-print-portal .pp-page.pp-page--overall_design .pp-body p,
      body.proposal-export-mode .proposal-print-portal .pp-page.pp-page--overall_design .pp-header__title {
        color:#fffdfa !important;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page.pp-page--overall_design figcaption {
        color:#d8caba !important;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page.pp-page--overall_design .pp-header__rule {
        width:23mm; background-color:#d8caba !important;
      }
      /* One physical type scale for the editor, measured sheets and PDF.
         No introductory, continuation or closing paragraph has its own size. */
      .proposal-print-portal {
        --pp-title-size:20pt;
        --pp-section-size:14pt;
        --pp-label-size:8.5pt;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page .pp-header__title {
        font-size:var(--pp-title-size) !important;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page :is(.pp-header--continued .pp-header__title, .pp-body h2, .pp-body h3) {
        font-size:var(--pp-section-size) !important;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page :is(.pp-body p,.pp-body li,.pp-endnote__body p,.pp-header__lead,.pp-method__intro p,.pp-method__body p,.pp-method__lede,.pp-cinema-notes p,.pp-cinema-facts) {
        font-family:var(--pp-body) !important;
        font-size:var(--pp-body-size) !important;
        line-height:var(--pp-body-leading) !important;
        font-weight:400 !important;
        letter-spacing:normal !important;
        -webkit-text-size-adjust:100%;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page :is(figcaption,.pp-media__caption,.pp-header__number,.pp-header__kicker,.pp-pillars__title,.pp-method__heading,.pp-facts-group__title,.pp-cinema-tag,.pp-cinema-list th) {
        font-family:var(--pp-heading) !important;
        font-size:var(--pp-label-size) !important;
      }
      /* Same body face, size, weight and tracking as Overall Design.
         Keep the compact table leading used by the equipment list. */
      body.proposal-export-mode .proposal-print-portal .pp-page .kph-table--summary td {
        font-family:var(--pp-body) !important;
        font-size:var(--pp-body-size) !important;
        font-weight:400 !important;
        letter-spacing:normal !important;
        line-height:1.3 !important;
        -webkit-text-size-adjust:100%;
      }
      body.proposal-export-mode .proposal-print-portal .pp-page.pp-cinema {
        background-color:#f3f0eb !important;
        color:#393834;
        --glance-height:75mm;
        --glance-space:7mm;
        print-color-adjust:exact; -webkit-print-color-adjust:exact;
      }
      .proposal-print-portal .pp-cinema-top { margin-bottom:var(--glance-space); }
      .proposal-print-portal .pp-cinema-tag {
        letter-spacing:.16em !important; line-height:1.32 !important;
        text-transform:uppercase; color:#6b4e40 !important;
        font-weight:400 !important; margin:0 !important;
      }
      .proposal-print-portal .pp-cinema-top .pp-cinema-tag {
        display:flex;align-items:baseline;justify-content:space-between;gap:5mm;
      }
      .proposal-print-portal .pp-cinema-tag span:first-child { flex-shrink:0; }
      .proposal-print-portal .pp-cinema-tag span:last-child { text-align:right;overflow-wrap:anywhere; }
      body.proposal-export-mode .proposal-print-portal .pp-cinema .pp-header__title {
        color:#592632 !important;margin:5mm 0 2mm !important;
      }
      .proposal-print-portal .pp-cinema-photo { margin:0; break-inside:avoid; }
      .proposal-print-portal .pp-cinema-photo > div {
        height:var(--glance-height);overflow:hidden;
      }
      body.proposal-export-mode .proposal-print-portal .pp-cinema-photo img {
        display:block;width:100% !important;height:100% !important;max-height:none !important;
        object-fit:cover !important;object-position:center;
      }
      .proposal-print-portal .pp-cinema-photo figcaption {
        text-align:right;font-weight:400;margin:1.5mm 0 0;line-height:1.3;color:#705746;
      }
      .proposal-print-portal .pp-cinema-details {
        margin:var(--glance-space) 0;
        display:flex;align-items:center;gap:5mm;break-inside:avoid;
      }
      .proposal-print-portal .pp-cinema-room[hidden] { display:none !important; }
      .proposal-print-portal .pp-cinema-room {flex:0 0 105mm;min-width:0;}
      body.proposal-export-mode .proposal-print-portal .pp-cinema-view img {
        display:block;width:100% !important;height:auto !important;max-height:75mm !important;object-fit:contain !important;
      }
      .proposal-print-portal .pp-cinema-notes {min-width:0;flex:1;}
      .proposal-print-portal .pp-cinema-notes div+div { margin-top:3.5mm; }
      .proposal-print-portal .pp-cinema-notes p { margin:1mm 0 0 !important; color:#353435; }
      .proposal-print-portal .pp-cinema-room[hidden]+.pp-cinema-notes > div {
        display:grid;grid-template-columns:40mm 1fr;align-items:baseline;
      }
      body.proposal-export-mode .proposal-print-portal .pp-cinema .pp-cinema-list {
        width:100%;border-top:1px solid #967b69;border-collapse:collapse; margin:0;
      }
      body.proposal-export-mode .proposal-print-portal .pp-cinema .pp-cinema-list :is(th,td) {
        background:transparent !important;padding:1.8mm 0 !important;
        border-bottom:1px solid #d8cfc5;font-weight:400 !important;overflow-wrap:anywhere;
      }
      body.proposal-export-mode .proposal-print-portal .pp-cinema .pp-cinema-list td {
        font-size:var(--pp-body-size) !important;line-height:1.3 !important;
      }
      body.proposal-export-mode .proposal-print-portal .pp-cinema-list :is(th,td):last-child {text-align:right;}
      body.proposal-export-mode .proposal-print-portal .pp-cinema-list :is(th,td):first-child {width:57% !important;padding-right:3mm !important;}
      body.proposal-export-mode .proposal-print-portal .pp-cinema-list th:nth-child(2) {width:auto !important;}
    `}</style>
  );
}