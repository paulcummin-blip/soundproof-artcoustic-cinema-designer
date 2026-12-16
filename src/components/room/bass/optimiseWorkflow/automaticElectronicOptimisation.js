// automaticElectronicOptimisation.js
// ---------------------------------------------------------------------------
// ADI Stage B — when does the EXISTING calibration-only optimisation run on its
// own, so the optimised prediction is the ordinary engineering result?
//
// It starts the existing workflow (handleStart → resolveCalibrationAutoApply):
// gain, delay, polarity, phase and EQ within the existing damage / headroom /
// human-calibration rules. That workflow never moves subwoofers, seating, RSP,
// other loudspeakers, products or seat priorities — physical changes stay
// "Recommended design changes" that need the designer's approval.
//
// Automatic work is tracked in memory. Deliberate cancellation also survives a tab reload:
//   • which physical designs were calculated in this session (a restored design
//     keeps its saved optimisation, and is optimised only when none was ever
//     completed for it);
//   • which design+target keys already had their one automatic run (so a
//     completed or designer-cancelled run is never repeated; an interrupted one is
//     recoverable, see the claim record below).
// ---------------------------------------------------------------------------

import { canReuseCurrentBaselineForOptimiser } from "./retestPreflightAuthority.js";

const MAX_KEYS = 12;
const sessionDesigns = new Map(); // scope -> Set(baseDesignFingerprint)

const scopeOf = (projectId, versionId) => `${projectId || ""}::${versionId || ""}`;

/** Record that this session calculated (or published for) a physical design. */
export function markSessionBaseDesign(projectId, versionId, baseDesignFingerprint) {
  if (!projectId || !versionId || !baseDesignFingerprint) return;
  const scope = scopeOf(projectId, versionId);
  const set = sessionDesigns.get(scope) || new Set();
  set.add(baseDesignFingerprint);
  while (set.size > MAX_KEYS) set.delete(set.values().next().value);
  sessionDesigns.set(scope, set);
}

export function isSessionBaseDesign(projectId, versionId, baseDesignFingerprint) {
  return !!sessionDesigns.get(scopeOf(projectId, versionId))?.has(baseDesignFingerprint);
}

export function buildAutomaticElectronicKey(baseDesignFingerprint, targetKey) {
  if (!baseDesignFingerprint || !targetKey) return null;
  return `${baseDesignFingerprint}|${targetKey}`;
}

// A claim is a two-phase record, never a bare "seen" flag:
//   in_flight → completed  (the workflow reached its own "complete" outcome)
//   in_flight → declined   (the designer pressed Cancel: never repeated)
//   in_flight → released   (unmount before start, interruption, error: may be
//                           claimed again, up to MAX_ATTEMPTS, so recovery is
//                           possible without an endless retry loop)
// A claim that merely started is therefore never recorded as completed, and a
// run that never finished can never permanently suppress the optimisation.
const MAX_ATTEMPTS = 2;
const runs = new Map(); // scope -> Map(key -> { state, attempts })

const runsOf = (scope) => {
  const m = runs.get(scope) || new Map();
  runs.set(scope, m);
  return m;
};

// Store only the designer's stop decision. Acoustic results and project records
// continue to use their existing persistence paths.
const CANCELLED_IN_TAB = "soundproof.adi.cancelled-electronic-runs.v1";
function cancelledInTab() {
  try {
    const keys = JSON.parse(globalThis.sessionStorage?.getItem(CANCELLED_IN_TAB) || "[]");
    return Array.isArray(keys) ? keys : [];
  } catch { return []; }
}
function setTabCancellation(scope, key, cancelled) {
  const identity = JSON.stringify([scope, key]);
  const keys = cancelledInTab().filter(item => item !== identity);
  if (cancelled) keys.push(identity);
  try {
    globalThis.sessionStorage?.setItem(CANCELLED_IN_TAB, JSON.stringify(keys.slice(-MAX_KEYS)));
  } catch { /* The in-memory claim still protects this session. */ }
}

