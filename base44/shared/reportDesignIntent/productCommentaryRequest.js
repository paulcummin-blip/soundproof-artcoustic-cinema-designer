/**
 * productCommentaryRequest.js (shared, TECHNICAL REPORT ONLY)
 * -----------------------------------------------------------
 * ADI-WRITER-03B. ONE coordinated request for every product explanation the report
 * may carry, so the writer sees all the opportunities, the accepted narrative and the
 * brief together.
 *
 * Everything in it comes from the existing authorities: the frozen evidence and writer
 * input the six-section narrative reads, the approved product guidance, ADI Language
 * and the commercial identity. It recalculates nothing.
 *
 * REPORT-10. Each subject now carries the confirmed characteristics that bear on it and
 * the seats its result applies to. The recorded installer direction leads, and explaining
 * a product's suitability is stated apart from claiming a person's motive.
 */
import { buildAdiLanguageBlock } from '../adiLanguage/selectAdiLanguageGuidance.js';
import { COMMERCIAL_DOCUMENT, commercialWriterIdentity } from '../adiWriter/commercialWriterIdentity.js';
import { proposalEvidenceFingerprint } from '../proposalEvidence/proposalEvidenceBuilder.js';
import { productGuidanceForRows } from '../proposalWriter/sectionRewriteGuidance.js';
import { PRODUCT_COMMENTARY_SUBJECTS, productSignature, publishedLevelNumber, variesBetweenSeats } from './productCommentarySubjects.js';

export const PRODUCT_COMMENTARY_PROMPT_VERSION = 'report-product-commentary-3';

/** Why the writer says it left a subject empty: its own statement, in a fixed vocabulary. */
export const OMISSION_REASONS = Object.freeze(['already_said', 'nothing_distinct', 'knowledge_not_supplied', 'result_does_not_support', 'not_omitted']);

export const PRODUCT_COMMENTARY_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    explanations: {
      type: 'array',
      items: {
        type: 'object',
        properties: { subject: { type: 'string' }, text: { type: 'string' }, omission: { type: 'string', enum: [...OMISSION_REASONS] } },
        required: ['subject', 'text', 'omission'],
      },
    },
  },
  required: ['explanations'],
});

