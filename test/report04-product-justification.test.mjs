import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildProductFacts, artcousticLabel, productsLineFor, parseProductEntry } from '../src/components/report/technical/productJustification/productFacts.js';
import { buildParameterProductNarrative, PRODUCT_JUSTIFIED_PARAMETERS, publishedLevel } from '../src/components/report/technical/productJustification/productNarrative.js';
import { estimateCardMm, narrativeExtraMm, planPageTiers, planPageTiersDetailed, PAGE_FRAME_MM, PAGE_SAFETY_MM } from '../src/components/report/technical/productJustification/parameterPageBudget.js';
import { buildOverviewContributions } from '../src/components/report/technical/productJustification/overviewContribution.js';

const words = (text) => String(text).trim().split(/\s+/).length;

const osprey = { lcr: ['EVOLVE 3-1 × 3'], surrounds: [], overheads: [], subs: [], acousticTreatment: [] };
const reference = {
  lcr: ['Q8-5 × 3'],
  surrounds: ['Q6-3 × 6'],
  overheads: ['Spitfire Cloud × 6'],
  subs: ['SUB4-12 × 2 (front)', 'SUB4-12 × 2 (rear)'],
  acousticTreatment: ['Artcoustic Abfuser × 8'],
};

const seat = (level, id = 's1') => ({ seatId: id, level, isPrimary: id === 's1' });
function summary(levels = {}, extra = {}) {
  const room = {};
  const seatRows = {};
  const seatIds = new Set([4, 5, 6, 9, 10, 16, 17, 20]);
  Object.entries(levels).forEach(([id, level]) => {
    if (seatIds.has(Number(id))) seatRows[`p${id}`] = [seat(level, 's1'), seat('L4', 's2')];
    else room[id] = { level, formatted: '—' };
  });
  return {
    roomResultsByParameter: { ...room, ...(extra.room || {}) },
    project: { reportCounts: { seatResultsByParameter: seatRows } },
  };
}

const allLevels = { 2: 'L4', 4: 'L3', 5: 'L4', 6: 'L3', 8: 'L4', 9: 'L4', 10: 'L3', 12: 'L4', 13: 'L3', 14: 'L2', 16: 'L2', 17: 'L3', 18: 'L4', 19: 'L3', 20: 'L3' };
const referenceSummary = summary(allLevels, {
  room: {
    14: { level: 'L2', achievedCapabilityDb: 127.76, achievedLevel: 4, requestedTargetDb: 112, selectedLevel: 2, pass: true },
    18: { level: 'L4', valueText: '15 Hz' },
  },
});

const narrative = (paramId, products = reference, engineeringSummary = referenceSummary) => buildParameterProductNarrative({
  paramId, facts: buildProductFacts(products), systemSummary: products, engineeringSummary,
});

/* ── product facts ─────────────────────────────────────────────────────────── */

test('product facts are read from the printed schedule, with names, quantities and sides', () => {
  const f = buildProductFacts(reference);
  assert.deepEqual(f.lcr.items, [{ name: 'Q8-5', count: 3, centreCabinets: false }]);
  assert.equal(f.surrounds.count, 6);
  assert.equal(f.overheads.names[0], 'Spitfire Cloud');
  assert.equal(f.subs.count, 4);
  assert.equal(f.subs.groups.length, 2);
  assert.deepEqual(f.subs.groups.map((g) => g.side), ['front', 'rear']);
  assert.equal(f.treatmentQty, 8);
  assert.equal(parseProductEntry('C4-1 × 2 centre cabinets (vertical)').centreCabinets, true);
});

test('products are stated as Artcoustic products exactly once', () => {
  assert.equal(artcousticLabel('EVOLVE 3-1 × 3'), 'Artcoustic EVOLVE 3-1 × 3');
  assert.equal(artcousticLabel('Artcoustic Abfuser × 8'), 'Artcoustic Abfuser × 8');
  assert.equal(artcousticLabel('SUB4-12 × 2, SUB2-12 × 1 (front)'), 'Artcoustic SUB4-12 × 2, Artcoustic SUB2-12 × 1 (front)');
  assert.equal(productsLineFor(reference, ['subs']), 'Artcoustic SUB4-12 × 2 (front) · Artcoustic SUB4-12 × 2 (rear)');
  assert.equal(productsLineFor(osprey, ['surrounds', 'overheads']), '');
});

/* ── approved writing benchmark ────────────────────────────────────────────── */

