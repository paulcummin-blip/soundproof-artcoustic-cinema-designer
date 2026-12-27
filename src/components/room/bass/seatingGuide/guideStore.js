import { useCallback, useSyncExternalStore } from 'react';
import { useActiveProjectId } from '@/components/state/project-session';

// The ONE authority for the Bass Seating Guide's view settings, read by the
// Overlays menu, the plan and the Seating Layout panel. A per-project browser
// preference only: never part of a saved design, report or engineering result.
const STORAGE_KEY = 'b44_bass_guide_settings_v1';
const DEFAULTS = Object.freeze({ enabled: false, quantity: 2, range: 'standard' });
const listeners = new Set();
let all = null;

function load() {
  if (all) return all;
  try { all = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY)) || {}; } catch { all = {}; }
  return all;
}
const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener); };

function write(project, patch) {
  load()[project] = { ...DEFAULTS, ...load()[project], ...patch };
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(all)); } catch { /* storage full or blocked */ }
  listeners.forEach(listener => listener());
}

export function useGuideSettings() {
  const project = useActiveProjectId() || 'free';
  const read = () => load()[project] || DEFAULTS;
  const settings = useSyncExternalStore(subscribe, read, read);
  const update = useCallback(patch => write(project, patch), [project]);
  return [settings, update];
}

export function useGuideRange() {
  const [{ range }, update] = useGuideSettings();
  return [range, useCallback(next => update({ range: next }), [update])];
}