/** Only an explicit retry can take over a deliberately cancelled claim. */
export function claimAutomaticElectronicRun(projectId, versionId, key, { retryCancelled = false } = {}) {
  if (!key) return false;
  const scope = scopeOf(projectId, versionId);
  const m = runsOf(scope);
  const rec = getAutomaticElectronicRunRecord(projectId, versionId, key);
  if (retryCancelled) {
    if (rec?.state !== "declined") return false;
    setTabCancellation(scope, key, false);
  } else if (rec && (rec.state !== "released" || rec.attempts >= MAX_ATTEMPTS)) {
    return false;
  }
  m.set(key, { state: "in_flight", retryCancelled, attempts: retryCancelled ? MAX_ATTEMPTS : (rec?.attempts || 0) + 1 });
  while (m.size > MAX_KEYS) m.delete(m.keys().next().value);
  return true;
}

// The retry owns the tuning it just applied. Its verified post-apply bass
// calculation is required, but cannot initiate a second electronic search.
// This scheduler record grants no plan-save or engineering authority.
export function reserveVerifiedRetryTuning(projectId, versionId, startBase, verifiedBase, target) {
  const records = runs.get(scopeOf(projectId, versionId));
  const started = records?.get(buildAutomaticElectronicKey(startBase, target));
  const key = buildAutomaticElectronicKey(verifiedBase, target);
  if (!started?.retryCancelled || started.state !== "in_flight" || !key || verifiedBase === startBase) return;
  const existing = getAutomaticElectronicRunRecord(projectId, versionId, key);
  if (existing && existing.state !== "released") return;
  records.set(key, { state: "assessed_by_retry", attempts: started.attempts });
  while (records.size > MAX_KEYS) records.delete(records.keys().next().value);
}

// The canonical solve after applying DSP creates a new base key. Only after
// both the verified settings and their exact plan have been acknowledged may
// the originating manual or automatic search cover that resulting key. Scheduling
// only — this never supplies engineering authority or prevents manual re-test.
export function completeAppliedAutomaticRun(projectId, versionId, startBase, verifiedBase, target,
  { receipt, runId, currentFingerprint, resultFingerprint, currentTarget, manual = false }) {
  const startKey = buildAutomaticElectronicKey(startBase, target);
  const started = getAutomaticElectronicRunRecord(projectId, versionId, startKey);
  const key = buildAutomaticElectronicKey(verifiedBase, target);
  // A Run Again click deliberately bypasses the automatic claim. Never take
  // over a concurrent search or undo a cancellation on either key.
  if (!projectId || !versionId || !startKey || !key || !runId || !currentFingerprint || target !== currentTarget
      || (manual ? ["in_flight", "declined"].includes(started?.state) : started?.state !== "in_flight")
      || verifiedBase === startBase || receipt?.status !== "verified" || receipt.runId !== runId
      || receipt.resultFingerprint !== currentFingerprint || resultFingerprint !== currentFingerprint) return;
  const existing = getAutomaticElectronicRunRecord(projectId, versionId, key);
  if (existing && existing.state !== "released") return;
  const records = runsOf(scopeOf(projectId, versionId));
  records.set(key, { state: "completed", attempts: manual ? 1 : started.attempts });
  while (records.size > MAX_KEYS) records.delete(records.keys().next().value);
}

function settle(projectId, versionId, key, state) {
  const m = runs.get(scopeOf(projectId, versionId));
  const rec = m?.get(key);
  if (rec && rec.state === "in_flight") m.set(key, { ...rec, state });
}

/** Read-only view of an automatic run's claim record (state and attempts), or null. */
export function getAutomaticElectronicRunRecord(projectId, versionId, key) {
  if (!key) return null;
  const scope = scopeOf(projectId, versionId);
  const rec = runs.get(scope)?.get(key);
  if (rec) return { state: rec.state, attempts: rec.attempts };
  return cancelledInTab().includes(JSON.stringify([scope, key])) ? { state: "declined", attempts: 0 } : null;
}

export const AUTOMATIC_ELECTRONIC_MAX_ATTEMPTS = MAX_ATTEMPTS;

/** The workflow reached its own completed outcome (including "no beneficial change"). */
export const completeAutomaticElectronicRun = (p, v, key) => settle(p, v, key, "completed");
/** The run did not complete (unmount before start, interruption, error): it may be claimed again. */
export const releaseAutomaticElectronicRun = (p, v, key) => settle(p, v, key, "released");

