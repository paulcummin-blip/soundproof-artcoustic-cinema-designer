// Pure classification policy for the Sound Proof access journey (login to usable landing page).
// No SDK, no I/O. Shared by the server recorders and the System Health summary.
//
// Three kinds of outcome are kept apart on purpose:
//   expected_rejection        - a deliberate security or lifecycle rejection. Never an engineering defect,
//                               never an incident.
//   commercial_access_failure - a legitimate authenticated user cannot enter and an administrator action
//                               (approval, linking, assignment) is needed. Recorded as an incident, but not
//                               an engineering defect.
//   system_fault              - Sound Proof (or a service it depends on) failed. Engineering follow-up.

export const KIND = Object.freeze({
  EXPECTED: 'expected_rejection',
  COMMERCIAL: 'commercial_access_failure',
  SYSTEM: 'system_fault',
});

export const CLASSIFICATION = Object.freeze({
  SUCCESS: 'SUCCESS',
  RECOVERED: 'RECOVERED_AFTER_RETRY',
  AUTH_REQUIRED: 'AUTHENTICATION_REQUIRED',
  RESTRICTED: 'ACCESS_RESTRICTED',
  AUTH_PROVIDER: 'AUTH_PROVIDER_FAILURE',
  ACCOUNT_RESOLUTION: 'ACCOUNT_RESOLUTION_FAILURE',
  MEMBERSHIP: 'MEMBERSHIP_VERIFICATION_FAILURE',
  APPROVAL_UNAVAILABLE: 'APPROVAL_VERIFICATION_UNAVAILABLE',
  APPROVAL_DENIED: 'APPROVAL_DENIED',
  PORTAL_ACTIVATION: 'PORTAL_ACTIVATION_FAILURE',
  ACTIVATION_INCOMPLETE: 'FIRST_ADMIN_ACTIVATION_INCOMPLETE',
  STARTUP_FAILURE: 'APPLICATION_STARTUP_FAILURE',
  NAVIGATION_TIMEOUT: 'NAVIGATION_TIMEOUT',
  ENTRY_NOT_OBSERVED: 'ENTRY_NOT_OBSERVED',
});

const E = KIND.EXPECTED;
const C = KIND.COMMERCIAL;
const S = KIND.SYSTEM;

// Denial reasons returned by the account-access authority.
const DENIALS = {
  UNAUTHENTICATED: [E, CLASSIFICATION.AUTH_REQUIRED],
  ACCOUNT_SUSPENDED: [E, CLASSIFICATION.RESTRICTED],
  ACCOUNT_NOT_ACTIVATED: [E, CLASSIFICATION.RESTRICTED],
  ACCOUNT_EXPIRED: [E, CLASSIFICATION.RESTRICTED],
  USER_DISABLED: [E, CLASSIFICATION.RESTRICTED],
  EMAIL_NOT_VERIFIED: [E, CLASSIFICATION.RESTRICTED],
  MEMBERSHIP_INACTIVE: [E, CLASSIFICATION.RESTRICTED],
  USER_NOT_FOUND: [C, CLASSIFICATION.ACCOUNT_RESOLUTION],
  ACCOUNT_NOT_FOUND: [C, CLASSIFICATION.ACCOUNT_RESOLUTION],
  ACCOUNT_NOT_LINKED: [C, CLASSIFICATION.ACCOUNT_RESOLUTION],
  MEMBERSHIP_NOT_FOUND: [C, CLASSIFICATION.MEMBERSHIP],
  MEMBERSHIP_AMBIGUOUS: [C, CLASSIFICATION.MEMBERSHIP],
  MEMBERSHIP_IDENTITY_MISMATCH: [C, CLASSIFICATION.MEMBERSHIP],
  SOUNDPROOF_NOT_APPROVED: [C, CLASSIFICATION.APPROVAL_DENIED],
  RS_APPROVAL_AWAITING: [C, CLASSIFICATION.APPROVAL_DENIED],
  RS_APPROVAL_SUSPENDED: [C, CLASSIFICATION.APPROVAL_DENIED],
  RS_APPROVAL_VERIFICATION_UNAVAILABLE: [S, CLASSIFICATION.APPROVAL_UNAVAILABLE],
  ACCESS_CONTEXT_FAILED: [S, CLASSIFICATION.ACCOUNT_RESOLUTION],
  ACCOUNT_OPERATION_BUSY: [S, CLASSIFICATION.ACCOUNT_RESOLUTION],
};

/**
 * Classifies an access-authority outcome. An unknown reason fails loud as a system fault so a new
 * denial can never be silently treated as expected.
 * `activationAttempted` is true when the dealer arrived with a Partner Portal launch pass.
 */
export function classifyAccessOutcome({ reason, activationAttempted = false } = {}) {
  const [kind, classification] = DENIALS[String(reason || '')] || [S, CLASSIFICATION.ACCOUNT_RESOLUTION];
  const incompleteActivation = activationAttempted === true && kind !== E;
  return {
    kind,
    classification: incompleteActivation ? CLASSIFICATION.ACTIVATION_INCOMPLETE : classification,
    status: kind === E ? 'rejected' : 'failed',
  };
}

export const isExpectedRejection = (reason) => (DENIALS[String(reason || '')] || [])[0] === E;

// Failures the browser may report for its own authenticated journey. A fixed vocabulary: anything
// else is refused, so a caller cannot invent an incident class.
const CLIENT = {
  AUTH_PROVIDER_FAILURE: [S, 'high'],
  APPLICATION_STARTUP_FAILURE: [S, 'high'],
  NAVIGATION_TIMEOUT: [S, 'high'],
  ACCOUNT_RESOLUTION_FAILURE: [S, 'high'],
  PORTAL_ACTIVATION_FAILURE: [S, 'high'],
  ACCESS_RESTRICTED: [E, null],
};
export const CLIENT_CLASSIFICATIONS = Object.freeze(Object.keys(CLIENT));

/**
 * A Portal activation refusal that names a confirmed reason needs an administrator, so it is a commercial
 * access failure; one with no stated reason (transport, server error) is a system fault.
 */
export function classifyClientFailure({ classification, reason } = {}) {
  const entry = CLIENT[classification];
  if (!entry) return null;
  let kind = entry[0];
  if (classification === CLASSIFICATION.PORTAL_ACTIVATION && /^PORTAL_[A-Z_]+$/.test(String(reason || ''))
    && !/(UNAVAILABLE|FAILED|ERROR|TIMEOUT)/.test(String(reason))) kind = C;
  return { kind, classification, status: kind === E ? 'rejected' : 'failed' };
}

export const INCIDENT_SEVERITY = Object.freeze({ [S]: 'high', [C]: 'medium' });

// Only the stages the browser can truthfully observe. Anything else sent by a caller is dropped.
export const CLIENT_STAGES = Object.freeze([
  'login_redirect_returned', 'session_established', 'portal_launch_consumed',
  'access_context_resolved', 'landing_rendered',
]);