import { readWriterLimit } from './writerLimitDiagnostics.js';

/**
 * openAiProvider.js (shared)
 * --------------------------
 * Direct OpenAI adapter for comparisons and Technical Reports.
 *
 * The proposal writer is untouched. Candidate D can send
 * the same concise brief to an explicitly identified OpenAI model and report what
 * actually came back, including the model identifier the provider says it used.
 *
 * CREDENTIALS. The key is injected by the calling backend function, which reads it
 * from the app's server-side secret store as OPENAI_API_KEY. This module never
 * reads an environment variable itself, never logs a key, never returns one, and
 * holds no fallback: with no key it reports `no_credential` and makes no request.
 * Nothing here can reach the browser, a generated document or a customer interface.
 *
 * NO MODEL IDENTIFIER IS ASSUMED. A model name written from memory is a guess, and
 * a guess either fails or silently runs a different model than the comparison
 * claims. So the model is RESOLVED from the list the account itself reports:
 *
 *   listOpenAiModels()          reads GET /v1/models (a metadata read, not an
 *                               inference request, so it is not chargeable)
 *   writingCapableModels()      keeps the models that can write prose at all
 *   resolveOpenAiPremiumModel() picks the strongest of those, or an explicitly
 *                               pinned identifier when the caller supplies one
 *
 * Nothing is requested from a model that the account did not list. A comparison
 * result is only ever labelled with the identifier the provider itself returned.
 *
 * REASONING SETTINGS ARE ALSO NOT ASSUMED. `reasoning.effort` is sent as a stated
 * preference. If the provider rejects that preference with a 400 that names
 * reasoning or effort, the request is retried ONCE without the reasoning block and
 * the outcome records that it was dropped. The comparison therefore works against
 * whatever the account's models actually accept, and says which form was used.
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

/** The endpoints this adapter uses. */
export const OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses';
export const OPENAI_MODELS_URL = 'https://api.openai.com/v1/models';

/** The reasoning effort values this adapter will state as a preference. */
export const OPENAI_REASONING_EFFORTS = Object.freeze(['none', 'low', 'medium', 'high', 'max']);

/** The most output tokens one comparison request may ask for. */
export const OPENAI_MAX_OUTPUT_TOKENS = 16000;

const MAX_ERROR_LENGTH = 500;

/**
 * Model families that cannot write a commercial narrative, whatever their name
 * looks like. Matched as substrings of the identifier, case-insensitively.
 */
const NON_WRITING_TOKENS = Object.freeze([
  'embedding',
  'tts',
  'whisper',
  'dall-e',
  'moderation',
  'realtime',
  'audio',
  'transcribe',
  'image',
  'sora',
  'search',
  'codex',
  'davinci',
  'babbage',
  'computer-use',
  'deep-research',
  // Specialised variants of an otherwise capable family. A domain-tuned or
  // live-conversation sibling is not the general premium writer, so the
  // comparison never drifts onto one by name similarity.
  'healthcare',
  'live',
  'diarize',
  'translate',
]);

/**
 * Tiers that exist to be cheaper and smaller rather than stronger. They are kept
 * out of the premium choice unless the account offers nothing else, because the
 * comparison must not drift onto a lighter model to save money.
 */
const LIGHTER_TIER_TOKENS = Object.freeze(['mini', 'nano', 'luna', 'small', 'lite']);

function cleanError(value) {
  return String(value ?? '').slice(0, MAX_ERROR_LENGTH);
}

/** Whether a key is present, without ever reading or returning its value. */
export function hasOpenAiCredential(apiKey) {
  return typeof apiKey === 'string' && apiKey.trim().length > 0;
}

/* ─────────────────────────── model resolution ─────────────────────────── */

function modelIdOf(entry) {
  const id = typeof entry === 'string' ? entry : entry?.id;
  return typeof id === 'string' && id.trim().length > 0 ? id.trim() : null;
}

function versionParts(id) {
  const match = String(id).match(/^gpt-(\d+(?:\.\d+)*)/i);
  return match ? match[1].split('.').map(Number) : [0];
}

function isDatedSnapshot(id) {
  return /-\d{4}-\d{2}-\d{2}$/.test(String(id));
}

/** Strongest first: highest version, the vendor's own alias before a dated snapshot. */
function compareModelStrength(a, b) {
  const left = versionParts(a);
  const right = versionParts(b);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (right[index] ?? 0) - (left[index] ?? 0);
    if (difference !== 0) return difference;
  }
  const leftDated = isDatedSnapshot(a) ? 1 : 0;
  const rightDated = isDatedSnapshot(b) ? 1 : 0;
  if (leftDated !== rightDated) return leftDated - rightDated;
  return String(a).localeCompare(String(b));
}

/**
 * The models from a reported list that can write prose, strongest first.
 * Pure, so the ranking can be inspected without a request.
 */
