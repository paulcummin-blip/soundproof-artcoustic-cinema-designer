/**
 * ADI-WRITER-03A. Both customer documents use one premium writer, and the approved
 * product guidance and briefs are proven to be in the request that LEAVES the app.
 *
 * The provider is replaced at `fetch`, below every writer, prompt builder and
 * serialiser, so what is read here is the body OpenAI would have received. Nothing
 * is generated, no live project is read and nothing is chargeable.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import { EVIDENCE_AT, option } from './fixtures/proposalEvidenceFixtures.mjs';
import { writer12Fixture } from './fixtures/proposalWriter12Fixtures.mjs';
import { PREMIUM_WRITER, premiumWriter } from '../base44/shared/adiWriter/premiumWriter.js';
import { REPORT_MODEL, reportWriter } from '../base44/shared/reportDesignIntent/reportWriter.js';
import { runReportDesignIntent } from '../base44/shared/reportDesignIntent/reportDesignIntentRunner.js';
import { canRestoreReportIntent } from '../base44/shared/reportDesignIntent/reuseVerifiedIntent.js';
import { runProposalCopyGeneration } from '../base44/shared/proposalGeneration/proposalGenerationRunner.js';
import { callWriterProvider } from '../base44/shared/proposalWriter/writerProvider.js';
import { freezeInstallerComments } from '../base44/shared/installerDirection.js';
import { requestPassage } from '../base44/shared/proposalEdit/passageReview.js';
import { introducedReferenceFigure, productGuidanceForRows } from '../base44/shared/proposalWriter/sectionRewriteGuidance.js';
import { writerSpec } from '../base44/shared/adiWorkbookSpecs.js';
import { PRODUCT_CATALOGUE, findProductMatches } from '../base44/shared/proposalProductCatalogue.js';
import { commercialSectionViolations } from '../base44/shared/reportDesignIntent/commercialSectionGuards.js';
import { editorialProductViolations } from '../base44/shared/proposalEdit/editorialProductValidation.js';

registerHooks({
  resolve(specifier, context, next) {
    return specifier.startsWith('npm:@base44/sdk')
      ? { url: 'data:text/javascript,export const createClientFromRequest=()=>globalThis.__client', shortCircuit: true }
      : next(specifier, context);
  },
  load(url, context, next) {
    return url.endsWith('.ts')
      ? { format: 'module', shortCircuit: true, source: transformSync(readFileSync(new URL(url), 'utf8'), { loader: 'ts', format: 'esm' }).code }
      : next(url, context);
  },
});

const KEY = 'sk-test-never-stored';
const BRIEF = 'We watch films together every weekend and want clear dialogue for my father.';
const INSTALLER = 'Recommend in-ceiling overheads because the client wants the ceiling kept visually clear.';

/** A provider that records each request body and answers as told. */
function provider(answer = '{}', { model = PREMIUM_WRITER.model, status = 200, payload = {} } = {}) {
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return {
      ok: status < 400, status,
      json: async () => ({ model, status: 'completed', output_text: answer, usage: { input_tokens: 10, output_tokens: 5 }, ...payload }),
    };
  };
  return { sent, fetchImpl };
}
const promptOf = (entry) => (typeof entry.body.input[0].content === 'string'
  ? entry.body.input[0].content : entry.body.input[0].content[0].text);

/** A sanitised Level 2 room carrying the product schedule exactly as reports print it. */
function version(products) {
  const saved = option('a', { savedName: 'Level 2 design' });
  const rows = Object.entries(products).map(([key, value]) => ({ key, area: key, value }));
  saved.snapshot.system.products_selected = { rows, ...Object.fromEntries(rows.map((row) => [row.key, [row.value]])) };
  saved.snapshot.system.product_roles = [];
  return saved;
}
const CINEMA_ROOM = {
  lcr: 'Q4-3 × 3', surrounds: 'EVOLVE 3-1 × 6', overheads: 'ARCHITECT 2-1 × 6', subwoofers: 'SUB3-12 × 2 (rear)',
};
const installer = freezeInstallerComments({
  text: INSTALLER, projectId: 'project', versions: [{ version_id: 'a', version_number: 1 }], capturedAt: EVIDENCE_AT, capturedBy: 'Dealer',
});

