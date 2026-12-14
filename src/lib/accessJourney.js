// Browser side of the access-journey monitor: sign-in to a usable landing page.
//
// One attempt reference per Sound Proof start (the correlation id already sent to getAccountAccessContext).
// It records what only the browser can see: the return from hosted sign-in, the start of the application,
// whether the landing page became usable, and startup failures or timeouts. It reports at most ONCE per
// attempt, and only for the first start of a tab or a retry after a failure; routine reloads of a working
// tab and 60-second session revalidation report nothing.
//
// It never touches credentials, never blocks sign-in and never throws. If a report cannot be sent it is
// kept in this tab's session storage and delivered with the next successful entry.
import { base44 } from '@/api/base44Client';
import { frontendBuildId } from '@/components/systemHealth/clientExperienceMonitor';

const KEY = 'sp_access_journey_v1';
const PENDING_KEY = 'sp_access_journey_pending_v1';
export const STARTUP_TIMEOUT_MS = 30000;
export const SETTLE_MS = 1500;

let current = null;
let renderFailed = false;

const browser = () => typeof window !== 'undefined';
const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const write = (patch) => { try { sessionStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch })); } catch { /* storage unavailable */ } };
const environment = () => (browser() && /preview|sandbox|localhost/.test(location.hostname) ? 'preview' : 'production');
const elapsed = () => Math.round(performance.now() - (current?.t0 || performance.now()));

// Called when the app sends the browser to the hosted sign-in page. Counted at most once per 10 seconds,
// because the router can ask for the redirect more than once while it navigates.
export function noteLoginRedirect() {
  if (!browser()) return;
  const s = read();
  const now = Date.now();
  if (now - (s.lastRedirectAt || 0) < 10000) return;
  write({ redirects: Math.min((s.redirects || 0) + 1, 50), lastRedirectAt: now });
}

export function noteRenderFailure() { renderFailed = true; }

function stage(name, outcome = 'ok') {
  if (!current || current.stages.length >= 8) return;
  current.stages.push({ stage: name, outcome, ms: elapsed() });
}

function pendingList() { try { return JSON.parse(sessionStorage.getItem(PENDING_KEY) || '[]'); } catch { return []; } }

async function send(action, payload) {
  try {
    const response = await base44.functions.invoke('recordAccessJourney', { action, ...payload });
    return response?.data || null;
  } catch {
    if (action === 'fail') {
      try { sessionStorage.setItem(PENDING_KEY, JSON.stringify([...pendingList(), payload].slice(-3))); } catch { /* storage unavailable */ }
    }
    return null;
  }
}

async function flushPending() {
  const queued = pendingList();
  if (!queued.length) return;
  try { sessionStorage.removeItem(PENDING_KEY); } catch { /* storage unavailable */ }
  for (const payload of queued) await send('fail', payload);
}

function common() {
  return {
    attempt_ref: current.ref, entry_type: current.entryType, prior_login_redirects: current.priorRedirects,
    activation_attempted: current.activation, frontend_build_id: frontendBuildId, runtime_environment: environment(),
    stages: current.stages,
  };
}

function close() {
  if (current?.timer) clearTimeout(current.timer);
  if (current) current.timer = null;
}

function onTimeout() {
  if (!current || current.landed || current.terminal || current.timedOut) return;
  // A background tab is throttled: wait for the user to look at it rather than report a false timeout.
  if (document.visibilityState === 'hidden' && current.rearms < 3) {
    current.rearms += 1;
    current.timer = setTimeout(onTimeout, STARTUP_TIMEOUT_MS);
    return;
  }
  const resolved = current.stages.some((s) => s.stage === 'access_context_resolved');
  current.timedOut = true;
  write({ entered: false });
  void send('fail', {
    ...common(), classification: 'NAVIGATION_TIMEOUT', stage: resolved ? 'landing' : 'application_startup',
    reason: resolved ? 'LANDING_TIMEOUT' : 'STARTUP_TIMEOUT', elapsed_ms: elapsed(),
  });
}

/**
 * Starts tracking an attempt. Returns null (and tracks nothing) when there is no session token, or when this
 * tab has already entered successfully and is simply reloading.
 */
export function beginAccessJourney({ attemptRef, hasToken }) {
  close();
  current = null;
  renderFailed = false;
  if (!browser() || !hasToken || !/^[a-zA-Z0-9-]{8,100}$/.test(String(attemptRef || ''))) return null;
  const s = read();
  if (s.entered === true && !(s.redirects > 0)) return null;
  current = {
    ref: attemptRef, entryType: s.redirects > 0 ? 'login' : 'session_resume', priorRedirects: s.redirects || 0,
    t0: performance.now(), stages: [], terminal: false, landed: false, timedOut: false, activation: false, rearms: 0, timer: null,
  };
  if (s.redirects > 0) stage('login_redirect_returned');
  current.timer = setTimeout(onTimeout, STARTUP_TIMEOUT_MS);
  return current;
}

// Fields added to the getAccountAccessContext request so the server records a denial under this attempt.
export function journeyRequestFields() {
  if (!current) return {};
  return {
    journey: true, entry_type: current.entryType, prior_login_redirects: current.priorRedirects,
    activation_attempted: current.activation, frontend_build_id: frontendBuildId, runtime_environment: environment(),
  };
}

export const journeyStage = (name, outcome) => stage(name, outcome);
export function journeyActivationConsumed() { if (current) { current.activation = true; stage('portal_launch_consumed'); } }

// The server (or the access screens) already hold the evidence for this outcome: stop tracking, report nothing.
export function journeyServerHandled() {
  if (!current) return;
  current.terminal = true;
  write({ entered: false });
  close();
}

// A failure only the browser can see. Reported once; the server decides whether it is expected or a fault.
export function journeyFailed({ classification, stage: failedStage, reason, httpStatus }) {
  if (!current || current.terminal) return;
  current.terminal = true;
  write({ entered: false });
  close();
  void send('fail', {
    ...common(), classification, stage: failedStage, reason, http_status: httpStatus || undefined, elapsed_ms: elapsed(),
  });
}

/** The routed shell has mounted. After a short settle period the landing page counts as usable. */
export function journeyLanded() {
  if (!current || current.landed) return;
  const attempt = current;
  attempt.landed = true;
  stage('landing_rendered');
  setTimeout(async () => {
    if (current !== attempt) return;
    close();
    if (renderFailed && !attempt.terminal) {
      attempt.terminal = true;
      write({ entered: false });
      void send('fail', {
        ...common(), classification: 'APPLICATION_STARTUP_FAILURE', stage: 'landing', reason: 'RENDER_FAILED', elapsed_ms: elapsed(),
      });
      return;
    }
    if (attempt.terminal && !attempt.timedOut) return;
    attempt.terminal = true;
    // Failures that could not be sent earlier go first, so this entry marks them recovered.
    await flushPending();
    await send('arrived', { ...common(), landing_path: location.pathname, duration_ms: elapsed() });
    // Entry is complete whatever the report's outcome: monitoring never decides whether the user is in.
    write({ entered: true, redirects: 0 });
  }, SETTLE_MS);
}