export function writingCapableModels(models = []) {
  const ids = (Array.isArray(models) ? models : [])
    .map(modelIdOf)
    .filter(Boolean);
  const unique = [...new Set(ids)];
  const gpt = unique.filter((id) => /^gpt-/i.test(id));
  const writing = gpt.filter(
    (id) => !NON_WRITING_TOKENS.some((token) => id.toLowerCase().includes(token)),
  );
  const fullTier = writing.filter(
    (id) => !LIGHTER_TIER_TOKENS.some((token) => id.toLowerCase().includes(token)),
  );
  return (fullTier.length > 0 ? fullTier : writing).sort(compareModelStrength);
}

/**
 * Resolve the premium writing model from what the account actually offers.
 *
 * @param {Object} input
 * @param {Array} [input.available] — the identifiers the account reported
 * @param {Array<string>} [input.preference] — identifiers to prefer, in order. An
 *   entry is used only if the account lists it, so pinning a name can never
 *   conjure a model that does not exist.
 * @returns {{ model: string|null, rule: string, considered: Array<string> }}
 */
export function resolveOpenAiPremiumModel({ available = [], preference = [] } = {}) {
  const considered = writingCapableModels(available);
  const pinned = (Array.isArray(preference) ? preference : [])
    .map(modelIdOf)
    .find((id) => id && considered.includes(id));
  if (pinned) {
    return { model: pinned, rule: 'explicit_preference_listed_by_account', considered };
  }
  if (considered.length > 0) {
    return { model: considered[0], rule: 'strongest_listed_writing_model', considered };
  }
  return { model: null, rule: 'no_writing_model_listed', considered: [] };
}

/**
 * Read the models the account reports. A metadata read: it creates no completion
 * and is not a chargeable inference request.
 *
 * @returns {Promise<{ ok: boolean, models: Array<string>, count: number, error: string|null }>}
 */
