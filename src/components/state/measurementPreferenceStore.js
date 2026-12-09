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
// - The most recent explicit selection seeds the next NEW project.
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

/** Most recent explicit selection, used to seed NEW projects. */
export function getLastUsedMeasurementUnit() {
  const v = readLocal(LAST_USED_KEY);
  return isMeasurementUnit(v) ? v : DEFAULT_MEASUREMENT_UNIT;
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
  writeLocal(LAST_USED_KEY, unit);
  if (previous === unit) return { saved: true, unchanged: true };
  byProject.set(projectId, unit);
  emit();
  try {
    // Loaded on demand: hydration (read-only) must not depend on the entity client.
    const { Project } = await import("@/entities/Project");
    await Project.update(projectId, { measurement_unit: unit });
    invalidateProjectRead(projectId);
    try { window.localStorage.removeItem(localKey(projectId)); } catch { /* ignore */ }
    return { saved: true };
  } catch {
    // Shared write not permitted/available: keep as a local display preference.
    writeLocal(localKey(projectId), unit);
    return { saved: false, localOnly: true };
  }
}

/** Remember a selection made while creating a new project. */
export function rememberMeasurementUnitForNewProjects(unit) {
  if (isMeasurementUnit(unit)) writeLocal(LAST_USED_KEY, unit);
}

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const getVersion = () => version;

/** Re-render subscribers when any project's unit changes. */
export function useMeasurementPreferenceVersion() {
  return useSyncExternalStore(subscribe, getVersion, getVersion);
}