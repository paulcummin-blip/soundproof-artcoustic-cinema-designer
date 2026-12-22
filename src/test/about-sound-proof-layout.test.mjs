// about-sound-proof-layout.test.mjs
// ---------------------------------------------------------------------------
// The About Sound Proof page closes both reports. The copy is good; the layout
// must read as ordinary professional report text — one clean column of simple
// paragraphs — never a newspaper-style multi-column block.
//
//   TEST 1  The two-column newspaper layout is gone
//   TEST 2  One clean content column, with a comfortable measure
//   TEST 3  Paragraphs are separated by consistent spacing
//   TEST 4  Brand typography is used (shared report heading/body families)
//   TEST 5  The published copy passes through unchanged
//   TEST 6  The printed page (PDF) keeps rendering the page
//   TEST 7  No layout overflow: the column is width-constrained
// ---------------------------------------------------------------------------
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import PublicationContentHtml from '../components/publicationContent/PublicationContentHtml.jsx';
import { resolveAboutSoundProofHtml } from '../components/publicationContent/aboutSoundProofCopy.js';
import { planContinuation } from '../components/library/reportPageIntegrity.js';
const reportCopy = resolveAboutSoundProofHtml(null);

const PAGE_FILE = 'src/components/report/AboutSoundProofReportPage.jsx';
const SRC = fs.readFileSync(PAGE_FILE, 'utf8');

const textOf = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('the two-column newspaper layout is gone', () => {
  assert.ok(!SRC.includes('columnCount'), 'no CSS multi-column is declared');
  assert.ok(!SRC.includes('columnGap'), 'no column gap is declared');
  assert.ok(!SRC.includes('column-count'), 'no column-count rule is declared');
  assert.ok(!SRC.includes('columns:'), 'no shorthand columns rule is declared');
});

test('one clean content column, with a comfortable measure', () => {
  // Exactly one body-copy render, and it sits inside a single width-limited column.
  const renders = SRC.split('<PublicationContentHtml').length - 1;
  assert.equal(renders, 1, 'the copy is rendered once — there is no second column');
  assert.ok(SRC.includes('className="about-sound-proof-copy"'), 'the copy column is a single named column');
  assert.ok(SRC.includes('maxWidth: compact ? "150mm" : "160mm"'), 'the column keeps a comfortable measure');
  assert.ok(SRC.includes('width: "100%"'), 'the column fills the page frame it is given');
});

test('paragraphs are separated by consistent spacing', () => {
  // The published copy is plain <p> blocks and the app base stylesheet zeroes
  // their margins, so the page states the rhythm itself.
  assert.ok(
    SRC.includes('.about-sound-proof-copy p { margin: 0 0 2.4mm 0; }'),
    'paragraphs carry one modest, consistent margin',
  );
  assert.ok(
    SRC.includes('.about-sound-proof-copy p:last-child { margin-bottom: 0; }'),
    'the last paragraph adds no trailing gap',
  );
  assert.ok(SRC.includes('lineHeight: 1.55'), 'the copy is set at a comfortable line height');
  assert.ok(SRC.includes('fontSize: "9.5pt"'), 'the copy is set at report body size');
  // Section-like padding is gone: the page keeps a small frame margin only.
  assert.ok(SRC.includes('padding: compact ? "0 0 3mm 0" : "8mm 12mm"'), 'top and bottom padding is modest');
});

test('the blank spacer blocks in the copy are collapsed', () => {
  // The published copy carries <p><br></p> blocks between paragraphs. Left
  // alone they render as full blank lines — the "large gap" between paragraphs.
  assert.ok(
    SRC.includes('.about-sound-proof-copy p:has(> br:only-child) { display: none; }'),
    'a line-break-only paragraph renders as nothing',
  );
  assert.ok(SRC.includes('.about-sound-proof-copy p:empty'), 'an empty paragraph renders as nothing');
  // The real paragraphs are untouched: they still render one per paragraph.
  const rendered = renderToStaticMarkup(
    React.createElement(PublicationContentHtml, { html: reportCopy, variant: 'print' }),
  );
  assert.equal((rendered.match(/<p\b/g) || []).length, (reportCopy.match(/<p\b/g) || []).length);
});

