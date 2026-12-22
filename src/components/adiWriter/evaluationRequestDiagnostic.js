/**
 * evaluationRequestDiagnostic.js
 * ------------------------------
 * ADI-WRITER-02B.1. WHAT A REJECTED WRITER-COMPARISON REQUEST ACTUALLY SAYS.
 *
 * A rejected request reaches the browser in one of several shapes, and they do not
 * mean the same thing:
 *
 *   - Base44Error, thrown by the SDK's response interceptor. It carries `status`,
 *     `code` and the parsed response body in `data`. Its `message` is derived by the
 *     SDK and falls back to axios' own text ("Request failed with status code 403")
 *     whenever the function's body does not contain a nested `error.message`. That
 *     fallback is why a confirmed administrator refusal and a platform-level 403 used
 *     to look identical.
 *   - A bare axios error, when the interceptor is bypassed (`response.status`,
 *     `response.data`).
 *   - A plain Error for a request that never reached the platform.
 *
 * This module reads all of them and reports only safe, fixed facts: the operation,
 * the HTTP status, a function-issued code, the function's own explanation, the
 * request or correlation id, the environment, and whether THIS BROWSER recognises the
 * signed-in user as a master administrator. It never returns a raw response body, a
 * header set, a token, an email address or a stack.
 *
 * It also refuses to guess. A 403 with no function-issued code is reported as an
 * unestablished origin, never as a confirmed backend refusal.
 *
 * Pure: no imports, no SDK, no React, no runtime-specific APIs.
 */

/** The code this function returns when its own access rule refuses the request. */
export const BACKEND_REFUSAL_CODE = 'MASTER_ADMIN_REQUIRED';

const PUBLISHED_HOSTS = [
  'soundproofcinemadesigner.com',
  'www.soundproofcinemadesigner.com',
  'sound-proof-cinema-designer.base44.app',
];

const REQUEST_ID_HEADERS = ['x-request-id', 'x-correlation-id', 'x-base44-request-id', 'cf-ray'];

const CLASSIFICATION_LABELS = Object.freeze({
  backend_refusal: 'Confirmed function refusal',
  platform_rejection: 'HTTP 403, origin not established',
  authentication_failure: 'Authentication failure',
  function_unavailable: 'Function not available',
  platform_unavailable: 'Platform gateway unavailable',
  network_failure: 'Request did not reach the platform',
  unestablished: 'Cause not established',
});

/** Plain wording for the server's fixed access-reason vocabulary. */
const ACCESS_REASON_LABELS = Object.freeze({
  ACCOUNT_NOT_LINKED: 'the login is not linked to a Sound Proof account',
  ACCOUNT_NOT_FOUND: 'the linked account no longer exists',
  ACCOUNT_SUSPENDED: 'the linked account is suspended',
  ACCOUNT_NOT_ACTIVATED: 'the linked account is not activated',
  ACCOUNT_EXPIRED: 'the linked account term has expired',
  MEMBERSHIP_AMBIGUOUS: 'the login matches more than one account membership',
  USER_NOT_FOUND: 'no user record was found for this login',
  USER_DISABLED: 'the user record is disabled',
  EMAIL_NOT_VERIFIED: 'the login email is not verified',
  UNAUTHENTICATED: 'no authenticated session was presented',
});

/** Which build this browser is running in, and on what evidence. */
export function runtimeEnvironment() {
  if (typeof window === 'undefined') return { environment: 'unknown', basis: 'no_window' };
  const host = String(window.location?.hostname || '').toLowerCase();
  if (!host) return { environment: 'unknown', basis: 'no_hostname' };
  if (/(^|\.)(localhost|127\.0\.0\.1)$/.test(host) || /preview|sandbox/.test(host)) {
    return { environment: 'preview', basis: 'hostname' };
  }
  if (PUBLISHED_HOSTS.includes(host)) return { environment: 'production', basis: 'published_host' };
  // A non-published host that is framed by another document is the editor preview.
  try {
    if (window.self !== window.top) return { environment: 'preview', basis: 'editor_frame' };
  } catch {
    return { environment: 'preview', basis: 'editor_frame' };
  }
  return { environment: 'unknown', basis: 'unrecognised_host' };
}

function statusOf(error) {
  const raw = error?.status ?? error?.response?.status;
  const status = Number(raw);
  return Number.isFinite(status) && status >= 100 && status <= 599 ? status : null;
}

function bodyOf(error) {
  const body = error?.data ?? error?.response?.data;
  return body && typeof body === 'object' ? body : null;
}

function safeText(value, limit = 300) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, limit) : null;
}

function safeIdentifier(value) {
  const text = safeText(value, 120);
  return text && /^[A-Za-z0-9._:-]{4,120}$/.test(text) ? text : null;
}

