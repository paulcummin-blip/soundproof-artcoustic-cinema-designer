/**
 * writeProductCommentary.js (shared, TECHNICAL REPORT ONLY)
 * ---------------------------------------------------------
 * ADI-WRITER-03B. One coordinated product commentary attempt for a saved report.
 *
 * It reads the same frozen evidence and writer input as the six-section narrative
 * (buildReportDesignIntentAttempt, prepare only), judges each explanation alone, and
 * writes only `design_intent.product_commentary`.
 *
 * REPORT-10. Refused explanations that broke only correctable rules go back together in
 * ONE further call with the same evidence, and are judged by the same rules. Accepted
 * explanations are never part of it. Omissions and factual refusals are never retried.
 * A failed correction leaves what already stood, and a failed first call leaves the saved
 * report exactly as it was, so the report never depends on this having worked.
 */
import { buildWritingProvenance } from '../adiWriter/writingProvenance.js';
import { buildReportDesignIntentAttempt } from './buildReportDesignIntentAttempt.js';
import { buildProductCommentaryRequest, OMISSION_REASONS, PRODUCT_COMMENTARY_PROMPT_VERSION, PRODUCT_COMMENTARY_SCHEMA } from './productCommentaryRequest.js';
import { CORRECTABLE, productClaims, productExplanationRefusals } from './productCommentaryGuards.js';
import { cleanProductCommentary, commentaryIsReusable, mergeProductCommentary } from './productCommentaryRecord.js';
import { readAcceptedDesignIntent } from './reportDesignIntentRecord.js';

/**
 * The report waits 150 seconds for this optional wording (requestProductCommentary.js).
 * A correction is made only where it can finish inside that wait.
 */
export const COMMENTARY_BUDGET_MS = 135000;
export const CORRECTION_LIMIT_MS = 60000;
const CORRECTION_MINIMUM_MS = 30000;

const answersOf = (output) => new Map((Array.isArray(output?.explanations) ? output.explanations : [])
  .filter((row) => typeof row?.text === 'string')
  .map((row) => [row.subject, { text: row.text.replace(/\s+/g, ' ').trim(), omission: row.omission }]));

const statedOmission = (value) => (OMISSION_REASONS.includes(value) && value !== 'not_omitted' ? value : 'not_stated');
const rulesOf = (broken) => broken.map((row) => row.rule);

/**
 * Judge a complete answer, subject by subject. An unanswered subject is a refusal, never
 * an omission. `rejected` holds the refused wording for the correction call alone: it is
 * never stored.
 */
export function judgeExplanations(output, request) {
  const answers = answersOf(output);
  const accepted = [];
  const rejected = [];
  const entries = {};
  for (const subject of request.subjects) {
    const answer = answers.get(subject.key);
    const base = { products: subject.products };
    if (!answer) { entries[subject.key] = { ...base, state: 'refused', text: '', rule: 'not_answered' }; continue; }
    const { text } = answer;
    if (!text) { entries[subject.key] = { ...base, state: 'omitted', text: '', omission: statedOmission(answer.omission) }; continue; }
    const broken = productExplanationRefusals({ subject, text, request, accepted });
    if (broken.length) {
      entries[subject.key] = { ...base, state: 'refused', text: '', rule: broken[0].rule, rules: rulesOf(broken) };
      rejected.push({ subject, text, broken });
      continue;
    }
    accepted.push({ key: subject.key, text, claims: productClaims({ subject, text }) });
    entries[subject.key] = { ...base, state: 'written', text };
  }
  return { entries, accepted, rejected };
}

