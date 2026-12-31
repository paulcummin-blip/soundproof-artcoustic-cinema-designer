// PERMANENT-REQUIREMENTS — guards the mechanically checkable subset of
// docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md. These are standing
// application-wide requirements, so a failure here is a regression defect, not
// a style preference.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { REPORT_FONT_HEADING, REPORT_FONT_BODY, REPORT_TYPE_ROLES } from '../src/components/report/typography/reportTypography.js';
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

// Every accepted requirement section must remain recorded.
test('the permanent requirements register exists with every accepted section', () => {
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
    '## 8. Single source of drawing and engineering truth',
    '## 9. Issued-document rendering path verification',
    '## 10. Single authoritative RP22 design result and consumer parity',
    '## 11. iPad readiness and touch-first compatibility',
    '## 12. Physical design integrity and intentional editing',
    '## 13. Commercial editorial standard for client documents',
    '## 14. ADI Language: the shared editorial authority',
    '## 15. ADI Knowledge: specialist understanding, never authority',
    '## 16. Report capture and issued-document storage integrity',
    '## 18. Regional measurement acceptance (ADI-INT-01A.2)',
    '## 19. International pricing (ADI-INT-01B)',
    '## 20. Local pricing requests (ADI-INT-01C)',
    '## 17. Guardian: continuous read-only monitoring (GUARDIAN-02)',
    '## 28. Continuous Design Freedom (UX-001',
    '## 29. Preliminary cancellation guidance (SEAT-16G',
    '## 30. Preliminary Subwoofer Layout cancellation judgement (UAT-07D',
    '## 31. Seat-led bass placement and shared cancellation evidence (UAT-08D',
    '## 32. Commercial up front. Technical in the background. (UAT-11)',
  ]) {
    assert.ok(doc.includes(heading), `${heading} is missing from the register`);
  }
});