const RULES = [
  'Keep it conversational. Where verified dispersion matters, “suits the seating layout” is enough. Skip redundant counts and dimensions. Keep each assessment at its verified seat or seat group. Bass response is assessed at the reference seat only. Discuss seat-to-seat consistency separately.',
  'Write short product selection explanations for the subjects listed. Each is printed directly beneath a result, beside the product names and quantities, so do not repeat any of them unless a sentence is unclear without it.',
  'Write as a British installer explaining this particular choice to a colleague. Start with what these speakers can do here. Use a direct verb and stop when the point is clear. Skip textbook openers such as “Sound level falls with distance”, chains of nouns, and vague endings such as “within reasonable limits”. Do not speculate about amplifier sizing. For screen output, where supported, the point might be that the screen speakers can deliver the brief peaks in a film soundtrack at the reference seat. Use your own words. Read the sentence aloud once and cut the parts nobody would say.',
  'Explain why the specified product suits this cinema, which of its confirmed capabilities matters for this assessment, and what that decision contributes. One or two short sentences, usually 20 to 40 words, never beyond the character limit.',
  'Finish the thought for the reader. Connect the listening aim to the specific capability and its consequence during a film. If the screen speakers have the necessary peak output at the reference seat, explain why that matters, for instance that the soundtrack can jump from conversation to a sudden crescendo and retain its impact. Never use output to prove dialogue clarity. Vary the phrasing and stay within the existing limit.',
  'Consider each subject on its own merits. Look first for a practical installer priority that the specified product and this result address. An installer note is context, never proof of a customer request or an installed feature. Without a recorded reason, you may still explain a confirmed capability in this room. No number of explanations is expected.',
  'Where the recorded installer direction bears on a subject, it leads: explain the design in the light of it. It never changes a product, position or result, and a direction with no recorded reason is given none.',
  'Suitability is not motive. You may always explain why a specified product suits its role, listening distance and published result, because the facts supplied here establish that. Make the product or the design the subject of the sentence. Do not write that we chose it, or that it was chosen, for a personal reason unless that reason is recorded.',
  'Before omitting a subject as already_said, check whether the narrative actually connects the same capability to the same listening consequence. A model name or a level alone leaves room for an explanation. If that connection is already clear, leave it alone. Omit a point that is unsupported or adds nothing distinct.',
  'For output, explain what the loudspeaker can reproduce at the reference seat. Use confirmed_array_models only for the named models. Where the array suits the listening distance, connect its output capability to a change in the soundtrack at the reference seat. Never infer output from dispersion, or intelligibility from output. For coverage, explain what changes for a listener sitting off centre, only within the stated seat scope.',
  'Give each idea one home, on the subject it belongs to. Never explain the same product capability twice, never repeat a point the accepted narrative makes, and vary how the explanations open and are built. A product or subject the narrative merely mentions is not already explained.',
  'State no figures, units, distances, percentages, performance levels or parameter codes. The results are printed beside your words.',
  'Use a product characteristic only where that subject\'s confirmed_capability or the product knowledge below confirms it. Their figures are for your understanding and are never quoted. A product listed as unconfirmed may be named and its position explained, but nothing may be said about its technical capability.',
  'Product knowledge describes the product. Only the published result says what this cinema achieves. Sensitivity, maximum output and the level reached at a seat are three different things. Coverage and tone are never output.',
  'Keep to the seats a result applies to. Where seat_results differ, never widen a statement about the primary seats to all of them. Where a subject says its result varies between seats, never call it consistent.',
  'Where a subject states that its result is below the lowest performance level, never write as though the requirement is met. Explain the product plainly or return it empty.',
  'Compact construction never explains a selection by itself, because many models share it. Mention integration only where the recorded direction gives a reason.',
  'Never compare with another model, suggest a smaller or different model would fall short, or present a larger or dearer product as better.',
  'Never invent why the designer or customer chose something. Never state a customer preference the brief does not give.',
  'Results are predictions, never measurements. Never promise, guarantee or claim that every seat or the whole room performs alike. Never describe spare output, headroom or an equalisation allowance.',
  'No film scenes, aircraft, rain or passing objects. No closing summary sentence. Never mention evidence, assessment procedure, software or writing.',
].join('\n- ');

/**
 * The shared guidance tells a proposal writer to rest on its allowed claims. No claim list
 * travels with this request, so the rule names what does.
 */
const GUIDANCE_RULE = 'Internal reading only. Use it to explain why a specified product suits its role here. For this task the supported facts are the product knowledge itself, the published results and the recorded direction. Never quote file names or figures from these notes, and never state a result from them.';

const LAYER_NAMES = { lcr: 'screen loudspeakers', surrounds: 'surround loudspeakers', overheads: 'overhead loudspeakers', subwoofers: 'subwoofers' };

/** The product schedule by layer, exactly as the frozen evidence prints it. */
export const scheduleFromPack = (pack) => Object.fromEntries(
  (pack?.options?.[0]?.facts?.system?.products || []).map((row) => [row.key, row.value]),
);

/** The printed entries in the given layers that have no approved specification. */
function unconfirmed(schedule, layers) {
  return layers.flatMap((layer) => String(schedule[layer] || '').split(/,\s*/)).filter(Boolean)
    .filter((value) => !productGuidanceForRows([{ value }])?.specifications?.length);
}

/** The confirmed characteristics that bear on one subject, by product. */
function confirmedCapability(subject, schedule, layers) {
  if (!subject.facts) return [];
  return (productGuidanceForRows(layers.map((layer) => ({ value: schedule[layer] })))?.specifications || [])
    .map((spec) => ({ model: spec.model, ...Object.fromEntries(subject.facts.filter((fact) => spec[fact] != null).map((fact) => [fact, spec[fact]])) }));
}

