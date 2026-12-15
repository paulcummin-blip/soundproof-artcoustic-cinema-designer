import { createRequestCoordinator, hasRateLimit, retryAfterMs } from './rateLimitCoordination.js';

const accessChecks = createRequestCoordinator({ scope: "account_access_reads" });
export const resetAccountAccessRequests = () => { accessChecks.reset(); pending = false; };
export const isAccountMonitoringDeferred = accessChecks.isCoolingDown;
export const runAccountAccessCheck = (work) => accessChecks.run("access", work, { priority: 0 });
export { hasRateLimit, retryAfterMs };

// A failed live account recheck suspends new persistence, never renews a
// permission. Only the same authenticated account can clear the interlock.
let pending = false;
export function setSessionCheckPending(value) { pending = value; }
export function assertSessionWriteAllowed() {
  if (pending) throw Object.assign(new Error("Reconnecting…"), { name: 'AbortError', code: 'ACCOUNT_CHECK_PENDING' });
}

// Auth recovery never substitutes an identity or grants access.
export function authFailureStatus(error) {
  return Number(error?.response?.status || error?.status || 0);
}
export function isTransientAuthFailure(error) {
  if (error?.name === 'AbortError' || ['ERR_CANCELED', 'RATE_LIMIT_WAIT'].includes(error?.code)) return false;
  if ((error?.response?.data ?? error?.data)?.rate_limited === true &&
      (error?.response?.data ?? error?.data)?.rate_limit_scope !== "account_access_reads") return false;
  const status = authFailureStatus(error);
  const reason = error?.response?.data?.reason || error?.data?.reason;
  // Master-account verification already had its one bounded server-side retry. It is
  // recovered by the dealer's explicit "Try again", never by automatic client retries.
  if (reason === 'RS_APPROVAL_VERIFICATION_UNAVAILABLE') return false;
  return status === 0 || [408,429,502,503,504].includes(status)
    || (status === 409 && reason === 'ACCOUNT_OPERATION_BUSY');
}
export function isUnexpectedAuthFailure(error) {
  return hasRateLimit(error) || isTransientAuthFailure(error) || authFailureStatus(error) >= 500;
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
      const retryDelay = retryAfterMs(error);
      const verifiedAccessRead = (error?.response?.data ?? error?.data)?.rate_limit_scope === "account_access_reads";
      if (retryDelay != null && retryDelay > (verifiedAccessRead ? 15_000 : 5000)) throw error;
      await sleep(Math.max([400, 1000][attempt], retryDelay ?? 0));
    }
  }
}

export function authCorrelationId() {
  return globalThis.crypto?.randomUUID?.() || 'auth-' + Date.now() + '-' + Math.random().toString(36).slice(2);
}