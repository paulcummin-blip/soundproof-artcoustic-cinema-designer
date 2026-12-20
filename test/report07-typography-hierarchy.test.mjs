/**
 * REPORT-07 — Technical Report typography hierarchy and drawing authority.
 *
 * Guards the approved A4 printed hierarchy: every role states the approved size,
 * every role is set in the one approved face, the printed parameter card takes
 * its sizes from the role table rather than stating its own numbers, and the
 * page space budget measures the body size the card actually prints.
 *
 * A violation here is a regression defect, not a styling preference: the same
 * text must print at the same physical size on every page of every report.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const TYPO = await import('../src/components/report/typography/reportTypography.js');
const BUDGET = await import(
  '../src/components/report/technical/productJustification/parameterPageBudget.js'
);

/** The approved hierarchy, exactly as agreed. */
const APPROVED = {
  documentTitle: '24pt',
  pageHeading: '18pt',
  sectionHeading: '14pt',
  parameterTitle: '12pt',
  keyResult: '16pt',
  body: '11pt',
  productJustification: '11pt',
  productName: '11pt',
  tableContent: '10pt',
  tableHeading: '9pt',
  performancePill: '10pt',
  drawingLabel: '9pt',
  caption: '9pt',
};

test('every approved report role exists at its approved size', () => {
  for (const [role, size] of Object.entries(APPROVED)) {
    const token = TYPO.REPORT_TYPE_ROLES[role];
    assert.ok(token, `role "${role}" is missing from the report type hierarchy`);
    assert.equal(token.size, size, `role "${role}" must print at ${size}`);
  }
});

test('no role outside the approved hierarchy is silently introduced', () => {
  assert.deepEqual(
    [...TYPO.REPORT_TYPE_ROLE_NAMES].sort(),
    Object.keys(APPROVED).sort(),
    'the hierarchy gained or lost a role',
  );
});

test('every role is set in the one approved report face', () => {
  for (const [role, token] of Object.entries(TYPO.REPORT_TYPE_ROLES)) {
    assert.match(
      token.family,
      /Didact Gothic/,
      `role "${role}" must name Didact Gothic first so the PDF embeds the approved face`,
    );
    assert.ok(token.weight > 0, `role "${role}" must state a weight`);
    assert.ok(token.leading >= 1, `role "${role}" must state a line height`);
  }
});

test('headings may be uppercase; body copy stays sentence case', () => {
  assert.equal(TYPO.REPORT_TYPE_ROLES.documentTitle.transform, 'uppercase');
  assert.equal(TYPO.REPORT_TYPE_ROLES.pageHeading.transform, 'uppercase');
  assert.equal(TYPO.REPORT_TYPE_ROLES.sectionHeading.transform, 'uppercase');
  assert.equal(TYPO.REPORT_TYPE_ROLES.body.transform, 'none');
  assert.equal(TYPO.REPORT_TYPE_ROLES.productJustification.transform, 'none');
  assert.equal(TYPO.REPORT_TYPE_ROLES.parameterTitle.transform, 'none');
});

test('the role recipes and sizes are exposed, never re-stated by a component', () => {
  const style = TYPO.reportTypeRole('body');
  assert.equal(style.fontSize, APPROVED.body);
  assert.match(style.fontFamily, /Didact Gothic/);
  assert.equal(TYPO.reportTypeSize('keyResult'), APPROVED.keyResult);
  // The stylesheet tokens carry the same numbers, so CSS states a role too.
  const vars = TYPO.reportTypographyVars('a4');
  assert.equal(vars['--report-page-heading-size'], APPROVED.pageHeading);
  assert.equal(vars['--report-section-heading-size'], APPROVED.sectionHeading);
  assert.equal(vars['--report-caption-size'], APPROVED.caption);
  assert.equal(vars['--report-key-result-size'], APPROVED.keyResult);
});

test('the printed parameter card reads its sizes from the role table', () => {
  const card = read('src/components/report/technical/TechnicalParameterCard.jsx');
  for (const role of ['caption', 'parameterTitle', 'keyResult', 'body', 'tableContent']) {
    assert.ok(
      card.includes(`reportTypeSize("${role}")`),
      `the printed parameter card must take the ${role} role from the hierarchy`,
    );
  }
  // The print branch states no point size of its own.
  const printBranch = card.slice(card.indexOf('pad: "2mm 3.5mm"'), card.indexOf('};', card.indexOf('pad: "2mm 3.5mm"')));
  assert.doesNotMatch(
    printBranch,
    /\d+(\.\d+)?pt/,
    'the printed card must not state a local point size',
  );
});

test('the category banner and page heading take the approved roles', () => {
  const banner = read('src/components/report/technical/TechnicalCategoryBanner.jsx');
  assert.ok(banner.includes('reportTypeSize("sectionHeading")'), 'category banner is a section heading');
  assert.ok(banner.includes('reportTypeSize("caption")'), 'banner label is a caption');

  const styles = read('src/components/report/ReportPrintStyles.jsx');
  assert.ok(
    styles.includes('font-size: var(--report-page-heading-size) !important;'),
    'the parameter page heading must print at the approved page-heading size',
  );
  assert.ok(
    styles.includes('font-size: var(--report-caption-size) !important;'),
    'the page subtitle must print at the approved caption size',
  );
});

test('the page budget measures the body size the card actually prints', () => {
  // 11 pt at 1.4 leading is 15.4 pt ≈ 5.4 mm.
  assert.ok(
    BUDGET.BODY_LINE_MM >= 5.3 && BUDGET.BODY_LINE_MM <= 5.5,
    `the budget must measure the 11 pt body (got ${BUDGET.BODY_LINE_MM} mm per line)`,
  );
  // Fewer characters fit per line at 11 pt than at the old 8 pt.
  assert.ok(
    BUDGET.CHARS_PER_LINE <= 80,
    'the characters-per-line estimate must follow the larger body size',
  );
});

test('a page still fits its cards at the approved sizes', () => {
  const cards = [1, 2, 3].map((n) => ({
    baseMm: BUDGET.estimateCardMm({ paramId: n, short: 's'.repeat(70) }),
    narrative: null,
  }));
  const plan = BUDGET.planPageTiersDetailed({ isFirst: true, segmentCount: 1, cards });
  assert.equal(plan.fits, true, 'three cards must still fit one A4 parameter frame');
});

test('the hierarchy is recorded in the standing requirements register', () => {
  const register = read('docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md').replace(/\s+/g, '');
  for (const size of Object.values(APPROVED)) {
    assert.ok(
      register.includes(size.replace(/\s+/g, '')),
      `the register must record the ${size} role`,
    );
  }
  assert.match(register, /REPORT_TYPE_ROLES|reporttypehierarchy/i);
});