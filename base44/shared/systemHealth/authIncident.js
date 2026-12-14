import { recordSystemIncident } from './incidentRecorder.js';
import { safeDiagnostic } from './clientIncidentPolicy.js';
import { isExpectedRejection } from './accessJourneyPolicy.js';

export function safeAuthCorrelation(value) {
  return /^[a-zA-Z0-9-]{8,100}$/.test(String(value || '')) ? String(value) : crypto.randomUUID();
}
export function expectedAuthFailure(error) {
  const status = Number(error?.response?.status || error?.status || 0);
  return [400,401,403,404,409,422,423].includes(status);
}
export async function authIncidentAccount(service, user) {
  if (!user?.id || user.is_verified !== true) return null;
  const rows = await service.entities.User.filter({id:user.id});
  const current = rows.length === 1 ? rows[0] : null;
  if (!current?.is_verified || current.disabled === true) return null;
  if (current.account_id) return current.account_id;
  const email = String(current.email || '').trim().toLowerCase();
  if (!email) return null;
  const seats = await service.entities.AccountMembership.filter({email});
  const matches = seats.filter(m => (!m.user_id && m.status === 'pending') || m.user_id === current.id);
  return matches.length === 1 ? matches[0].account_id : null;
}
export async function recordAuthIncident(base44, {user, stage, correlationId, error, operation='getAccountAccessContext', runtimeEnvironment='deployed'}) {
  try {
    if (expectedAuthFailure(error)) return null;
    let accountId = null;
    try { accountId = await authIncidentAccount(base44.asServiceRole, user); } catch { /* retain user ID when account lookup is unavailable */ }
    const userId = user?.id || 'not_resolved';
    return await recordSystemIncident(base44, {
      component:'authentication',operation,
      error_code:'AUTHENTICATION_CONTEXT_FAILED',severity:'critical',
      account_id:accountId,operation_id:safeAuthCorrelation(correlationId),
      stage_failed:stage,grouping_scope:userId + ':' + stage,
      runtime_environment:runtimeEnvironment,
      diagnostic_summary:'Authenticated user: ' + userId + '. Failing stage: ' + stage + '. Correlation: ' + safeAuthCorrelation(correlationId) + '.',
      error_detail:safeDiagnostic(error?.message || 'Unexpected authentication-context failure'),
      data_integrity_summary:'Account verification did not complete. Existing claim state must be checked before recovery; no membership bypass was performed.',
    });
  } catch { return null; } // Reporting must not replace the original outcome.
}

// A denial the dealer can see carries a support reference, so it must name a stored
// diagnostic. One record per user + reason + stage per window: a repeated attempt returns
// the same reference without further writes, so retrying never floods System Health.
const DENIAL_WINDOW_MS = 60_000;
const DENIAL_MAX_KEYS = 200;
const recentDenials = new Map();
export function resetAccessDenialDedupe() { recentDenials.clear(); }

// Expected security and lifecycle rejections (suspended, expired, not activated, disabled, unverified,
// deactivated membership) are not engineering defects and raise no incident. They remain visible as
// journey records, retrievable by the attempt reference the dealer is shown.
export function accessDenialWarrantsDiagnostic(reason) { return Boolean(reason) && !isExpectedRejection(reason); }

/**
 * Records one protected diagnostic (a System Health occurrence, admin-read only) for an
 * access denial. Returns { reference } or null. NEVER throws and never changes the
 * access decision: a recording failure leaves the denial exactly as it was.
 * Stores identifiers only: user id, account/membership ids, stage, outcome, status.
 * No email, token or password.
 */
export async function recordAccessDenialDiagnostic(base44, {
  user, context, stage, correlationId, runtimeEnvironment = 'deployed', now = Date.now,
}) {
  try {
    const reason = String(context?.reason || 'UNKNOWN');
    if (!user?.id || !accessDenialWarrantsDiagnostic(reason)) return null;
    const key = [user.id, reason, stage].join('|');
    const at = now();
    const hit = recentDenials.get(key);
    if (hit && at - hit.at < DENIAL_WINDOW_MS && hit.reference) return { reference: hit.reference, deduplicated: true };

    const unavailable = reason === 'RS_APPROVAL_VERIFICATION_UNAVAILABLE';
    const detail = context?.diagnostic || {};
    const rs = detail.rs || null;
    const correlation = safeAuthCorrelation(correlationId);
    const summary = [
      'Access ' + (unavailable ? 'verification unavailable (fail closed, retryable)' : 'denied') + '.',
      'Authenticated user: ' + user.id + '.',
      'Intended account: ' + (context?.account?.id || 'not resolved') + '.',
      'Intended membership: ' + (detail.membership_id || 'not resolved') + '.',
      'Stage: ' + (detail.stage || stage) + '.',
      'Verification outcome: ' + (rs?.outcome || (unavailable ? 'unavailable' : 'not applicable')) + '.',
      'Classification: ' + (rs?.classification || reason) + '.',
      rs?.error_status ? 'Upstream status: ' + rs.error_status + '.' : null,
      rs?.attempts ? 'Lookup attempts: ' + rs.attempts + '.' : null,
      'Correlation: ' + correlation + '.',
    ].filter(Boolean).join(' ');
    const incident = await recordSystemIncident(base44, {
      component: 'authentication', operation: 'getAccountAccessContext',
      error_code: unavailable ? 'ACCOUNT_VERIFICATION_UNAVAILABLE' : 'ACCOUNT_ACCESS_DENIED',
      // A confirmed refusal of a legitimate authenticated user is a commercial access failure (medium, no
      // alert email); an unavailable verification is a system fault (high).
      severity: unavailable ? 'high' : 'medium',
      account_id: context?.account?.id || null,
      operation_id: correlation,
      stage_failed: detail.stage || stage,
      grouping_scope: user.id + ':' + reason + ':' + stage,
      runtime_environment: runtimeEnvironment,
      http_status: rs?.error_status || null,
      diagnostic_summary: summary,
      error_detail: safeDiagnostic(rs?.error_message || reason),
      user_blocked: true, workaround_available: unavailable,
      cause_classification: unavailable ? 'suspected' : 'confirmed',
      cause_summary: unavailable
        ? 'The Richer Sounds master account could not be verified, so access was withheld. This is not an approval decision; the lookup outcome above identifies the failing read.'
        : 'Access was refused by the account authority for the recorded reason.',
      data_committed: false,
      data_integrity_summary: 'Access was withheld. No account, membership or entitlement was changed by this denial.',
    });
    if (!incident?.reference) return null;
    if (recentDenials.size >= DENIAL_MAX_KEYS) recentDenials.delete(recentDenials.keys().next().value);
    recentDenials.set(key, { at, reference: incident.reference });
    return { reference: incident.reference };
  } catch { return null; } // Diagnostics must never alter or replace the access decision.
}

export async function recordAccountActivityIncident(base44, {user, accountId, stage, correlationId, error}) {
  try {
    if (expectedAuthFailure(error)) return null;
    return await recordSystemIncident(base44, {
      component: 'user_experience',
      operation: 'recordAccountAccess',
      error_code: 'DATA_REQUEST_FAILED',
      severity: 'high',
      account_id: accountId,
      operation_id: safeAuthCorrelation(correlationId),
      stage_failed: stage,
      grouping_scope: user.id + ':' + stage,
      runtime_environment: 'deployed',
      user_blocked: false,
      http_status: Number(error?.response?.status || error?.status) || null,
      diagnostic_summary: 'Account access was verified, but recording account activity failed.',
      error_detail: safeDiagnostic(error?.message || 'Account activity recording failed'),
    });
  } catch { return null; }
}