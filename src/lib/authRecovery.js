// Auth recovery never substitutes an identity or grants access.
export function authFailureStatus(error) {
  return Number(error?.response?.status || error?.status || 0);
}
export function isTransientAuthFailure(error) {
  if (error?.name === 'AbortError' || error?.code === 'ERR_CANCELED') return false;
  const status = authFailureStatus(error);
  const reason = error?.response?.data?.reason || error?.data?.reason;
  return status === 0 || [408,429,502,503,504].includes(status)
    || (status === 409 && reason === 'ACCOUNT_OPERATION_BUSY');
}
export function isUnexpectedAuthFailure(error) {
  return isTransientAuthFailure(error) || authFailureStatus(error) >= 500;
}
export async function retryAuthRequest(work, {sleep = ms => new Promise(r => setTimeout(r, ms))} = {}) {
  for (let attempt = 0; ; attempt++) {
    try { return await work(); }
    catch (error) {
      if (attempt >= 2 || !isTransientAuthFailure(error)) throw error;
      // Respect Retry-After when the response genuinely exposes it. If the
      // server's requested delay exceeds the permitted 5-second retry window,
      // stop retrying gracefully rather than retrying earlier than requested.
      // Falls back to the existing fixed delays when no Retry-After is present.
      const retryAfterMs = parseRetryAfterMs(error);
      if (retryAfterMs != null && retryAfterMs > 5000) throw error;
      const baseDelay = [400, 1000][attempt];
      const delay = retryAfterMs != null ? retryAfterMs : baseDelay;
      await sleep(delay);
    }
  }
}

function parseRetryAfterMs(error) {
  const headers = error?.response?.headers;
  if (!headers) return null;
  const raw = typeof headers.get === "function"
    ? headers.get("retry-after")
    : headers["retry-after"] || headers["Retry-After"];
  if (raw == null) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}
export function authCorrelationId() {
  return globalThis.crypto?.randomUUID?.() || 'auth-' + Date.now() + '-' + Math.random().toString(36).slice(2);
}