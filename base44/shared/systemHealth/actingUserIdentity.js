// HEALTH-21B.1: the structured acting-user identity stored on a new IncidentOccurrence.
//
// It is built ONLY from values the backend itself holds: the authenticated session of the
// executing request, or the initiator the backend stored on the operation when it was
// started from an authenticated session. A user id supplied in a request body is never an
// input to this module. The originating dealer account stays on the occurrence's own
// account_id; the acting account lives here, so the two are never merged.

const ID = /^[a-zA-Z0-9_-]{8,64}$/;
const ROLE = /^[a-zA-Z0-9_.:-]{1,40}$/;

export const ACTING_USER_SOURCE = Object.freeze({
  SESSION: 'authenticated_session',
  OPERATION_INITIATOR: 'operation_initiator',
});

const safe = (value, pattern) => (typeof value === 'string' && pattern.test(value) ? value : null);

/**
 * @param {Object} input
 * @param {string|null} input.userId       id from the authenticated backend context
 * @param {string|null} [input.accountId]  the acting user's own account, when known
 * @param {string|null} [input.role]       the acting user's app role, when known
 * @param {string} [input.source]          where the backend obtained the id
 * @returns {{user_id: string, account_id: string|null, role: string|null, source: string}|null}
 */
export function actingUserIdentity({ userId = null, accountId = null, role = null, source = ACTING_USER_SOURCE.SESSION } = {}) {
  const id = safe(userId, ID);
  if (!id) return null;
  return {
    user_id: id,
    account_id: safe(accountId, ID),
    role: safe(role, ROLE),
    source: Object.values(ACTING_USER_SOURCE).includes(source) ? source : ACTING_USER_SOURCE.SESSION,
  };
}

/** Re-validate an identity on its way into storage. Anything malformed becomes unknown (null). */
export function sanitiseActingUser(value) {
  if (!value || typeof value !== 'object') return null;
  return actingUserIdentity({
    userId: value.user_id, accountId: value.account_id, role: value.role, source: value.source,
  });
}