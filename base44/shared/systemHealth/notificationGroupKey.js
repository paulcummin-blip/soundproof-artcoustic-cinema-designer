/**
 * notificationGroupKey.js (shared)
 * ---------------------------------
 * Computes the notification group identity for a system health incident.
 *
 * The group key separates failures by:
 *   1. Verified underlying failure mechanism (e.g. ENTITY_RATE_LIMIT_429)
 *   2. Runtime environment (preview vs production)
 *   3. Affected account scope
 *
 * This deliberately excludes volatile details (operation, page, project,
 * version) so that the same underlying defect manifesting on different
 * operations, pages or projects is recognised as the same notification group.
 *
 * Preview and production NEVER share a group. Different production dealer
 * accounts NEVER share a group.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

/**
 * Classify an HTTP status as a rate-limit mechanism.
 * Returns the mechanism string, or null if the status is not a rate limit.
 */
function classifyRateLimit(httpStatus, operation, component) {
  if (httpStatus === 429) {
    // Separate authentication/account-access rate limiting from general
    // data/function rate limiting. A 429 from recordAccountAccess,
    // getAccountAccessContext, or the authenticated-session stage is an
    // auth/account-access rate limit; a 429 from any entity read, function
    // call, or consequential project-opening failure is a data rate limit.
    // This keeps unlike operations in separate notification groups so the
    // occurrence count and severity reflect the right user impact.
    if (isAuthRateLimitOperation(operation, component)) return 'AUTH_RATE_LIMIT_429';
    return 'DATA_RATE_LIMIT_429';
  }
  return null;
}

/**
 * Determine whether a rate-limited operation belongs to the
 * authentication/account-access domain (as opposed to general data/function
 * operations). Used only for 429 mechanism classification.
 */
function isAuthRateLimitOperation(operation, component) {
  if (component === 'authentication') return true;
  const op = String(operation || '');
  // Direct auth/account-access operations.
  if (/^(recordAccountAccess|getAccountAccessContext|authenticated_session|portal_launch)$/.test(op)) return true;
  // Wrapped function invocations carry a 'function:' prefix.
  if (/^function:/.test(op) && /\b(Account|recordAccountAccess|getAccountAccessContext)\b/.test(op)) return true;
  return false;
}

/**
 * Normalize the underlying failure mechanism from the incident context.
 *
 * When structured evidence (http_status) confirms a rate-limit exhaustion,
 * the mechanism is split into AUTH_RATE_LIMIT_429 (authentication/account-
 * access operations: recordAccountAccess, getAccountAccessContext, the
 * authenticated-session stage) and DATA_RATE_LIMIT_429 (all other entity
 * reads, function calls, and consequential project-opening failures). This
 * keeps a 429 from an auth check in a separate notification group from a 429
 * from a data read, so the occurrence count and severity reflect the right
 * user impact. A failed data request that prevents a project from opening
 * produces a PROJECT_LOAD_FAILED error code with a DATA_RATE_LIMIT_429
 * mechanism.
 *
 * Where the underlying mechanism is ambiguous (no http_status, or an error
 * code that could have multiple causes), the error code itself is used as
 * the mechanism. This keeps unrelated failures in separate groups.
 *
 * @param {Object} input
 * @param {string} [input.error_code]
 * @param {number} [input.http_status]
 * @param {string} [input.component]
 * @param {string} [input.operation]
 * @returns {string} the normalized failure mechanism
 */
