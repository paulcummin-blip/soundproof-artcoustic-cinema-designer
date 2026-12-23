/**
 * writingProvenance.js (shared)
 * -----------------------------
 * ADI-WRITER-03A. WHAT ONE WRITING OPERATION USED: who wrote, which guidance and
 * which product sources were in the request, which briefs were present and how it
 * ended. Identifiers, counts and flags only. Never a prompt, copy, brief text,
 * customer name or credential.
 */
import { buildAdiLanguageBlock } from '../adiLanguage/selectAdiLanguageGuidance.js';

/** The product sources one guidance block carries, by model and workbook column. */
export function productGuidanceIdentity(guidance = null) {
  return {
    models: (guidance?.models || []).map((entry) => entry.model),
    specifications: (guidance?.specifications || []).map((entry) => ({ model: entry.model, source: entry.source })),
  };
}

/**
 * @param {Object} input
 * @param {string} input.documentType - 'client_proposal' or 'technical_report'
 * @param {string} input.operation
 * @param {Function} [input.writer] - the provider call used, for its identity and calls
 * @param {Object|null} [input.writerInput] - the input the request was assembled from
 * @param {Object|null} [input.language] - an ADI Language selection made elsewhere
 * @param {Object|null} [input.productGuidance] - guidance assembled elsewhere
 * @param {Object} [input.briefs] - presence flags where there is no writer input
 * @param {number} [input.correctionAttempts]
 * @param {boolean|null} [input.valid]
 * @param {string} input.outcome - 'accepted' or 'refused'
 */
export function buildWritingProvenance({
  documentType, operation, writer = null, writerInput = null, language = null, productGuidance = null,
  briefs = null, correctionAttempts = 0, valid = null, outcome,
}) {
  // Selection is deterministic, so reading it from the same input states exactly
  // what the prompt builder sent.
  const selection = language || (writerInput
    ? buildAdiLanguageBlock({ isDesignIntent: documentType === 'technical_report', input: writerInput }).selection
    : null);
  const calls = Array.isArray(writer?.calls) ? writer.calls.map((call) => ({ ...call })) : [];
  return {
    document_type: documentType,
    operation,
    writer_authority: writer?.identity?.authority ?? null,
    provider: writer?.identity?.provider ?? null,
    requested_model: writer?.identity?.model ?? null,
    returned_model: calls.at(-1)?.returned_model ?? null,
    reasoning: calls.at(-1)?.reasoning ?? null,
    prompt_version: writerInput?.prompt_version ?? null,
    adi_language_version: selection?.version ?? null,
    lesson_ids: selection ? [...selection.permanent_lesson_ids, ...selection.lesson_ids] : [],
    knowledge_ids: selection ? [...selection.knowledge_ids] : [],
    product_guidance: productGuidanceIdentity(writerInput?.product_sheet_guidance || productGuidance),
    briefs: briefs || {
      client_brief: Boolean(writerInput?.editorial_brief?.client_brief),
      installer_direction: writerInput?.installer_direction?.supplied === true,
      designer_answers: Boolean(writerInput?.clarification_answers?.answers?.length
        || writerInput?.clarification_answers?.design_rationale
        || writerInput?.design_intent_scope?.required_saved_reasons?.length),
    },
    calls,
    correction_attempts: correctionAttempts,
    validation_passed: valid,
    outcome,
  };
}

export default buildWritingProvenance;