test('the Osprey House P12 benchmark is reproduced exactly', () => {
  const s = summary({ 12: 'L2' });
  const n = narrative(12, osprey, s);
  assert.equal(n.productsLine, 'Artcoustic EVOLVE 3-1 × 3');
  assert.equal(
    n.full,
    'The EVOLVE 3-1 is well suited to this cinema, achieving Level 2 dynamic capability for the screen channels. '
    + 'Using three identical loudspeakers across the front soundstage helps maintain a consistent tonal character, '
    + 'with clear, natural dialogue and the dynamic capability to deliver the impact and scale of a cinema soundtrack.',
  );
  assert.equal(n.compact, 'The EVOLVE 3-1 is well suited to this cinema, achieving Level 2 dynamic capability for the screen channels.');
});

/* ── writing style and grounding ───────────────────────────────────────────── */

test('every justification is concise, plain and states only published levels', () => {
  PRODUCT_JUSTIFIED_PARAMETERS.forEach((id) => {
    const n = narrative(id);
    assert.ok(n, `P${id} has a justification`);
    assert.ok(words(n.full) <= 62, `P${id} full text is ${words(n.full)} words`);
    assert.ok(words(n.compact) <= 34, `P${id} compact text is ${words(n.compact)} words`);
    assert.ok(n.full.startsWith(n.compact), `P${id} compact is the first sentence of the full text`);
    assert.ok(!/[\u2014]| \u2013 /.test(n.full), `P${id} carries no dashes as punctuation`);
    assert.ok(!/\b(amazing|stunning|unparalleled|world-class|cutting-edge|immersive experience)\b/i.test(n.full));
    assert.ok(!/RP22 (methodology|standard)/i.test(n.full), `P${id} does not re-explain the methodology`);
  });
});

test('the headline parameters state the level the snapshot publishes', () => {
  assert.match(narrative(12).full, /Level 4 dynamic capability for the screen channels/);
  assert.match(narrative(13).full, /Level 3 dynamic capability for the surround and overhead channels/);
  assert.match(narrative(16).full, /Level 2/);
  assert.match(narrative(17).full, /Level 3/);
  assert.match(narrative(18).full, /15 Hz.*Level 4/);
});

test('P14 states the calculated capability, the selected target and what sets the output', () => {
  const n = narrative(14);
  assert.match(n.full, /The four SUB4-12 subwoofers give a calculated post-EQ capability of 128 dBC at the reference position, equivalent to Level 4\./);
  assert.match(n.full, /selected Level 2 target of 112 dBC/);
  assert.match(n.full, /model, their quantity and their placement/);
  assert.equal(n.productsLine, 'Artcoustic SUB4-12 × 2 (front) · Artcoustic SUB4-12 × 2 (rear)');
});

test('performance is attributed to what the calculation actually depends on', () => {
  // Level matching and angles: quantity and position, or matched models, never "more output".
  assert.match(narrative(5).full, /number and positions, not by the model/);
  assert.match(narrative(9).full, /number and positions, not by the model/);
  assert.match(narrative(16).full, /off-axis response .* aimed at the seating, not by quantity/);
  assert.match(narrative(13).full, /own output, its amplification and its distance/);
  assert.match(narrative(18).full, /quantity and placement/);
  assert.match(narrative(19).full, /quantity, placement and optimisation/);
  assert.match(narrative(20).full, /quantity, placement and optimisation/);
  // Capability is never credited to quantity.
  assert.doesNotMatch(narrative(12).full, /quantity/i);
});

test('a result that is not a scored published result gets no justification', () => {
  assert.equal(buildParameterProductNarrative({ paramId: 12, facts: buildProductFacts(reference), systemSummary: reference, engineeringSummary: summary({}) }), null);
  const provisional = summary({ 12: 'L3' });
  provisional.parameterAuthority = { p12: { state: 'provisional' } };
  assert.equal(narrative(12, reference, provisional), null);
  assert.equal(publishedLevel(null, 12), null);
  assert.equal(narrative(12, reference, null), null);
});

test('a failing result is stated plainly, without praise', () => {
  const failing = summary({ 12: 'FAIL', 18: 'FAIL', 5: 'FAIL' });
  assert.match(narrative(12, reference, failing).full, /does not reach Level 1 dynamic capability/);
  assert.doesNotMatch(narrative(12, reference, failing).full, /well suited/);
  assert.match(narrative(18, reference, failing).full, /short of Level 1/);
  assert.match(narrative(5, reference, failing).full, /short of Level 1/);
});

test('a design without a layer states nothing about that layer', () => {
  const s = summary({ 12: 'L3', 13: 'L3', 14: 'L3', 17: 'L3', 18: 'L3' });
  assert.equal(narrative(13, osprey, s), null);
  assert.equal(narrative(14, osprey, s), null);
  assert.equal(narrative(18, osprey, s), null);
  assert.equal(narrative(9, osprey, summary({ 9: 'L3' })), null);
});

