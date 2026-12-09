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

import { useSyncExternalStore } from "react";
import { invalidateProjectRead } from "@/components/state/projectReadCache";
import {
  DEFAULT_MEASUREMENT_UNIT,
  isMeasurementUnit,
} from "@/components/utils/measurementUnits";

const LAST_USED_KEY = "soundproof.measurementUnit.lastUsed";
const localKey = (projectId) => `soundproof.measurementUnit.project.${projectId}`;

const byProject = new Map(); // projectId -> unit
let userDefault; // undefined until the user's profile has been read
let userChoseThisSession = false; // an explicit selection beats a late profile read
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

/** Unit for a project; metres when nothing has been saved. */
export function getProjectMeasurementUnit(projectId) {
  if (!projectId) return DEFAULT_MEASUREMENT_UNIT;
  return byProject.get(projectId) || DEFAULT_MEASUREMENT_UNIT;
}

/**
 * The user's default for NEW projects: their profile value once loaded (metres
 * when they have none); until then the last value cached on this device.
 */
export function getLastUsedMeasurementUnit() {
  if (userDefault !== undefined) return userDefault;
  const v = readLocal(LAST_USED_KEY);
  return isMeasurementUnit(v) ? v : DEFAULT_MEASUREMENT_UNIT;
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