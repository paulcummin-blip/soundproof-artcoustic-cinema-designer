/**
 * writeProductCommentary.js (shared, TECHNICAL REPORT ONLY)
 * ---------------------------------------------------------
 * ADI-WRITER-03B. One coordinated product commentary attempt for a saved report.
 *
 * It reads the same frozen evidence and writer input as the six-section narrative
 * (buildReportDesignIntentAttempt, prepare only), makes AT MOST ONE provider call,
 * judges each explanation alone, and writes only `design_intent.product_commentary`.
 * There is no correction call and no retry. Any failure leaves the saved report exactly
 * as it was, so the report never depends on this having worked.
 */
import { buildWritingProvenance } from '../adiWriter/writingProvenance.js';
import { buildReportDesignIntentAttempt } from './buildReportDesignIntentAttempt.js';
import { buildProductCommentaryRequest, PRODUCT_COMMENTARY_PROMPT_VERSION, PRODUCT_COMMENTARY_SCHEMA } from './productCommentaryRequest.js';
import { productClaims, productExplanationRefusal } from './productCommentaryGuards.js';
import { cleanProductCommentary, commentaryIsReusable, mergeProductCommentary } from './productCommentaryRecord.js';
import { readAcceptedDesignIntent } from './reportDesignIntentRecord.js';

/** Judge a complete answer, subject by subject. An unanswered subject is a refusal, never an omission. */
export function judgeExplanations(output, request) {
  const answers = new Map((Array.isArray(output?.explanations) ? output.explanations : [])
    .filter((row) => typeof row?.text === 'string').map((row) => [row.subject, row.text.replace(/\s+/g, ' ').trim()]));
  const accepted = [];
  const entries = {};
  for (const subject of request.subjects) {
    const text = answers.get(subject.key);
    const base = { products: subject.products };
    if (text === undefined) { entries[subject.key] = { ...base, state: 'refused', text: '', rule: 'not_answered' }; continue; }
    if (!text) { entries[subject.key] = { ...base, state: 'omitted', text: '' }; continue; }
    const rule = productExplanationRefusal({ subject, text, request, accepted });
    if (rule) { entries[subject.key] = { ...base, state: 'refused', text: '', rule }; continue; }
    accepted.push({ key: subject.key, text, claims: productClaims({ subject, text }) });
    entries[subject.key] = { ...base, state: 'written', text };
  }
  return entries;
}

const readSnapshot = async (entities, projectId, versionId) => (await entities.ReportSnapshot.filter(
  { project_id: projectId, version_id: versionId, report_type: 'project' }, { limit: 1 },
))?.items?.[0] || null;

/**
 * @param {Object} input - buildReportDesignIntentAttempt's input, with the premium writer as invokeLLM
 * @returns {Promise<{ outcome: string, reason?: string, refusals?: Array, provenance?: Object }>}
 *   outcome is 'saved', 'reused', 'skipped' or 'failed'
 */
export async function writeProductCommentary({ prepare = buildReportDesignIntentAttempt, ...input }) {
  const prepared = await prepare({ ...input, prepareOnly: true });
  if (!prepared.ok) return { outcome: 'skipped', reason: prepared.block?.reason || prepared.block?.code };
  const { snapshot, pack, writerInput } = prepared;
  const intent = snapshot.payload?.design_intent || null;
  const narrative = readAcceptedDesignIntent(intent, snapshot.source_fingerprints);
  if (!narrative.displayable) return { outcome: 'skipped', reason: 'no_accepted_narrative' };

  const request = buildProductCommentaryRequest({ pack, writerInput, narrative: narrative.sections });
  if (!request.subjects.length) return { outcome: 'skipped', reason: 'no_eligible_subject' };
  if (commentaryIsReusable(intent.product_commentary, request, snapshot.source_fingerprints)) return { outcome: 'reused' };

  let output = null;
  let failure = null;
  try {
    output = await input.invokeLLM({ prompt: request.prompt, response_json_schema: PRODUCT_COMMENTARY_SCHEMA });
  } catch (error) { failure = String(error?.message || 'provider_failed').slice(0, 120); }
  if (!failure && !Array.isArray(output?.explanations)) failure = 'unreadable_response';
  const provenance = {
    ...buildWritingProvenance({
      documentType: 'technical_report', operation: 'product_commentary', writer: input.invokeLLM, writerInput,
      language: request.language, outcome: failure ? 'refused' : 'accepted',
    }),
    prompt_version: PRODUCT_COMMENTARY_PROMPT_VERSION,
  };
  if (failure) return { outcome: 'failed', reason: failure, provenance };

  const entries = judgeExplanations(output, request);
  // The writer takes time. Anything saved meanwhile wins: a changed report is not
  // written to, and a dealer edit made during the call is kept.
  const current = await readSnapshot(input.entities, input.projectId, input.versionId);
  const latest = current?.payload?.design_intent;
  if (current?.id !== snapshot.id || latest?.status !== 'accepted'
    || JSON.stringify(current.source_fingerprints) !== JSON.stringify(snapshot.source_fingerprints)) {
    return { outcome: 'failed', reason: 'report_changed_during_writing', provenance };
  }
  const commentary = mergeProductCommentary({
    saved: latest.product_commentary, entries, request, sourceFingerprints: current.source_fingerprints,
    now: input.now, by: input.user?.full_name || input.user?.email || null, provenance,
  });
  await input.entities.ReportSnapshot.update(current.id, {
    payload: { ...current.payload, design_intent: { ...latest, product_commentary: cleanProductCommentary(commentary) } },
  });
  return {
    outcome: 'saved', provenance,
    refusals: Object.entries(entries).filter(([, entry]) => entry.state === 'refused').map(([subject, entry]) => ({ subject, rule: entry.rule })),
    counts: Object.values(entries).reduce((all, entry) => ({ ...all, [entry.state]: (all[entry.state] || 0) + 1 }), {}),
  };
}

export default writeProductCommentary;