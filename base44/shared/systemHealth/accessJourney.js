/**
 * accessJourney.js (shared)
 * -------------------------
 * System Health recorder for the Sound Proof access journey: sign-in to a usable landing page.
 *
 * One AccessJourney row per attempt, keyed by a single attempt reference (the correlation id the
 * browser already sends to getAccountAccessContext). Writes are deliberately few:
 *   - a successful entry  = 1 create (+1 read for recovery), made when the landing page is usable;
 *   - a server-seen denial = 1 create (+1 read for the attempt count), made off the response path;
 *   - a browser-reported failure = 1 create (+1 read), plus an incident for genuine faults.
 *
 * Reuses recordSystemIncident for incidents and groups, so repeated failures for one user group under
 * the existing mechanism + account key while every attempt keeps its own AccessJourney row and
 * IncidentOccurrence. A later successful entry marks earlier failures recovered and never deletes them.
 *
 * NEVER stores passwords, tokens, credentials, submitted email addresses or request bodies. Identity is
 * the verified session user id; an unverified session is stored as unverified and is not attributed to
 * an account. Every function here is fail-open: a diagnostic failure never changes an access decision.
 */
import { recordSystemIncident } from './incidentRecorder.js';
import { safeDiagnostic, safeRoute } from './clientIncidentPolicy.js';
import { backendReleaseIdentity, safeReleaseIdentity } from './releaseIdentity.js';
import {
  KIND, CLASSIFICATION, INCIDENT_SEVERITY, CLIENT_STAGES,
  classifyAccessOutcome, classifyClientFailure,
} from './accessJourneyPolicy.js';

const REF = /^[a-zA-Z0-9-]{8,100}$/;
const USER_ID = /^[a-zA-Z0-9]{8,40}$/;
const THROTTLE_WINDOW_MS = 10 * 60_000;
const THROTTLE_MAX = 20;
const OPEN = ['failed', 'unobserved'];
const FAILED_STAGES = ['public_settings', 'authenticated_session', 'portal_launch', 'access_check', 'application_startup', 'landing'];

const recent = new Map();
export function resetJourneyThrottle() { recent.clear(); }
// Best-effort per-user write budget so a retry loop or a scripted caller cannot flood System Health.
function withinBudget(userId, now) {
  const stamps = (recent.get(userId) || []).filter((t) => now - t < THROTTLE_WINDOW_MS);
  if (stamps.length >= THROTTLE_MAX) { recent.set(userId, stamps); return false; }
  stamps.push(now);
  recent.set(userId, stamps);
  if (recent.size > 500) recent.delete(recent.keys().next().value);
  return true;
}

const list = (page) => (Array.isArray(page) ? page : page?.items || []);
const store = (base44) => base44.asServiceRole.entities.AccessJourney;
const iso = (ms) => new Date(ms).toISOString();
const bounded = (value, max) => (Number.isFinite(Number(value)) && Number(value) >= 0 ? Math.min(Math.round(Number(value)), max) : null);
const safeReason = (value) => (/^[A-Z0-9_]{1,60}$/.test(String(value || '')) ? String(value) : null);

function cleanStages(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 8)
    .filter((s) => s && CLIENT_STAGES.includes(s.stage))
    .map((s) => ({ stage: s.stage, outcome: ['ok', 'failed'].includes(s.outcome) ? s.outcome : 'ok', ms: bounded(s.ms, 3_600_000) }));
}

function baseRow(user, ref, now, body = {}) {
  const verified = user?.is_verified === true;
  return {
    attempt_ref: ref,
    source: 'client_journey',
    runtime_environment: body.runtime_environment === 'preview' ? 'preview' : 'production',
    entry_type: body.entry_type === 'login' ? 'login' : body.entry_type === 'session_resume' ? 'session_resume' : null,
    user_id: user.id,
    user_name: verified ? safeDiagnostic(user.full_name || '', 80) || null : null,
    identity_verified: verified,
    account_id: verified && /^[a-f0-9]{24}$/.test(String(user.account_id || '')) ? user.account_id : null,
    started_at: iso(now),
    activation_attempted: body.activation_attempted === true,
    prior_login_redirects: bounded(body.prior_login_redirects, 50) ?? 0,
    frontend_build_id: safeReleaseIdentity(body.frontend_build_id),
    backend_release_id: backendReleaseIdentity(),
    recovered: false,
  };
}

