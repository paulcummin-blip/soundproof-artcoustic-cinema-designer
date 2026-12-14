// Dealer-facing wording for an account-access refusal. A refusal is described only
// by the condition the server actually established: a temporary verification
// failure is never presented as an unapproved, inactive or unlinked account.

export const VERIFICATION_UNAVAILABLE_REASON = 'RS_APPROVAL_VERIFICATION_UNAVAILABLE';

export const VERIFICATION_UNAVAILABLE_COPY = {
  title: 'Account verification temporarily unavailable',
  message: 'We have identified your sign-in but could not complete your account verification. Please try again.',
};

const CONFIRMED_COPY = {
  SOUNDPROOF_NOT_APPROVED: 'Sound Proof has not yet been approved for this account.',
  RS_APPROVAL_AWAITING: 'This account is awaiting internal approval before Sound Proof can be used.',
  RS_APPROVAL_SUSPENDED: 'Internal approval for this account is currently suspended.',
  ACCOUNT_NOT_LINKED: 'This login is not linked to a Sound Proof account.',
  MEMBERSHIP_NOT_FOUND: 'This login has not been given access to this Sound Proof account.',
  MEMBERSHIP_INACTIVE: 'This login no longer has access to this Sound Proof account.',
};

export const GENERIC_DENIAL_MESSAGE = 'Sound Proof could not open an account for this login. Please quote the support reference below.';

export function isVerificationUnavailable(reason) {
  return reason === VERIFICATION_UNAVAILABLE_REASON;
}

// The server's own message wins; otherwise a message is given only for a confirmed reason.
export function denialMessage(reason, serverMessage) {
  if (isVerificationUnavailable(reason)) return VERIFICATION_UNAVAILABLE_COPY.message;
  return serverMessage || CONFIRMED_COPY[reason] || GENERIC_DENIAL_MESSAGE;
}

// The reference shown to the dealer is the stored diagnostic's reference when the
// server recorded one; the correlation id is only a fallback for client-side reports.
export function supportReference(payload, fallbackCorrelationId) {
  return payload?.incident_reference || payload?.correlation_id || fallbackCorrelationId || null;
}