/** The published levels of the primary, secondary and all seats, where the result is a seat result. */
function seatResults(facts, id) {
  const read = (scope) => facts.seat_scopes?.[scope]?.available === true
    ? facts.seat_scopes[scope].parameters?.[`p${id}`] : null;
  const all = read('all');
  if (all?.parameter_scope !== 'seat' || !all.level) return null;
  return { primary: read('primary')?.level ?? null, secondary: read('secondary')?.level ?? null, all: all.level };
}

/**
 * The subjects this design can be explained under: its result is published and the
 * products it assesses are specified.
 */
export function eligibleSubjects(pack) {
  const schedule = scheduleFromPack(pack);
  const facts = pack?.options?.[0]?.facts || {};
  return PRODUCT_COMMENTARY_SUBJECTS.map((subject) => {
    const results = (facts.parameters || []).filter((row) => subject.parameters.includes(row.parameter_id)
      && publishedLevelNumber(row.level) !== null);
    const layers = subject.layers.filter((layer) => schedule[layer]);
    if (!results.length || !layers.length) return null;
    return {
      ...subject,
      results: results.map((row) => {
        const seats = seatResults(facts, row.parameter_id);
        return { result: row.label, value: row.value, level: row.level, ...(seats ? { seat_results: seats } : {}) };
      }),
      below: results.some((row) => publishedLevelNumber(row.level) === 0),
      installed: Object.fromEntries(layers.map((layer) => [layer, schedule[layer]])),
      products: productSignature(schedule, subject.layers),
      unconfirmed: unconfirmed(schedule, layers),
      confirmed: confirmedCapability(subject, schedule, layers),
    };
  }).filter(Boolean);
}

/** What the customer and designer recorded, each in its own words. */
function recordedDirection(writerInput) {
  const scope = writerInput?.design_intent_scope || {};
  const installer = writerInput?.installer_direction || {};
  // A statement the verified design does not carry was set aside, and never travels.
  const { set_aside: _unused, ...direction } = installer;
  return {
    installer_direction: installer.supplied && installer.statements?.length ? direction : null,
    customer_brief: writerInput?.editorial_brief?.client_brief || null,
    recorded_reasons: scope.required_saved_reasons || [],
    project_context: scope.project_context || null,
    designer_answers: writerInput?.clarification_answers?.answers || [],
  };
}

/** The recorded reasons a personal motive may rest on. A direction with no reason is not one. */
function recordedReasons(direction) {
  return [
    ...(direction.installer_direction?.statements || []).filter((row) => row.reason_recorded).map((row) => row.statement),
    ...direction.recorded_reasons, direction.project_context, ...direction.designer_answers.map((row) => row?.answer),
  ].filter((value) => typeof value === 'string' && value.trim());
}

function appliesTo(subject) {
  if (subject.reference) return 'the reference seat only';
  return subject.results.some((row) => row.seat_results) ? 'the seats, as stated in seat_results' : 'as stated in the result, never an individual seat';
}

// Use the same workbook/catalogue join as the full writer. Never transfer an
// array classification between models in a mixed system.
function outputArrayContext(subject) {
  if (!subject.facts?.includes('continuous1m')) return {};
  const rows = Object.values(subject.installed).map(value => ({ value }));
  const arrays = productGuidanceForRows(rows)?.arrays || [];
  const models = subject.confirmed.map(row => row.model)
    .filter(model => arrays.some(name => name.toLowerCase() === model.toLowerCase()));
  return models.length ? { confirmed_array_models: models } : {};
}