test('each topic in the app article moves intact at every possible paragraph break', () => {
  const blocks = Array.from(reportCopy.matchAll(/<(p|h[1-6])\b/gi), m => m[1]);
  const units = blocks.map((tag, i) => ({bottom: i+1, paragraph: tag === 'p', sectionHeading: tag !== 'p'}));
  const topics = units.flatMap((u, i) => u.sectionHeading ? [i] : []);
  assert.equal(topics.length, 5);
  topics.forEach((first, i) => {
    const end = topics[i+1] ?? units.length;
    for (let limit = first; limit < end; limit++) {
      assert.equal(planContinuation(units, limit), first);
    }
  });
  assert.equal(planContinuation(units, units.length), -1);
});

test('brand typography is used', () => {
  // The family authority is the shared report typography module: this page asks
  // it for the body family and for the section-heading style (family, weight,
  // tracking, leading), instead of restating any family of its own.
  const typographySrc = fs.readFileSync('src/components/report/typography/reportTypography.js', 'utf8');
  assert.ok(SRC.includes('reportSectionHeadingStyle'), 'the page title uses the shared report heading style');
  assert.ok(typographySrc.includes('fontFamily: REPORT_FONT_HEADING'),
    'the shared heading style carries the authority heading family');
  assert.ok(SRC.includes('REPORT_FONT_BODY as FONT_BODY'), 'the body family comes from the report authority');
  assert.ok(SRC.includes('fontFamily: FONT_BODY'), 'the page is set in the brand body family');
  assert.ok(!SRC.includes('fontFamily: "Futura'), 'the page never restates the heading family itself');
  // The copy renderer never sets a family of its own, so the brand font inherits.
  const rendererSrc = fs.readFileSync('src/components/publicationContent/PublicationContentHtml.jsx', 'utf8');
  assert.ok(!rendererSrc.includes('fontFamily'), 'the copy renderer does not override the brand family');
});

test('the published copy passes through unchanged', () => {
  // The page hands the copy it resolved straight to the renderer — no rewriting.
  assert.ok(SRC.includes('html={copy}'), 'the page renders the resolved copy unchanged');
  assert.ok(!SRC.includes('replace('), 'the copy is never string-manipulated in the page');
  // The default copy still renders as paragraphs, one block per paragraph.
  const rendered = renderToStaticMarkup(
    React.createElement(PublicationContentHtml, { html: reportCopy, variant: 'print' }),
  );
  const paragraphCount = (reportCopy.match(/<p\b/g) || []).length;
  assert.ok(paragraphCount >= 6, 'the default copy is a multi-paragraph document');
  assert.equal((rendered.match(/<p\b/g) || []).length, paragraphCount, 'every default paragraph is still present');
  const text = textOf(rendered);
  assert.equal(text, textOf(reportCopy));
  assert.ok(rendered.includes(reportCopy));
  const custom = '<p>Custom report text.</p>';
  assert.equal(resolveAboutSoundProofHtml(custom), custom);
});

test('the printed page (PDF) keeps rendering the page', () => {
  const section = fs.readFileSync('src/components/report/technical/TechnicalAboutSoundProofSection.jsx', 'utf8');
  assert.ok(section.includes('<AboutSoundProofReportPage html={html} />'));
  assert.ok(SRC.includes('const copy = resolveAboutSoundProofHtml(html);'));
});

test('no layout overflow: the column is width-constrained', () => {
  // A fixed maximum measure keeps the text inside the page frame at any width,
  // and the page itself is a column flex container that never widens the sheet.
  assert.ok(SRC.includes('boxSizing: "border-box"'), 'the page keeps its padding inside its width');
  assert.ok(!SRC.includes('width: "165mm"'), 'the wide two-column measure is retired');
  assert.ok(SRC.includes('flexDirection: "column"'), 'the page stacks logo, title and copy in one column');
});