/**
 * openAiProvider.js (shared)
 * --------------------------
 * ADI-WRITER-02. THE DIRECT OPENAI ADAPTER — for the controlled comparison only.
 *
 * The production writer is untouched. This adapter exists so candidate D can send
 * the same concise brief to an explicitly selected OpenAI model and report what
 * actually came back, including the model identifier the provider says it used.
 *
 * CREDENTIALS. The key is injected by the calling backend function, which reads it
 * from the app's server-side secret store as OPENAI_API_KEY. This module never
 * reads an environment variable itself, never logs a key, never returns one, and
 * holds no fallback: with no key it reports `no_credential` and makes no request.
 * Nothing here can reach the browser, a generated document or a customer interface.
 *
 * STRUCTURED RESPONSE. OpenAI's Responses API accepts a JSON Schema in
 * `text.format`. A strict schema requires every property to be listed in
 * `required` and `additionalProperties: false` at every level, which the writer's
 * own output schema does not satisfy as written — so the default is `json_object`
 * with the shape stated in the prompt, exactly as the gateway path already works.
 * A caller that has verified a strict-compatible schema may pass it and get
 * `json_schema` instead. The adapter reports which form it sent.
 *
 * A failure is a result, never an exception: an HTTP error, a refusal, an
 * incomplete response and a transport failure all come back as an outcome.
 *
 * No fetch is made unless the caller explicitly supplies both a key and a
 * `fetchImpl`, so importing this module is inert.
 */

/** The secret the backend function must read and pass in. */
export const OPENAI_API_KEY_SECRET = 'OPENAI_API_KEY';

/** The endpoint and the model the previous investigation identified. */
export const OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses';
export const OPENAI_PREMIUM_MODEL = 'gpt-6.3-astra';

/** Reasoning effort values the API documents for this family. */
export const OPENAI_REASONING_EFFORTS = Object.freeze(['none', 'low', 'medium', 'high', 'max']);

/** The most output tokens one comparison request may ask for. */
export const OPENAI_MAX_OUTPUT_TOKENS = 16000;

const MAX_ERROR_LENGTH = 500;

function cleanError(value) {
  return String(value ?? '').slice(0, MAX_ERROR_LENGTH);
}

/** Whether a key is present, without ever reading or returning its value. */
export function hasOpenAiCredential(apiKey) {
  return typeof apiKey === 'string' && apiKey.trim().length > 0;
}

/**
 * Build the request body. Exported so a test can prove the shape without a call.
 *
 * @param {Object} input
 * @param {string} input.prompt
 * @param {string} [input.model]
 * @param {string} [input.reasoningEffort]
 * @param {Object|null} [input.strictSchema] — a strict-eligible JSON Schema
 * @param {number} [input.maxOutputTokens]
 */
export function buildOpenAiRequest({
  prompt,
  model = OPENAI_PREMIUM_MODEL,
  reasoningEffort = 'high',
  strictSchema = null,
  maxOutputTokens = OPENAI_MAX_OUTPUT_TOKENS,
  schemaName = 'sound_proof_commercial_draft',
} = {}) {
  const effort = OPENAI_REASONING_EFFORTS.includes(reasoningEffort) ? reasoningEffort : 'high';
  const format = strictSchema
    ? { type: 'json_schema', name: schemaName, strict: true, schema: strictSchema }
    : { type: 'json_object' };
  return {
    model,
    input: [{ role: 'user', content: String(prompt || '') }],
    text: { format },
    reasoning: { effort },
    max_output_tokens: Number.isFinite(maxOutputTokens) ? maxOutputTokens : OPENAI_MAX_OUTPUT_TOKENS,
  };
}

/** The outcome shape, whatever happened. */
function outcome({ output = null, error = null, provider = null, usage = null, status = null } = {}) {
  return {
    output,
    provider_error: error,
    provider,
    usage,
    status,
    received: output !== null,
  };
}

/**
 * Make one direct OpenAI request.
 *
 * @param {Object} input
 * @param {string} input.apiKey — the server-side secret value, injected
 * @param {string} input.prompt
 * @param {Function} input.fetchImpl — the runtime's fetch, injected
 * @param {string} [input.model]
 * @param {string} [input.reasoningEffort]
 * @param {Object|null} [input.strictSchema]
 * @returns {Promise<Object>} { output, provider_error, provider, usage, status, received }
 */
export async function callOpenAiProvider({
  apiKey = null,
  prompt = '',
  fetchImpl = null,
  model = OPENAI_PREMIUM_MODEL,
  reasoningEffort = 'high',
  strictSchema = null,
  maxOutputTokens = OPENAI_MAX_OUTPUT_TOKENS,
  timeoutMs = 240000,
} = {}) {
  if (!hasOpenAiCredential(apiKey)) {
    return outcome({ error: `no_credential: the ${OPENAI_API_KEY_SECRET} secret is not configured for this app.` });
  }
  if (typeof fetchImpl !== 'function') {
    return outcome({ error: 'no_transport: this runtime supplied no fetch implementation.' });
  }
  if (typeof prompt !== 'string' || prompt.trim().length === 0) {
    return outcome({ error: 'no_prompt: there was nothing to send.' });
  }

  const request = buildOpenAiRequest({ prompt, model, reasoningEffort, strictSchema, maxOutputTokens });
  const startedAt = Date.now();
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller && Number.isFinite(timeoutMs)
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;

  try {
    const response = await fetchImpl(OPENAI_RESPONSES_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(request),
      ...(controller ? { signal: controller.signal } : {}),
    });

    const durationMs = Date.now() - startedAt;
    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      const message = payload?.error?.message || `HTTP ${response.status}`;
      return outcome({
        error: cleanError(`${response.status}: ${message}`),
        status: response.status,
      });
    }

    const text = typeof payload?.output_text === 'string' ? payload.output_text : null;
    const providerMeta = {
      provider: 'openai',
      endpoint: 'responses',
      requested_model: request.model,
      // What the provider says it used, which is the only authority on that.
      returned_model: payload?.model ?? null,
      response_id: payload?.id ?? null,
      reasoning_effort: request.reasoning.effort,
      response_format: request.text.format.type,
      status: payload?.status ?? null,
      duration_ms: durationMs,
    };

    if (payload?.status === 'incomplete') {
      return outcome({
        error: `incomplete: ${payload?.incomplete_details?.reason || 'the response did not finish.'}`,
        provider: providerMeta,
        usage: payload?.usage ?? null,
        status: response.status,
      });
    }

    if (!text || text.trim().length === 0) {
      return outcome({
        error: 'no_output: the provider returned no text.',
        provider: providerMeta,
        usage: payload?.usage ?? null,
        status: response.status,
      });
    }

    return outcome({
      output: text,
      provider: providerMeta,
      usage: payload?.usage ?? null,
      status: response.status,
    });
  } catch (error) {
    return outcome({ error: cleanError(error?.message || 'The OpenAI request failed.') });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default callOpenAiProvider;