async function unrecoveredCount(base44, userId, now) {
  const prior = list(await store(base44).filter(
    { user_id: userId, status: { $in: OPEN }, recovered: false, started_at: { $gt: iso(now - 86_400_000) } }, '-started_at', 50,
  ));
  return prior.length;
}

/** Marks the user's earlier unrecovered failures recovered; keeps their evidence. */
async function recoverPriorFailures(base44, { userId, ref, now }) {
  const J = store(base44);
  const prior = list(await J.filter({ user_id: userId, status: { $in: OPEN }, recovered: false }, '-started_at', 50))
    .filter((r) => r.attempt_ref !== ref);
  if (!prior.length) return 0;
  await J.updateMany(
    { user_id: userId, status: { $in: OPEN }, recovered: false, attempt_ref: { $ne: ref } },
    { $set: { recovered: true, recovered_at: iso(now), recovered_by_attempt_ref: ref } },
  );
  // An incident is marked recovered only once no affected attempt under it is still unrecovered.
  for (const reference of new Set(prior.map((r) => r.incident_reference).filter(Boolean))) {
    const still = list(await J.filter({ incident_reference: reference, status: { $in: OPEN }, recovered: false }, '-started_at', 1));
    if (still.length) continue;
    await base44.asServiceRole.entities.SystemHealthIncident.updateMany(
      { incident_reference: reference },
      { $set: { recovery_attempted: true, recovery_successful: true,
        recovery_summary: 'Every affected sign-in attempt has since entered Sound Proof successfully. Original evidence is retained.' } },
    );
  }
  return prior.length;
}

async function raiseIncident(base44, recordIncident, { user, ref, row, kind, classification, stage, detail }) {
  const severity = INCIDENT_SEVERITY[kind];
  if (!severity) return null;
  const result = await recordIncident(base44, {
    component: 'authentication', operation: 'accessJourney', error_code: classification, severity,
    account_id: row.account_id, operation_id: ref, stage_failed: stage || null,
    grouping_scope: [user.id, classification, stage || ''].join(':'),
    runtime_environment: row.runtime_environment === 'preview' ? 'preview' : 'deployed',
    http_status: row.http_status || null, frontend_build_id: row.frontend_build_id,
    diagnostic_summary: [
      kind === KIND.SYSTEM ? 'Access journey system fault.' : 'Access journey commercial access failure.',
      'Authenticated user: ' + user.id + '.', 'Classification: ' + classification + '.',
      'Stage: ' + (stage || 'unknown') + '.', 'Attempt: ' + ref + '.',
      'Unrecovered attempts for this user: ' + row.attempt_number + '.', detail || null,
    ].filter(Boolean).join(' '),
    error_detail: safeDiagnostic(row.reason || classification),
    user_blocked: true, workaround_available: true, cause_classification: 'suspected',
    cause_summary: kind === KIND.SYSTEM
      ? 'The sign-in succeeded but Sound Proof could not complete entry. The recorded stage identifies where it stopped.'
      : 'The user signed in but needs an administrator action before Sound Proof can open. This is not an engineering defect.',
    data_committed: false,
    data_integrity_summary: 'Access was not completed. No account, membership or entitlement was changed by this failure.',
  });
  return result?.reference || null;
}