function proposalRun(products, { fetchImpl, model = null } = {}) {
  const writer = premiumWriter(KEY, { fetchImpl });
  return runProposalCopyGeneration({
    proposal: { id: 'proposal', project_id: 'project', proposal_type: 'single', selected_version_ids: ['a'], client_brief: BRIEF, metadata: { installer_comments: installer } },
    projectId: 'project', accountId: 'account', flag: { enabled: true, model }, user: { email: 'dealer@example.invalid' },
    now: EVIDENCE_AT, readEvidence: async () => [version(products)], invokeLLM: writer,
    designRationale: 'The rear position suits the joinery.',
  });
}
function reportRun(products, { fetchImpl } = {}) {
  return runReportDesignIntent({
    flag: { enabled: true, model: REPORT_MODEL }, versionIds: ['a'], readEvidence: async () => [version(products)],
    invokeLLM: reportWriter(KEY, fetchImpl), sourceFingerprints: { engineeringFingerprint: 'e', calculationFingerprint: 'c' },
    clientBrief: BRIEF, installerDirection: installer, recordedIntent: ['The rear position suits the joinery.'],
    user: { email: 'dealer@example.invalid' }, now: EVIDENCE_AT,
  });
}

test('both documents send the one premium model, provider and reasoning setting', async () => {
  for (const run of [proposalRun, reportRun]) {
    const { sent, fetchImpl } = provider();
    await run(CINEMA_ROOM, { fetchImpl, model: 'gpt_6_astra' });
    assert.ok(sent.length >= 1);
    for (const entry of sent) {
      assert.equal(entry.url, 'https://api.openai.com/v1/responses');
      assert.equal(entry.body.model, 'gpt-6.3-astra', 'a stored override never changes the production writer');
      assert.deepEqual(entry.body.reasoning, { effort: 'high' });
      assert.equal(entry.body.store, false);
      assert.equal(entry.body.text.format.strict, true);
    }
  }
});

test('the two final requests keep their own editorial purpose', async () => {
  const proposal = provider(); const report = provider();
  await proposalRun(CINEMA_ROOM, proposal); await reportRun(CINEMA_ROOM, report);
  assert.match(promptOf(proposal.sent[0]), /You are the Sound Proof proposal writer/);
  assert.match(promptOf(report.sent[0]), /You are the Sound Proof Design Intent writer/);
  assert.doesNotMatch(promptOf(proposal.sent[0]), /Technical Report commercial narrative: six sections/);
});

test('brief, installer direction and recorded reason reach both final requests', async () => {
  for (const run of [proposalRun, reportRun]) {
    const wire = provider(); await run(CINEMA_ROOM, wire);
    const prompt = promptOf(wire.sent[0]);
    assert.ok(prompt.includes(BRIEF));
    assert.ok(prompt.includes('the client wants the ceiling kept visually clear'));
    assert.ok(prompt.includes('The rear position suits the joinery'));
  }
});

