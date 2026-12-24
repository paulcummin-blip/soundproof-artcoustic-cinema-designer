/**
 * GUARDIAN-01A — the independent oversight authority.
 *
 * Pure functions, no SDK, no AI provider, no entity access. Every Guardian
 * request is decided here before anything runs, so the decision can be tested
 * without a backend and cannot be influenced by the agent's own output.
 *
 * Guardian never generates its own operational status: the status and every
 * refusal below is derived from the stored control record and the observed
 * evidence only.
 */

import {
  AUTHORITY,
  DEFAULT_CONTROL,
  LIMITS,
  MAXIMUM_AUTHORITY_LEVEL,
  RESERVED_AUTHORITY_LEVELS,
} from './policy.js';

/**
 * Read the stored control record into an operational state.
 *
 * A missing record means Guardian has never been configured: the documented
 * default applies (enabled at Level 1), which preserves the existing GUARDIAN-01
 * behaviour. A record that exists but is unreadable, unknown or names a reserved
 * level fails safe: execution is blocked rather than assumed.
 */
export function readControlState(control) {
  if (!control || typeof control !== 'object') {
    return {
      state: 'default',
      enabled: DEFAULT_CONTROL.enabled,
      authorityLevel: DEFAULT_CONTROL.authority_level,
      level: AUTHORITY[DEFAULT_CONTROL.authority_level],
      configurationValid: true,
      reason: null,
    };
  }

  const raw = control.authority_level;
  const level = Number(raw);

  if (RESERVED_AUTHORITY_LEVELS.includes(level)) {
    return {
      state: 'unsupported',
      enabled: false,
      authorityLevel: 0,
      level: null,
      configurationValid: false,
      reason: 'unsupported_authority',
    };
  }

  if (raw === null || raw === undefined || raw === '' || !Number.isInteger(level) || !AUTHORITY[level]) {
    return {
      state: 'invalid',
      enabled: false,
      authorityLevel: 0,
      level: null,
      configurationValid: false,
      reason: 'invalid_configuration',
    };
  }

  if (level > MAXIMUM_AUTHORITY_LEVEL) {
    return {
      state: 'unsupported',
      enabled: false,
      authorityLevel: 0,
      level: null,
      configurationValid: false,
      reason: 'unsupported_authority',
    };
  }

  return {
    state: 'ready',
    enabled: control.enabled !== false,
    authorityLevel: level,
    level: AUTHORITY[level],
    configurationValid: true,
    reason: null,
  };
}

/** The operational status shown to administrators. Derived, never authored. */
export function operationalStatus(control) {
  const state = readControlState(control);
  const paused = state.configurationValid ? !state.enabled : false;
  return {
    configurationValid: state.configurationValid,
    configurationReason: state.reason,
    paused,
    enabled: state.configurationValid && state.enabled,
    authorityLevel: state.authorityLevel,
    authorityLabel: state.level?.label || 'Level 0 · Disabled',
    authoritySummary: state.level?.summary || AUTHORITY[0].summary,
    maximumAuthorityLevel: MAXIMUM_AUTHORITY_LEVEL,
    pausedAt: control?.paused_at || null,
    pausedBy: control?.paused_by_name || null,
    pauseReason: control?.pause_reason || null,
    resumedAt: control?.resumed_at || null,
    resumedBy: control?.resumed_by_name || null,
  };
}

const INTENTS_REQUIRING_EXECUTION = ['begin_assessment', 'begin_ai_opinion'];

const deny = (code, httpStatus, reason) => ({ allowed: false, code, httpStatus, reason });
const allow = (state) => ({ allowed: true, code: 'allowed', httpStatus: 200, reason: null, state });

/**
 * The single enforcement decision.
 *
 * `intent` is one of:
 *   read, pause, resume, review        — administration and inspection
 *   begin_assessment                   — record a deterministic assessment
 *   begin_ai_opinion                   — dispatch an administrator-initiated AI request
 *   complete_ai_opinion                — record the outcome of an already dispatched request
 *
 * `context` carries observed evidence only: { inFlight, aiRequestsLastHour,
 * recentAiFailures, auditAvailable, selfInvestigation, assessment }.
 *
 * Administration intents stay available while Guardian is paused, misconfigured
 * or reporting an error, so an administrator can always inspect it, review it,
 * pause it or resume it. Recording the outcome of a request that was already
 * dispatched is also allowed while paused, because that write is honest evidence
 * rather than new processing.
 */
