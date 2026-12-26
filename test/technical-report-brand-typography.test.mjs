// technical-report-brand-typography.test.mjs
// ---------------------------------------------------------------------------
// ACCEPTANCE — Artcoustic brand typography, RP22 level pills and the FAIL label
// in the Technical Report and its exported PDF.
//
//   A  brand typography   every Technical Report surface reads the shared tokens,
//                         and no surface declares a stack of its own
//   B  header rhythm      uppercase headings, tracking +100, line height 1.2
//   C  body type          Didact Gothic, 11pt A4 copy, normal tracking, line height 1.4
//   D  pill centring      a fixed box with the label centred in it (line-height
//                        sourced per variant; print variants centre by content height)
//   E  fail label         the summary's fifth bucket reads FAIL × n, never "–"
//   F  fail colour        the one canonical FAIL token — the brand's #4A230F
//   G  PDF export         the printed document carries the same fonts, tracking
//                         and pill boxes as the preview
//
// Type and colour are decided by two existing authorities and nothing else:
//   src/components/report/typography/reportTypography.js
//   src/components/utils/rp22Colors.jsx
// ---------------------------------------------------------------------------

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  REPORT_FONT_BODY,
  REPORT_FONT_HEADING,
  REPORT_TRACKING_BODY,
  REPORT_TRACKING_HEADING,
  REPORT_LEADING_BODY,
  REPORT_LEADING_HEADING,
  reportSectionHeadingStyle,
  reportBodyStyle,
  resolveReportProfile,
} from '../src/components/report/typography/reportTypography.js';
import { resolveGradeToken, RP22_GRADE_TOKENS } from '../src/components/utils/rp22Colors.jsx';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const TOKENS = '../src/components/report/typography/reportTypography.js';
const RP22_COLORS = '../src/components/utils/rp22Colors.jsx';
const PILL = '../src/components/ui/RP22GradingPill.jsx';
const BADGE = '../src/components/report/technical/TechnicalLevelBadge.jsx';
const SUMMARY = '../src/components/report/technical/TechnicalPerformanceSummary.jsx';
const OVERVIEW = '../src/components/report/technical/TechnicalProjectOverview.jsx';
const PARAM_PAGE = '../src/components/report/technical/TechnicalParameterPage.jsx';
const GRAPH = '../src/components/report/technical/BassResponseGraphSection.jsx';
const SCORECARD = '../src/components/report/technical/TechnicalAsdrScorecard.jsx';
const NOTICE = '../src/components/report/technical/TechnicalReportNotice.jsx';
const ABOUT_PAGE = '../src/components/report/AboutSoundProofReportPage.jsx';
const REPORT_PAGE = '../src/pages/RP22Report.jsx';
const HOW_TO_READ = '../src/components/report/HowToReadThisReportPage.jsx';
const PRINT_STYLES = '../src/components/report/ReportPrintStyles.jsx';
const PRINT_WINDOW = '../src/components/report/reportPrintWindow.js';
const TECH_PRINT_WINDOW = '../src/components/report/technical/technicalReportPrintWindow.js';

/** Every Technical Report surface whose type must come from the tokens. */
const REPORT_SURFACES = [
  SUMMARY,
  OVERVIEW,
  PARAM_PAGE,
  GRAPH,
  SCORECARD,
  NOTICE,
  ABOUT_PAGE,
  REPORT_PAGE,
];

/** A local font stack: the very drift this work removes. */
const LOCAL_STACK = /Futura|Didact|Century Gothic|Arial|Helvetica|system-ui|sans-serif/;

test('A. the Technical Report declares no font stack of its own', () => {
  for (const file of REPORT_SURFACES) {
    const offenders = read(file)
      .split('\n')
      .filter((line) => /fontFamily:/.test(line) && LOCAL_STACK.test(line));
    assert.deepEqual(offenders, [], `${file} wrote a local font stack: ${offenders.join(' | ')}`);
  }
});