// ── the product knowledge delivery matrix ───────────────────────────────────
const MATRIX = [
  ['lcr', 'Q4-3 × 3', 'q4-3'], ['lcr', 'Q6-3 × 3', 'q6-3'], ['lcr', 'Q4-5 × 3', 'q4-5'], ['lcr', 'Q8-5 × 3', 'q8-5'],
  ['surrounds', 'EVOLVE 1 × 4', 'evolve-1'], ['surrounds', 'SL EVOLVE 1-1 × 4', 'evolve-1-1'], ['surrounds', 'EVOLVE 2-1 × 6', 'evolve-2-1'],
  ['surrounds', 'EVOLVE 3-1 × 6', 'evolve-3-1'], ['surrounds', 'EVOLVE 4-2 × 6', 'evolve-4-2'], ['surrounds', 'EVOLVE 6-3 × 6', 'evolve-6-3'],
  ['surrounds', 'EVOLVE 8-4 × 3', 'evolve-8-4'], ['overheads', 'ARCHITECT 2-1 × 6', 'architect-2-1'],
  // ADI-WRITER-03B.1: confirmed equivalents, each printed under its own name.
  ['overheads', 'ARCHITECT 4-2 mk II × 6', 'architect-4-2-mk2'], ['overheads', 'SPITFIRE CLOUD × 6', 'spitfire-cloud'],
  ['subwoofers', 'SUB2-12 × 2 (front)', 'sub2-12'], ['subwoofers', 'SUB3-12 × 2 (rear)', 'sub3-12'], ['subwoofers', 'SUB4-12 × 2 (front), SUB4-12 × 2 (rear)', 'sub4-12'],
  // Printed without a quantity, or with the cabinet arrangement: dropped before this phase.
  ['subwoofers', 'SUB3-12 (front), SUB3-12 (rear)', 'sub3-12'], ['lcr', 'Q4-3 × 2, C4-1 × 2 centre cabinets (vertical)', 'c4-1'],
];
const FAMILIES = [
  [/^Q/, /Fixed quasi line array/], [/EVOLVE/, /keeping the visual design consistent/], [/EVOLVE (4|6|8)-/, /Evolve Time Aligned Array/],
  [/ARCHITECT 2-1/, /Recessed wall or ceiling installation/], [/mk II|CLOUD/, /Its drive units are set at an angle/], [/SUB/, /Distinguish drivers from cabinets/],
];
for (const [layer, printed, key] of MATRIX) {
  test(`${printed}: specification and guidance reach every applicable final request`, async () => {
    const spec = JSON.stringify(writerSpec(key)).slice(1, -1);
    const products = { [layer]: printed };
    const requests = {};
    for (const [name, run] of [['proposal', proposalRun], ['report', reportRun]]) {
      const wire = provider(); await run(products, wire);
      requests[name] = promptOf(wire.sent[0]);
    }
    const regenerated = await regenerate(products);
    requests.regeneration = promptOf(regenerated.sent[0]);
    const passage = provider('{"text":"x"}');
    await premiumWriter(KEY, passage)(requestPassage('technical', 'The loudspeakers suit the room.', BRIEF, [{ system: { products: [{ value: printed }] } }]));
    requests.passage = promptOf(passage.sent[0]);
    for (const [name, prompt] of Object.entries(requests)) {
      assert.ok(prompt.includes(spec), `${name} carries the approved specification`);
      for (const [family, guidance] of FAMILIES) if (family.test(printed)) assert.match(prompt, guidance, name);
      // Only the specified products travel.
      if (key !== 'evolve-8-4') assert.ok(!prompt.includes('Specs Evolve Series!X'), `${name} carries no unrelated model`);
      const shared = ['architect-4-2-mk2', 'spitfire-cloud'].includes(key);
      assert.equal(prompt.includes('Specs Spitfire Q series!J'), shared, name);
      assert.equal(prompt.includes('set at an angle'), shared, name);
      // ADI-WRITER-03B.2: the approved array wording travels with these two products alone.
      assert.equal(prompt.includes('angled directional driver array'), shared, name);
      if (!shared) continue;
      assert.match(prompt, /directional driver array[^.]*angled acoustic baffle\. These terms are approved for this product/, name);
      assert.match(prompt, /Never call it a line array, quasi line array or time-aligned array/, name);
      assert.doesNotMatch(prompt, /Evolve Time Aligned Array|Fixed quasi line array|For confirmed arrays only|"arrayNote"|"evolveArrays"/, name);
      // Its own name only, nothing from the original ARCHITECT 4-2, no unapproved output figure.
      const [own, other] = key === 'spitfire-cloud' ? [/Spitfire Cloud/i, /ARCHITECT 4-2/i] : [/ARCHITECT 4-2 Mk II/, /Spitfire Cloud/i];
      assert.match(prompt, own, name);
      assert.doesNotMatch(prompt, other, `${name} never names the equivalent product`);
      assert.ok(!prompt.includes('Specs Architect Series!D'), name);
      assert.doesNotMatch(prompt, /\b(?:132|138) ?dB|:(?:132|138)\b/, name);
    }
  });
}