/** Server-observed outcome of getAccountAccessContext. Returns { reference } or null. Never throws. */
export async function recordServerJourneyOutcome(base44, {
  user, reason, stage, correlationId, incidentReference = null, accountId = null, httpStatus = null,
  approvalOutcome = null, journey = {}, now = Date.now(),
}) {
  try {
    if (!user?.id || journey?.enabled !== true || !REF.test(String(correlationId || '')) || !withinBudget(user.id, now)) return null;
    // The browser retries a transient failure under the same reference: the first outcome is the evidence.
    if (list(await store(base44).filter({ attempt_ref: correlationId, user_id: user.id }, '-started_at', 1)).length) {
      return { reference: correlationId, duplicate: true };
    }
    const outcome = classifyAccessOutcome({ reason, activationAttempted: journey.activation_attempted === true });
    const row = {
      ...baseRow(user, correlationId, now, journey),
      status: outcome.status, failure_kind: outcome.kind, classification: outcome.classification,
      failed_stage: /^[a-zA-Z0-9_]{1,60}$/.test(String(stage || '')) ? String(stage) : null,
      reason: safeReason(reason), http_status: bounded(httpStatus, 599),
      incident_reference: incidentReference,
      stages: [
        { stage: 'session_established', outcome: 'ok' },
        { stage: 'access_resolution', outcome: outcome.status === 'rejected' ? 'rejected' : 'failed', reason: safeReason(reason) },
        ...(approvalOutcome ? [{ stage: 'approval_verification', outcome: String(approvalOutcome).slice(0, 40) }] : []),
      ],
      attempt_number: 1,
    };
    if (accountId && row.identity_verified && /^[a-f0-9]{24}$/.test(String(accountId))) row.account_id = accountId;
    if (outcome.status === 'failed') row.attempt_number = (await unrecoveredCount(base44, user.id, now)) + 1;
    await store(base44).create(row);
    return { reference: correlationId };
  } catch { return null; }
}

/** The signed-in browser reports that the intended landing page is usable. */
export async function recordJourneyArrival(base44, { user, body = {}, now = Date.now() }) {
  try {
    const ref = String(body.attempt_ref || '');
    if (!user?.id || !REF.test(ref)) return { recorded: false, reason: 'invalid_reference' };
    if (!withinBudget(user.id, now)) return { recorded: false, reason: 'throttled' };
    const J = store(base44);
    const existing = list(await J.filter({ attempt_ref: ref, user_id: user.id }, '-started_at', 1))[0] || null;
    if (existing?.status === 'succeeded') return { recorded: true, duplicate: true };
    if (existing && existing.status !== 'failed') return { recorded: false, reason: 'attempt_already_closed' };
    const duration = bounded(body.duration_ms, 3_600_000);
    const landing = safeRoute(body.landing_path);
    const recovered = await recoverPriorFailures(base44, { userId: user.id, ref, now });
    if (existing) {
      // A failure (for example a timeout) that later completed keeps its evidence and is marked recovered.
      await J.update(existing.id, {
        recovered: true, recovered_at: iso(now), recovered_by_attempt_ref: ref,
        late_arrival_ms: Math.max(0, now - Date.parse(existing.started_at)), arrived_at: iso(now), landing_path: landing,
      });
      return { recorded: true, late_arrival: true, recovered };
    }
    await J.create({
      ...baseRow(user, ref, now - (duration || 0), body),
      status: 'succeeded', failure_kind: null,
      classification: recovered ? CLASSIFICATION.RECOVERED : CLASSIFICATION.SUCCESS,
      arrived_at: iso(now), duration_ms: duration, landing_path: landing,
      stages: cleanStages(body.stages), recovered_prior_failures: recovered, attempt_number: 1,
    });
    return { recorded: true, recovered };
  } catch { return { recorded: false, fail_open: true }; }
}

/** The signed-in browser reports a failure it observed itself (startup, timeout, unreachable check). */
export async function recordJourneyFailure(base44, { user, body = {}, now = Date.now(), recordIncident = recordSystemIncident }) {
  try {
    const ref = String(body.attempt_ref || '');
    if (!user?.id || !REF.test(ref)) return { recorded: false, reason: 'invalid_reference' };
    const reason = safeReason(body.reason);
    const outcome = classifyClientFailure({ classification: body.classification, reason });
    if (!outcome) return { recorded: false, reason: 'invalid_classification' };
    if (!withinBudget(user.id, now)) return { recorded: false, reason: 'throttled' };
    const J = store(base44);
    // The first terminal outcome of an attempt wins; a repeat report changes nothing.
    if (list(await J.filter({ attempt_ref: ref, user_id: user.id }, '-started_at', 1)).length) return { recorded: true, duplicate: true };
    const stage = FAILED_STAGES.includes(body.stage) ? body.stage : null;
    const row = {
      ...baseRow(user, ref, now, body),
      status: outcome.status, failure_kind: outcome.kind, classification: outcome.classification,
      failed_stage: stage, reason, http_status: bounded(body.http_status, 599),
      stages: cleanStages(body.stages), attempt_number: 1,
    };
    if (outcome.status === 'failed') row.attempt_number = (await unrecoveredCount(base44, user.id, now)) + 1;
    if (outcome.status === 'failed') {
      row.incident_reference = await raiseIncident(base44, recordIncident, {
        user, ref, row, kind: outcome.kind, classification: outcome.classification, stage,
        detail: body.elapsed_ms ? 'Elapsed before report: ' + Math.round(bounded(body.elapsed_ms, 3_600_000) / 1000) + 's.' : null,
      });
    }
    await J.create(row);
    return { recorded: true, reference: row.incident_reference || ref };
  } catch { return { recorded: false, fail_open: true }; }
}