const describe = (subject) => ({
  ...outputArrayContext(subject),
  subject: subject.key, assesses: subject.assesses, explain: subject.explain, character_limit: subject.max,
  installed: Object.fromEntries(Object.entries(subject.installed).map(([layer, value]) => [LAYER_NAMES[layer], value])),
  published_result: subject.results,
  applies_to: appliesTo(subject),
  ...(subject.confirmed.length ? { confirmed_capability: subject.confirmed } : {}),
  ...(subject.below ? { shortfall: 'This result is below the lowest performance level.' } : {}),
  ...(!subject.below && variesBetweenSeats(subject) ? { variation: 'This result varies between seats.' } : {}),
  ...(subject.unconfirmed.length ? { unconfirmed_products: subject.unconfirmed } : {}),
});

/**
 * @param {Object} input
 * @param {Object} input.pack - the report's frozen evidence pack
 * @param {Object} input.writerInput - the narrative writer's own prepared input
 * @param {Object} [input.narrative] - the accepted commercial sections, never to be repeated
 */
export function buildProductCommentaryRequest({ pack, writerInput, narrative = {} }) {
  const subjects = eligibleSubjects(pack);
  const facts = pack?.options?.[0]?.facts || {};
  const direction = recordedDirection(writerInput);
  const guidance = writerInput?.product_sheet_guidance ? { ...writerInput.product_sheet_guidance, rule: GUIDANCE_RULE } : null;
  const room = { room: facts.room?.dimensions_text || null, screen: facts.screen?.interpretation || null, seating: facts.seating || null, layout: facts.system?.layout || null };
  const language = buildAdiLanguageBlock({ isDesignIntent: true, input: writerInput });
  const assemble = (offered, closing) => [
    commercialWriterIdentity(COMMERCIAL_DOCUMENT.TECHNICAL_REPORT), '',
    language.block, '',
    '=== THIS TASK ===', `- ${RULES}`, '',
    '=== RECORDED DIRECTION (emphasis and reasons only, never results) ===', JSON.stringify(direction), '',
    '=== SUBJECTS ===', JSON.stringify(offered.map(describe)), '',
    '=== THE ROOM (context, never quoted) ===', JSON.stringify(room), '',
    '=== CONFIRMED PRODUCT KNOWLEDGE (background, never results) ===', JSON.stringify(guidance), '',
    '=== ALREADY SAID IN THIS REPORT (never repeat) ===', JSON.stringify(narrative || {}), '',
    ...closing,
  ].join('\n');
  return {
    prompt: assemble(subjects, [
      '=== ANSWER ===',
      'Return one entry in "explanations" for every subject listed, in the order listed. Where nothing is worth adding, leave "text" empty and give the closest reason in "omission". Otherwise "omission" is "not_omitted".',
    ]),
    /** The one correction request: the same evidence, only the refused passages. */
    correctionPrompt: (passages, accepted) => assemble(subjects.filter(({ key }) => passages.some((row) => row.subject === key)), [
      '=== CORRECTION ===',
      'Each passage below was written for one of these subjects and cannot be printed as it stands. Rewrite it so the stated problem is gone, keeping its point. Add no new claim. If it cannot stand without the problem, leave "text" empty.',
      JSON.stringify(passages), '',
      '=== ACCEPTED BESIDE THEM (never repeat) ===', JSON.stringify(accepted), '',
      '=== ANSWER ===',
      'Return one entry in "explanations" for each passage, in the order given. "omission" is "not_omitted" unless the text is empty.',
    ]),
    subjects,
    language: language.selection,
    guidance,
    reasons: recordedReasons(direction),
    brief: direction.customer_brief || '',
    seats: { count: facts.seating?.seat_count || 0, rows: facts.seating?.row_count || 0 },
    narrative,
    // What the wording rests on. The accepted narrative is left out: editing a section
    // is no reason to rewrite an explanation the dealer already has.
    fingerprint: proposalEvidenceFingerprint({
      version: PRODUCT_COMMENTARY_PROMPT_VERSION,
      subjects: subjects.map(({ key, products, results, max }) => ({ key, products, results, max })), room, direction, guidance,
    }),
  };
}

export default buildProductCommentaryRequest;