test('the two confirmed products share one record, and the original ARCHITECT 4-2 keeps its own', () => {
  const [mk2, cloud, original] = ['ARCHITECT 4-2 mk II × 6', 'SPITFIRE CLOUD × 6', 'ARCHITECT 4-2 × 6']
    .map((value) => productGuidanceForRows([{ value }]));
  const { model: mk2Name, ...mk2Spec } = mk2.specifications[0];
  const { model: cloudName, ...cloudSpec } = cloud.specifications[0];
  assert.deepEqual([mk2Name, cloudName], ['ARCHITECT 4-2 Mk II', 'Spitfire Cloud']);
  assert.deepEqual(mk2Spec, cloudSpec);
  assert.deepEqual(mk2Spec, {
    source: 'Specs Spitfire Q series!J', rangeHz: [100, 20000], usableLFminus6Hz: 97, coverageHV: [90, 45], ohms: 4, sensitivity1W: 98,
    powerW: 120, continuous1m: 114, peakCF6_1m: 120, drivers: 'Four 3-inch drive units and two 1-inch ring radiators',
  });
  assert.equal(mk2.models[0].context, cloud.models[0].context);
  assert.equal(mk2.arrays, undefined, 'neither becomes an array product');
  const own = original.specifications[0];
  assert.deepEqual([own.model, own.source, own.sensitivity1W, own.coverageHV, own.continuous1m, own.peakCF6_1m],
    ['Architect 4-2', 'Specs Architect Series!D', 97, [90, 60], 113, 119]);
  assert.deepEqual(original.models, []);
  for (const spelling of ['Architect 4-2 MkII', 'Architect 4-2 Mk2', 'ARCHITECT 4-2 Mk II']) {
    assert.deepEqual(productGuidanceForRows([{ value: spelling }]), mk2, spelling);
  }
});

test('every printed spelling of the Mk II is recognised as the Mk II, never as the original', () => {
  const keys = (text) => findProductMatches(text).map((match) => match.product.key);
  for (const name of ['ARCHITECT 4-2 mk II × 6', 'ARCHITECT 4-2 Mk II', 'Architect 4-2 MkII', 'Architect 4-2 Mk2']) assert.deepEqual(keys(name), ['architect-4-2-mk2'], name);
  assert.deepEqual(keys('ARCHITECT 4-2 × 6'), ['architect-4-2']);
  assert.deepEqual(keys('SPITFIRE CLOUD × 6'), ['spitfire-cloud']);
  assert.equal(PRODUCT_CATALOGUE.length, 29, 'no catalogue identity is added');
  assert.deepEqual(PRODUCT_CATALOGUE.filter((product) => product.array).map((product) => product.key),
    ['q4-3', 'q6-3', 'q4-5', 'q8-5', 'evolve-4-2', 'evolve-6-3', 'evolve-8-4']);
});

test('dealer and ADI edits keep the specified name', () => {
  const pack = (value) => ({ options: [{ facts: { system: { products: [{ key: 'overheads', area: 'Overheads', value }] } } }] });
  const issues = (value, body) => editorialProductViolations({ pack: pack(value), sections: [{ section: 'overall_design', text: body }] }).length;
  const line = (name) => `The ${name} loudspeakers sit above the seats.`;
  for (const [value, own, others] of [
    ['ARCHITECT 4-2 mk II × 6', 'ARCHITECT 4-2 Mk II', ['Spitfire Cloud', 'ARCHITECT 4-2']],
    ['SPITFIRE CLOUD × 6', 'Spitfire Cloud', ['ARCHITECT 4-2 Mk II', 'ARCHITECT 4-2']],
  ]) {
    assert.equal(issues(value, line(own)), 0, own);
    // ADI-WRITER-03B.2: neither document's own checks refuse the approved array wording.
    const approved = `The angled directional driver array of the ${own} directs overhead sound from the ceiling towards the listening area.`;
    assert.equal(issues(value, approved), 0, approved);
    assert.deepEqual(commercialSectionViolations({ section: 'system_products', text: approved }), []);
    for (const other of others) assert.ok(issues(value, line(other)) > 0, `${other} is refused where ${own} is specified`);
  }
});

