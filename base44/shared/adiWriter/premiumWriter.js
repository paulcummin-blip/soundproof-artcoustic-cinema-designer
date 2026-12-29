/**
 * premiumWriter.js (shared)
 * -------------------------
 * ADI-WRITER-03A. THE ONE PREMIUM COMMERCIAL WRITING AUTHORITY.
 *
 * Both customer documents are written with the model, provider and reasoning setting
 * stated here: the Technical Report through reportWriter.js, the Client Proposal
 * through every operation that writes or rewrites its narrative. It decides WHO
 * writes, and on whose behalf (designerAuthorship.js). Each document otherwise keeps
 * its own prompt, contract, validator and editorial purpose.
 *
 * It wraps the existing direct OpenAI adapter in the shape the writers already
 * call, so there is no second integration and no second credential. The key is read
 * by the backend function and passed in; it is never logged, returned or stored.
 *
 * There is NO fallback model. An unavailable, refusing, truncated or unreadable
 * answer, or an answer from another model, is a failure with a safe reason code,
 * and the caller keeps whatever wording was already accepted.
 */
import { rememberWriterLimit } from './writerLimitDiagnostics.js';
import { callOpenAiProvider } from './openAiProvider.js';
import { DESIGNER_AUTHORSHIP_RULE } from '../adiLanguage/designerAuthorship.js';
import { COMPACT_WRITER_PROFILE } from './costControlledWriterPrompt.js';

export const PREMIUM_WRITER = Object.freeze({
  authority: 'premium-commercial-writer-1',
  provider: 'openai',
  model: 'gpt-6.3-astra',
  reasoning: 'high',
  transport_profile: COMPACT_WRITER_PROFILE,
});

/** Structured output requires every nested object to be closed. */
function closed(schema) {
  if (!schema) return null;
  if (schema.type === 'array') return { ...schema, items: closed(schema.items) };
  if (schema.type !== 'object') return schema;
  const properties = Object.fromEntries(Object.entries(schema.properties).map(([key, value]) => [key, closed(value)]));
  return { ...schema, properties, additionalProperties: false };
}

/** A caller that asks for plain copy receives plain copy, carried in one field. */
const COPY_SCHEMA = Object.freeze({
  type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false,
});
const COPY_NOTE = '\n\nReturn the finished copy, exactly as instructed above, in the "text" field.';

/** A fixed-vocabulary reason. Provider message text is never passed on. */
function failureCode(result) {
  const text = String(result?.provider_error || '');
  const known = text.match(/^(no_[a-z]+|refused_or_unfinished|incomplete)\b/);
  if (known) return known[1];
  if (result?.status) return `http_${result.status}`;
  return /abort/i.test(text) ? 'timeout' : 'network';
}

/**
 * @param {string} apiKey - read server-side by the calling function
 * @param {Object} [options]
 * @param {Function} [options.fetchImpl]
 * @param {boolean} [options.raw] - hand back the provider's text unparsed
 * @param {string} [options.label] - how a failure names this writer
 * @param {boolean} [options.authorship] - false only for a call that does not author
 *   company narrative (translation, third-party-neutral product explanations)
 * @returns {Function} the writers' own `invokeLLM` shape. It carries `identity`, and
 *   `calls`: safe per-call evidence with no prompt, copy, message text or key.
 */
export function premiumWriter(apiKey, { fetchImpl = fetch, raw = false, label = 'Premium writer', authorship = true } = {}) {
  const calls = [];
  const execute = async (request) => {
    const schema = request.response_json_schema || null;
    rememberWriterLimit(write, null);
    const prompt = (authorship ? `${request.prompt}\n\n${DESIGNER_AUTHORSHIP_RULE}` : request.prompt) + (schema ? '' : COPY_NOTE);
    // Only the non-authoring document translator can request the label profile.
    const effort = !authorship && label === 'Document translator' && request.label_only === true
      ? 'low' : PREMIUM_WRITER.reasoning;
    const result = await callOpenAiProvider({
      reserveBudget: write.reserveBudget,
      onLimit: info => rememberWriterLimit(write, info),
      apiKey, fetchImpl, model: PREMIUM_WRITER.model, reasoningEffort: effort,
      prompt,
      imageUrls: request.file_urls, store: false,
      // A caller with less time than the adapter's own limit states how much it has.
      ...(Number.isFinite(request.timeout_ms) ? { timeoutMs: request.timeout_ms } : {}),
      strictSchema: closed(schema || COPY_SCHEMA),
    });
    const usage = result.usage || null;
    const call = {
      requested_model: PREMIUM_WRITER.model,
      returned_model: result.provider?.returned_model ?? null,
      reasoning: result.provider ? result.provider.reasoning_effort : effort,
      reasoning_dropped: result.provider?.reasoning_dropped === true,
      duration_ms: result.provider?.duration_ms ?? null,
      provider_response_id: result.provider?.response_id ?? null,
      explicit_no_breakpoints: true,
      // COST-01: numbers only, never prompt or customer text. Missing fields
      // remain unknown rather than being misreported as zero usage.
      request_prompt_chars: String(request.prompt ?? '').length,
      sent_prompt_chars: String(prompt ?? '').length,
      transport_profile: request.transport_profile ?? null,
      usage: usage ? {
        input_tokens: usage.input_tokens ?? null,
        output_tokens: usage.output_tokens ?? null,
        cached_input_tokens: usage.input_tokens_details?.cached_tokens ?? null,
        cache_write_tokens: usage.input_tokens_details?.cache_write_tokens ?? null,
        reasoning_tokens: usage.output_tokens_details?.reasoning_tokens ?? null,
      } : null,
      failure: null,
    };
    calls.push(call);
    if (!result.received) {
      call.failure = failureCode(result);
      throw new Error(`${label} unavailable (${call.failure}).`);
    }
    if (call.returned_model !== PREMIUM_WRITER.model) {
      call.failure = 'unexpected_model';
      throw new Error(`Unexpected ${label.toLowerCase()} model.`);
    }
    if (raw) return result.output;
    let output = null;
    try { output = JSON.parse(result.output); } catch { /* reported below */ }
    if (!output || typeof output !== 'object') {
      call.failure = 'unreadable_response';
      throw new Error(`${label} unavailable (unreadable_response).`);
    }
    return schema ? output : String(output.text || '');
  };
  // Parallel work on a single document must see the preceding request's usage.
  let tail = Promise.resolve();
  const write = request => {
    if (!write.reserveBudget) return execute(request);
    const next = tail.then(() => execute(request));
    tail = next.then(() => undefined, () => undefined);
    return next;
  };
  write.waitForUsage = () => tail;
  write.identity = PREMIUM_WRITER;
  write.calls = calls;
  return write;
}

export default premiumWriter;