/** Base44's own successful sign-in event, forwarded by the app-user-auth workflow. */
export async function recordPlatformAuthEvent(base44, { userId, authMethod, occurredAt, now = Date.now() }) {
  try {
    const at = Date.parse(occurredAt);
    if (!USER_ID.test(String(userId || '')) || !Number.isFinite(at)) return { recorded: false, reason: 'invalid_event' };
    const ref = `auth-${userId}-${at}`;
    const J = store(base44);
    if (list(await J.filter({ attempt_ref: ref }, '-started_at', 1)).length) return { recorded: true, duplicate: true };
    await J.create({
      attempt_ref: ref, source: 'platform_auth', runtime_environment: 'production', user_id: userId,
      auth_method: /^[a-z_]{1,24}$/.test(String(authMethod || '')) ? authMethod : null,
      started_at: iso(Math.min(at, now)), status: 'authenticated', recovered: false, attempt_number: 1,
      backend_release_id: backendReleaseIdentity(),
    });
    return { recorded: true };
  } catch { return { recorded: false, fail_open: true }; }
}

/**
 * Compares Base44 sign-in events with Sound Proof entries. A sign-in with no Sound Proof entry after the
 * grace period is "unobserved": the user authenticated but Sound Proof never reported a start (page load
 * failure, closed tab, blocked network). A repeat for the same user raises one incident.
 */
export async function reconcilePlatformAuthEvents(base44, { now = Date.now(), graceMs = 180_000, recordIncident = recordSystemIncident } = {}) {
  const result = { checked: 0, matched: 0, unobserved: 0, incidents: 0 };
  try {
    const J = store(base44);
    const pending = list(await J.filter(
      { source: 'platform_auth', status: 'authenticated', started_at: { $lt: iso(now - graceMs) } }, 'started_at', 100,
    ));
    for (const event of pending) {
      result.checked += 1;
      const since = iso(Date.parse(event.started_at) - 60_000);
      const entry = list(await J.filter({ source: 'client_journey', user_id: event.user_id, started_at: { $gt: since } }, 'started_at', 1))[0];
      if (entry) {
        await J.update(event.id, { status: 'matched', recovered_by_attempt_ref: entry.attempt_ref });
        result.matched += 1;
        continue;
      }
      const priors = list(await J.filter(
        { user_id: event.user_id, status: { $in: OPEN }, recovered: false, started_at: { $gt: iso(now - 30 * 60_000) } }, '-started_at', 5,
      ));
      const patch = { status: 'unobserved', classification: CLASSIFICATION.ENTRY_NOT_OBSERVED, attempt_number: priors.length + 1, recovered: false };
      if (priors.length) {
        patch.failure_kind = KIND.SYSTEM;
        patch.incident_reference = await raiseIncident(base44, recordIncident, {
          user: { id: event.user_id }, ref: event.attempt_ref,
          row: { ...event, ...patch, runtime_environment: 'production', account_id: null },
          kind: KIND.SYSTEM, classification: CLASSIFICATION.ENTRY_NOT_OBSERVED, stage: 'application_startup',
          detail: 'Base44 recorded a successful sign-in but Sound Proof reported no startup. This is a repeat for the same user.',
        });
        if (patch.incident_reference) result.incidents += 1;
      }
      await J.update(event.id, patch);
      result.unobserved += 1;
    }
  } catch { /* the watchdog must never fail because of journey reconciliation */ }
  return result;
}