test('the approved EVOLVE 6-3 correction is what both writers receive', async () => {
  for (const run of [proposalRun, reportRun]) {
    const wire = provider(); await run({ surrounds: 'EVOLVE 6-3 × 6' }, wire);
    assert.match(promptOf(wire.sent[0]), /Six 3-inch drive units and three 1\.5-inch tweeters/);
  }
});

test('a product with no confirmed workbook column receives no borrowed specification', () => {
  assert.equal(productGuidanceForRows([{ value: 'ARCHITECT PAS2-2 × 6' }]), null);
});

test('a passage that names one product receives that product alone', () => {
  const rows = [{ value: 'Q4-3 × 3' }, { value: 'SUB3-12 × 2 (rear)' }];
  const { product_guidance: guidance } = requestPassage('improve', 'The Q4-3 sits behind the screen.', '', [{ system: { products: rows } }]);
  assert.deepEqual(guidance.specifications.map((entry) => entry.model), ['Q4-3']);
});

// ── section regeneration, through the real backend function ─────────────────
async function regenerate(products, { answer = JSON.stringify({ text: '<p>The screen loudspeakers were chosen for this room.</p>' }), ...options } = {}) {
  const wire = provider(answer, options);
  const writes = [];
  const proposal = {
    id: 'proposal', project_id: 'project', proposal_type: 'single', client_brief: BRIEF, selected_version_ids: ['a'],
    engineering_snapshot: version(products).snapshot, metadata: { installer_comments: installer },
  };
  const section = { id: 'section', proposal_id: 'proposal', section_type: 'dynamic_range', body: '<p>Accepted wording.</p>', metadata: { approval: { status: 'approved' } } };
  const list = (items) => ({ filter: async () => items });
  globalThis.__client = {
    asServiceRole: { entities:{
      DocumentCostHold:{create:async()=>({id:'hold'}),filter:async()=>[{id:'hold'}],updateMany:async()=>({updated:1})},
      DocumentApiSpend:{filter:async()=>[],create:async()=>({id:'cost'})},
    }},
    auth: { me: async () => ({ id: 'user' }) },
    integrations: { Core: { InvokeLLM: async () => { throw new Error('the gateway must never be used'); } } },
    entities: {
      Proposal: list([proposal]), Project: list([{ id: 'project' }]), BrandAsset: list([]),
      ProposalGeneration: { filter: async () => ({ items: [] }) },
      ProposalSection: { ...list([section]), update: async (id, data) => { writes.push(data); } },
    },
  };
  globalThis.Deno = { env: { get: (name) => (name === 'OPENAI_API_KEY' ? KEY : undefined) } };
  const original = globalThis.fetch;
  globalThis.fetch = (url,opts) => url.endsWith('/input_tokens') ?
    Promise.resolve({ok:true,json:async()=>({input_tokens:10000})}) : wire.fetchImpl(url,opts);
  try {
    const { default: handler } = await import('../base44/functions/regenerateProposalSection/entry.ts');
    const response = await handler(new Request('https://test.invalid', { method: 'POST', body: JSON.stringify({ proposal_id: 'proposal', section_id: 'section', action: 'rewrite' }) }));
    return { ...wire, writes, status: response.status, body: await response.json() };
  } finally { globalThis.fetch = original; }
}

