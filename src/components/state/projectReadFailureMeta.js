// projectReadFailureMeta.js
// --------------------------------
// Shared extraction of structured failure metadata from project/version read
// errors. Used by ProjectDesignHydrator and useProjectLoader so the project
// opening diagnostic incident captures the same context regardless of which
// hydration path reported the failure.
//
// Never infers a value that is not present on the error object. Absent
// metadata stays null and never classifies a failure.

import { hasRateLimit } from "../../lib/rateLimitCoordination.js";

/**
 * Extract the structured HTTP status from a failed entity/function read.
 * Returns null when no numeric status is present.
 */
export function extractHttpStatus(error) {
  const status = Number(error?.response?.status || error?.status || 0);
  return Number.isFinite(status) && status > 0 ? status : null;
}

/**
 * Extract Retry-After from the response headers, bounded to 32 chars.
 * Returns null when not present.
 */
export function extractRetryAfter(error) {
  const headers = error?.originalError?.response?.headers ?? error?.response?.headers;
  const data = error?.response?.data ?? error?.data;
  const raw = data?.retry_after ?? headers?.get?.("retry-after") ??
    headers?.["retry-after"] ?? headers?.["Retry-After"];
  if (raw == null) return null;
  return String(raw).slice(0, 32) || null;
}

/**
 * Extract a backend error code from the response body.
 * Returns null when not present.
 */
export function extractBackendCode(error) {
  const data = error?.response?.data || error?.data;
  const code = data?.error || data?.code || data?.reason;
  return typeof code === "string" ? code.slice(0, 80) : null;
}

/**
 * Extract a transport error code (e.g. ERR_NETWORK, ERR_CANCELED).
 * Returns null when not present.
 */
export function extractTransportCode(error) {
  const code = error?.code || error?.name;
  if (!code) return null;
  const cleaned = String(code).replace(/[^A-Z0-9_]/g, "").slice(0, 40);
  return cleaned || null;
}

/**
 * Classify the failure type from the error and the read result.
 *
 * @param {Error|null} error — the thrown error, or null when the read returned no record
 * @param {Object} [options] — { nullReturnType }
 * @returns {string} one of: not_found, rate_limited, access_denied, not_found_http, transport_failure, server_error, data_integrity, unknown
 */
export function classifyReadFailure(error, { nullReturnType = false } = {}) {
  // No error thrown, but the read returned null/empty. For owned projects this
  // can be a genuinely missing project OR an RLS access denial — both produce
  // an empty filter result. For shared projects the backend denial throws, so
  // a null return on the shared path means the backend returned no data without
  // throwing (malformed response).
  if (!error && nullReturnType) return "not_found";

  if (!error) return "unknown";
  if (hasRateLimit(error)) return "rate_limited";

  const httpStatus = extractHttpStatus(error);

  // Synthetic errors thrown by the hydrators (version mismatch, etc.) have no
  // HTTP status and carry a descriptive message. These are data-integrity
  // failures, not network failures.
  if (!httpStatus) {
    const msg = String(error?.message || "");
    if (msg.includes("could not be loaded") || msg.includes("no saved design version")) {
      return "data_integrity";
    }
    return "transport_failure";
  }

  if (httpStatus === 403) return "access_denied";
  if (httpStatus === 404) return "not_found_http";
  if (httpStatus >= 500) return "server_error";
  return "unknown";
}

/**
 * Build a complete failure context object from a project/version read error.
 *
 * @param {Error|null} error — the thrown error, or null when the read returned no record
 * @param {Object} options — { operation, pathway, nullReturnType, accountId, correlationId }
 * @returns {Object} failure context with: failureType, httpStatus, retryAfter, backendCode, transportCode, operation, pathway, accountId, correlationId
 */
export function buildReadFailureContext(error, {
  operation = null,
  pathway = null,
  nullReturnType = false,
  accountId = null,
  correlationId = null,
} = {}) {
  return {
    failureType: classifyReadFailure(error, { nullReturnType }),
    httpStatus: extractHttpStatus(error),
    retryAfter: extractRetryAfter(error),
    backendCode: extractBackendCode(error),
    transportCode: extractTransportCode(error),
    operation,
    pathway,
    accountId,
    correlationId,
  };
}

/**
 * Build a human-readable diagnostic detail string from the failure context.
 * Never reports an unavailable value as confirmed.
 */
export function buildFailureDetail({ failureType, operation, pathway, httpStatus, retryAfter, backendCode, transportCode, error }) {
  const parts = [];
  if (failureType) parts.push(`Type: ${failureType}`);
  if (operation) parts.push(`Operation: ${operation}`);
  if (pathway) parts.push(`Pathway: ${pathway}`);
  if (httpStatus) parts.push(`HTTP: ${httpStatus}`);
  if (retryAfter) parts.push(`Retry-After: ${retryAfter}`);
  if (backendCode) parts.push(`Backend: ${backendCode}`);
  if (transportCode) parts.push(`Transport: ${transportCode}`);
  if (error?.message) parts.push(`Message: ${String(error.message).slice(0, 200)}`);
  return parts.join(". ");
}