// Every section must name what enforces it, so the register never becomes
// prose nobody can check.
test('every requirement section names its enforcing authority', () => {
  const doc = read(REGISTER);
  const sections = doc.split(/\n## \d+\. /).slice(1);
  // Check the numbered register together with the enforcing authority in every section.
  assert.equal(sections.length, 32);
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
// §1. REPORT-07. The printed card takes its sizes from the approved role
// hierarchy, so equivalent text prints at the same physical size on every page.
test('the printed parameter card keeps a readable body hierarchy', () => {
  const card = read(CARD);
  const role = (name) => {
    const token = REPORT_TYPE_ROLES[name];
    assert.ok(token, `the report type hierarchy is missing the "${name}" role`);
    return Number(String(token.size).replace('pt', ''));
  };

  const body = role('body');
  const label = role('caption');
  const category = role('caption');
  const title = role('parameterTitle');
  const result = role('keyResult');

  assert.ok(body >= 11, `card body has fallen below 11pt (${body}pt)`);
  assert.ok(label >= 9, `card label has fallen below 9pt (${label}pt)`);
  assert.ok(category >= 9, `card category has fallen below 9pt (${category}pt)`);
  assert.ok(label < body, 'the label must sit below the body in the hierarchy');
  assert.ok(title > body && result > title, 'title and result must outrank body copy');

  // The card names the roles instead of stating its own point sizes.
  for (const name of ['body', 'caption', 'parameterTitle', 'keyResult', 'tableContent']) {
    assert.ok(card.includes(`reportTypeSize("${name}")`), `the card must take the ${name} role`);
  }
  assert.doesNotMatch(card, /fsBody:\s*"[\d.]+pt"/, 'the card states a local body size again');
});

test('the page budget measures the same body size the card prints', () => {
  const budget = read(BUDGET);
  const bodyPt = Number(String(REPORT_TYPE_ROLES.body.size).replace('pt', ''));
  const leading = Number(REPORT_TYPE_ROLES.body.leading);

  // The card prints the body role at the role's own leading; the budget must
  // never assume less space per line than the card actually uses.
  const actualLineMm = (bodyPt * leading * 25.4) / 72;
  const budgetLineMm = numberIn(budget, /BODY_LINE_MM = ([\d.]+)/, 'budget line height');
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

// §9. A presentation correction reaches the issued document only when the
// PRINT renderer consumes the same artwork authority as the screen renderer.
// PrintP5Content draws its own page; PrintP7Content delegates to the client P7
// component. Both paths must reach the model artwork authority, otherwise a
// screen-only correction leaves the exported page on a generic marker.
test('the print renderers consume the model artwork authority', () => {
  for (const path of [
    'src/components/report/client/print/PrintP5Content.jsx',
    'src/components/report/client/ClientP7FrontWides.jsx',
  ]) {
    const source = read(path);
    assert.ok(
      source.includes('ReportSpeakerMarker'),
      `${path} does not draw loudspeakers through the model artwork authority`,
    );
  }

  // A print renderer never draws its own loudspeaker dot in place of the
  // installed cabinet.
  const p5 = read('src/components/report/client/print/PrintP5Content.jsx');
  assert.equal(
    /speakerDot|drawSpeakerCircle/.test(p5),
    false,
    'the P5 print page draws a generic loudspeaker marker again',
  );
});

// §8 and §9. REPORT-07B.3R.3. Sharing the marker is not enough: every printed
// plan page must also supply the design's own orientation, or the front pair is
// drawn straight while the authoritative design has it angled.
test('the printed plan pages receive the design aim', () => {
  const markerWithAim = /<ReportSpeakerMarker[\s\S]{0,400}?lcrAimMode/;

  assert.ok(
    markerWithAim.test(read('src/components/report/client/print/PrintP5Content.jsx')),
    'the printed P5 page draws loudspeakers without the design LCR aim',
  );
  assert.ok(
    markerWithAim.test(read('src/components/report/client/ClientSplCapabilityPlan.jsx')),
    'the P12 / P13 plan draws loudspeakers without the design LCR aim',
  );

  const pages = read('src/components/report/projectReport/useProjectReportPages.jsx');
  for (const page of ['p2-system-architecture', 'front-soundstage-dynamic-range', 'non-screen-dynamic-range']) {
    const at = pages.indexOf(`type: "${page}"`);
    assert.ok(at > 0, `${page} print data is missing from the document`);
    assert.ok(
      /lcrAimMode:/.test(pages.slice(at, at + 900)),
      `${page} print data carries no design LCR aim, so the printed page cannot match the design`,
    );
  }
});

// ── RP22 performance pills ───────────────────────────────────────────────────
// A pill is a principal visual element: the same achieved level must print at
// the same physical size, with the same type, on every page of every report.
test('every printed RP22 pill takes one physical presentation authority', () => {
  const authority = read('src/components/report/rp22PillAuthority.js');

  // Physical geometry, stated in millimetres, for every field the requirement names.
  for (const field of ['widthMm', 'heightMm', 'paddingXMm', 'radiusMm', 'borderMm']) {
    assert.match(
      authority,
      new RegExp(`${field}:\\s*[\\d.]+`),
      `the printed pill authority states no ${field}, so a pill size could drift`,
    );
  }

  // Type is the approved performance-pill role, never a local number.
  assert.equal(REPORT_TYPE_ROLES.performancePill.size, '10pt');
  assert.match(authority, /fontSize:\s*reportTypeSize\('performancePill'\)/);
  assert.match(authority, /fontFamily:\s*REPORT_FONT_HEADING/);
  assert.match(authority, /textAlign:\s*'center'/);
  assert.match(authority, /fontWeight:\s*700/);

  // The one renderer consumes the authority and keeps no printed pixel box.
  const pill = read('src/components/ui/RP22GradingPill.jsx');
  assert.match(pill, /rp22PrintPillStyle/, 'the pill renderer does not read the printed pill authority');
  assert.doesNotMatch(
    pill,
    /printCompact:\s*\{[^}]*height:\s*\d/,
    'the pill renderer still states a printed pixel height of its own',
  );

  // Both older print spellings resolve to that one presentation, so a call site
  // still naming "printCompact" or "report" cannot print at a second size.
  for (const spelling of ['print', 'printCompact', 'report']) {
    assert.ok(
      pill.includes(`"${spelling}"`),
      `the pill renderer does not accept the print spelling "${spelling}"`,
    );
  }

  // No second renderer states its own geometry.
  const badge = read('src/components/report/technical/TechnicalLevelBadge.jsx');
  assert.match(badge, /RP22GradingPill/, 'the technical level badge is a parallel pill renderer');
  assert.doesNotMatch(
    badge,
    /fontSize|width:\s*\d/,
    'the technical level badge still states its own pill dimensions',
  );

  // The print stylesheet no longer resizes pills.
  const styles = read('src/components/report/ReportPrintStyles.jsx');
  assert.doesNotMatch(
    styles,
    /\.tech-seat-badge\s*\{/,
    'the print stylesheet still overrides pill dimensions locally',
  );
});

// §10 — single authoritative RP22 design result and consumer parity.
test('§10 is recorded and the published result authority is not a second authority', async () => {
  const doc = read(REGISTER);
  assert.match(doc, /## 10\. Single authoritative RP22 design result and consumer parity/);

  const { resolvePublishedResultText } = await import('../src/components/utils/rp22/publishedResultPresentation.js');
  const { resolveRp22DesignValue } = await import('../src/components/utils/rp22/resolveRp22DesignValue.js');

  // Lower-is-better rounding stays floored: 3.99 dB is 3 dB, never 4 dB.
  assert.equal(resolvePublishedResultText(20, { rawValue: 3.99 }), '±3 dB');
  // A conflicting pre-formatted string can never win over the design value.
  assert.equal(resolvePublishedResultText(20, { rawValue: 3.99, statedText: '±4 dB' }), '±3 dB');
  // The presentation authority adds no rounding rule of its own.
  assert.equal(resolveRp22DesignValue(20, 3.99), 3);
  assert.equal(resolveRp22DesignValue(12, 104.2), 105);
});

// §11 — IPAD-00. iPad readiness. Sound Proof is scheduled for dedicated iPad
// development in January 2027, so new work must not make that objective harder.
// These are compatibility constraints on new work, not a responsive redesign:
// nothing here changes established desktop behaviour.
test('§11 is recorded and the register stays one application', () => {
  const doc = read(REGISTER);
  assert.match(doc, /## 11\. iPad readiness and touch-first compatibility/);
  assert.match(doc, /January 2027/);

  // The requirement's teeth: device-level verification is required, touch
  // targets have a stated size, and tablet adaptations never fork the
  // engineering authorities into a second application.
  assert.match(doc, /\*\*not\*\* iPadOS Safari acceptance/);
  assert.match(doc, /44 CSS\s+pixels/);
  assert.match(doc, /never establish separate business logic/);

  // One viewport-height authority, stated with a dynamic-viewport fallback.
  const css = read(CSS);
  assert.match(css, /--workspace-height:\s*100vh;/);
  assert.match(css, /@supports \(height: 100dvh\)/);
  assert.match(css, /--workspace-height:\s*100dvh;/);

  // Neither workspace layout states a viewport height of its own, so a second
  // competing authority (and a desktop-only fixed height) cannot be introduced
  // through them.
  for (const path of [
    'src/components/roomdesigner/ViewModeLayout.jsx',
    'src/components/ui/ResizableTwoColumnLayout.jsx',
  ]) {
    const source = read(path);
    assert.doesNotMatch(
      source,
      /height:\s*["']?100vh/,
      `${path} states its own fixed viewport height instead of the shared authority`,
    );
    assert.doesNotMatch(
      source,
      /\bdvh\b/,
      `${path} states a second dynamic viewport authority`,
    );
    assert.ok(
      source.includes('var(--workspace-height)'),
      `${path} no longer consumes the shared workspace height`,
    );
  }

  // The developer README points at the requirement.
  const readme = read('README.md');
  assert.match(readme, /iPad/);
  assert.match(readme, /Section 11/);
});