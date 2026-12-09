// HEALTH-13A: bounded, administrator-visible diagnostic evidence for the
// projectSharePilot handler. The public responses stay generic (PILOT_DENIED,
// PILOT_UNAVAILABLE); this module records WHICH check failed first.
//
// Evidence is limited to enumerated outcomes, safe identifiers and the failed
// stage. It never carries a design payload, token, credential, e-mail address,
// session value or any other authorisation material.

const ID = /^[a-zA-Z0-9-]{8,100}$/;
const ENUM = /^[a-z0-9_:]{1,48}$/;
const ACTIONS = new Set([
  'list', 'open', 'read_shared', 'acquire', 'release', 'renew', 'save', 'holder',
  'recover', 'settle', 'grant', 'revoke', 'status', 'controlled_save_status', 'activate_controlled_save',
]);

// Stages that name an access-context dependency read, so a failure there is
// reported as a dependency failure rather than as a policy refusal.
const DEPENDENCY_STAGES = new Set([
  'list_recipient_participant', 'pair_resolution', 'project_scope', 'acting_participant',
  'grant_lookup', 'owner_participant', 'version_scope', 'grant_generation_recheck',
]);

// Expected outcomes of a healthy system: never recorded as diagnostics.
const EXPECTED_ERRORS = new Set([
  'IN_USE', 'STALE_REVISION', 'RECOVERY_REQUIRED', 'PILOT_DISABLED', 'EDITING_DISABLED',
]);

export function shouldRecord(status, error) {
  if (!Number.isInteger(status) || status < 400) return false;
  if (status === 405) return false;
  return !EXPECTED_ERRORS.has(String(error || ''));
}

const safeEnum = (v) => (typeof v === 'string' && ENUM.test(v) ? v : null);
const safeId = (v) => (typeof v === 'string' && ID.test(v) ? v : null);

// Session / fence / lease / actor outcomes of a request against the grant's
// recorded holder. Pure enumerations: no value from either side is exposed.
export function explainHolder(grant, actor, session, fence, now = Date.now()) {
  if (!grant) return { actor_outcome: 'unreadable', session_outcome: 'unreadable', fence_outcome: 'unreadable', lease_outcome: 'unreadable' };
  const holder = grant.holder;
  if (!holder) return { actor_outcome: 'no_holder', session_outcome: 'no_holder', fence_outcome: 'no_holder', lease_outcome: 'none' };
  return {
    actor_outcome: holder.actor === actor ? 'match' : 'other_actor',
    session_outcome: session && holder.session === session ? 'match' : 'mismatch',
    fence_outcome: !Number.isInteger(fence) ? 'missing'
      : holder.fence === fence ? 'match' : fence > holder.fence ? 'ahead' : 'behind',
    lease_outcome: holder.expiresAt > now ? 'live' : 'expired',
  };
}

export function compareRevision(before, fresh) {
  if (!before || !fresh) return 'unreadable';
  if (fresh.revision === before.revision) return 'unchanged';
  return fresh.revision > before.revision ? 'advanced' : 'regressed';
}

// Annotate the diagnostic context after an editing transition did not succeed.
// An authority refusal ('denied', 'expired') attempted no grant write; a 'conflict'
// means the compare-and-set lost to another writer. The grant is re-read once so
// the first failed condition (stale session or fence, expired lease, or an
// advanced grant revision) is identifiable on the next occurrence.
export async function annotateTransition(ctx, readGrant, grant, result, actor, session, fence) {
  const status = result?.status || 'unknown';
  ctx.transition = safeEnum(status) || 'unknown';
  ctx.grant_transition = status === 'ok' ? 'succeeded' : status === 'conflict' ? 'conflicted' : 'not_attempted';
  if (status === 'ok' || status === 'in_use' || status === 'recovery_required') return;
  Object.assign(ctx, explainHolder(grant, actor, session, fence));
  try {
    const fresh = await readGrant(grant.id);
    ctx.revision_outcome = compareRevision(grant, fresh);
    if (fresh) {
      const after = explainHolder(fresh, actor, session, fence);
      ctx.fresh_session_outcome = after.session_outcome;
      ctx.fresh_fence_outcome = after.fence_outcome;
      ctx.fresh_lease_outcome = after.lease_outcome;
    }
  } catch {
    ctx.revision_outcome = 'unreadable';
  }
}

export function safeErrorName(error) {
  const name = String(error?.name || 'Error').replace(/[^A-Za-z0-9]/g, '').slice(0, 30);
  return `exception_${name.toLowerCase() || 'error'}`;
}