test('a mixed front stage is described as mixed', () => {
  const mixed = { ...osprey, lcr: ['Q8-5 × 2', 'C4-1'] };
  const n = narrative(12, mixed, summary({ 12: 'L3' }));
  assert.match(n.full, /^The C4-1 and Q8-5 are well suited|^The Q8-5 and C4-1 are well suited/);
  assert.match(n.full, /not built from a single model/);
});

/* ── space budget ──────────────────────────────────────────────────────────── */

const card = (paramId, rows, narr) => ({ baseMm: estimateCardMm({ paramId, short: 'x'.repeat(200), seatRowCount: rows, hasAsdrFooter: true }), narrative: narr });

test('a page with room carries the full justification', () => {
  const tiers = planPageTiers({ isFirst: false, segmentCount: 1, cards: [card(13, 0, narrative(13)), card(14, 0, narrative(14)), card(15, 0, null)] });
  assert.deepEqual(tiers, ['full', 'full', 'none']);
});

test('a crowded page shortens the wording and never exceeds the frame', () => {
  const cards = [card(4, 3, narrative(4)), card(5, 3, narrative(5)), card(6, 3, narrative(6))];
  const { tiers, fits } = planPageTiersDetailed({ isFirst: false, segmentCount: 1, cards });
  const base = cards.reduce((sum, c) => sum + c.baseMm, 0);
  const added = cards.reduce((sum, c, i) => sum + narrativeExtraMm(c.narrative, tiers[i]), 0);
  assert.ok(tiers.some((t) => t !== 'full'), 'a three-row seat page cannot hold three full justifications');
  assert.ok(tiers.every((t) => ['full', 'compact', 'brief'].includes(t)), `tiers ${tiers}`);
  // The seat-row estimate is deliberately conservative (10.5 mm per row), so the
  // plan reports a page it cannot confirm instead of removing the wording.
  const frame = 0.8 + 6.2 + 0.8 + base + 6 + added;
  assert.ok(!fits || frame <= PAGE_FRAME_MM + 0.001, `page estimate ${frame}`);
  assert.equal(typeof fits, 'boolean');
});

test('REPORT-04.1: a stated result is never reduced to a product name or omitted, however full the page', () => {
  [0, 1, 2, 3, 4, 5, 6, 9].forEach((rows) => {
    const cards = [card(4, rows, narrative(4)), card(5, rows, narrative(5)), card(6, rows, narrative(6))];
    const plan = planPageTiersDetailed({ isFirst: rows % 2 === 0, segmentCount: 2, cards });
    plan.tiers.forEach((tier) => assert.ok(['full', 'compact', 'brief'].includes(tier), `rows ${rows} tier ${tier}`));
    // A page the estimate cannot hold says so rather than dropping the wording.
    if (rows >= 9) assert.equal(plan.fits, false);
  });
  // A card with no justification to carry is the only card that adds nothing.
  assert.deepEqual(planPageTiers({ isFirst: false, segmentCount: 1, cards: [card(15, 0, null)] }), ['none']);
});

test('the brief line states the published result in one printed line, below Level 1 included', () => {
  PRODUCT_JUSTIFIED_PARAMETERS.forEach((id) => {
    const n = narrative(id);
    assert.match(n.brief, /^Level [1-4] for .+\.$/, `P${id} brief`);
    assert.ok(n.brief.length <= 80, `P${id} brief is ${n.brief.length} characters`);
    assert.ok(n.full.length > n.brief.length || id === 2 || id === 8);
  });
  const failing = summary({ 12: 'FAIL', 14: 'L0', 5: 'FAIL' });
  assert.equal(narrative(12, reference, failing).brief, 'Below Level 1 for dynamic capability for the screen channels.');
  assert.match(narrative(14, reference, failing).brief, /^Below Level 1 for LFE capability/);
  assert.match(narrative(5, reference, failing).brief, /^Below Level 1/);
});

test('every justified parameter below Level 1 receives an accurate, plain commentary', () => {
  const allFail = summary(Object.fromEntries(PRODUCT_JUSTIFIED_PARAMETERS.map((id) => [id, 'FAIL'])));
  PRODUCT_JUSTIFIED_PARAMETERS.forEach((id) => {
    const n = buildParameterProductNarrative({ paramId: id, facts: buildProductFacts(reference), systemSummary: reference, engineeringSummary: allFail });
    assert.ok(n, `P${id} below Level 1 still has commentary`);
    assert.match(n.full, /Level 1|below|short of|not reach/i, `P${id} states the shortfall`);
    assert.doesNotMatch(n.full, /well suited|achieving Level|reaches Level [2-4]|Level [2-4]/, `P${id} makes no success claim`);
    assert.ok(n.brief.startsWith('Below Level 1'), `P${id} brief`);
  });
});

