// HEALTH-26A. Only allowlisted provider metadata reaches System Health.
// Keep this out of the writer's serialised calls, evidence, drafts and dealer responses.
const limits = new WeakMap();
const quota = new Set(['insufficient_quota','billing_hard_limit_reached','billing_not_active',
  'organization_spend_limit_exceeded','project_spend_limit_exceeded','api_key_spend_limit_exceeded',
  'usage_limit_reached','quota_exceeded']);
const rate = new Set(['rate_limit_exceeded','rate_limit_error','slow_down','requests','tokens',
  'requests_per_minute','tokens_per_minute','requests_per_day','tokens_per_day']);
const size = new Set(['request_too_large','context_length_exceeded','input_too_large']);
const known = v => quota.has(v) || rate.has(v) || size.has(v) ? v : null;
const count = v => typeof v === 'string' && /^\d{1,15}$/.test(v) ? Number(v) : null;
const duration = v => typeof v === 'string' && v.length <= 48 && /^(?:\d+(?:\.\d+)?(?:ms|s|m|h|d)){1,5}$/.test(v) ? v : null;
function delayMs(header) {
  const ms = header('retry-after-ms');
  if (count(ms) !== null) return Number(ms);
  const after = header('retry-after');
  if (!after || after.length > 48) return null;
  if (/^\d{1,10}(?:\.\d+)?$/.test(after)) return Math.ceil(Number(after) * 1000);
  const time = Date.parse(after);
  return /GMT$/.test(after) && Number.isFinite(time) ? Math.max(0, time - Date.now()) : null;
}

// Unknown errors stay unknown. Never retain free text, raw bodies, credentials or URLs.
export function readWriterLimit(response, payload, request) {
  if (response?.status !== 429) return null;
  try {
    const header = name => response.headers?.get?.(name) ?? null;
    const err = payload?.error || {};
    const code = known(err.code), type = known(err.type);
    const message = typeof err.message === 'string' ? err.message.slice(0, 1400) : '';
    const reason = [code,type].some(v => quota.has(v)) ? 'allowance'
      : [code,type].some(v => size.has(v)) || /^request too large\b/i.test(message) ? 'request_size'
      : [code,type].some(v => rate.has(v)) ? 'rate_limit' : 'unknown';
    const id = header('x-request-id');
    const should = header('x-should-retry');
    const result = { http_status: 429, reason, code, type,
      request_id: /^req_[a-zA-Z0-9_-]{6,96}$/.test(id || '') ? id : null,
      retry_after_ms: delayMs(header), should_retry: should === 'true' ? true : should === 'false' ? false : null,
      prompt_characters: typeof request?.prompt === 'string' ? request.prompt.length : null,
      image_count: Array.isArray(request?.imageUrls) ? request.imageUrls.length : 0,
    };
    // Some rate responses give a wait in text only. Extract a duration, never the sentence.
    if (reason === 'rate_limit' && result.retry_after_ms === null) {
      const hint = message.match(/\btry again in\s+(\d{1,8}(?:\.\d{1,6})?)\s*(ms|s|seconds?|minutes?|m)\b/i);
      if (hint) {
        const unit = hint[2].toLowerCase();
        result.retry_after_ms = Math.ceil(Number(hint[1]) * (unit === 'ms' ? 1 : unit.startsWith('m') ? 60000 : 1000));
        result.retry_source = 'provider_hint';
      }
    }
    for (const key of ['requests','tokens','project-requests','project-tokens']) {
      for (const metric of ['limit','remaining','reset']) {
        const raw = header('x-ratelimit-' + metric + '-' + key);
        const value = metric === 'reset' ? duration(raw) : count(raw);
        if (value !== null) result[metric + '_' + key.replace('-','_')] = value;
      }
    }
    // Numeric data only, when the provider explicitly names the constraint.
    const unit = message.match(/\b(TPM|RPM|TPD|RPD)\b/i);
    if (unit) {
      result.unit = unit[1].toUpperCase();
      for (const part of ['limit','used','requested']) {
        const match = message.match(new RegExp('\\b'+part+'\\s*:?\\s*(\\d{1,15})(?!\\d|[,.]\\d)','i'));
        if (match) result['provider_'+part] = Number(match[1]);
      }
    }
    return result;
  } catch { return { http_status: 429, reason: 'unknown' }; }
}

export function rememberWriterLimit(writer, info) {
  if (info) limits.set(writer, info);
  else limits.delete(writer);
}

export function writerIncidentFields(writer, summary) {
  const info = limits.get(writer);
  if (!info) return { diagnostic_summary: summary };
  return { http_status: 429, diagnostic_summary: 'Writer 429 ' + JSON.stringify(info) + ' ' + summary };
}