export function normalizeFailureMechanism({
  error_code = '',
  http_status = null,
  component = '',
  operation = '',
  detail = '',
  page_path = '',
  validation_codes = [],
} = {}) {
  // A financial threshold is specific to a document, not a shared outage.
  if (component === 'document_cost' && error_code === 'DOCUMENT_API_COST_EXCEEDED' && /^costdoc:[a-f0-9]{64}$/.test(detail)) return error_code + ':' + detail.slice(8);
  // HTTP 429 rate limit: the strongest evidence. When the HTTP status is
  // explicitly 429, the mechanism is the rate limit regardless of the
  // error code (DATA_REQUEST_FAILED, PROJECT_LOAD_FAILED, etc.).
  const rateLimit = classifyRateLimit(http_status, operation, component);
  if (rateLimit) return rateLimit;

  // Authentication failures have a distinct, stable mechanism.
  if (error_code === 'AUTHENTICATION_CONTEXT_FAILED') return 'AUTHENTICATION_CONTEXT_FAILED';

  // REPORT_NARRATIVE_FAILED covers several genuinely independent terminal
  // causes (a validation rule refusal, a writer flag-off, a provider failure,
  // an acceptance-text-missing outcome). Grouping them all under one generic
  // mechanism suppresses independent failures affecting different projects: a
  // dealer blocked by a verification-disclaimer refusal and a dealer blocked by
  // a provider timeout are not the same underlying defect. The detail string
  // carries the specific sub-cause (e.g. "validation_failed:
  // verification_disclaimer:conditional_on_future_confirmation" or
  // "writer_flag_off" or "provider_failed"), so the mechanism is refined to
  // the specific cause. The same cause recurring on different projects still
  // groups together (one underlying defect, no duplicate emails); different
  // causes stay in separate actionable incidents.
  if (error_code === 'REPORT_NARRATIVE_FAILED') {
    return refineReportNarrativeMechanism(detail);
  }

  // Generic labels alone do not establish a shared cause. Preserve the
  // explicit rate-limit policy above and never key on free text or IDs.
  // Keep established HTTP read incidents continuous. Separate missing
  // responses, stalls and writes where a retry can have side effects.
  if (['DATA_REQUEST_FAILED','DATA_REQUEST_STALLED'].includes(error_code) &&
      (!http_status || error_code==='DATA_REQUEST_STALLED' || /\.(?:create|update|delete|bulkCreate|updateMany|deleteMany)$/.test(operation)) &&
      /^(function:[a-zA-Z][a-zA-Z0-9_]{0,64}|data:[a-zA-Z][a-zA-Z0-9_]{0,48}\.[a-zA-Z]{2,16})$/.test(operation)) {
    const category = http_status ? 'http'+Number(http_status) :
      /network error|err_network|failed to fetch|load failed/i.test(detail) ? 'network' : 'unknown';
    return [error_code,operation,category].join(':');
  }
  if (['UNHANDLED_REJECTION','UNHANDLED_ERROR'].includes(error_code)) {
    const page = String(page_path||'').split(/[?#]/)[0];
    if (/^\/(Projects|RoomDesigner|ProjectProposalAssets|ProposalCentre|ProposalEditor|RP22ClientReport|DesignReview)\/?$/.test(page))
      return error_code + ':' + page.split('/')[1];
  }
  if (error_code === 'DRAFT_REJECTED' && Array.isArray(validation_codes)) {
    const rules = [...new Set(validation_codes.filter(c=>typeof c==='string' && /^[a-z_]{2,48}$/.test(c)))].sort();
    if (rules.length) return 'DRAFT_REJECTED:'+rules.slice(0,3).join('+');
  }
  // For all other failures, use the error code as the mechanism. This is
  // conservative: two different error codes are never grouped together
  // unless they share the same HTTP status evidence.
  return error_code || 'UNKNOWN';
}

/**
 * Refine the REPORT_NARRATIVE_FAILED mechanism to the specific underlying
 * cause carried in the detail string. The detail arrives as
 * "<reason>: <rule>:<sub-rule>" (e.g. "validation_failed:
 * verification_disclaimer:conditional_on_future_confirmation") or as a single
 * refusal code ("writer_flag_off", "provider_failed",
 * "accepted_text_missing"). The first two colon-separated segments identify
 * the cause family and the specific rule, which is the right granularity for
 * grouping: the same validation rule recurring is one underlying defect; a
 * different validation rule or a non-validation refusal is a different one.
 */
function refineReportNarrativeMechanism(detail) {
  const text = String(detail || '').trim();
  if (!text) return 'REPORT_NARRATIVE_FAILED:unknown';
  const segments = text.split(':').map((part) => part.trim()).filter(Boolean);
  if (segments.length === 0) return 'REPORT_NARRATIVE_FAILED:unknown';
  // reason (e.g. "validation_failed") identifies the cause family.
  const reason = segments[0] || 'unknown';
  // The second segment is the specific rule for a validation failure (e.g.
  // "verification_disclaimer"). For a non-validation refusal (writer_flag_off,
  // provider_failed) there is no second segment, so the reason alone is the
  // specific cause.
  const rule = segments[1] || null;
  return rule
    ? `REPORT_NARRATIVE_FAILED:${reason}:${rule}`
    : `REPORT_NARRATIVE_FAILED:${reason}`;
}

/**
 * Compute the notification group key.
 *
 * @param {Object} input
 * @param {string} input.failure_mechanism — normalized mechanism from normalizeFailureMechanism
 * @param {string} input.runtime_environment — 'preview' or 'production'
 * @param {string} [input.account_id] — affected account ID, or null for internal
 * @returns {string} the notification group key
 */
export function computeNotificationGroupKey({
  failure_mechanism = '',
  runtime_environment = 'production',
  account_id = null,
} = {}) {
  const env = runtime_environment === 'preview' ? 'preview' : 'production';
  const account = account_id || 'internal';
  return `${failure_mechanism}::${env}::${account}`;
}

export default computeNotificationGroupKey;