export async function listOpenAiModels({ apiKey = null, fetchImpl = null, timeoutMs = 20000 } = {}) {
  if (!hasOpenAiCredential(apiKey)) {
    return {
      ok: false,
      models: [],
      count: 0,
      error: `no_credential: the ${OPENAI_API_KEY_SECRET} secret is not configured for this app.`,
    };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, models: [], count: 0, error: 'no_transport: this runtime supplied no fetch implementation.' };
  }

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller && Number.isFinite(timeoutMs) ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const response = await fetchImpl(OPENAI_MODELS_URL, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      ...(controller ? { signal: controller.signal } : {}),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const message = payload?.error?.message || `HTTP ${response.status}`;
      return { ok: false, models: [], count: 0, error: cleanError(`${response.status}: ${message}`) };
    }
    const models = (Array.isArray(payload?.data) ? payload.data : []).map(modelIdOf).filter(Boolean);
    return { ok: true, models, count: models.length, error: null };
  } catch (error) {
    return { ok: false, models: [], count: 0, error: cleanError(error?.message || 'The model list could not be read.') };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* ─────────────────────────── the request ─────────────────────────── */

/**
 * Build the request body. Exported so a test can prove the shape without a call.
 *
 * @param {Object} input
 * @param {string} input.prompt
 * @param {string} input.model — required; a resolved identifier, never a guess
 * @param {string|null} [input.reasoningEffort] — null omits the reasoning block
 * @param {Object|null} [input.strictSchema] — a strict-eligible JSON Schema
 * @param {number} [input.maxOutputTokens]
 */
export function buildOpenAiRequest({
  prompt,
  model,
  reasoningEffort = 'high',
  strictSchema = null,
  maxOutputTokens = OPENAI_MAX_OUTPUT_TOKENS,
  schemaName = 'sound_proof_commercial_draft',
} = {}) {
  const format = strictSchema
    ? { type: 'json_schema', name: schemaName, strict: true, schema: strictSchema }
    : { type: 'json_object' };
  const effort = reasoningEffort === null
    ? null
    : (OPENAI_REASONING_EFFORTS.includes(reasoningEffort) ? reasoningEffort : 'high');
  return {
    model: String(model || ''),
    // COST-01: Astra's implicit mode writes the whole changing one-shot prompt
    // to cache. The observed seven-day usage had zero cache reads; explicitly
    // selecting no breakpoints avoids the 25% write premium without altering
    // the prompt, model, evidence, schema, or reasoning setting.
    ...(model === 'gpt-6.3-astra' ? { prompt_cache_options: { mode: 'explicit' } } : {}),
    input: [{ role: 'user', content: String(prompt || '') }],
    text: { format },
    ...(effort ? { reasoning: { effort } } : {}),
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

function reasoningRejected(status, message) {
  return status === 400 && /reasoning|effort/i.test(String(message || ''));
}

/**
 * Make one direct OpenAI request.
 *
 * @param {Object} input
 * @param {string} input.apiKey — the server-side secret value, injected
 * @param {string} input.prompt
 * @param {string} input.model — the resolved model identifier
 * @param {Function} input.fetchImpl — the runtime's fetch, injected
 * @param {string} [input.reasoningEffort]
 * @param {Object|null} [input.strictSchema]
 * @returns {Promise<Object>} { output, provider_error, provider, usage, status, received }
 */
export async function callOpenAiProvider({
  apiKey = null,
  prompt = '',
  model = null,
  fetchImpl = null,
  reasoningEffort = 'high',
  strictSchema = null,
  maxOutputTokens = OPENAI_MAX_OUTPUT_TOKENS,
  imageUrls = [], store = undefined, onLimit = null, reserveBudget = null,
  timeoutMs = 240000,
} = {}) {
  if (!hasOpenAiCredential(apiKey)) {
    return outcome({ error: `no_credential: the ${OPENAI_API_KEY_SECRET} secret is not configured for this app.` });
  }
  if (typeof fetchImpl !== 'function') {
    return outcome({ error: 'no_transport: this runtime supplied no fetch implementation.' });
  }
  if (!modelIdOf(model)) {
    return outcome({ error: 'no_model: no model identifier was resolved for this account, so no request was built.' });
  }
  if (typeof prompt !== 'string' || prompt.trim().length === 0) {
    return outcome({ error: 'no_prompt: there was nothing to send.' });
  }

  const startedAt = Date.now();
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller && Number.isFinite(timeoutMs) ? setTimeout(() => controller.abort(), timeoutMs) : null;

  const attempt = async (effort) => {
    const request = buildOpenAiRequest({ prompt, model, reasoningEffort: effort, strictSchema, maxOutputTokens });
    if (store === false) request.store = false;
    if (imageUrls?.length) request.input[0].content = [
      { type: 'input_text', text: prompt },
      ...imageUrls.map(image_url => ({ type: 'input_image', image_url })),
    ];
    if (reserveBudget) request.max_output_tokens = await reserveBudget({request,apiKey,fetchImpl});
    const response = await fetchImpl(OPENAI_RESPONSES_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(request),
      ...(controller ? { signal: controller.signal } : {}),
    });
    const payload = await response.json().catch(() => null);
    return { request, response, payload };
  };

  try {
    let sent = await attempt(reasoningEffort);
    let reasoningDropped = false;
    let reasoningError = null;

    // The provider decides what it accepts. One retry, only when it named reasoning.
    if (!sent.response.ok) {
      const message = sent.payload?.error?.message || `HTTP ${sent.response.status}`;
      if (!reserveBudget && reasoningRejected(sent.response.status, message) && reasoningEffort !== null) {
        reasoningDropped = true;
        reasoningError = cleanError(`${sent.response.status}: ${message}`);
        sent = await attempt(null);
      }
    }

    const durationMs = Date.now() - startedAt;
    const { request, response, payload } = sent;

    const providerMeta = {
      provider: 'openai',
      endpoint: 'responses',
      requested_model: request.model,
      // What the provider says it used, which is the only authority on that.
      returned_model: payload?.model ?? null,
      response_id: payload?.id ?? null,
      reasoning_effort: request.reasoning?.effort ?? null,
      reasoning_dropped: reasoningDropped,
      reasoning_error: reasoningError,
      response_format: request.text.format.type,
      status: payload?.status ?? null,
      duration_ms: durationMs,
    };

    if (!response.ok) {
      if (response.status === 429 && typeof onLimit === 'function') {
        try { onLimit(readWriterLimit(response, payload, { prompt, imageUrls })); }
        catch { /* Diagnostics never change the original failure. */ }
      }
      const message = payload?.error?.message || `HTTP ${response.status}`;
      return outcome({
        error: cleanError(`${response.status}: ${message}`),
        provider: providerMeta,
        status: response.status,
      });
    }

    const messages = (Array.isArray(payload?.output) ? payload.output : [])
      .filter(item => item?.type === 'message' && item.role === 'assistant');
    const parts = messages.flatMap(item => Array.isArray(item.content) ? item.content : []);
    if (parts.some(part => part?.type === 'refusal') ||
        messages.some(item => item.status && item.status !== 'completed') ||
        (payload?.status && !['completed','incomplete'].includes(payload.status))) {
      return outcome({ error: 'refused_or_unfinished', provider: providerMeta,
        usage: payload?.usage ?? null, status: response.status });
    }
    const text = typeof payload?.output_text === 'string' && payload.output_text.trim()
      ? payload.output_text
      : parts.filter(part => part?.type === 'output_text' && typeof part.text === 'string')
          .map(part => part.text).join('');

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
    if (error?.name === 'BudgetStop') throw error;
    return outcome({ error: cleanError(error?.message || 'The OpenAI request failed.') });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default callOpenAiProvider;