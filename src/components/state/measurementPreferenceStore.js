// measurementPreferenceStore.js
//
// Project-level length-unit PREFERENCE (mm / cm / m). Presentation only.
//
// - Lives on the shared Project record (`measurement_unit`), never in a design
//   version's design_state and never in an engineering fingerprint. It is NOT
//   part of serializeProject, so autosave can never write, reset or overwrite it.
// - Written only by an explicit user selection, as a single-field Project update
//   that is skipped when the value is unchanged.
// - Projects with no saved value read as metres (legacy default).
// - The user's most recent explicit selection is their DEFAULT for NEW projects.
//   It is kept on the user's own profile (`default_measurement_unit`, written with
//   base44.auth.updateMe) so it follows them across sign-outs and devices. It is
//   independent of every project's own saved unit: changing it never rewrites an
//   existing project, and opening/hydrating a project never changes it.
// - If the shared project cannot be written by this user (e.g. a controlled /
//   shared project the user may not update directly), the choice is kept as a
//   local display preference for that project only. No edit-authority path is
//   bypassed and no geometry is touched.

// ADI-INT-01A. The designer's MEASUREMENT SYSTEM (metric / imperial) is a
// personal preference held by the existing international preference authority
// (AdiLocalePreference via adiInternational) and enforced there against the
// account's commercial territory. It is cached on this device only so the first
// paint uses the last known system, and it never reaches a Project record, a
// design version or an engineering fingerprint. Switching it changes display
// and entry only: no geometry, no save, no recalculation.

import { useSyncExternalStore } from "react";
import { invalidateProjectRead } from "@/components/state/projectReadCache";
import {
  DEFAULT_MEASUREMENT_UNIT,
  isMeasurementUnit,
  resolveDisplayUnit,
} from "@/components/utils/measurementUnits";

const LAST_USED_KEY = "soundproof.measurementUnit.lastUsed";
const SYSTEM_KEY = "soundproof.measurementSystem";
const POLICY_KEY = "soundproof.measurementPolicy";
const OWNER_KEY = "soundproof.measurementPolicy.owner"; // the person and account the cached copy belongs to
const CONFIRMED_KEY = "soundproof.measurementPolicy.confirmed"; // sessionStorage: read once per session
const localKey = (projectId) => `soundproof.measurementUnit.project.${projectId}`;

const METRIC = "metric";
const IMPERIAL = "imperial";

const byProject = new Map(); // projectId -> metric sub-unit (mm / cm / m)
let userDefault; // undefined until the user's profile has been read
let userChoseThisSession = false; // an explicit selection beats a late profile read
let system = null; // resolved personal measurement system
let policy = null; // resolved territory measurement policy from the server
const listeners = new Set();
let version = 0;

const emit = () => {
  version += 1;
  listeners.forEach((l) => l());
};

const readLocal = (key) => {
  try { return window.localStorage.getItem(key); } catch { return null; }
};
const writeLocal = (key, value) => {
  try { window.localStorage.setItem(key, value); } catch { /* storage unavailable */ }
};

/**
 * The territory measurement policy last confirmed by the server. Until it
 * arrives the cached copy applies, and with neither, metric only.
 */