/**
 * The run completed its analysis but its result cannot be saved because editing
 * authority is unavailable. The completed evidence is retained and the run is
 * never repeated by itself (a repeat would only attempt the same refused save).
 * It is neither a failure nor a designer cancellation.
 */
export const holdAutomaticElectronicRunForEditing = (p, v, key) => settle(p, v, key, "awaiting_editing");

/** The designer cancelled: any in-flight automatic run for this version is never repeated. */
export function declineAutomaticElectronicRuns(projectId, versionId) {
  const m = runs.get(scopeOf(projectId, versionId));
  if (!m) return;
  for (const [key, rec] of m) {
    if (rec.state !== "in_flight") continue;
    m.set(key, { ...rec, state: "declined" });
    setTabCancellation(scopeOf(projectId, versionId), key, true);
  }
}

export function resetAutomaticElectronicSession() {
  sessionDesigns.clear();
  runs.clear();
}

/**
 * @returns {{ run: boolean, reason: string, key: string|null }}
 */
export function decideAutomaticElectronicRun({
  projectId, versionId, shared, readOnly, bassActionDisabled, hasCanonicalInstances,
  workflowBusy, recoveryBusy, v2Busy, heavyActionRunning, stage2Updating,
  userQuiet, isDragging, electronicMissing = false, editingAvailable = true, retained = null,
} = {}) {
  if (readOnly || bassActionDisabled || !hasCanonicalInstances) return { run: false, reason: "not_permitted", key: null };
  // Without editing authority the result could not be saved: do not start a run
  // whose save would be refused. It starts by itself once authority is held.
  if (!editingAvailable) return { run: false, reason: "editing_unavailable", key: null };
  if (workflowBusy || recoveryBusy || v2Busy || shared?.calculationInProgress === true) return { run: false, reason: "busy", key: null };
  if (heavyActionRunning || stage2Updating) return { run: false, reason: "higher_priority_work", key: null };
  if (isDragging || !userQuiet) return { run: false, reason: "user_interacting", key: null };
  // The selected result must be the current, authoritative, complete baseline.
  const baseline = canReuseCurrentBaselineForOptimiser(shared);
  // A restored result that is current but was saved without the optimiser's
  // baseline evidence is completed by the workflow itself (it recalculates the
  // baseline first, then optimises); every other unusable baseline waits.
  const refreshableBaseline = baseline.reason === "missing_baseline_evidence" && electronicMissing === true;
  if (!baseline.reuse && !refreshableBaseline) return { run: false, reason: `baseline_${baseline.reason}`, key: null };
  const base = shared?.baseDesignFingerprint || null;
  const key = buildAutomaticElectronicKey(base, shared?.targetKey || null);
  if (!key) return { run: false, reason: "identity_unavailable", key: null };
  // Returning to an exact saved result isn't a new optimisation request.
  // A retained result with an interrupted save needs proof, never a new search.
  if (baseline.reuse && retained === "saved") return { run: false, reason: "saved_assessment", key };
  if (baseline.reuse && retained === "verify") return { run: false, reason: "verify_retained_plan", key };
  if (shared?.assessmentOnly === true) return { run: false, reason: "restored_assessment_only", key };
  // A design calculated in this session is optimised. A restored design keeps
  // its saved optimisation result; only when that optimisation was never
  // completed (none saved, or the saved one belongs to an earlier design) does
  // the same automatic run complete it. Its single claim below still applies,
  // so a completed, cancelled or failed run is never repeated by itself.
  if (isSessionBaseDesign(projectId, versionId, base)) return { run: true, reason: "session_design_current", key };
  if (electronicMissing === true) return { run: true, reason: "restored_design_incomplete", key };
  return { run: false, reason: "restored_design", key: null };
}

// A complete replacement identity supersedes a speculative search. Partial
// renders, panel activity and the subsequent application of DSP do not.
export function automaticSearchSuperseded(search, live) {
  if (!search?.key || !live?.cacheKey || live.scopeId !== search.projectId ||
      live.versionId !== search.versionId || !live.baseDesignFingerprint || !live.targetKey) return false;
  return search.key !== live.cacheKey && (search.base !== live.baseDesignFingerprint ||
    search.target !== live.targetKey);
}