test('section regeneration uses the premium writer, ADI Language and the installer brief', async () => {
  const result = await regenerate(CINEMA_ROOM);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.sent.length, 1);
  assert.equal(result.sent[0].body.model, PREMIUM_WRITER.model);
  assert.deepEqual(result.sent[0].body.reasoning, { effort: 'high' });
  const prompt = promptOf(result.sent[0]);
  assert.ok(prompt.includes(BRIEF) && prompt.includes('the client wants the ceiling kept visually clear'));
  const provenance = result.writes[0].metadata.writing_provenance;
  assert.ok(provenance.lesson_ids.length > 0 && provenance.adi_language_version);
  assert.deepEqual(provenance.product_guidance.specifications.map((entry) => entry.model), ['Q4-3', 'Evolve 3-1', 'Architect 2-1', 'SUB3-12']);
  assert.equal(result.writes[0].metadata.approval.status, 'approved', 'existing metadata is kept');
  assert.doesNotMatch(JSON.stringify(result.writes), /sk-test/);
});

test('a failed, refusing, truncated, empty or downgraded answer never replaces a section', async () => {
  for (const options of [
    { status: 503 }, { model: 'gpt-6-astra' }, { payload: { status: 'incomplete' } },
    { payload: { output_text: '', output: [{ type: 'message', role: 'assistant', content: [{ type: 'refusal' }] }] } },
    { answer: '{"text":""}' }, { answer: 'not json' },
  ]) {
    const result = await regenerate(CINEMA_ROOM, options);
    assert.ok(result.status >= 400, JSON.stringify(options));
    assert.equal(result.writes.length, 0);
    assert.ok(result.sent.every((entry) => entry.body.model === PREMIUM_WRITER.model), 'no other model is tried');
  }
});

test('a catalogue figure is never saved as this cinema\'s result', async () => {
  const result = await regenerate(CINEMA_ROOM, { answer: JSON.stringify({ text: '<p>The Q4-3 reaches 120 dB in this room.</p>' }) });
  assert.equal(result.status, 422);
  assert.equal(result.writes.length, 0);
  const products = productGuidanceForRows([{ value: 'Q4-3 × 3' }]);
  assert.equal(introducedReferenceFigure({ text: 'It reaches 114 dB.', products, known: 'Result 114 dB' }), null, 'a published result stays sayable');
});

// ── failure, provenance and reuse ───────────────────────────────────────────
test('generation refuses rather than downgrading, and records a safe reason', async () => {
  const wire = provider('{}', { status: 401, payload: { error: { message: 'Incorrect API key provided: sk-test-never-stored' } } });
  const attempt = await proposalRun(CINEMA_ROOM, wire);
  assert.equal(attempt.valid, false);
  assert.equal(wire.sent.length, 1);
  assert.equal(attempt.record.provider, 'openai');
  assert.equal(attempt.record.provider_error, 'Premium writer unavailable (http_401).');
  assert.doesNotMatch(JSON.stringify(attempt.record), /sk-test/);
  const report = await reportRun(CINEMA_ROOM, provider('{}', { model: 'gpt-6-astra' }));
  assert.equal(report.ok, false);
  assert.equal(report.writing_provenance.calls[0].failure, 'unexpected_model');
});

test('a proposal attempt records what it used, by identifier only', async () => {
  const wire = provider(JSON.stringify({ contract_version: 2, pack_fingerprint: 'x', sections: [] }));
  const { record } = await proposalRun(CINEMA_ROOM, wire);
  const p = record.writing_provenance;
  assert.deepEqual([p.document_type, p.operation, p.provider, p.requested_model, p.returned_model, p.reasoning],
    ['client_proposal', 'initial_generation', 'openai', 'gpt-6.3-astra', 'gpt-6.3-astra', 'high']);
  assert.deepEqual(p.briefs, { client_brief: true, installer_direction: true, designer_answers: true });
  assert.ok(p.lesson_ids.length && p.knowledge_ids.length);
  assert.equal(p.outcome, 'refused');
  assert.equal(p.calls[0].usage.input_tokens, 10);
  assert.ok(!JSON.stringify(p).includes(BRIEF));
  assert.equal(typeof record.gpt_output, 'object');
});