export function getMeasurementPolicy() {
  if (policy) return policy;
  const raw = readLocal(POLICY_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The designer's effective measurement system. A system the confirmed territory
 * policy does not permit can never be read, even from a stale cache or an old
 * saved preference.
 */
export function getMeasurementSystem() {
  const stored = system === METRIC || system === IMPERIAL ? system : readLocal(SYSTEM_KEY);
  const value = stored === IMPERIAL ? IMPERIAL : METRIC;
  // Without a server-confirmed policy, metric only.
  return value === IMPERIAL && getMeasurementPolicy()?.systems?.includes(IMPERIAL) ? IMPERIAL : METRIC;
}

/** Whether imperial entry and display are available to this designer. */
export function isImperialMeasurementAvailable() {
  return getMeasurementSystem() === IMPERIAL;
}

/**
 * Apply the server-confirmed measurement preference and territory policy.
 * Never writes a Project, a design version or an engineering fingerprint.
 */
export function hydrateMeasurementPreferences({ units, measurement } = {}) {
  const nextPolicy = measurement && typeof measurement === "object" ? measurement : null;
  const systems = Array.isArray(nextPolicy?.systems) ? nextPolicy.systems : null;
  const candidate = units === IMPERIAL ? IMPERIAL : units === METRIC ? METRIC : null;
  let resolved;
  if (candidate && systems?.includes(candidate)) resolved = candidate;
  else if (systems?.includes(IMPERIAL) && nextPolicy?.default === IMPERIAL) resolved = IMPERIAL;
  else resolved = METRIC;

  const changed = resolved !== system || JSON.stringify(nextPolicy) !== JSON.stringify(policy);
  system = resolved;
  policy = nextPolicy;
  writeLocal(SYSTEM_KEY, resolved);
  if (nextPolicy) writeLocal(POLICY_KEY, JSON.stringify(nextPolicy));
  if (changed) emit();
  return resolved;
}

/**
 * Read the designer's measurement preference and territory policy once per
 * session. Failure leaves the cached policy in place and never blocks the app.
 *
 * `owner` identifies the signed-in person and account. A copy cached on this
 * device for anyone else is discarded before the read, so one account's
 * territory can never decide what another account sees.
 */
export async function loadMeasurementPreferences(owner) {
  if (!owner) return null;
  if (readLocal(OWNER_KEY) !== owner) {
    system = null;
    policy = null;
    try {
      [SYSTEM_KEY, POLICY_KEY].forEach((key) => window.localStorage.removeItem(key));
      window.sessionStorage.removeItem(CONFIRMED_KEY);
    } catch { /* storage unavailable */ }
    writeLocal(OWNER_KEY, owner);
    emit();
  }
  try {
    if (window.sessionStorage.getItem(CONFIRMED_KEY) === owner && getMeasurementPolicy()) return getMeasurementSystem();
  } catch { /* storage unavailable: read it again */ }
  try {
    const { base44 } = await import("@/api/base44Client");
    // Optional: the design is fully usable in metric while this is unanswered.
    const outcome = await base44.functions.invokeOptional("adiInternational", { action: "read" });
    const data = outcome?.response?.data;
    if (!data?.measurement || readLocal(OWNER_KEY) !== owner) return null;
    const resolved = hydrateMeasurementPreferences({ units: data.effective?.units, measurement: data.measurement });
    try { window.sessionStorage.setItem(CONFIRMED_KEY, owner); } catch { /* storage unavailable */ }
    return resolved;
  } catch {
    return null;
  }
}

/** Unit for a project: the personal system, else the project's metric sub-unit. */
export function getProjectMeasurementUnit(projectId) {
  const metricUnit = !projectId
    ? DEFAULT_MEASUREMENT_UNIT
    : byProject.get(projectId) || DEFAULT_MEASUREMENT_UNIT;
  return resolveDisplayUnit({ system: getMeasurementSystem(), metricUnit });
}

/** The display unit for a saved metric sub-unit, honouring the personal system. */
export function effectiveMeasurementUnit(metricUnit) {
  return resolveDisplayUnit({
    system: getMeasurementSystem(),
    metricUnit: isMeasurementUnit(metricUnit) ? metricUnit : DEFAULT_MEASUREMENT_UNIT,
  });
}

/**
 * The user's default for NEW projects: their profile value once loaded (metres
 * when they have none); until then the last value cached on this device.
 */
export function getLastUsedMeasurementUnit() {
  const metricUnit = userDefault !== undefined
    ? userDefault
    : (() => {
        const v = readLocal(LAST_USED_KEY);
        return isMeasurementUnit(v) ? v : DEFAULT_MEASUREMENT_UNIT;
      })();
  return resolveDisplayUnit({ system: getMeasurementSystem(), metricUnit });
}

/** Apply the user's saved default (from their profile). Never writes anything. */
export function hydrateUserDefaultMeasurementUnit(saved) {
  if (userChoseThisSession) return;
  userDefault = isMeasurementUnit(saved) ? saved : DEFAULT_MEASUREMENT_UNIT;
  writeLocal(LAST_USED_KEY, userDefault);
}

/** Read the signed-in user's profile and apply their saved default. */
export async function loadUserDefaultMeasurementUnit() {
  userChoseThisSession = false;
  userDefault = undefined;
  try {
    const { base44 } = await import("@/api/base44Client");
    const me = await base44.auth.me();
    hydrateUserDefaultMeasurementUnit(me?.default_measurement_unit);
  } catch { /* profile unavailable: the device cache / metres still apply */ }
}

/**
 * Restore the preference from a loaded Project record. The saved project value
 * wins; a local display fallback (only ever written when a shared write was
 * refused) is used next; otherwise metres. Never writes anything.
 */
export function hydrateProjectMeasurementUnit(projectId, savedValue) {
  if (!projectId) return;
  let next = DEFAULT_MEASUREMENT_UNIT;
  if (isMeasurementUnit(savedValue)) {
    next = savedValue;
  } else {
    const local = readLocal(localKey(projectId));
    if (isMeasurementUnit(local)) next = local;
  }
  if (byProject.get(projectId) !== next) {
    byProject.set(projectId, next);
    emit();
  }
}

/**
 * Explicit user selection for an open project. Updates the display
 * immediately, remembers it for new projects, and saves it to the Project only
 * when it actually changed.
 */
export async function setProjectMeasurementUnit(projectId, unit) {
  if (!projectId || !isMeasurementUnit(unit)) return { saved: false };
  const previous = getProjectMeasurementUnit(projectId);
  rememberMeasurementUnitForNewProjects(unit); // explicit selection: update the user's default
  // Unchanged only when the value is already on the Project: a choice that was
  // kept as a local-only fallback (its write failed) is retried, not skipped.
  if (previous === unit && readLocal(localKey(projectId)) !== unit) return { saved: true, unchanged: true };
  byProject.set(projectId, unit);
  emit();
  try {
    // Loaded on demand: hydration (read-only) must not depend on the client.
    // The SDK client is used directly: a dynamic import of the legacy
    // "@/entities/Project" shim yields an undefined `Project` (its named export
    // is lost in the module interop), which silently sent every save down the
    // local-only fallback below.
    const { base44 } = await import("@/api/base44Client");
    await base44.entities.Project.update(projectId, { measurement_unit: unit });
    invalidateProjectRead(projectId);
    try { window.localStorage.removeItem(localKey(projectId)); } catch { /* ignore */ }
    return { saved: true };
  } catch {
    // Shared write not permitted/available: keep as a local display preference.
    writeLocal(localKey(projectId), unit);
    return { saved: false, localOnly: true };
  }
}

/**
 * Explicit selection by the user: make it their default for future new projects
 * and save it to their profile when it differs from the current default.
 */
export async function rememberMeasurementUnitForNewProjects(unit) {
  if (!isMeasurementUnit(unit)) return { saved: false };
  userChoseThisSession = true;
  const changed = userDefault === undefined || userDefault !== unit;
  userDefault = unit;
  writeLocal(LAST_USED_KEY, unit);
  if (!changed) return { saved: true, unchanged: true };
  try {
    const { base44 } = await import("@/api/base44Client");
    await base44.auth.updateMe({ default_measurement_unit: unit });
    return { saved: true };
  } catch {
    return { saved: false }; // device cache still holds it; retried on the next selection
  }
}

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const getVersion = () => version;

/** Re-render subscribers when any project's unit changes. */
export function useMeasurementPreferenceVersion() {
  return useSyncExternalStore(subscribe, getVersion, getVersion);
}