// The SDK wraps Axios errors. Only structured fields are retained. Raw error
// messages, response bodies and headers can contain private data.
export function upstreamFailure(error) {
  const original = error?.originalError;
  const response = original?.response ?? error?.response;
  const status = response?.status ?? error?.status;
  const hasStatus = Number.isInteger(status) && status >= 100 && status <= 599;
  const code = error?.code ?? original?.code;
  const headers = response?.headers;
  const retryAfter = headers?.get?.('retry-after') ?? headers?.['retry-after'] ?? headers?.['Retry-After'];
  const delay = typeof retryAfter === 'number' ? String(retryAfter) : retryAfter;
  const validDelay = typeof delay === 'string' && /^[0-9]{1,10}$/.test(delay);
  const validDate = typeof delay === 'string' &&
    /^[A-Z][a-z]{2}, [0-9]{2} [A-Z][a-z]{2} [0-9]{4} [0-9]{2}:[0-9]{2}:[0-9]{2} GMT$/.test(delay) &&
    Number.isFinite(Date.parse(delay));
  const transport = !hasStatus && /^(ERR_NETWORK|ETIMEDOUT|ECONNABORTED|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN)$/.test(original?.code ?? code);
  return {
    ...(hasStatus ? { upstream_status: status } : {}),
    ...(typeof code === 'string' && /^[A-Za-z][A-Za-z0-9_-]{1,47}$/.test(code) ? { upstream_code: code } : {}),
    ...(validDelay || validDate ? { retry_after: delay } : {}),
    ...(hasStatus || transport ? { upstream_kind: transport ? 'transport' : status === 429 ? 'rate_limit' : status >= 500 ? 'service_error' : 'http' } : {}),
  };
}

const FIELDS = [
  ['transition', 'transition'], ['grant_transition', 'grant_transition'],
  ['actor_outcome', 'actor'], ['session_outcome', 'session'], ['fence_outcome', 'fence'],
  ['lease_outcome', 'lease'], ['revision_outcome', 'revision'],
  ['fresh_session_outcome', 'fresh_session'], ['fresh_fence_outcome', 'fresh_fence'],
  ['fresh_lease_outcome', 'fresh_lease'],
];

// Builds the bounded record. Returns null when the context holds nothing safe.
export function buildPilotDiagnostic(ctx, status, error) {
  const action = ACTIONS.has(ctx?.action) ? ctx.action : 'unknown';
  const stage = safeEnum(ctx?.stage) || 'unknown';
  const code = /^[A-Z0-9_]{2,60}$/.test(String(error || '')) ? String(error) : 'NO_BACKEND_CODE';
  const dependency = safeEnum(ctx?.dependency) || (DEPENDENCY_STAGES.has(stage) ? stage : null);
  const parts = [
    `action=${action}`, `stage=${stage}`, `http=${status}`, `backend_code=${code}`,
    `correlation=${safeId(ctx?.correlation_id) || 'none'}`,
  ];
  const upstream = ctx?.upstream || {};
  for (const key of ['upstream_status', 'upstream_code', 'retry_after', 'upstream_kind']) {
    if (upstream[key] != null) parts.push(`${key}=${upstream[key]}`);
  }
  for (const [key, label] of FIELDS) {
    const value = safeEnum(ctx?.[key]);
    if (value) parts.push(`${label}=${value}`);
  }
  if (dependency) parts.push(`dependency_failure=${dependency}`);
  return {
    action, stage, http_status: status, error_code: code,
    upstream_status: upstream.upstream_status ?? null,
    upstream_kind: upstream.upstream_kind ?? null,
    correlation_id: safeId(ctx?.correlation_id),
    project_id: safeId(ctx?.project_id),
    // account_id is the ACTING account (the authenticated session). The originating
    // dealer is only known once the project pair is resolved; otherwise it stays null.
    account_id: safeId(ctx?.account_id),
    owner_account_id: safeId(ctx?.owner_account_id),
    acting_user_id: safeId(ctx?.user_id),
    version_id: safeId(ctx?.version_id),
    dependency,
    // The bounded holder/lease outcomes already named in the summary, kept as fields so
    // System Health can judge a failed renew or release by its effect on editing control.
    // Enumerations only: no session, fence or lease value is ever exposed.
    ...Object.fromEntries(FIELDS.map(([key]) => [key, safeEnum(ctx?.[key])])),
    summary: parts.join('; ').slice(0, 500),
  };
}

// Bounded volume: at most one record per distinct failure per window, and a cap
// on the number of distinct keys held, so a loop of failing requests cannot flood
// System Health.
export function createDiagnosticThrottle({ windowMs = 30_000, maxKeys = 200, now = Date.now } = {}) {
  const seen = new Map();
  return (key) => {
    const t = now();
    for (const [k, at] of seen) if (t - at > windowMs) seen.delete(k);
    if (seen.has(key)) return false;
    if (seen.size >= maxKeys) return false;
    seen.set(key, t);
    return true;
  };
}