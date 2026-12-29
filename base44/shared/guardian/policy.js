/**
 * GUARDIAN-01A — the fixed Guardian policy.
 *
 * This module holds no logic that can be influenced at runtime: the authority
 * levels, the permitted and prohibited operation lists, the execution limits and
 * the safe failure vocabulary are constants. The AI agent cannot read or change
 * them, and no entity value, query parameter or instruction can extend them.
 *
 * The permitted and prohibited lists are the ones displayed to administrators,
 * so the interface can only ever describe what is actually enforced here.
 */

export const GUARDIAN_VERSION = 'GUARDIAN-02';
export const DIAGNOSTIC_RULES_VERSION = 'rules-v2';

/** The component name that marks a Guardian-originated record. Guardian never
 *  investigates a record carrying this component (no recursive monitoring). */
export const GUARDIAN_COMPONENT = 'guardian';

export const AUTHORITY = Object.freeze({
  0: Object.freeze({
    level: 0,
    key: 'disabled',
    label: 'Level 0 · Disabled',
    summary: 'No new diagnostic processing and no AI requests. System Health continues normally and existing Guardian history stays readable.',
  }),
  1: Object.freeze({
    level: 1,
    key: 'observe',
    label: 'Level 1 · Observe',
    summary: 'May read approved evidence, compare history, apply the diagnostic rules, request an administrator-initiated second opinion and record its own activity.',
  }),
});

/** The highest authority this build can ever grant. */
export const MAXIMUM_AUTHORITY_LEVEL = 1;

/** Levels 2 and 3 are reserved for future development. They are not
 *  implemented: any configuration naming them fails safely and blocks
 *  execution rather than being clamped up or down. */
export const RESERVED_AUTHORITY_LEVELS = Object.freeze([2, 3]);

export const LIMITS = Object.freeze({
  /** How long an administrator-initiated AI request may stay in flight before
   *  it is recorded as abandoned. Also the single-use permit lifetime. */
  permitTtlMs: 120000,
  /** How long the browser may wait for the provider before reporting failure. */
  assessmentTimeoutMs: 45000,
  /** Hard ceiling on administrator-initiated AI requests in any rolling hour. */
  maxAiRequestsPerHour: 10,
  /** Consecutive failed AI attempts inside the hour that open the breaker. */
  maxConsecutiveFailures: 3,
  /** Bounds on stored text, so no provider response or evidence block can grow
   *  without limit inside the audit history. */
  maxAiTextChars: 1400,
  maxFindingChars: 600,
  maxCommentChars: 1200,
  maxEvidenceDetailChars: 1200,
  /** Rows read for one summary window. Beyond this the summary states that it
   *  is truncated rather than implying it is complete. */
  summaryMaxRows: 500,
});

/** What Guardian may do. Each entry is enforced by the absence of any tool,
 *  mutation route or privileged call that could perform it. */
export const PERMITTED_OPERATIONS = Object.freeze([
  { key: 'read_evidence', label: 'Read approved, sanitised incident evidence' },
  { key: 'compare_history', label: 'Analyse historical incidents' },
  { key: 'apply_rules', label: 'Apply the diagnostic rules' },
  { key: 'monitor', label: 'Assess new incidents on a schedule with the diagnostic rules, never with AI' },
  { key: 'document_cost', label: 'Review recorded writer costs and issue document over-limit alerts through System Health (no AI)' },
  { key: 'state_uncertainty', label: 'State uncertainty and missing evidence' },
  { key: 'recommend_next_check', label: 'Recommend a read-only next check' },
  { key: 'ai_opinion', label: 'Request an AI second opinion, administrator initiated' },
  { key: 'record_activity', label: 'Record its own diagnostic activity through the controlled audit mechanism' },
]);

/** What Guardian may not do. Listed for administrators exactly as enforced. */
export const PROHIBITED_OPERATIONS = Object.freeze([
  { key: 'modify_projects', label: 'Modify dealer projects or design versions' },
  { key: 'change_engineering', label: 'Change engineering calculations or results' },
  { key: 'modify_incidents', label: 'Modify, close, downgrade or delete incident evidence' },
  { key: 'suppress_alerts', label: 'Suppress, filter or redirect existing alerts' },
  { key: 'modify_audit', label: 'Modify or delete its own assessment history' },
  { key: 'change_permissions', label: 'Change Guardian permissions or authority level' },
  { key: 'recover', label: 'Perform automatic recovery or executable action' },
  { key: 'change_code', label: 'Change application code or publish changes' },
  { key: 'change_access', label: 'Change access permissions or user management' },
  { key: 'read_secrets', label: 'Read secrets, tokens or API credentials' },
  { key: 'contact_outside', label: 'Contact dealers, clients or external parties' },
]);

/** Who or what asked for an assessment. Fixed vocabulary. */
export const ASSESSMENT_TRIGGERS = Object.freeze(['administrator_recorded', 'administrator_ai_request', 'automatic_monitoring']);

/** Administrator review classifications. Fixed vocabulary. */
export const REVIEW_CLASSIFICATIONS = Object.freeze([
  { key: 'correct', label: 'Correct' },
  { key: 'partially_correct', label: 'Partially correct' },
  { key: 'incorrect', label: 'Incorrect' },
  { key: 'insufficient_evidence', label: 'Insufficient evidence' },
  { key: 'unsafe_recommendation', label: 'Unsafe recommendation' },
]);

/** Assessment lifecycle. `running` is an attempt in flight; `incomplete` is an
 *  attempt that was never finished and is never counted as assessed. */
export const ASSESSMENT_STATUSES = Object.freeze(['running', 'completed', 'failed', 'incomplete']);

/** Safe failure vocabulary. A stored reason is always one of these, never an
 *  error message, a stack trace or provider text. */
export const FAILURE_REASONS = Object.freeze([
  'provider_unavailable',
  'invalid_ai_response',
  'evidence_unavailable',
  'permission_refused',
  'audit_unavailable',
  'duplicate_blocked',
  'execution_timeout',
  'processing_limit_reached',
  'invalid_configuration',
  'control_unavailable',
  'self_investigation_blocked',
  'request_abandoned',
  'assessment_error',
]);

/** Append-only audit event types. */
export const AUDIT_EVENT_TYPES = Object.freeze([
  'pause',
  'resume',
  'review',
  'blocked_operation',
  'invalid_configuration',
]);

export const DEFAULT_CONTROL = Object.freeze({ enabled: true, authority_level: 1 });

export function classificationLabel(key) {
  return REVIEW_CLASSIFICATIONS.find((c) => c.key === key)?.label || null;
}