test('every product group a parameter depends on is named with its quantity', () => {
  const n2 = narrative(2);
  assert.equal(n2.productsLine, 'Artcoustic Q8-5 × 3 · Artcoustic Q6-3 × 6 · Artcoustic Spitfire Cloud × 6 · Artcoustic SUB4-12 × 2 (front) · Artcoustic SUB4-12 × 2 (rear)');
  [12, 13, 14, 16, 17, 18, 19, 20, 4, 5, 6, 9, 10].forEach((id) => {
    assert.ok(/× \d+/.test(narrative(id).productsLine), `P${id} products line states quantities`);
  });
});

test('the page plan is deterministic, richest-first, and fits whenever the estimate allows', () => {
  for (let rows = 0; rows <= 6; rows += 1) {
    for (let segments = 1; segments <= 2; segments += 1) {
      const cards = [card(12, rows, narrative(12)), card(13, 0, narrative(13)), card(14, rows, narrative(14))];
      const opts = { isFirst: rows % 2 === 0, segmentCount: segments, cards };
      const a = planPageTiersDetailed(opts);
      assert.deepEqual(a, planPageTiersDetailed(opts));
      const base = 0.8 + (rows % 2 === 0 ? 16 : 0) + segments * 7 + Math.max(0, segments - 1) * 2 + cards.reduce((s, c) => s + c.baseMm, 0) + 6;
      const added = cards.reduce((s, c, i) => s + narrativeExtraMm(c.narrative, a.tiers[i]), 0);
      assert.ok(!a.fits || base + added <= PAGE_FRAME_MM - PAGE_SAFETY_MM + 6.001, `rows ${rows} segments ${segments}`);
    }
  }
});

/* ── System & Products page ────────────────────────────────────────────────── */

test('each product group is linked to the published results it takes part in', () => {
  const lines = buildOverviewContributions({ engineeringSummary: referenceSummary, groups: ['lcr', 'surrounds', 'overheads', 'subs'] });
  assert.equal(lines.lcr, 'Takes part in P12 L4 · P4 L3 · P16 L2.');
  assert.match(lines.surrounds, /P13 L3/);
  assert.match(lines.subs, /P14 L2 · P18 L4 · P19 L3 · P20 L3/);
  assert.doesNotMatch(Object.values(lines).join(' '), /rated|rating of its own|inherent/i);
});

test('acoustic treatment is tied to P21 only as the design assumption it is', () => {
  const assumed = summary({}, { room: { 21: { level: 'L2', assumed: true } } });
  assert.match(buildOverviewContributions({ engineeringSummary: assumed, groups: ['acousticTreatment'] }).acousticTreatment, /P21 early reflections is held as a Level 2 design assumption and is not calculated from this product/);
  assert.deepEqual(buildOverviewContributions({ engineeringSummary: summary({}), groups: ['acousticTreatment'] }), {});
});

/* ── wiring ────────────────────────────────────────────────────────────────── */

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the card prints the justification between its heading and its result panel', () => {
  const card = read('src/components/report/technical/TechnicalParameterCard.jsx');
  const heading = card.indexOf('1. PARAMETER HEADER');
  const justification = card.indexOf('tech-param-product-justification');
  const result = card.indexOf('2. RESULT AREA');
  assert.ok(heading > 0 && heading < justification && justification < result);
  // Existing sections are all still present.
  ['TechnicalLevelBadge', 'P8_NOTE', 'param.short', 'statusNote', 'TechnicalSeatGrid', 'ThresholdStrip', 'asdrFooter'].forEach((token) => {
    assert.ok(card.includes(token), token);
  });
});

test('the grid keeps three cards per page and passes the same schedule the overview prints', () => {
  const grid = read('src/components/report/RP22ReportParameterGrid.jsx');
  assert.match(grid, /TECHNICAL_PARAMETER_CARDS_PER_PAGE\s*=\s*3/);
  assert.match(grid, /planPageTiersDetailed/);
  // A stated result's justification is never dropped by the grid.
  assert.match(grid, /card\.narrative\.brief/);
  assert.doesNotMatch(grid, /text: null/);
  const report = read('src/pages/RP22Report.jsx');
  assert.match(report, /productsSelected: systemSummary/);
  assert.match(report, /engineeringSummary=\{engineeringSummary\}/);
});

test('no engineering, grading or persistence module is touched by the justification modules', () => {
  const dir = 'src/components/report/technical/productJustification/';
  ['productFacts.js', 'productNarrative.js', 'parameterPageBudget.js', 'overviewContribution.js'].forEach((file) => {
    const text = read(dir + file);
    assert.doesNotMatch(text, /base44\.|\.update\(|\.create\(|centralSplEngine|computeSeatHudMetrics|useRP22AnalysisEngine|bassCache/);
  });
});