/** Administrator summary. Identifiable detail is returned only to the master-admin caller. */
export async function summariseJourneys(base44, { days = 7, now = Date.now(), limit = 2000 } = {}) {
  const rows = list(await store(base44).filter({ started_at: { $gt: iso(now - days * 86_400_000) } }, '-started_at', limit));
  const client = rows.filter((r) => r.source !== 'platform_auth');
  const open = rows.filter((r) => OPEN.includes(r.status));
  const totals = {
    platform_authentications: rows.length - client.length,
    entries_observed: client.length,
    succeeded: client.filter((r) => r.status === 'succeeded').length,
    expected_rejections: client.filter((r) => r.status === 'rejected').length,
    commercial_access_failures: client.filter((r) => r.status === 'failed' && r.failure_kind === KIND.COMMERCIAL).length,
    system_faults: client.filter((r) => r.status === 'failed' && r.failure_kind === KIND.SYSTEM).length,
    authenticated_not_observed: rows.filter((r) => r.status === 'unobserved').length,
    recovered: open.filter((r) => r.recovered).length,
    outstanding: open.filter((r) => !r.recovered).length,
    succeeded_after_provider_retry: client.filter((r) => r.status === 'succeeded' && r.prior_login_redirects >= 2).length,
  };
  const byClassification = {};
  for (const r of client.filter((x) => x.status !== 'succeeded')) byClassification[r.classification] = (byClassification[r.classification] || 0) + 1;

  const groups = new Map();
  for (const r of rows.filter((x) => x.status === 'failed' || x.status === 'rejected' || x.status === 'unobserved')) {
    const key = [r.user_id, r.classification, r.failed_stage || ''].join('|');
    const g = groups.get(key) || {
      key, user_id: r.user_id, user_name: r.user_name || null, account_id: r.account_id || null,
      classification: r.classification, kind: r.failure_kind || null, failed_stage: r.failed_stage || null,
      reason: r.reason || null, attempts: 0, outstanding: 0, first_at: r.started_at, last_at: r.started_at,
      incident_reference: null, latest_attempt_ref: r.attempt_ref, entries: [],
    };
    g.attempts += 1;
    if (r.status !== 'rejected' && !r.recovered) g.outstanding += 1;
    if (r.started_at < g.first_at) g.first_at = r.started_at;
    if (r.started_at > g.last_at) { g.last_at = r.started_at; g.latest_attempt_ref = r.attempt_ref; }
    g.account_id ||= r.account_id || null;
    g.incident_reference ||= r.incident_reference || null;
    if (g.entries.length < 10) g.entries.push({
      attempt_ref: r.attempt_ref, at: r.started_at, status: r.status, reason: r.reason || null, http_status: r.http_status || null,
      stages: r.stages || [], recovered: r.recovered === true, recovered_by_attempt_ref: r.recovered_by_attempt_ref || null,
      late_arrival_ms: r.late_arrival_ms ?? null, entry_type: r.entry_type || null, activation_attempted: r.activation_attempted === true,
      incident_reference: r.incident_reference || null,
    });
    groups.set(key, g);
  }
  const accountIds = [...new Set([...groups.values()].map((g) => g.account_id).filter(Boolean))];
  const names = new Map();
  if (accountIds.length) {
    for (const a of list(await base44.asServiceRole.entities.Account.filter({ id: { $in: accountIds } }, 'name', 200))) names.set(a.id, a.name);
  }
  const ordered = [...groups.values()]
    .map((g) => ({ ...g, account_name: names.get(g.account_id) || null, recovered: g.attempts > 0 && g.outstanding === 0 && g.kind !== KIND.EXPECTED }))
    .sort((a, b) => (b.outstanding > 0) - (a.outstanding > 0) || (a.last_at < b.last_at ? 1 : -1))
    .slice(0, 100);
  return { window_days: days, truncated: rows.length >= limit, totals, by_classification: byClassification, groups: ordered, generated_at: iso(now) };
}