function headerValue(headers, names) {
  if (!headers || typeof headers !== 'object') return null;
  for (const name of names) {
    try {
      if (typeof headers.get === 'function') {
        const fromGetter = headers.get(name);
        if (fromGetter) return String(fromGetter);
      }
      const direct = headers[name];
      if (direct) return String(direct);
    } catch {
      // A header object that cannot be read simply contributes nothing.
    }
  }
  return null;
}

function requestIdentity(error, body) {
  const fromBody = safeIdentifier(body?.correlation_id);
  if (fromBody) return { requestId: fromBody, requestIdSource: 'function' };
  const fromHeaders = safeIdentifier(
    headerValue(error?.response?.headers, REQUEST_ID_HEADERS)
    || headerValue(error?.originalError?.response?.headers, REQUEST_ID_HEADERS),
  );
  if (fromHeaders) return { requestId: fromHeaders, requestIdSource: 'response_header' };
  const fromClient = safeIdentifier(error?.originalError?.config?.requestId);
  if (fromClient) return { requestId: fromClient, requestIdSource: 'browser_request' };
  return { requestId: null, requestIdSource: null };
}

function classify({ status, backendCode }) {
  if (backendCode === BACKEND_REFUSAL_CODE) return 'backend_refusal';
  if (status === 401) return 'authentication_failure';
  if (status === 404) return 'function_unavailable';
  if (status === 502 || status === 503 || status === 504) return 'platform_unavailable';
  if (status === 403) return 'platform_rejection';
  if (status === null) return 'network_failure';
  return 'unestablished';
}

function statementFor(classification, { backendMessage, accessReason, status }) {
  switch (classification) {
    case 'backend_refusal': {
      const stated = backendMessage || 'The function did not state a reason.';
      const access = accessReason
        ? ` Server access resolution: ${ACCESS_REASON_LABELS[accessReason] || 'stated by the server'} (${accessReason}).`
        : ' The server resolved this session as something other than a master administrator, without stating a further reason.';
      return `The Writer Comparison function refused the request. ${stated}${access}`;
    }
    case 'platform_rejection':
      return `Rejected with HTTP ${status} and no code issued by the Writer Comparison function. The response does not establish whether this came from the function or from the platform gateway.`;
    case 'authentication_failure':
      return 'The request was not authenticated. The session may have expired, or the sign-in is not recognised by the function.';
    case 'function_unavailable':
      return 'No function was found at this address. It may not be deployed in this environment, or this build may be pointing at a different backend.';
    case 'platform_unavailable':
      return `The platform gateway could not complete the request (HTTP ${status}). The function may not have been reached.`;
    case 'network_failure':
      return 'The request did not reach the platform. This is a connection failure, not a permission decision.';
    default:
      return 'The request failed and the response did not establish why. No reason is assumed.';
  }
}

/**
 * Turn a rejected request into a compact, safe diagnostic.
 *
 * @param {Object} input
 * @param {string} input.operation — what the browser was doing, in plain words.
 * @param {string|null} input.action — the function action, for the report only.
 * @param {*} input.error — the rejection, in any of the shapes the SDK produces.
 * @param {{ isMasterAdmin?: boolean, basis?: string }} [input.frontend] — this browser's own reading of the signed-in user.
 * @param {{ functionsVersion?: string|null, backendHost?: string|null }} [input.client] — the client configuration this build is calling with.
 * @returns {Object|null} null when there was no failure to describe.
 */
export function describeEvaluationRequestFailure({ operation, action = null, error, frontend = {}, client = {} } = {}) {
  if (!error) return null;

  const status = statusOf(error);
  const body = bodyOf(error);
  const backendCode = safeIdentifier(body?.code ?? body?.error?.code) || null;
  const backendMessage = safeText(
    (typeof body?.error === 'string' ? body.error : body?.error?.message)
    ?? body?.message
    ?? body?.detail,
  );
  const accessReason = safeIdentifier(body?.access_reason) || null;
  const accessLevel = safeIdentifier(body?.resolved_access_level) || null;
  const classification = classify({ status, backendCode });
  const { requestId, requestIdSource } = requestIdentity(error, body);
  const { environment, basis } = runtimeEnvironment();

  return {
    operation: operation || 'Request',
    action,
    classification,
    classificationLabel: CLASSIFICATION_LABELS[classification],
    statement: statementFor(classification, { backendMessage, accessReason, status }),
    status,
    backendCode,
    backendMessage,
    accessReason,
    accessReasonLabel: accessReason ? (ACCESS_REASON_LABELS[accessReason] || 'stated by the server') : null,
    accessLevel,
    requestId,
    requestIdSource,
    environment,
    environmentBasis: basis,
    frontendMasterAdmin: frontend?.isMasterAdmin === true,
    frontendMasterAdminBasis: frontend?.basis || 'unknown',
    // The function version this build asks for. A preview that names a version
    // published before this function existed is one explanation for a 404 or 403
    // that no dealer-side refusal would produce.
    functionVersion: safeIdentifier(client?.functionsVersion),
    backendHost: safeText(client?.backendHost, 80),
  };
}

export default describeEvaluationRequestFailure;