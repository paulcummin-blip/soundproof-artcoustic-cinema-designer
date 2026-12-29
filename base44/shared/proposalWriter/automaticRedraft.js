import { WRITER_REJECTION, WRITER_SECTIONS } from './writerContractSchema.js';
import { callWriterProvider } from './writerProvider.js';

// A rejected draft is disposable. The evidence, brief, document identity and
// choice of provider are not. This routine never invokes a write or a wizard.
const content = new Set([...Object.values(WRITER_REJECTION),
  'commercial_sections_incomplete', 'output_not_readable', 'report_commercial_protection',
  'p14_surplus_promotion', 'design_context_coverage_missing']);
const sections = new Set(WRITER_SECTIONS.map(row => row.section));
const WINDOW_MS = 210000;

export async function redraftReviewedCopy({invokeLLM, input, model, fileUrls, violations, startedAt}) {
  if (!Array.isArray(violations) || !violations.length ||
      !violations.every(item => content.has(item?.code))) return null;
  // An identity mismatch is a hard stop. Never try to cure stale inputs,
  // missing permissions, service refusals or an ambiguous save by rewriting.
  if (violations.some(v => /fingerprint|contract_version|wrong_pack|stale_evidence/i.test(v.detail || ''))) return null;
  const remaining = WINDOW_MS - (Date.now() - startedAt);
  if (!Number.isFinite(remaining) || remaining < 20000) return null;
  const rules = [...new Set(violations.map(v => v.code))];
  const affected = [...new Set(violations.map(v => v.section).filter(s => sections.has(s)))];
  // Only known labels enter the new request. Never send rejected text, raw
  // diagnostic details or any replacement values to the writer.
  const guidance = [
    'INDEPENDENT DRAFT. Write the complete requested document afresh from the supplied evidence and brief.',
    'A previous draft failed review. Do not refer to this review in the document.',
    'Review especially: ' + (affected.join(', ') || 'all sections') + '. Rules: ' + rules.join(', ') + '.',
    input.design_intent_scope ? 'Retain technical limitations in neutral factual terms, including the affected seats.' : 'Use positive evidence only. Omit design shortcomings, even paraphrased. Drop any benefit that depends on a negative qualification.',
    ...(violations.some(v=>v.detail==='p19_is_assessed_at_the_reference_seating_position_not_across_the_seats')
      ? ['Separate P19 bass response at the reference seating position from P20 seat-to-seat consistency. Never assign the first result to any group. If the data do not support the statement, leave it out. Retain verified technical limitations.'] : []),
    'Use only supported benefits and allowed citations for each option. Check each named speaker, number, seat group and claim before returning the full response. Preserve every material qualification.',
    'If saved reasons are required, convey the decision and the reason accurately. Leave out comparisons between subwoofer output and its target. Do not introduce any margin or reserve claim.',
    'For tonal consistency distinguish screen from surround speakers and the assessed seats from the whole room. Do not infer better dialogue, identical seats or a match between groups from one result. Omit a conjecture rather than inventing support.',
  ].join('\n');
  const fresh = Object.assign(request => invokeLLM({
    ...request, prompt: request.prompt + '\n\n' + guidance,
    timeout_ms: Math.min(remaining, request.timeout_ms ?? remaining)
  }), {identity: invokeLLM.identity});
  const provider = await callWriterProvider({invokeLLM:fresh, input, model, fileUrls});
  return {provider, rules, affected};
}
