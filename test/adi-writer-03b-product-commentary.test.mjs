/**
 * ADI-WRITER-03B. Coordinated product selection explanations in the Technical Report.
 *
 * The real evidence builder, writer input, request builder, guards and save path run
 * against an intercepted provider. Every answer here is MOCK text written to exercise
 * the contract. It says nothing about the premium writer's quality, and no call leaves
 * the machine.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { EVIDENCE_AT, option } from './fixtures/proposalEvidenceFixtures.mjs';
import { premiumWriter, PREMIUM_WRITER } from '../base44/shared/adiWriter/premiumWriter.js';
import { writerSpec } from '../base44/shared/adiWorkbookSpecs.js';
import { productGuidanceForRows } from '../base44/shared/proposalWriter/sectionRewriteGuidance.js';
import { freezeInstallerComments } from '../base44/shared/installerDirection.js';
import { runReportDesignIntent } from '../base44/shared/reportDesignIntent/reportDesignIntentRunner.js';
import { buildProductCommentaryRequest } from '../base44/shared/reportDesignIntent/productCommentaryRequest.js';
import { productExplanationRefusal } from '../base44/shared/reportDesignIntent/productCommentaryGuards.js';
import { PRODUCT_COMMENTARY_SUBJECTS, productSignature } from '../base44/shared/reportDesignIntent/productCommentarySubjects.js';
import { carryProductCommentary, cleanProductCommentary } from '../base44/shared/reportDesignIntent/productCommentaryRecord.js';
import { commitReportDesignIntent } from '../base44/shared/reportDesignIntent/commitReportDesignIntent.js';
import { writeProductCommentary } from '../base44/shared/reportDesignIntent/writeProductCommentary.js';

// ── the browser modules, bundled with the app's own alias ───────────────────
const root = resolve(import.meta.dirname, '..');
const outfile = join(mkdtempSync(join(tmpdir(), 'commentary-')), 'view.cjs');
await build({
  stdin: {
    contents: `export * from '@/components/report/projectReport/productCommentaryAuthority';
      export { default as Note } from '@/components/report/client/print/PrintParameterProductNote';
      export * from '@/components/report/technical/productJustification/productNarrative';
      export * from '@/components/report/technical/productJustification/productFacts';
      export * from '@/components/report/technical/productJustification/parameterPageBudget';
      export { createElement } from 'react'; export { renderToStaticMarkup } from 'react-dom/server';`,
    resolveDir: root, loader: 'jsx',
  },
  bundle: true, platform: 'node', format: 'cjs', outfile, jsx: 'automatic', logLevel: 'silent', alias: { '@': join(root, 'src') },
});
const view = createRequire(import.meta.url)(outfile);

// ── fixtures ────────────────────────────────────────────────────────────────
const BRIEF = 'We watch films together every weekend and want clear dialogue for my father.';
const SOURCES = { engineeringFingerprint: 'e', calculationFingerprint: 'c', seatPriorityFingerprint: 's' };
const NARRATIVE = 'This cinema has been designed around the front row, where the family will sit most evenings. The layout keeps the audience clear of the rear wall.';
const LEVELS = { 2: 'L3', 4: 'L3', 5: 'L3', 6: 'L3', 9: 'L3', 10: 'L3', 12: 'L2', 13: 'L2', 14: 'L2', 16: 'L3', 17: 'L3', 18: 'L3', 19: 'L3', 20: 'L2' };
const installer = freezeInstallerComments({
  text: 'Recommend in-ceiling overheads because the client wants the ceiling kept visually clear.',
  projectId: 'project', versions: [{ version_id: 'a', version_number: 1 }], capturedAt: EVIDENCE_AT, capturedBy: 'Dealer',
});

function evidence(products, { levels = {}, ...rest } = {}) {
  const all = { ...LEVELS, ...levels };
  const saved = option('a', { levels: all, values: Object.fromEntries(Object.keys(all).map((id) => [id, '100'])), ...rest });
  const rows = Object.entries(products).map(([key, value]) => ({ key, area: key, value }));
  saved.snapshot.system.products_selected = { rows };
  saved.snapshot.system.product_roles = [];
  return saved;
}
async function prepared(products, settings = {}) {
  let captured = null;
  const result = await runReportDesignIntent({
    flag: { enabled: true }, versionIds: ['a'], readEvidence: async () => [evidence(products, settings)], prepareOnly: true,
    clientBrief: settings.brief === undefined ? BRIEF : settings.brief, installerDirection: settings.installer === undefined ? installer : settings.installer,
    recordedIntent: settings.reasons || [], now: EVIDENCE_AT, onEvidencePack: (value) => { captured = value; },
  });
  assert.equal(result.prepared, true, result.detail);
  return captured;
}
const requestFor = async (products, settings) => buildProductCommentaryRequest({ ...await prepared(products, settings), narrative: { design_intent: NARRATIVE } });

function provider(explanations, { status = 200, model = PREMIUM_WRITER.model, raw = null } = {}) {
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body) });
    const output_text = raw ?? JSON.stringify({ explanations: Object.entries(explanations).map(([subject, text]) => ({ subject, text })) });
    return { ok: status < 400, status, json: async () => ({ model, status: 'completed', output_text, usage: { input_tokens: 1, output_tokens: 1 } }) };
  };
  return { sent, fetchImpl };
}
const promptOf = (entry) => (typeof entry.body.input[0].content === 'string' ? entry.body.input[0].content : entry.body.input[0].content[0].text);

function store(overrides = {}) {
  const row = {
    id: 'snap', project_id: 'project', version_id: 'a', report_type: 'project', source_fingerprints: { ...SOURCES },
    payload: { reportEvidence: { kept: true }, design_intent: { status: 'accepted', text: NARRATIVE, sections: { design_intent: NARRATIVE }, evidence_fingerprints: { ...SOURCES }, ...overrides } },
  };
  const writes = [];
  return {
    row, writes,
    entities: { ReportSnapshot: {
      filter: async () => ({ items: [structuredClone(row)] }),
      update: async (id, patch) => { writes.push(patch); Object.assign(row, structuredClone(patch)); return row; },
    } },
  };
}
async function write(products, wire, saved = store(), settings = {}) {
  const ready = await prepared(products, settings);
  const result = await writeProductCommentary({
    prepare: async () => ({ ok: true, snapshot: structuredClone(saved.row), ...ready }),
    entities: saved.entities, invokeLLM: premiumWriter('sk-test', { fetchImpl: wire.fetchImpl }), projectId: 'project', versionId: 'a',
    user: { full_name: 'Dealer' }, now: EVIDENCE_AT,
  });
  return { result, saved, commentary: saved.row.payload.design_intent.product_commentary || null };
}

const CABLE_SMART = { lcr: 'Q4-3 × 3', surrounds: 'EVOLVE 3-1 × 6', overheads: 'ARCHITECT 2-1 × 6', subwoofers: 'SUB3-12 × 2 (rear)' };
const MOCK = {
  'p2-system-architecture': 'Surrounds beside and behind the seating work with the overhead layer, so a sound can travel around the audience as well as over it.',
  'front-soundstage-dynamic-range': 'The array design of the selected Spitfire loudspeaker gives it the sensitivity and output capability required to achieve the specified performance at this listening distance.',
  'timbre-consistency': 'Wide coverage from the surrounds helps the tone hold together for listeners seated away from the centre.',
  'bass-extension': '',
};

// ── MIKRO Ci ────────────────────────────────────────────────────────────────
test('MIKRO Ci is written from its own approved column and stays separate from MIKRO', () => {
  const own = writerSpec('architect-mikro');
  assert.equal(own.source, 'Specs Mikro Series!B');
  assert.equal(writerSpec('mikro').source, 'Specs Mikro Series!D');
  assert.deepEqual([own.rangeHz, own.usableLFminus6Hz, own.coverageHV, own.ohms, own.sensitivity1W, own.powerW, own.continuous1m, own.peakCF6_1m],
    [[300, 20000], 297, [90, 90], 8, 86, 15, 102, 108]);
  assert.match(own.drivers, /1\.5.*full range \(x 1\) passive radiator/);
  for (const value of ['MIKRO Ci × 4', 'MIKRO Ci']) {
    const { specifications } = productGuidanceForRows([{ value }]);
    assert.deepEqual(specifications.map((row) => [row.model, row.source]), [['MIKRO Ci', 'Specs Mikro Series!B']]);
  }
  assert.equal(productGuidanceForRows([{ value: 'MIKRO × 4' }]).specifications[0].source, 'Specs Mikro Series!D');
});

for (const [printed, own, other] of [
  ['ARCHITECT 4-2 mk II × 6', 'ARCHITECT 4-2 Mk II', 'Spitfire Cloud'],
  ['SPITFIRE CLOUD × 6', 'Spitfire Cloud', 'ARCHITECT 4-2 Mk II'],
]) test(`${printed}: explanations are written from the confirmed shared knowledge, under its own name`, async () => {
  const products = { ...CABLE_SMART, overheads: printed };
  const wire = provider({});
  await write(products, wire);
  const prompt = promptOf(wire.sent[0]);
  assert.ok(prompt.includes(JSON.stringify(writerSpec('spitfire-cloud')).slice(1, -1)));
  assert.match(prompt, /Its drive units are set at an angle/);
  assert.ok(prompt.includes(`"model":"${own}"`));
  assert.ok(!prompt.toLowerCase().includes(other.toLowerCase()));
  assert.ok(!prompt.includes('Specs Architect Series!D') && !prompt.includes('unconfirmed_products'));
  assert.doesNotMatch(prompt, /\b(?:132|138) ?dB|:(?:132|138)\b/);
  const line = (name) => `The angled drive units of the ${name} direct overhead sound towards the listening area.`;
  assert.equal(await judge('timbre-consistency', line(own), products), null);
  for (const wrong of [other, 'ARCHITECT 4-2']) assert.equal(await judge('timbre-consistency', line(wrong), products), 'product_not_in_this_role');
});

// ADI-WRITER-03B.2: manufacturer-confirmed directional driver arrays, and nothing broader.
for (const [printed, name] of [['ARCHITECT 4-2 mk II × 6', 'ARCHITECT 4-2 Mk II'], ['SPITFIRE CLOUD × 6', 'Spitfire Cloud']]) {
  test(`${printed}: only the approved array wording is accepted`, async () => {
    const products = { ...CABLE_SMART, overheads: printed };
    const wire = provider({});
    await write(products, wire);
    assert.match(promptOf(wire.sent[0]), /angled directional driver array, with its drive units on an angled acoustic baffle/);
    const line = (term, model = name) => `The ${term} of the ${model} directs overhead sound from the ceiling towards the listening area.`;
    for (const term of ['angled driver array', 'directional driver array', 'angled directional driver array', 'angled, directional driver array', 'driver array', 'angled acoustic baffle']) {
      assert.equal(await judge('timbre-consistency', line(term), products), null, term);
    }
    for (const term of ['line array', 'quasi line array', 'angled line array', 'time-aligned array', 'time-aligned driver array', 'time aligned directional driver array', 'line driver array', 'array']) {
      assert.equal(await judge('timbre-consistency', line(term), products), 'not_an_array_product', term);
    }
    // Another model in the same system gains nothing, named or included by implication.
    assert.equal(await judge('timbre-consistency', line('directional driver array', 'EVOLVE 3-1'), { ...products, surrounds: 'EVOLVE 3-1 × 6' }), 'not_an_array_product');
    assert.equal(await judge('timbre-consistency', 'The directional driver array directs sound from the ceiling towards the listening area.', { ...products, surrounds: 'EVOLVE 3-1 × 6' }), 'not_an_array_product');
  });
}

test('the original ARCHITECT 4-2 gains no array wording', async () => {
  const products = { ...CABLE_SMART, overheads: 'ARCHITECT 4-2 × 6' };
  const { prompt } = await requestFor(products);
  assert.doesNotMatch(prompt, /directional driver array|angled driver array|angled acoustic baffle/);
  assert.equal(await judge('timbre-consistency', 'The angled driver array of the ARCHITECT 4-2 directs overhead sound towards the listening area.', products), 'not_an_array_product');
});

test('a product with no approved specification stays unconfirmed', async () => {
  const request = await requestFor({ ...CABLE_SMART, overheads: 'ARCHITECT PAS2-2 × 6' });
  assert.match(request.prompt, /"unconfirmed_products":\["ARCHITECT PAS2-2 × 6"\]/);
});

// ── the request ─────────────────────────────────────────────────────────────
const CINEMAS = {
  'Q4-3 screen speakers': [CABLE_SMART, ['q4-3', 'evolve-3-1', 'architect-2-1', 'sub3-12']],
  'EVOLVE throughout': [{ lcr: 'EVOLVE 4-2 × 3', surrounds: 'EVOLVE 2-1 × 4', subwoofers: 'SUB2-12' }, ['evolve-4-2', 'evolve-2-1', 'sub2-12']],
  'mixed subwoofers': [{ ...CABLE_SMART, subwoofers: 'SUB4-12 × 2 (front), SUB2-12 × 2 (rear)' }, ['sub4-12', 'sub2-12']],
  'compact cinema': [{ lcr: 'EVOLVE 2-1 × 3', surrounds: 'EVOLVE 1 × 4', overheads: 'MIKRO Ci × 4', subwoofers: 'SUB2-12 (front)' }, ['evolve-2-1', 'evolve-1', 'architect-mikro', 'sub2-12'], { roomDims: { length_m: 4, width_m: 3, height_m: 2.3 }, roomText: '4.0 x 3.0 x 2.3 m' }],
  'larger cinema': [{ lcr: 'Q8-5 × 3', surrounds: 'EVOLVE 8-4 × 6', overheads: 'EVOLVE 4-2 × 6', subwoofers: 'SUB4-12 × 2 (front), SUB4-12 × 2 (rear)' }, ['q8-5', 'evolve-8-4', 'evolve-4-2', 'sub4-12'], { roomDims: { length_m: 11, width_m: 7, height_m: 3.4 }, roomText: '11.0 x 7.0 x 3.4 m' }],
};
for (const [name, [products, keys, settings]] of Object.entries(CINEMAS)) {
  test(`${name}: approved knowledge, brief and direction reach one final request`, async () => {
    const wire = provider({});
    await write(products, wire, store(), settings);
    assert.equal(wire.sent.length, 1, 'one coordinated request, never one per parameter');
    const [sent] = wire.sent;
    assert.equal(sent.url, 'https://api.openai.com/v1/responses');
    assert.equal(sent.body.model, 'gpt-6.3-astra');
    assert.deepEqual(sent.body.reasoning, { effort: 'high' });
    assert.equal(sent.body.text.format.strict, true);
    const prompt = promptOf(sent);
    for (const key of keys) assert.ok(prompt.includes(JSON.stringify(writerSpec(key)).slice(1, -1)), key);
    assert.ok(prompt.includes(BRIEF));
    assert.ok(prompt.includes('ceiling kept visually clear'));
    assert.ok(prompt.includes('designed around the front row'), 'the accepted narrative travels so it is not repeated');
    if (settings) assert.ok(prompt.includes(settings.roomText));
  });
}

test('only subjects with a published result and the products they assess are offered', async () => {
  const keys = (await requestFor({ lcr: 'Q4-3 × 3', surrounds: 'EVOLVE 3-1 × 4' })).subjects.map((row) => row.key);
  assert.ok(keys.includes('front-soundstage-dynamic-range') && keys.includes('p5'));
  for (const key of ['p9', 'bass-extension', 'p19-rsp', 'bass-consistency']) assert.ok(!keys.includes(key), key);
});

test('each subject receives only the products in its own role', async () => {
  const { subjects } = await requestFor(CABLE_SMART);
  const installed = Object.fromEntries(subjects.map((row) => [row.key, Object.keys(row.installed)]));
  assert.deepEqual(installed['front-soundstage-dynamic-range'], ['lcr']);
  assert.deepEqual(installed.p9, ['overheads']);
  assert.deepEqual(installed['bass-extension'], ['subwoofers']);
});

// ── claims ──────────────────────────────────────────────────────────────────
async function judge(key, text, products = CABLE_SMART, settings = {}, accepted = []) {
  const request = await requestFor(products, settings);
  return productExplanationRefusal({ subject: request.subjects.find((row) => row.key === key), text, request, accepted });
}

test('credible explanations are accepted, including the illustrative direction', async () => {
  for (const [key, text] of Object.entries(MOCK)) if (text) assert.equal(await judge(key, text), null, `${key}: ${text}`);
  assert.equal(await judge('non-screen-dynamic-range', 'MIKRO Ci overheads sit close to the audience, where their modest output is well matched to the short distance.', { ...CABLE_SMART, overheads: 'MIKRO Ci × 4' }), null);
});

const REFUSALS = [
  ['front-soundstage-dynamic-range', 'With a sensitivity of 98 dB this loudspeaker reaches the reference seat with ease.', 'figure_or_code'],
  ['front-soundstage-dynamic-range', 'These loudspeakers achieve level three output at the reference seat in this room.', 'performance_level'],
  ['front-soundstage-dynamic-range', 'A smaller model would fall short of the output this listening distance demands.', 'product_comparison'],
  ['front-soundstage-dynamic-range', 'The array design ensures dialogue is clear from the reference seat in this cinema.', 'promise_or_absolute'],
  ['front-soundstage-dynamic-range', 'Their output reaches every seat in the cinema with the same authority and scale.', 'room_wide_claim'],
  ['front-soundstage-dynamic-range', 'Their measured output suits the listening distance chosen for this cinema.', 'measured_claim'],
  ['front-soundstage-dynamic-range', 'Their output carries the impact of an explosion to the reference seat with ease.', 'stock_illustration'],
  ['front-soundstage-dynamic-range', 'The published assessment supports the output of these screen loudspeakers here.', 'process_commentary'],
  ['front-soundstage-dynamic-range', 'Their output leaves plenty of headroom for the loudest moments of a soundtrack.', 'surplus_output'],
  ['front-soundstage-dynamic-range', 'The high sensitivity at the reference seat keeps dialogue clear at this distance.', 'sensitivity_as_result'],
  ['front-soundstage-dynamic-range', 'The EVOLVE 3-1 has the output this listening distance asks of a screen loudspeaker.', 'product_not_in_this_role'],
  ['front-soundstage-dynamic-range', 'The Architect range has the output this listening distance asks of the screen channels.', 'product_not_in_this_role'],
  ['front-soundstage-dynamic-range', 'Five loudspeakers across the screen share the output this listening distance asks for.', 'quantity_not_in_schedule'],
  ['front-soundstage-dynamic-range', 'Their output holds steady across the seating, which suits this listening distance.', 'wrong_seat_scope'],
  ['front-soundstage-dynamic-range', 'The compact cabinets sit neatly behind the screen and out of sight in this room.', 'compactness_alone', { installer: null }],
  ['p5', 'The high sensitivity of the surrounds keeps the angles between them close together.', 'unrelated_to_subject'],
  ['bass-extension', 'The bandpass design gives the wide coverage this room needs from its bass system.', 'unrelated_to_subject'],
  ['timbre-consistency', 'The line array construction of the surrounds keeps their tone steady for off-axis listeners.', 'not_an_array_product'],
  ['non-screen-dynamic-range', 'We chose these surrounds for the output this listening distance asks of them.', 'invented_motive', { installer: null }],
  ['non-screen-dynamic-range', 'You asked for lively surrounds, and their output suits this listening distance well.', 'invented_preference', { brief: null }],
];
for (const [key, text, rule, settings] of REFUSALS) {
  test(`refused as ${rule}: ${text.slice(0, 50)}`, async () => assert.equal(await judge(key, text, CABLE_SMART, settings), rule));
}

test('a product without confirmed knowledge is never given a technical characteristic', async () => {
  const products = { ...CABLE_SMART, surrounds: 'ARCHITECT PAS2-2 × 6', overheads: 'ARCHITECT PAS2-2 × 6' };
  assert.equal(await judge('timbre-consistency', 'Wide coverage from the surrounds helps the tone hold together away from the centre.', products), 'unconfirmed_product_characteristic');
  assert.equal(await judge('p9', 'Overheads set in front of and behind the seating give height effects somewhere to travel.', products), null);
});

test('a material shortfall is stated to the writer and cannot be written as success', async () => {
  const settings = { levels: { 12: 'FAIL' } };
  const request = await requestFor(CABLE_SMART, settings);
  assert.match(request.prompt, /"shortfall":"This result is below the lowest performance level\."/);
  assert.equal(await judge('front-soundstage-dynamic-range', MOCK['front-soundstage-dynamic-range'], CABLE_SMART, settings), 'shortfall_concealed');
  assert.equal(await judge('front-soundstage-dynamic-range', 'At this listening distance the screen loudspeakers do not reach the output the design calls for.', CABLE_SMART, settings), null);
});

test('the same capability is explained once, and wording is not repeated', async () => {
  const first = { key: 'timbre-consistency', text: MOCK['timbre-consistency'], claims: ['evolve-3-1:coverage'] };
  assert.equal(await judge('timbre-consistency', 'Broad dispersion from the EVOLVE 3-1 suits listeners who sit towards the walls.', CABLE_SMART, {}, [first]), 'repeats_product_rationale');
  assert.equal(await judge('p5', 'The layout keeps the audience clear of the rear wall.', CABLE_SMART), 'repeats_existing_wording');
});

test('an explanation longer than its printed space is refused, never shrunk', async () => {
  assert.equal(await judge('p9', `${'Overheads in front of and behind the seating give height effects a path. '.repeat(3)}`.trim()), 'too_long_for_page');
});

// ── writing and saving ──────────────────────────────────────────────────────
test('accepted, omitted and refused subjects are stored apart, and nothing else changes', async () => {
  const saved = store();
  const before = structuredClone(saved.row);
  const { result, commentary } = await write(CABLE_SMART, provider({ ...MOCK, p5: 'The surrounds achieve 45 degrees between neighbours in this cinema.' }), saved);
  assert.equal(result.outcome, 'saved');
  assert.equal(commentary.entries['front-soundstage-dynamic-range'].state, 'written');
  assert.equal(commentary.entries['bass-extension'].state, 'omitted');
  assert.deepEqual([commentary.entries.p5.state, commentary.entries.p5.rule, commentary.entries.p5.text], ['refused', 'figure_or_code', '']);
  assert.equal(commentary.entries.p9.rule, 'not_answered');
  assert.ok(!JSON.stringify(commentary).includes('45 degrees'), 'refused wording is never stored');
  const { product_commentary: _added, ...intent } = saved.row.payload.design_intent;
  assert.deepEqual(intent, before.payload.design_intent);
  assert.deepEqual([saved.row.payload.reportEvidence, saved.row.source_fingerprints], [before.payload.reportEvidence, before.source_fingerprints]);
  assert.equal(commentary.provenance.operation, 'product_commentary');
  assert.ok(!JSON.stringify(commentary).includes(BRIEF) && !JSON.stringify(commentary).includes('sk-test'));
});

test('compatible commentary is reused without a second call', async () => {
  const { saved } = await write(CABLE_SMART, provider(MOCK));
  const again = provider(MOCK);
  assert.equal((await write(CABLE_SMART, again, saved)).result.outcome, 'reused');
  assert.equal(again.sent.length, 0);
  const changed = provider(MOCK);
  assert.equal((await write({ ...CABLE_SMART, lcr: 'Q6-3 × 3' }, changed, saved)).result.outcome, 'saved');
  assert.equal(changed.sent.length, 1);
});

for (const [name, wire] of Object.entries({
  'provider failure': provider({}, { status: 500 }), 'unreadable answer': provider({}, { raw: '{"explanations":' }), 'another model': provider(MOCK, { model: 'gpt-other' }),
})) {
  test(`${name}: one attempt, nothing written, the report is untouched`, async () => {
    const { result, saved } = await write(CABLE_SMART, wire);
    assert.equal(result.outcome, 'failed');
    assert.equal(wire.sent.length, 1);
    assert.equal(saved.writes.length, 0);
  });
}

test('a report without an accepted narrative makes no call', async () => {
  const wire = provider(MOCK);
  assert.equal((await write(CABLE_SMART, wire, store({ status: 'failed' }))).result.reason, 'no_accepted_narrative');
  assert.equal(wire.sent.length, 0);
});

test('a report that changed while ADI was writing is not written to', async () => {
  const saved = store();
  const wire = provider(MOCK);
  const { fetchImpl } = wire;
  wire.fetchImpl = async (...args) => { saved.row.source_fingerprints = { ...SOURCES, engineeringFingerprint: 'moved' }; return fetchImpl(...args); };
  assert.equal((await write(CABLE_SMART, wire, saved)).result.reason, 'report_changed_during_writing');
  assert.equal(saved.writes.length, 0);
});

// ── dealer wording ──────────────────────────────────────────────────────────
const DEALER = 'We placed these at the screen so voices stay with the picture from your usual seats.';
test('dealer edits and omissions survive saving, reopening, rewriting and new commentary', async () => {
  const { saved, commentary } = await write(CABLE_SMART, provider(MOCK));
  const edited = view.editProductCommentary(commentary, { 'front-soundstage-dynamic-range': DEALER, 'timbre-consistency': '' }, { editedBy: 'Dealer', now: EVIDENCE_AT });
  assert.equal(edited.entries['p2-system-architecture'], commentary.entries['p2-system-architecture'], 'untouched wording is not marked as edited');
  assert.equal(edited.entries['front-soundstage-dynamic-range'].original_text, MOCK['front-soundstage-dynamic-range']);
  await commitReportDesignIntent({ entities: saved.entities, projectId: 'project', versionId: 'a', narrativeRecord: { ...saved.row.payload.design_intent, product_commentary: edited } });
  // A narrative rewrite carries no commentary of its own: what the dealer has stays.
  await commitReportDesignIntent({ entities: saved.entities, projectId: 'project', versionId: 'a', narrativeRecord: { status: 'accepted', text: `${NARRATIVE} It suits long evenings.`, evidence_fingerprints: SOURCES } });
  let entries = saved.row.payload.design_intent.product_commentary.entries;
  assert.equal(entries['front-soundstage-dynamic-range'].text, DEALER);
  assert.equal(entries['timbre-consistency'].state, 'omitted');
  // New commentary (the brief changed) replaces ADI's own wording only.
  await write(CABLE_SMART, provider(MOCK), saved, { brief: 'We mostly watch concerts.' });
  entries = saved.row.payload.design_intent.product_commentary.entries;
  assert.equal(entries['front-soundstage-dynamic-range'].text, DEALER);
  assert.equal(entries['timbre-consistency'].state, 'omitted');
});

test('dealer wording about a product no longer specified is kept for recovery and not printed', async () => {
  const { saved, commentary } = await write(CABLE_SMART, provider(MOCK));
  saved.row.payload.design_intent.product_commentary = view.editProductCommentary(commentary, { 'front-soundstage-dynamic-range': DEALER }, {});
  const { commentary: next } = await write({ ...CABLE_SMART, lcr: 'EVOLVE 4-2 × 3' }, provider({}), saved);
  assert.notEqual(next.entries['front-soundstage-dynamic-range'].text, DEALER);
  assert.equal(next.retained_edits[0].text, DEALER);
});

test('stored commentary is limited to known subjects and their printed space', () => {
  assert.deepEqual(Object.keys(cleanProductCommentary({ entries: { p5: { state: 'written', text: 'x' }, grade: { state: 'written', text: 'L4' } } }).entries), ['p5']);
  assert.throws(() => cleanProductCommentary({ entries: { p5: { state: 'written', text: 'x'.repeat(231) } } }), /longer than its place/);
  assert.deepEqual(carryProductCommentary({ status: 'accepted' }, { text: 'legacy' }), { status: 'accepted' });
});

// ── what the report shows ───────────────────────────────────────────────────
const SCHEDULE = { lcr: ['Q4-3 × 3'], surrounds: ['EVOLVE 3-1 × 6'], overheads: ['ARCHITECT 2-1 × 6'], subwoofers: ['SUB3-12 × 2 (rear)'], acoustic_treatment: ['None specified'] };
const SUMMARY = { reportAuthority: true, project: {}, roomResultsByParameter: Object.fromEntries(Object.entries(LEVELS).map(([id, level]) => [id, { level, state: 'scored' }])), parameters: Object.entries(LEVELS).map(([id, level]) => ({ id: Number(id), level })) };

test('the browser reads the same subjects, limits and product identity as the server', () => {
  assert.deepEqual(view.PRODUCT_COMMENTARY_CATALOGUE.map(({ key, layers, max }) => ({ key, layers, max })),
    PRODUCT_COMMENTARY_SUBJECTS.map(({ key, layers, max }) => ({ key, layers: [...layers], max })));
  const layers = ['lcr', 'surrounds', 'overheads', 'subwoofers'];
  const server = productSignature(CABLE_SMART, layers);
  assert.equal(view.productSignature(SCHEDULE, layers), server);
  const { subwoofers, ...technical } = SCHEDULE;
  assert.equal(view.productSignature({ ...technical, subs: subwoofers }, layers), server);
});

test('an explanation is shown only for the products, roles and evidence it was written about', async () => {
  const { saved } = await write(CABLE_SMART, provider(MOCK));
  const read = (over = {}) => view.resolveProductCommentary({ saved: saved.row.payload.design_intent, currentSourceFingerprints: SOURCES, productsSelected: SCHEDULE, ...over });
  assert.equal(read()['front-soundstage-dynamic-range'].text, MOCK['front-soundstage-dynamic-range']);
  assert.equal(read()['bass-extension'].state, 'omitted');
  assert.equal(read().p9, undefined, 'a refused subject keeps the report\u2019s own wording');
  assert.equal(read({ productsSelected: { ...SCHEDULE, lcr: ['Q6-3 × 3'] } })['front-soundstage-dynamic-range'], undefined);
  assert.equal(read({ productsSelected: { ...SCHEDULE, lcr: ['EVOLVE 3-1 × 3'], surrounds: ['Q4-3 × 6'] } })['front-soundstage-dynamic-range'], undefined);
  assert.equal(read({ productsSelected: { ...SCHEDULE, subwoofers: ['SUB3-12 × 2 (front)'] } })['bass-extension'], undefined);
  for (const key of Object.keys(SOURCES)) assert.deepEqual(read({ currentSourceFingerprints: { ...SOURCES, [key]: 'moved' } }), {});
  assert.deepEqual(read({ saved: { status: 'accepted', text: NARRATIVE } }), {}, 'a legacy narrative reads as before');
});

const note = (pageType, productCommentary) => view.renderToStaticMarkup(view.createElement(view.Note, {
  pageType, productCommentary, productsSelected: SCHEDULE, engineeringSummary: SUMMARY,
})).replace(/&#x27;/g, "'");

test('an accepted explanation replaces the sentence that restated the result, and omission adds nothing', () => {
  const page = 'front-soundstage-dynamic-range';
  const legacy = note(page, null);
  const written = note(page, { state: 'written', text: MOCK[page] });
  const omitted = note(page, { state: 'omitted', text: '' });
  assert.match(written, /Artcoustic Q4-3 × 3/);
  assert.ok(written.includes(MOCK[page]));
  assert.ok(!written.includes('are predicted to achieve') && !written.includes('Matching the Q4-3'));
  assert.ok(legacy.includes('are predicted to achieve') && legacy.includes('Matching the Q4-3'));
  assert.ok(omitted.includes('are predicted to achieve') && !omitted.includes('Matching the Q4-3'));
  assert.match(note('p9', { state: 'written', text: MOCK['p2-system-architecture'] }), /overhead loudspeakers.*Surrounds beside/s, 'seat results stay beside the explanation');
});

test('parameter cards explain once and keep the published result', () => {
  const narrative = { productsLine: 'Artcoustic Q4-3 × 3', full: 'Result. Template.', compact: 'Result.', brief: 'Level 3.' };
  const commentary = { 'screen-coverage': { state: 'written', text: 'Own explanation.' }, 'front-soundstage-dynamic-range': { state: 'written', text: 'Page explanation.' }, 'bass-consistency': { state: 'omitted', text: '' } };
  assert.equal(view.withProductCommentary(narrative, 16, commentary).full, 'Own explanation.');
  assert.equal(view.withProductCommentary(narrative, 12, commentary).full, 'Result.', 'explained on its illustrated page');
  assert.equal(view.withProductCommentary(narrative, 20, commentary).full, 'Result.');
  assert.equal(view.withProductCommentary(narrative, 14, commentary), narrative, 'P14 keeps its published statement');
  assert.equal(view.withProductCommentary(narrative, 12, {}), narrative);
});

// ── printed space ───────────────────────────────────────────────────────────
test('short, typical and maximum card explanations stay inside the page plan', () => {
  const legacy = { productsLine: 'Artcoustic Q4-3 × 3', full: 'x'.repeat(260), compact: 'x'.repeat(110), brief: 'x'.repeat(50) };
  for (const seatRowCount of [0, 1, 2, 3]) {
    const plan = (narrative) => view.planPageTiersDetailed({
      segmentCount: 1, cards: [1, 2, 3].map(() => ({ narrative, baseMm: view.estimateCardMm({ paramId: 16, short: 'x'.repeat(90), seatRowCount }) })),
    });
    for (const length of [60, 150, 220]) {
      // A page that holds the report's own wording holds an explanation too: where one
      // will not fit, that card prints the shorter published result instead.
      const explained = plan({ ...legacy, full: 'x'.repeat(length) });
      assert.equal(explained.fits, plan(legacy).fits, `${seatRowCount} seat rows at ${length}`);
      if (explained.fits) assert.ok(explained.extraMm <= explained.spareMm);
    }
  }
  assert.ok(PRODUCT_COMMENTARY_SUBJECTS.every((row) => row.max <= 230));
});

// ── the rest of the writing path ────────────────────────────────────────────
test('the operation is optional, asked for once, and never alters the narrative writer', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const auto = read('src/components/report/projectReport/useAutoDesignIntent.js');
  assert.equal(auto.match(/await requestProductCommentary\(/g).length, 1);
  assert.match(auto, /if \(outcome === AUTO_INTENT\.COMPLETE\) await requestProductCommentary/);
  assert.match(read('src/components/report/projectReport/requestProductCommentary.js'), /catch \(error\)/);
  for (const path of ['base44/shared/reportDesignIntent/reportDesignIntentRunner.js', 'base44/shared/proposalWriter/writerPromptBuilder.js', 'base44/shared/proposalGeneration/proposalGenerationRunner.js']) {
    assert.doesNotMatch(read(path), /productCommentary/i, path);
  }
  const entry = read('base44/functions/generateReportProductCommentary/entry.ts');
  assert.match(entry, /severity: 'low'/);
  assert.ok(entry.indexOf('auth.me()') < entry.indexOf('writeProductCommentary({'));
});