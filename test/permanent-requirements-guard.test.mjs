// PERMANENT-REQUIREMENTS — guards the mechanically checkable subset of
// docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md. These are standing
// application-wide requirements, so a failure here is a regression defect, not
// a style preference.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { REPORT_FONT_HEADING, REPORT_FONT_BODY } from '../src/components/report/typography/reportTypography.js';
import { CHARS_PER_LINE } from '../src/components/report/technical/productJustification/parameterPageBudget.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

const REGISTER = 'docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md';
const CARD = 'src/components/report/technical/TechnicalParameterCard.jsx';
const BUDGET = 'src/components/report/technical/productJustification/parameterPageBudget.js';
const HEADER = 'src/components/report/ReportPrintHeader.jsx';
const CSS = 'src/index.css';

const numberIn = (source, pattern, label) => {
  const match = source.match(pattern);
  assert.ok(match, `${label} could not be read`);
  return Number(match[1]);
};

// §1, §2, §3, §4, §5, §6, §7 must all remain recorded.
test('the permanent requirements register exists with all seven sections', () => {
  assert.equal(existsSync(join(root, REGISTER)), true);
  const doc = read(REGISTER);
  for (const heading of [
    '## 1. Typography and visual identity',
    '## 2. Document layout and pagination',
    '## 3. Drawing accuracy and graphical quality',
    '## 4. Engineering results and numerical presentation',
    '## 5. System Health and application responsiveness',
    '## 6. Document integrity and verification',
    '## 7. Regression and change control',
  ]) {
    assert.ok(doc.includes(heading), `${heading} is missing from the register`);
  }
});

// Every section must name what enforces it, so the register never becomes
// prose nobody can check.
test('every requirement section names its enforcing authority', () => {
  const doc = read(REGISTER);
  const sections = doc.split(/\n## \d+\. /).slice(1);
  assert.equal(sections.length, 7);
  for (const section of sections) {
    assert.ok(
      section.includes('**Enforced by**'),
      `a requirement section has no enforcing authority: ${section.split('\n')[0]}`,
    );
  }
});

// §1. Didact Gothic is the one report face, declared in the shared authority
// and in the design tokens that every document surface reads.
test('Didact Gothic is the single report face', () => {
  for (const family of [REPORT_FONT_HEADING, REPORT_FONT_BODY]) {
    assert.ok(
      /^['"]?Didact Gothic/.test(family),
      `a report font role does not lead with Didact Gothic: ${family}`,
    );
  }
  const css = read(CSS);
  for (const token of ['--font-report-heading', '--font-report-body']) {
    const line = css.split('\n').find((entry) => entry.trim().startsWith(`${token}:`));
    assert.ok(line, `${token} is not declared`);
    assert.ok(line.includes('Didact Gothic'), `${token} is not Didact Gothic`);
  }
});

// §1 and §2. A printed card's body is body copy, not a footnote, and the page
// budget must model that same measure so the planner never overfills a page.
test('the printed parameter card keeps a readable body hierarchy', () => {
  const card = read(CARD);
  const body = numberIn(card, /fsBody:\s*"([\d.]+)pt"/, 'card body size');
  const label = numberIn(card, /fsLabel:\s*"([\d.]+)pt"/, 'card label size');
  const category = numberIn(card, /fsCategory:\s*"([\d.]+)pt"/, 'card category size');

  assert.ok(body >= 8, `card body has fallen below 8pt (${body}pt)`);
  assert.ok(label >= 7, `card label has fallen below 7pt (${label}pt)`);
  assert.ok(category >= 7, `card category has fallen below 7pt (${category}pt)`);
  assert.ok(label < body, 'the label must sit below the body in the hierarchy');
});

test('the page budget measures the same body size the card prints', () => {
  const card = read(CARD);
  const budget = read(BUDGET);
  const bodyPt = numberIn(card, /fsBody:\s*"([\d.]+)pt"/, 'card body size');

  // 8 pt at 1.35 leading is 10.8 pt, which is 3.81 mm.
  const actualLineMm = (bodyPt * 1.35 * 25.4) / 72;
  const budgetLineMm = numberIn(budget, /const BODY_LINE_MM = ([\d.]+)/, 'budget line height');
  assert.ok(
    budgetLineMm >= actualLineMm * 0.97,
    `the budget assumes ${budgetLineMm}mm per line but the card prints ${actualLineMm.toFixed(2)}mm, so pages can overflow`,
  );

  // The characters-per-line estimate scales inversely with the body size.
  const capacity = 864 / bodyPt;
  assert.ok(
    CHARS_PER_LINE <= capacity * 1.02,
    `the budget assumes ${CHARS_PER_LINE} characters per line at ${bodyPt}pt, which the face cannot fit`,
  );
});

// §1. The logo is never distorted: its height is always derived from its width
// and its fixed aspect ratio, in both the measured and the print path.
test('the report logo is never distorted', () => {
  const header = read(HEADER);
  assert.ok(
    header.includes('/ header.logoAspectRatio'),
    'the measured logo height no longer derives from its aspect ratio',
  );
  assert.ok(
    header.includes('/ BRAND.logoAspectRatio'),
    'the print logo height no longer derives from its aspect ratio',
  );
  assert.equal(
    /logoHeightPx|logoHeightMm/.test(header),
    false,
    'an independent logo height was introduced, which allows distortion',
  );
});