test('a caller with no stated identity still uses the gateway, so comparisons are independent', async () => {
  let asked = null;
  const result = await callWriterProvider({ invokeLLM: async (request) => { asked = request.model; return '{}'; }, input: writer12Fixture().input, model: 'gpt_5_mini' });
  assert.equal(asked, 'gpt_5_mini');
  assert.equal(result.provider, 'base44-ai-gateway');
  for (const name of ['runWriterEvaluation', 'previewStrengthProposalWriter', 'previewReportNarrativeComparison']) {
    assert.doesNotMatch(readFileSync(new URL(`../base44/functions/${name}/entry.ts`, import.meta.url), 'utf8'), /premiumWriter/);
  }
});

test('every live proposal writing operation is wired to the premium writer', () => {
  for (const name of ['generateProposal', 'generateProposalCopy', 'regenerateProposalSection', 'appendProposalEdit', 'improveAdiWording']) {
    const source = readFileSync(new URL(`../base44/functions/${name}/entry.ts`, import.meta.url), 'utf8');
    assert.match(source, /premiumWriter\(Deno\.env\.get\('OPENAI_API_KEY'\)\)/, name);
    assert.doesNotMatch(source, /Core\.InvokeLLM/, name);
  }
});

test('a narrative accepted under the previous source identity stays reusable, and only for its own input', async () => {
  const { proposalEvidenceFingerprint } = await import('../base44/shared/proposalEvidence/proposalEvidenceBuilder.js');
  const text = 'This cinema is arranged around the people who will use it every weekend. The screen loudspeakers were chosen for the distance to the seats and the scale of the picture.';
  const contract = { prompt_version: 'p', contract_version: 2, evidence_pack: { pack_fingerprint: 'pack', generated_at: EVIDENCE_AT } };
  const input = { ...contract, input_fingerprint: proposalEvidenceFingerprint(contract) };
  const source = { engineeringFingerprint: 'e', calculationFingerprint: 'c', seatPriorityFingerprint: 's' };
  const saved = {
    status: 'accepted', text, generated_at: EVIDENCE_AT, validator_fingerprint: 'vr4-eaebf2f2', evidence_pack_fingerprint: 'pack',
    prompt_version: 'p', contract_version: 2, geometry_fingerprint: 'g', visual_fingerprint: 'v', evidence_fingerprints: source, input_fingerprint: input.input_fingerprint,
  };
  assert.equal(canRestoreReportIntent(saved, input, source, 'g', 'v', 'vr4-current'), true);
  assert.equal(canRestoreReportIntent({ ...saved, validator_fingerprint: 'vr4-unknown' }, input, source, 'g', 'v', 'vr4-current'), false);
  assert.equal(canRestoreReportIntent({ ...saved, input_fingerprint: 'other' }, input, source, 'g', 'v', 'vr4-current'), false);
});
test('Compact commercial requests keep the current document-specific rules and do not create cache writes', async () => {
  for (const run of [reportRun, proposalRun]) {
    const wire = provider();
    await run(CINEMA_ROOM, wire);
    const request = wire.sent[0];
    assert.equal(request.body.prompt_cache_options.mode, 'explicit');
    const prompt = promptOf(request);
    assert.match(prompt,/FROZEN COMPACT WRITER INPUT/);
    if (run === proposalRun) {
      assert.match(prompt,/CLIENT PROPOSAL ONLY/);
      assert.doesNotMatch(prompt,/A limitation that genuinely matters|Preserve material limitations|genuine shortfall against a requirement|State real limits plainly/);
    } else {
      assert.match(prompt,/Preserve the actual engineering findings/);
      assert.doesNotMatch(prompt,/CLIENT PROPOSAL ONLY/);
    }
  }
});