test('A. every Technical Report heading surface reads the shared heading token', () => {
  for (const file of [SUMMARY, OVERVIEW, PARAM_PAGE, GRAPH, SCORECARD, ABOUT_PAGE]) {
    const source = read(file);
    assert.match(source, /reportSectionHeadingStyle/, `${file} does not use the section-heading token`);
    assert.match(
      source,
      /from '@\/components\/report\/typography\/reportTypography'|from "@\/components\/report\/typography\/reportTypography"/,
      `${file} does not import the token module`,
    );
  }
  const notice = read(NOTICE);
  assert.match(notice, /REPORT_FONT_BODY/);
  assert.equal(LOCAL_STACK.test(notice.split('fontFamily:')[1] || ''), false);
});

test('A. the report page carries the brand stacks through the tokens', () => {
  const source = read(REPORT_PAGE);
  assert.match(source, /import \{[\s\S]*REPORT_FONT_HEADING,[\s\S]*\} from '@\/components\/report\/typography\/reportTypography'/);
  assert.match(source, /fontFamily: REPORT_FONT_HEADING/);
  assert.match(source, /fontFamily: REPORT_FONT_BODY/);
  // The RP22 and RP23 explanations are document headings, and they are the
  // report's reference material: they print once, word for word, on the How to
  // Read page in the back matter. The Technical Report's own front page carries
  // the cover and this report's seating-coverage statement only.
  const coverHeadings = (source.match(/data-report-section-heading="true" style=\{reportSectionHeadingStyle\(/g) || []).length;
  assert.equal(coverHeadings, 0);

  const reference = read(HOW_TO_READ);
  assert.match(reference, /data-report-section-heading="true"[\s\S]{0,60}reportSectionHeadingStyle\('11pt'/, 'the reference headings read the shared heading token');
  assert.match(reference, /CEDIA RP22 - Immersive Audio Performance Levels/);
  assert.match(reference, /RP23 - Image Performance/);
  assert.match(reference, /The minimum level of performance necessary to convey basic artistic intent\./);
  assert.match(reference, /The maximum level of achievable performance across every parameter\./);
  assert.match(reference, /CEDIA's forthcoming RP23 document will address best practice for image\./);
  assert.match(reference, /Performance levels apply to both individual seating positions as well as the room/);
});

test('B. report headings are uppercase, tracked +100, leading 1.2', () => {
  assert.equal(REPORT_TRACKING_HEADING, '0.1em');
  assert.equal(REPORT_LEADING_HEADING, 1.2);

  const heading = reportSectionHeadingStyle('18pt', { color: '#213428' });
  assert.equal(heading.fontFamily, REPORT_FONT_HEADING);
  assert.equal(heading.textTransform, 'uppercase');
  assert.equal(heading.letterSpacing, '0.1em');
  assert.equal(heading.lineHeight, 1.2);
  assert.equal(heading.fontSize, '18pt');
  // A caller may pass colour and spacing — never type.
  assert.equal(heading.color, '#213428');
});

test('B. the heading face is Didact Gothic, with the Century Gothic fallback', () => {
  // REPORT-06.1: the PDF capture embeds Didact Gothic and nothing else. A face
  // the capture does not have is a face the issued document substitutes, so the
  // heading token names Didact Gothic first, as the body token always has.
  assert.match(REPORT_FONT_HEADING, /'Didact Gothic'/);
  assert.match(REPORT_FONT_HEADING, /'Century Gothic'/);
  assert.equal(/Futura/.test(REPORT_FONT_HEADING), false);
});

test('B. the A4 profile states the approved A4 role sizes', () => {
  // REPORT-07B.4: the profile resolves to the role table's own sizes, so a
  // stylesheet token and an inline role can never print the same text at two
  // different sizes. The presentation profile keeps its own 60pt title.
  const a4 = resolveReportProfile('a4');
  assert.equal(a4.title, '24pt');
  assert.equal(a4.header, '18pt');
  assert.equal(a4.subheader, '14pt');
  assert.equal(a4.body, '11pt');
  assert.equal(a4.meta, '9pt');
  assert.equal(resolveReportProfile('presentation').title, '60pt');
});

test('C. body copy is Didact Gothic, sentence case, normal spacing, leading 1.4', () => {
  assert.match(REPORT_FONT_BODY, /'Didact Gothic'/);
  assert.match(REPORT_FONT_BODY, /'Century Gothic'/);

  const body = reportBodyStyle();
  assert.equal(body.fontFamily, REPORT_FONT_BODY);
  assert.equal(body.fontSize, '11pt');
  assert.equal(body.letterSpacing, 'normal');
  assert.equal(body.lineHeight, 1.4);
  assert.equal(body.textTransform, 'none');

  assert.equal(REPORT_TRACKING_BODY, 'normal');
  assert.equal(REPORT_LEADING_BODY, 1.4);
});

test('D. the printed pill takes its fixed box from the one pill authority', () => {
  const source = read(PILL);
  const authority = read('../src/components/report/rp22PillAuthority.js');

  // One printed presentation: every print spelling resolves to the authority.
  assert.match(source, /rp22PrintPillStyle/);
  assert.match(source, /from "@\/components\/report\/rp22PillAuthority"/);
  assert.match(source, /const PRINT_VARIANTS = new Set\(\["print", "printCompact", "report"\]\)/);

  // The authority states the approved physical box...
  assert.match(authority, /widthMm: 11\.2/);
  assert.match(authority, /heightMm: 8\.2/);
  assert.match(authority, /borderMm: 0\.4/);
  assert.match(authority, /radiusMm: 1\.2/);
  assert.match(authority, /fontSize: reportTypeSize\('performancePill'\)/);

  // ...as a border-box with the label centred inside it, so a row of pills is
  // one row of identical boxes and no label can drift high or low.
  assert.match(authority, /boxSizing: 'border-box'/);
  assert.match(authority, /display: 'inline-flex'/);
  assert.match(authority, /alignItems: 'center'/);
  assert.match(authority, /justifyContent: 'center'/);
  assert.match(authority, /textAlign: 'center'/);
  assert.match(authority, /whiteSpace: 'nowrap'/);

  // No printed pixel geometry survives in the renderer.
  assert.equal(/height: size\.height/.test(source), false);
  assert.equal(/lineHeight: "18px"/.test(source), false);
});

test('D. the Technical Report level badge renders the one printed pill', () => {
  const source = read(BADGE);
  // The badge is not a second pill: it renders the canonical one, so the level
  // prints at the authority's box on this page as on every other.
  assert.match(source, /<RP22GradingPill level=\{level\} variant="print" \/>/);
  // And it states no box, type or colour of its own.
  assert.equal(/height:/.test(source), false);
  assert.equal(/minWidth:/.test(source), false);
  assert.equal(/fontSize:/.test(source), false);
  assert.equal(/resolveGradeToken/.test(source), false);
});

test('E. the summary counts every level, and the fifth bucket is FAIL', () => {
  const source = read(SUMMARY);
  const blocks = source.match(/<LevelCountBlock[^>]*\/>/g) || [];
  assert.equal(blocks.length, 5, 'L4, L3, L2, L1 and FAIL are all shown');
  for (const level of ['L4', 'L3', 'L2', 'L1']) {
    assert.ok(blocks.some((block) => block.includes(`level="${level}"`)), `${level} is missing`);
  }
  const fail = blocks.find((block) => block.includes('level="FAIL"'));
  assert.ok(fail, 'the fifth bucket must be FAIL');
  // FAIL is the failure count, shown even when it is zero.
  assert.match(fail, /count=\{roomLevelCounts\?\.fail \?\? 0\}/);
});

test('E. no dash is used as a level label in the summary', () => {
  const source = read(SUMMARY);
  assert.equal(source.includes('level="—"'), false);
  assert.equal(source.includes('unassessed'), false);
  // A dash is still the honest answer for an unassessed value elsewhere, and a
  // zero level is a failure — that distinction lives in the colour authority.
  assert.equal(resolveGradeToken('FAIL').label, 'FAIL');
  assert.equal(resolveGradeToken(0).key, 'FAIL');
  assert.equal(resolveGradeToken('—').key, 'DASH');
  assert.equal(resolveGradeToken('—').label, '—');
});

test('F. FAIL uses the one canonical token, the brand burgundy #4A230F', () => {
  const { token, key } = resolveGradeToken('FAIL');
  assert.equal(key, 'FAIL');
  assert.equal(token.bg, RP22_GRADE_TOKENS.FAIL.bg);
  assert.equal(token.border, '#4A230F');
  assert.equal(token.text, '#FFFFFF');
  assert.equal(token.solid, true);

  // The colour authority declares the FAIL token once; every report surface
  // reads it through the resolver and declares no failure style of its own.
  assert.match(read(RP22_COLORS), /FAIL: \{ bg: "#4A230F", border: "#4A230F", text: "#FFFFFF", solid: true \}/);
  // The pill resolves the colours through it, and the report badge is not a
  // second renderer — it renders the pill.
  assert.match(read(PILL), /resolveGradeToken/);
  assert.match(read(BADGE), /<RP22GradingPill/);
  // The summary carries no colour of its own: it renders the FAIL bucket through
  // the badge, which is the component that owns the token.
  const summary = read(SUMMARY);
  assert.match(summary, /<TechnicalLevelBadge level=\{level\} size="small" \/>/);
  for (const file of [SUMMARY, BADGE, PILL]) {
    const source = read(file);
    assert.equal(/\bFAIL\s*:\s*\{/.test(source), false, `${file} declares its own FAIL token`);
    assert.equal(/failBG|failBg|FailColor|FAIL_COLOR/.test(source), false, `${file} names a fail colour`);
  }
});

test('G. the exported PDF carries the same fonts, tracking and pill boxes', () => {
  // The print window copies the app's stylesheets and the printed node verbatim.
  const window = read(PRINT_WINDOW);
  assert.match(window, /stylesMarkup\(\)/);
  assert.match(window, /node\.outerHTML/);

  const technicalWindow = read(TECH_PRINT_WINDOW);
  assert.match(technicalWindow, /\.print-only\.print-keep-layout/);

  // The report mounts the shared typography system into its own root.
  assert.match(read(REPORT_PAGE), /<ReportTypographyStyles scope="\.rp22-report" profile="a4" \/>/);

  // And its print rules read the canonical variables rather than a local stack.
  const printStyles = read(PRINT_STYLES);
  assert.match(printStyles, /font-family: var\(--report-font-heading\) !important/);
  assert.match(printStyles, /letter-spacing: var\(--report-heading-tracking\) !important/);
  assert.match(printStyles, /line-height: var\(--report-heading-leading\) !important/);
  assert.match(printStyles, /font-family: var\(--report-font-body\) !important/);

  // No print rule resizes a pill: the printed box is the pill authority's, and a
  // local override — even one that changed dimensions only — would print the
  // same level at a second physical size.
  assert.equal(/\.rp22-report \.tech-seat-badge/.test(printStyles), false);
  const pillRules = printStyles.match(/\.rp22-report [^{]*pill[^{]*\{[^}]*\}/g) || [];
  for (const rule of pillRules) {
    assert.equal(/height:/.test(rule), false, `a print rule states a pill height: ${rule}`);
    assert.equal(/font-size:/.test(rule), false, `a print rule states a pill size: ${rule}`);
  }
});

test('G. the token module is the single typography authority', () => {
  const tokens = read(TOKENS);
  assert.match(tokens, /export const REPORT_FONT_HEADING/);
  assert.match(tokens, /export function reportSectionHeadingStyle/);
  assert.match(tokens, /export function reportBodyStyle/);
  // Each stack is written once, and both helpers read it. No face the capture
  // cannot embed is named anywhere in the token module.
  assert.equal((tokens.match(/'Didact Gothic'/g) || []).length, 2);
  assert.equal(/Futura/.test(tokens), false);
});