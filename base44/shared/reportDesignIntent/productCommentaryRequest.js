/**
 * productCommentaryRequest.js (shared, TECHNICAL REPORT ONLY)
 * -----------------------------------------------------------
 * ADI-WRITER-03B. ONE coordinated request for every product explanation the report
 * may carry, so the writer sees all the opportunities, the accepted narrative and the
 * brief together and can leave most of them empty.
 *
 * Everything in it comes from the existing authorities: the frozen evidence and writer
 * input the six-section narrative reads, the approved product guidance, ADI Language
 * and the commercial identity. It recalculates nothing.
 */
import { buildAdiLanguageBlock } from '../adiLanguage/selectAdiLanguageGuidance.js';
import { COMMERCIAL_DOCUMENT, commercialWriterIdentity } from '../adiWriter/commercialWriterIdentity.js';
import { proposalEvidenceFingerprint } from '../proposalEvidence/proposalEvidenceBuilder.js';
import { productGuidanceForRows } from '../proposalWriter/sectionRewriteGuidance.js';
import { PRODUCT_COMMENTARY_SUBJECTS, productSignature, publishedLevelNumber } from './productCommentarySubjects.js';

export const PRODUCT_COMMENTARY_PROMPT_VERSION = 'report-product-commentary-1';

export const PRODUCT_COMMENTARY_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    explanations: {
      type: 'array',
      items: {
        type: 'object',
        properties: { subject: { type: 'string' }, text: { type: 'string' } },
        required: ['subject', 'text'],
      },
    },
  },
  required: ['explanations'],
});

const RULES = [
  'Write short product selection explanations for the subjects listed. Each is printed directly beneath a result, beside the product names and quantities, so do not repeat any of them unless a sentence is unclear without it.',
  'Explain why the specified product suits this cinema, which of its confirmed capabilities matters for this assessment, and what that decision contributes. One or two short sentences, usually 20 to 40 words, never beyond the character limit.',
  'Selection comes first. Write only where there is something worth knowing. Return an empty text for every other subject: an empty answer is a good answer. Do not fill every subject.',
  'Give each idea one home, on the subject it belongs to. Never explain the same product capability twice, never repeat the accepted narrative, and vary how the explanations open and are built.',
  'State no figures, units, distances, percentages, performance levels or parameter codes. The results are printed beside your words.',
  'Use a product characteristic only where the product knowledge for that subject confirms it. A product listed as unconfirmed may be named and its position explained, but nothing may be said about its technical capability.',
  'Product knowledge describes the product. Only the published result says what this cinema achieves. Sensitivity, maximum output and the level reached at a seat are three different things.',
  'Where a subject states that its result is below the lowest performance level, never write as though the requirement is met. Explain the product plainly or return it empty.',
  'Compact construction never explains a selection by itself, because many models share it. Mention integration only where the recorded direction gives a reason.',
  'Never compare with another model, suggest a smaller or different model would fall short, or present a larger or dearer product as better.',
  'Never invent why the designer or customer chose something. Never state a customer preference the brief does not give.',
  'Results are predictions, never measurements. Never promise, guarantee or claim that every seat or the whole room performs alike. Never describe spare output, headroom or an equalisation allowance.',
  'No film scenes, aircraft, rain or passing objects. No closing summary sentence. Never mention evidence, assessment procedure, software or writing.',
].join('\n- ');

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

/**
 * The subjects this design can be explained under: its result is published and the
 * products it assesses are specified.
 */
export function eligibleSubjects(pack) {
  const schedule = scheduleFromPack(pack);
  const parameters = pack?.options?.[0]?.facts?.parameters || [];
  return PRODUCT_COMMENTARY_SUBJECTS.map((subject) => {
    const results = parameters.filter((row) => subject.parameters.includes(row.parameter_id)
      && publishedLevelNumber(row.level) !== null);
    const layers = subject.layers.filter((layer) => schedule[layer]);
    if (!results.length || !layers.length) return null;
    return {
      ...subject,
      results: results.map((row) => ({ result: row.label, value: row.value, level: row.level, seats: row.scope || null })),
      below: results.some((row) => publishedLevelNumber(row.level) === 0),
      installed: Object.fromEntries(layers.map((layer) => [layer, schedule[layer]])),
      products: productSignature(schedule, subject.layers),
      unconfirmed: unconfirmed(schedule, layers),
    };
  }).filter(Boolean);
}

/** What the customer and designer recorded, each in its own words. */
function recordedDirection(writerInput) {
  const scope = writerInput?.design_intent_scope || {};
  const { rule: _rule, ...installer } = writerInput?.installer_direction || {};
  return {
    customer_brief: writerInput?.editorial_brief?.client_brief || null,
    installer_direction: installer.supplied ? installer : null,
    recorded_reasons: scope.required_saved_reasons || [],
    project_context: scope.project_context || null,
    designer_answers: writerInput?.clarification_answers?.answers || [],
  };
}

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
  const guidance = writerInput?.product_sheet_guidance || null;
  const room = { room: facts.room?.dimensions_text || null, screen: facts.screen?.interpretation || null, seating: facts.seating || null, layout: facts.system?.layout || null };
  const language = buildAdiLanguageBlock({ isDesignIntent: true, input: writerInput });
  const listed = subjects.map((subject) => ({
    subject: subject.key, assesses: subject.assesses, explain: subject.explain, character_limit: subject.max,
    installed: Object.fromEntries(Object.entries(subject.installed).map(([layer, value]) => [LAYER_NAMES[layer], value])),
    published_result: subject.results,
    applies_to: subject.reference ? 'the reference seat only' : 'as stated in the result',
    ...(subject.below ? { shortfall: 'This result is below the lowest performance level.' } : {}),
    ...(subject.unconfirmed.length ? { unconfirmed_products: subject.unconfirmed } : {}),
  }));
  const prompt = [
    commercialWriterIdentity(COMMERCIAL_DOCUMENT.TECHNICAL_REPORT), '',
    language.block, '',
    '=== THIS TASK ===', `- ${RULES}`, '',
    '=== SUBJECTS ===', JSON.stringify(listed), '',
    '=== THE ROOM (context, never quoted) ===', JSON.stringify(room), '',
    '=== RECORDED DIRECTION (emphasis and reasons only, never results) ===', JSON.stringify(direction), '',
    '=== CONFIRMED PRODUCT KNOWLEDGE (background, never results) ===', JSON.stringify(guidance), '',
    '=== ALREADY SAID IN THIS REPORT (never repeat) ===', JSON.stringify(narrative || {}), '',
    '=== ANSWER ===',
    'Return one entry in "explanations" for every subject listed, in the order listed, with "text" empty where nothing is worth adding.',
  ].join('\n');
  return {
    prompt,
    subjects,
    language: language.selection,
    guidance,
    hasDirection: Boolean(direction.installer_direction || direction.recorded_reasons.length || direction.project_context || direction.designer_answers.length),
    hasBrief: Boolean(direction.customer_brief),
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