/** The one consolidated correction: the entries it settled, and how it ended. */
async function correctExplanations({ judged, request, invokeLLM, remaining }) {
  const eligible = judged.rejected.filter(({ broken }) => broken.every(({ rule }) => CORRECTABLE[rule]));
  if (!eligible.length) return { outcome: 'not_needed', entries: {} };
  const mark = (outcome) => ({
    outcome, entries: Object.fromEntries(eligible.map(({ subject: { key } }) => [key, { ...judged.entries[key], correction: outcome }])),
  });
  if (remaining < CORRECTION_MINIMUM_MS) return mark('no_time');
  const passages = eligible.map(({ subject, text, broken }) => ({ subject: subject.key, text, problems: broken.map(({ rule }) => CORRECTABLE[rule]) }));
  let output = null;
  try {
    output = await invokeLLM({
      prompt: request.correctionPrompt(passages, judged.accepted.map((entry) => entry.text)),
      response_json_schema: PRODUCT_COMMENTARY_SCHEMA, timeout_ms: Math.min(CORRECTION_LIMIT_MS, remaining),
    });
  } catch { return mark('failed'); }
  if (!Array.isArray(output?.explanations)) return mark('failed');

  const answers = answersOf(output);
  const accepted = [...judged.accepted];
  const entries = {};
  for (const { subject } of eligible) {
    const first = judged.entries[subject.key];
    const text = answers.get(subject.key)?.text;
    if (!text) { entries[subject.key] = { ...first, correction: 'withdrawn' }; continue; }
    const broken = productExplanationRefusals({ subject, text, request, accepted });
    if (broken.length) { entries[subject.key] = { ...first, correction: 'refused', correction_rules: rulesOf(broken) }; continue; }
    accepted.push({ key: subject.key, text, claims: productClaims({ subject, text }) });
    entries[subject.key] = { products: first.products, state: 'written', text, correction: 'accepted', corrected_rules: first.rules };
  }
  return { outcome: 'completed', entries };
}

const readSnapshot = async (entities, projectId, versionId) => (await entities.ReportSnapshot.filter(
  { project_id: projectId, version_id: versionId, report_type: 'project' }, { limit: 1 },
))?.items?.[0] || null;

/**
 * @param {Object} input - buildReportDesignIntentAttempt's input, with the premium writer as invokeLLM
 * @param {Function} [input.clock] - the time in milliseconds
 * @returns {Promise<{ outcome: string, reason?: string, refusals?: Array, provenance?: Object }>}
 *   outcome is 'saved', 'reused', 'skipped' or 'failed'
 */
export async function writeProductCommentary({ prepare = buildReportDesignIntentAttempt, clock = Date.now, ...input }) {
  const startedAt = clock();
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
  const provenanceOf = (correction) => ({
    ...buildWritingProvenance({
      documentType: 'technical_report', operation: 'product_commentary', writer: input.invokeLLM, writerInput,
      language: request.language, outcome: failure ? 'refused' : 'accepted',
      correctionAttempts: ['completed', 'failed'].includes(correction) ? 1 : 0,
    }),
    prompt_version: PRODUCT_COMMENTARY_PROMPT_VERSION,
    correction_outcome: correction,
  });
  if (failure) return { outcome: 'failed', reason: failure, provenance: provenanceOf('not_needed') };

  const judged = judgeExplanations(output, request);
  const correction = await correctExplanations({
    judged, request, invokeLLM: input.invokeLLM, remaining: COMMENTARY_BUDGET_MS - (clock() - startedAt),
  });
  const entries = { ...judged.entries, ...correction.entries };
  const provenance = provenanceOf(correction.outcome);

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
    outcome: 'saved', provenance, correction: correction.outcome,
    refusals: Object.entries(entries).filter(([, entry]) => entry.state === 'refused').map(([subject, entry]) => ({
      subject, rule: entry.rule, correction: entry.correction || null,
      // The matched word or short phrase, never the passage. It goes to the
      // administrator's record and is not saved with the report.
      trigger: judged.rejected.find((row) => row.subject.key === subject)?.broken[0].trigger ?? null,
    })),
    counts: Object.values(entries).reduce((all, entry) => ({ ...all, [entry.state]: (all[entry.state] || 0) + 1 }), {}),
  };
}

export default writeProductCommentary;