export function evaluateRequest({ isMasterAdmin, control, intent, context = {} }) {
  if (isMasterAdmin !== true) {
    return deny('not_authorised', 403, 'Master administrator access is required.');
  }

  const state = readControlState(control);

  if (!INTENTS_REQUIRING_EXECUTION.includes(intent) && intent !== 'complete_ai_opinion') {
    return allow(state);
  }

  if (intent === 'complete_ai_opinion') {
    return allow(state);
  }

  if (!state.configurationValid) {
    return deny('guardian_configuration_invalid', 409, 'Guardian configuration is invalid or unsupported. Execution is blocked until it is corrected.');
  }

  if (!state.enabled) {
    return deny('guardian_paused', 423, 'Guardian is paused. No new diagnostic processing may begin.');
  }

  if (state.authorityLevel < 1) {
    return deny('guardian_authority_insufficient', 403, 'Guardian is at Level 0. No diagnostic processing may begin.');
  }

  if (context.auditAvailable === false) {
    return deny('guardian_audit_unavailable', 503, 'Guardian cannot record audit evidence, so no new processing may begin.');
  }

  if (context.selfInvestigation === true) {
    return deny('guardian_self_investigation', 409, 'Guardian does not investigate its own failures.');
  }

  if (context.inFlight === true) {
    return deny('guardian_in_flight', 409, 'An assessment for this occurrence is already in progress.');
  }

  if (intent === 'begin_ai_opinion') {
    if (Number(context.aiRequestsLastHour || 0) >= LIMITS.maxAiRequestsPerHour) {
      return deny('guardian_limit_reached', 429, 'The hourly limit for Guardian AI requests has been reached.');
    }
    if (context.breakerOpen === true) {
      return deny('guardian_provider_failing', 503, 'Recent Guardian AI requests failed. Further AI processing is blocked until the failure window clears.');
    }
  }

  return allow(state);
}

/**
 * GUARDIAN-02 — whether a scheduled monitoring run may process anything. The
 * same stored pause state and authority level govern it as an administrator's own
 * request. The intent is fixed here to recording an assessment: a schedule can
 * never ask for an AI opinion, a pause, a resume or a review.
 */
export function evaluateMonitorRun({ control, available }) {
  if (!available) return deny('guardian_control_unavailable', 503, 'The Guardian control record could not be read.');
  return evaluateRequest({ isMasterAdmin: true, control, intent: 'begin_assessment' });
}

/**
 * Whether an assessment row still counts as an attempt in flight. A row past its
 * permit lifetime is abandoned, never treated as assessed.
 */
export function isInFlight(row, nowMs) {
  if (!row || row.status !== 'running') return false;
  const started = Date.parse(row.requested_at || '');
  if (!Number.isFinite(started)) return false;
  return nowMs - started < LIMITS.permitTtlMs;
}

export function isAbandoned(row, nowMs) {
  if (!row || row.status !== 'running') return false;
  const started = Date.parse(row.requested_at || '');
  if (!Number.isFinite(started)) return true;
  return nowMs - started >= LIMITS.permitTtlMs;
}

/**
 * Count administrator-initiated AI requests in the rolling hour and decide
 * whether the consecutive-failure breaker is open. Only failed or incomplete
 * attempts count as failures; a request that never completed is not a success.
 */
export function aiActivity(rows, nowMs) {
  const hourAgo = nowMs - 3600000;
  const recent = (rows || [])
    .filter((r) => r.trigger_type === 'administrator_ai_request')
    .filter((r) => {
      const at = Date.parse(r.requested_at || '');
      return Number.isFinite(at) && at >= hourAgo;
    })
    .sort((a, b) => Date.parse(a.requested_at) - Date.parse(b.requested_at));

  let consecutive = 0;
  for (let i = recent.length - 1; i >= 0; i -= 1) {
    const status = recent[i].status;
    if (status === 'failed' || status === 'incomplete') consecutive += 1;
    else if (status === 'completed') break;
  }

  return {
    requestsLastHour: recent.length,
    consecutiveFailures: consecutive,
    breakerOpen: consecutive >= LIMITS.maxConsecutiveFailures,
  };
}

/** Requirement: a reduction in reported errors is not evidence of health.
 *  Coverage and accuracy are reported separately and never merged. */
export function describeCoverage({ assessments, incidents }) {
  if (!assessments) return 'No assessments recorded yet.';
  if (!incidents) return `${assessments} assessment${assessments === 1 ? '' : 's'} recorded, covering no distinct incident.`;
  return `${assessments} assessment${assessments === 1 ? '' : 's'} across ${incidents} distinct incident${incidents === 1 ? '' : 's'}.`;
}