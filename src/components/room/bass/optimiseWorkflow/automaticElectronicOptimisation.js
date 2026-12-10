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
//   • which physical designs were calculated in this session (restored designs
//     are never optimised just because they were opened);
//   • which design+target keys already had their one automatic run (so a
//     cancelled, failed or completed run is never silently repeated).
// ---------------------------------------------------------------------------

import { canReuseCurrentBaselineForOptimiser } from "./retestPreflightAuthority.js";

const MAX_KEYS = 12;
const sessionDesigns = new Map(); // scope -> Set(baseDesignFingerprint)
const claimed = new Map();        // scope -> string[] of run keys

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

/** One automatic run per design+target per session. Returns true when claimed. */
export function claimAutomaticElectronicRun(projectId, versionId, key) {
  if (!key) return false;
  const scope = scopeOf(projectId, versionId);
  const keys = claimed.get(scope) || [];
  if (keys.includes(key)) return false;
  keys.push(key);
  while (keys.length > MAX_KEYS) keys.shift();
  claimed.set(scope, keys);
  return true;
}

export function resetAutomaticElectronicSession() {
  sessionDesigns.clear();
  claimed.clear();
}

/**
 * @returns {{ run: boolean, reason: string, key: string|null }}
 */
export function decideAutomaticElectronicRun({
  projectId, versionId, shared, readOnly, bassActionDisabled, hasCanonicalInstances,
  workflowBusy, recoveryBusy, v2Busy, heavyActionRunning, stage2Updating,
  userQuiet, isDragging,
} = {}) {
  if (readOnly || bassActionDisabled || !hasCanonicalInstances) return { run: false, reason: "not_permitted", key: null };
  if (workflowBusy || recoveryBusy || v2Busy || shared?.calculationInProgress === true) return { run: false, reason: "busy", key: null };
  if (heavyActionRunning || stage2Updating) return { run: false, reason: "higher_priority_work", key: null };
  if (isDragging || !userQuiet) return { run: false, reason: "user_interacting", key: null };
  // The selected result must be the current, authoritative, complete baseline.
  const baseline = canReuseCurrentBaselineForOptimiser(shared);
  if (!baseline.reuse) return { run: false, reason: `baseline_${baseline.reason}`, key: null };
  const base = shared?.baseDesignFingerprint || null;
  const key = buildAutomaticElectronicKey(base, shared?.targetKey || null);
  if (!key) return { run: false, reason: "identity_unavailable", key: null };
  // Opening a saved design is a restoration, never an optimisation request.
  if (!isSessionBaseDesign(projectId, versionId, base)) return { run: false, reason: "restored_design", key: null };
  return { run: true, reason: "session_design_current", key };
}