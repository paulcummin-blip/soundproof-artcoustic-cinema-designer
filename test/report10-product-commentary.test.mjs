/**
 * REPORT-10. Suitability, seat scope, installer priority and the one bounded correction.
 *
 * The request runs against a reduced copy of the evidence saved with the Production report
 * of 23 December 2026. Every answer is MOCK text and every provider is intercepted: this
 * says nothing about the premium writer's quality, and no call leaves the machine.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { premiumWriter } from '../base44/shared/adiWriter/premiumWriter.js';
import { ADI_LANGUAGE_PERMANENT_PRINCIPLES } from '../base44/shared/adiLanguage/adiLanguageIdentity.js';
import { buildInstallerDirectionBlock, freezeInstallerComments } from '../base44/shared/installerDirection.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildWriterPrompt } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import { buildSectionRewriteGuidance } from '../base44/shared/proposalWriter/sectionRewriteGuidance.js';
import { buildProductCommentaryRequest } from '../base44/shared/reportDesignIntent/productCommentaryRequest.js';
import { productExplanationRefusal, productExplanationRefusals } from '../base44/shared/reportDesignIntent/productCommentaryGuards.js';
import { COMMENTARY_BUDGET_MS, CORRECTION_LIMIT_MS, writeProductCommentary } from '../base44/shared/reportDesignIntent/writeProductCommentary.js';

const root = resolve(import.meta.dirname, '..');
const json = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const frozen = json('test/fixtures/report10FrozenCommentary.json');
const outfile = join(mkdtempSync(join(tmpdir(), 'report10-')), 'view.cjs');
await build({
  stdin: {
    contents: `export * from '@/components/report/projectReport/productCommentaryAuthority';
      export { default as Note } from '@/components/report/client/print/PrintParameterProductNote';
      export { createElement } from 'react'; export { renderToStaticMarkup } from 'react-dom/server';`,
    resolveDir: root, loader: 'jsx',
  },
  bundle: true, platform: 'node', format: 'cjs', outfile, jsx: 'automatic', logLevel: 'silent', alias: { '@': join(root, 'src') },
});
const view = createRequire(import.meta.url)(outfile);

const COMMENTS = 'Recommend the Q6-3 because the picture wall leaves little depth for cabinets.';
const installer = buildInstallerDirectionBlock({
  frozen: freezeInstallerComments({ text: COMMENTS, projectId: 'p', versions: [{ version_id: 'v', version_number: 1 }], capturedAt: '2026-12-23T19:00:00Z', capturedBy: 'Dealer' }),
  versionIds: ['v'],
});
function requestWith({ direction = null, scopes = null } = {}) {
  const copy = structuredClone(frozen);
  if (direction) copy.writerInput.installer_direction = direction;
  for (const [seats, levels] of Object.entries(scopes || {})) for (const [id, level] of Object.entries(levels)) copy.pack.options[0].facts.seat_scopes[seats].parameters[id].level = level;
  return buildProductCommentaryRequest(copy);
}
const request = requestWith();
const judge = (key, text, using = request, accepted = []) => productExplanationRefusal({ subject: using.subjects.find((row) => row.key === key), text, request: using, accepted });

const P12 = 'The sensitivity and output capability of the Q6-3 suit the output this listening distance asks of the screen channels.';
const P16 = 'The wide horizontal coverage of these loudspeakers helps the tone hold for listeners seated away from the centre.';
const P18 = 'This model is built to work down through the deepest part of a film soundtrack, which is what the extension here relies on.';
const P20 = 'Placing cabinets at the front and rear is there to reduce the effect of room resonances, though the bass still varies from seat to seat.';

// ── the request ─────────────────────────────────────────────────────────────
test('the frozen request carries seat scope and the characteristics that bear on each subject', () => {
  const listed = JSON.parse(request.prompt.split('=== SUBJECTS ===\n')[1].split('\n')[0]);
  const by = Object.fromEntries(listed.map((row) => [row.subject, row]));
  assert.equal(listed.length, 11);
  assert.deepEqual(by.p5.published_result[0].seat_results, { primary: 'L2', secondary: 'L1', all: 'L1' });
  assert.deepEqual(by['screen-coverage'].published_result[0].seat_results, { primary: 'L4', secondary: 'L4', all: 'L4' });
  assert.deepEqual(by['screen-coverage'].confirmed_capability, [{ model: 'Q6-3', coverageHV: [90, 45] }]);
  assert.deepEqual(by['front-soundstage-dynamic-range'].confirmed_capability, [{ model: 'Q6-3', sensitivity1W: 100, continuous1m: 118 }]);
  assert.equal(by['front-soundstage-dynamic-range'].applies_to, 'the reference seat only');
  assert.match(by['bass-extension'].applies_to, /never an individual seat/);
  assert.equal(by['bass-consistency'].variation, 'This result varies between seats.');
  assert.equal(by['screen-coverage'].variation, undefined);
});

test('nothing in the request asks for claims it does not supply, or rewards leaving a subject empty', () => {
  assert.doesNotMatch(request.prompt, /supported by the brief and allowed claims|an empty answer is a good answer|Do not fill every subject/);
  assert.match(request.prompt, /Suitability is not motive/);
  assert.match(request.prompt, /No number of explanations is expected/);
});

test('installer direction leads in the commentary, the proposal and a regenerated section', () => {
  const { prompt } = requestWith({ direction: installer });
  assert.ok(prompt.includes(COMMENTS));
  assert.match(prompt, /recorded installer direction bears on a subject, it leads/);
  const { input } = json('test/fixtures/marqueeLiveGeneration.json');
  const proposal = buildWriterPrompt({ input: buildWriterInput({ pack: input.evidence_pack, designContext: { installer_direction: installer } }) });
  assert.ok(proposal.includes(COMMENTS), 'the proposal request carries the comments');
  assert.match(proposal, /INSTALLER DIRECTION: /);
  const principle = ADI_LANGUAGE_PERMANENT_PRINCIPLES.split('\n').find((line) => line.startsWith('- Recorded installer direction leads'));
  for (const text of [prompt, proposal, buildSectionRewriteGuidance({ sectionType: 'products' }).text]) assert.ok(text.includes(principle));
});

test('a recommendation the verified design does not carry never reaches the commentary', () => {
  const direction = { ...installer, set_aside: [{ statement: 'Recommend a television.', reason: 'x' }] };
  assert.ok(!requestWith({ direction }).prompt.includes('Recommend a television.'));
});

// ── the two refusals of 23 December ─────────────────────────────────────────
test('naming a loudspeaker is never read as a claim about loudness', () => {
  assert.equal(judge('screen-coverage', P16), null);
  for (const [key, text] of [
    ['p2-system-architecture', 'Separate loudspeakers beside and behind the seating let sounds arrive from their own directions.'],
    ['p5', 'The surround loudspeakers beside and behind the audience give movement more places to travel past the seating.'],
    ['p9', 'Overhead loudspeakers in front of, above and behind the seating give height effects a path.'],
    ['timbre-consistency', 'The wide coverage of the surround loudspeakers suits listeners seated towards the walls.'],
  ]) assert.equal(judge(key, text), null, text);
  for (const word of ['loud', 'louder', 'loudness', 'output', 'sensitivity']) {
    assert.equal(judge('screen-coverage', `The ${word} of this model is what the tone relies on away from the centre.`), word === 'louder' ? 'product_comparison' : 'unrelated_to_subject', word);
  }
});

test('objective suitability needs no recorded motive, and a personal motive still does', () => {
  assert.equal(judge('front-soundstage-dynamic-range', P12), null);
  assert.equal(judge('front-soundstage-dynamic-range', 'The Q6-3 is specified because its sensitivity and output capability suit this listening distance.'), null);
  for (const text of [
    'We chose the Q6-3 because its sensitivity and output suit this listening distance.',
    'The Q6-3 was chosen because you wanted output with real scale at this listening distance.',
    'The Q6-3 was selected because it has always been a favourite for cinemas like this one here.',
    'The Q6-3 was selected at your request for its output at this listening distance.',
  ]) assert.ok(productExplanationRefusals({ subject: request.subjects.find((row) => row.key === 'front-soundstage-dynamic-range'), text, request }).some((row) => row.rule === 'invented_motive'), text);
});

test('recorded direction supports the reason it records, and no other', () => {
  const using = requestWith({ direction: installer });
  assert.equal(judge('front-soundstage-dynamic-range', 'We chose the Q6-3 because the picture wall leaves little depth, and its output suits this distance.', using), null);
  assert.equal(judge('front-soundstage-dynamic-range', 'We chose the Q6-3 for the lively character it brings to action films at home.', using), 'invented_motive');
  const unreasoned = { ...installer, statements: installer.statements.map((row) => ({ ...row, reason_recorded: false })) };
  assert.equal(judge('front-soundstage-dynamic-range', 'We chose the Q6-3 because the picture wall leaves little depth, and its output suits this distance.', requestWith({ direction: unreasoned })), 'invented_motive');
  assert.equal(judge('front-soundstage-dynamic-range', 'You asked for lively effects, and the output of the Q6-3 suits this listening distance.'), 'invented_preference', 'a brief that says something else is no support');
});

// ── seat scope and variation ────────────────────────────────────────────────
test('bass variation is explained plainly and never called consistent', () => {
  assert.equal(judge('bass-consistency', P20), null);
  assert.equal(judge('bass-consistency', 'Cabinets at both ends of the room keep the bass consistent across the seating.'), 'variation_concealed');
  assert.equal(judge('bass-extension', P18), null);
});

test('a result that holds for the primary seats is never widened', () => {
  const using = requestWith({ scopes: { primary: { p20: 'L3' }, secondary: { p20: 'L1' }, all: { p20: 'L1' } } });
  assert.equal(judge('bass-consistency', 'Cabinets at both ends of the room support consistent bass across the seating.', using), 'wrong_seat_scope');
  assert.equal(judge('bass-consistency', 'Cabinets at both ends of the room support consistent bass at the primary seats.', using), null);
  assert.equal(judge('front-soundstage-dynamic-range', 'The output of the Q6-3 suits listeners across the seating at this distance.'), 'wrong_seat_scope');
});

test('screen matching may be stated where only the other loudspeakers vary', () => {
  assert.equal(judge('best-listening-area', 'Three matching screen loudspeakers keep levels similar as sound moves across the picture.'), null);
  assert.equal(judge('best-listening-area', 'Matching surrounds keep their levels similar from seat to seat in this room.'), 'wrong_seat_scope', 'the primary seats hold and the secondary seats do not');
});

// ── the correction ──────────────────────────────────────────────────────────
const SOURCES = { engineeringFingerprint: 'e', calculationFingerprint: 'c', seatPriorityFingerprint: 's' };
async function write(first, second, { clock } = {}) {
  const row = { id: 'snap', source_fingerprints: SOURCES, payload: { reportEvidence: { kept: true }, design_intent: { status: 'accepted', text: frozen.narrative.design_intent, sections: frozen.narrative, evidence_fingerprints: SOURCES } } };
  const before = structuredClone(row.payload);
  const calls = [];
  const writes = [];
  const invokeLLM = async (sent) => {
    calls.push(sent);
    const answers = calls.length === 1 ? first : second;
    if (answers instanceof Error) throw answers;
    return { explanations: Object.entries(answers).map(([subject, value]) => ({ subject, text: '', omission: 'not_omitted', ...(typeof value === 'string' ? { text: value } : value) })) };
  };
  const result = await writeProductCommentary({
    prepare: async () => ({ ok: true, snapshot: structuredClone(row), pack: frozen.pack, writerInput: frozen.writerInput }),
    entities: { ReportSnapshot: { filter: async () => ({ items: [structuredClone(row)] }), update: async (_id, patch) => { writes.push(patch); row.payload = structuredClone(patch.payload); } } },
    invokeLLM, projectId: 'p', versionId: 'v', user: {}, now: '2026-12-23T20:00:00Z', ...(clock ? { clock } : {}),
  });
  assert.equal(writes.length, 1);
  assert.deepEqual(row.payload.reportEvidence, before.reportEvidence);
  assert.deepEqual(row.payload.design_intent.sections, before.design_intent.sections);
  return { result, calls, entries: row.payload.design_intent.product_commentary.entries, commentary: row.payload.design_intent.product_commentary, payload: row.payload };
}
const every = (answers) => ({ ...Object.fromEntries(request.subjects.map(({ key }) => [key, { omission: 'nothing_distinct' }])), ...answers });
const BAD_P12 = 'We chose the Q6-3 for the sensitivity and output this listening distance asks of a screen loudspeaker.';
const BAD_P16 = 'The output and wide coverage of these loudspeakers suit listeners seated away from the centre.';
const HARD = 'The EVOLVE 3-1 surrounds we chose give effects the output this distance asks for in every seat.';

test('all correctable passages go back once, together, and accepted wording is untouched', async () => {
  const { result, calls, entries, commentary } = await write(
    every({ 'bass-consistency': P20, 'front-soundstage-dynamic-range': BAD_P12, 'screen-coverage': BAD_P16 }),
    { 'front-soundstage-dynamic-range': P12, 'screen-coverage': P16, 'bass-consistency': 'An unrequested rewrite of an explanation that already stands in the report.' },
  );
  assert.equal(calls.length, 2);
  const passages = JSON.parse(calls[1].prompt.split('=== CORRECTION ===\n')[1].split('\n')[1]);
  assert.deepEqual(passages.map((row) => row.subject), ['front-soundstage-dynamic-range', 'screen-coverage']);
  assert.ok(calls[1].prompt.includes('=== CONFIRMED PRODUCT KNOWLEDGE') && calls[1].prompt.includes('110 dBC'), 'the original evidence travels again');
  assert.ok(calls[1].timeout_ms <= CORRECTION_LIMIT_MS);
  assert.deepEqual([entries['front-soundstage-dynamic-range'].text, entries['screen-coverage'].text, entries['bass-consistency'].text], [P12, P16, P20]);
  assert.deepEqual([entries['front-soundstage-dynamic-range'].correction, entries['front-soundstage-dynamic-range'].corrected_rules], ['accepted', ['invented_motive']]);
  assert.equal(commentary.provenance.correction_attempts, 1);
  assert.deepEqual([result.correction, result.refusals], ['completed', []]);
});

test('omissions and factual refusals are never sent back', async () => {
  const { calls, entries, commentary } = await write(every({ p5: { omission: 'already_said' }, p9: { omission: 'made up' }, 'non-screen-dynamic-range': HARD }), {});
  assert.equal(calls.length, 1, 'a motive beside a factual failure is still a factual failure');
  assert.ok(entries['non-screen-dynamic-range'].rules.includes('invented_motive') && entries['non-screen-dynamic-range'].rules.includes('room_wide_claim'));
  assert.deepEqual([entries.p5.omission, entries.p9.omission], ['already_said', 'not_stated'], 'only a stated reason is recorded');
  assert.equal(commentary.provenance.correction_outcome, 'not_needed');
});

for (const [name, second, expected] of [
  ['fails', new Error('Product commentary writer unavailable (timeout).'), 'failed'],
  ['is still refused', { 'front-soundstage-dynamic-range': 'We chose the Q6-3 for its output at this listening distance in the room.' }, 'refused'],
  ['adds a false claim', { 'front-soundstage-dynamic-range': 'The EVOLVE 3-1 has the output this listening distance asks of a screen loudspeaker.' }, 'refused'],
  ['is withdrawn', { 'front-soundstage-dynamic-range': '' }, 'withdrawn'],
]) {
  test(`a correction that ${name} leaves the rest saved and is not repeated`, async () => {
    const { result, calls, entries, commentary } = await write(every({ 'front-soundstage-dynamic-range': BAD_P12, 'screen-coverage': P16 }), second);
    assert.equal(calls.length, 2);
    assert.equal(result.outcome, 'saved');
    assert.equal(entries['screen-coverage'].text, P16);
    assert.deepEqual([entries['front-soundstage-dynamic-range'].state, entries['front-soundstage-dynamic-range'].correction], ['refused', expected]);
    assert.ok(!JSON.stringify(commentary).includes('We chose'), 'refused wording is never saved with the report');
    assert.deepEqual(result.refusals[0], { subject: 'front-soundstage-dynamic-range', rule: 'invented_motive', correction: expected, trigger: 'We chose' });
  });
}

test('no correction starts without time to finish, and the budget sits inside the report wait', async () => {
  let time = 0;
  const { calls, entries } = await write(every({ 'front-soundstage-dynamic-range': BAD_P12 }), {}, { clock: () => { const now = time; time += 110000; return now; } });
  assert.equal(calls.length, 1);
  assert.equal(entries['front-soundstage-dynamic-range'].correction, 'no_time');
  const wait = Number(readFileSync(join(root, 'src/components/report/projectReport/requestProductCommentary.js'), 'utf8').match(/WAIT_MS = (\d+)/)[1]);
  assert.ok(COMMENTARY_BUDGET_MS < wait);
});

test('a correction is stopped at its own time limit', async () => {
  const fetchImpl = (_url, { signal }) => new Promise((_done, fail) => signal.addEventListener('abort', () => fail(new Error('aborted'))));
  const started = Date.now();
  await assert.rejects(premiumWriter('sk-test', { fetchImpl })({ prompt: 'x', timeout_ms: 40 }), /timeout/);
  assert.ok(Date.now() - started < 2000);
});

// ── printing ────────────────────────────────────────────────────────────────
test('a corrected explanation prints, and a refused one keeps the report wording', async () => {
  const { payload } = await write(every({ 'front-soundstage-dynamic-range': BAD_P12, 'non-screen-dynamic-range': HARD }), { 'front-soundstage-dynamic-range': P12 });
  const products = { lcr: 'Q6-3 × 3', surrounds: 'EVOLVE 3-1 × 6', overheads: 'ARCHITECT 2-1 × 6', subwoofers: 'SUB2-12 × 2 (front), SUB2-12 × 2 (rear)' };
  const shown = view.resolveProductCommentary({ saved: payload.design_intent, currentSourceFingerprints: SOURCES, productsSelected: products });
  assert.deepEqual(shown['front-soundstage-dynamic-range'], { state: 'written', text: P12 });
  assert.equal(shown['non-screen-dynamic-range'], undefined);
  assert.equal(shown.p5.state, 'omitted');
  assert.ok(!JSON.stringify(shown).includes('invented_motive'));
});