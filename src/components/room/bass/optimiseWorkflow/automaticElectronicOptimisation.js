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
// This module is pure except for a small bounded in-memory session record:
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

/** Claim one automatic run for design+target. Returns true when this caller may start it. */
export function claimAutomaticElectronicRun(projectId, versionId, key) {
  if (!key) return false;
  const m = runsOf(scopeOf(projectId, versionId));
  const rec = m.get(key);
  if (rec && (rec.state === "in_flight" || rec.state === "completed" || rec.state === "declined")) return false;
  if (rec && rec.attempts >= MAX_ATTEMPTS) return false;
  m.set(key, { state: "in_flight", attempts: (rec?.attempts || 0) + 1 });
  while (m.size > MAX_KEYS) m.delete(m.keys().next().value);
  return true;
}

function settle(projectId, versionId, key, state) {
  const m = runs.get(scopeOf(projectId, versionId));
  const rec = m?.get(key);
  if (rec && rec.state === "in_flight") m.set(key, { ...rec, state });
}

/** Read-only view of an automatic run's claim record (state and attempts), or null. */
export function getAutomaticElectronicRunRecord(projectId, versionId, key) {
  if (!key) return null;
  const rec = runs.get(scopeOf(projectId, versionId))?.get(key);
  return rec ? { state: rec.state, attempts: rec.attempts } : null;
}

export const AUTOMATIC_ELECTRONIC_MAX_ATTEMPTS = MAX_ATTEMPTS;

/** The workflow reached its own completed outcome (including "no beneficial change"). */
export const completeAutomaticElectronicRun = (p, v, key) => settle(p, v, key, "completed");
/** The run did not complete (unmount before start, interruption, error): it may be claimed again. */
export const releaseAutomaticElectronicRun = (p, v, key) => settle(p, v, key, "released");

/** The designer cancelled: any in-flight automatic run for this version is never repeated. */
export function declineAutomaticElectronicRuns(projectId, versionId) {
  const m = runs.get(scopeOf(projectId, versionId));
  if (!m) return;
  for (const [key, rec] of m) if (rec.state === "in_flight") m.set(key, { ...rec, state: "declined" });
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
  userQuiet, isDragging, electronicMissing = false,
} = {}) {
  if (readOnly || bassActionDisabled || !hasCanonicalInstances) return { run: false, reason: "not_permitted", key: null };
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
  // A design calculated in this session is optimised. A restored design keeps
  // its saved optimisation result; only when that optimisation was never
  // completed (none saved, or the saved one belongs to an earlier design) does
  // the same automatic run complete it. Its single claim below still applies,
  // so a completed, cancelled or failed run is never repeated by itself.
  if (isSessionBaseDesign(projectId, versionId, base)) return { run: true, reason: "session_design_current", key };
  if (electronicMissing === true) return { run: true, reason: "restored_design_incomplete", key };
  return { run: false, reason: "restored_design", key: null };
}