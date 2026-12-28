import { useCallback, useState, useSyncExternalStore } from 'react';
import { useActiveProjectId } from '@/components/state/project-session';

// The ONE authority for the Bass Seating Guide's view settings, read by the
// Overlays menu, the plan and the Seating Layout panel. A per-project browser
// preference only: never part of a saved design, report or engineering result.
const LEGACY_STORAGE_KEY = 'b44_bass_guide_settings_v1';
const STORAGE_KEY = 'b44_bass_guide_settings_v2';
const DEFAULTS = Object.freeze({ enabled: false, quantity: 2, range: 'focus' });
const listeners = new Set();
let all = null;

// v1 wrote the then-default 20–120 Hz into every saved preference. It cannot
// distinguish that inherited default from a deliberate choice. Reset only the
// legacy range once; v2 remembers any subsequent explicit selection.
export function readGuideSettings(storage) {
  try {
    const saved = storage?.getItem(STORAGE_KEY);
    if (saved != null) return JSON.parse(saved) || {};
    const legacy = JSON.parse(storage?.getItem(LEGACY_STORAGE_KEY) || '{}') || {};
    const migrated = Object.fromEntries(Object.entries(legacy).map(([project, settings]) =>
      [project, { ...DEFAULTS, ...settings, range: DEFAULTS.range }]));
    try { storage?.setItem(STORAGE_KEY, JSON.stringify(migrated)); } catch { /* storage blocked */ }
    return migrated;
  } catch { return {}; }
}

function load() {
  if (all) return all;
  try { all = readGuideSettings(globalThis.localStorage); } catch { all = {}; }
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

// SEAT-11A: the layouts the plan's one calculation supports, shown by the panel.
// In memory only.
let layouts = null;
export function publishGuideLayouts(json) {
  if (layouts === json) return;
  layouts = json;
  listeners.forEach(listener => listener());
}
export function useGuideLayouts() {
  const json = useSyncExternalStore(subscribe, () => layouts, () => layouts);
  return json ? JSON.parse(json) : null;
}

// Whether the Seating Layout section is open: one browser preference, separate
// from the overlay being on.
const EXPANDED_KEY = 'b44_bass_guide_expanded_v1';

export function useGuideExpanded() {
  const [expanded, setExpanded] = useState(() => {
    try { return globalThis.localStorage?.getItem(EXPANDED_KEY) !== '0'; } catch { return true; }
  });
  const toggle = useCallback(() => setExpanded(open => {
    try { globalThis.localStorage?.setItem(EXPANDED_KEY, open ? '0' : '1'); } catch { /* storage full or blocked */ }
    return !open;
  }), []);
  return [expanded, toggle];
}

export function useGuideRange() {
  const [{ range }, update] = useGuideSettings();
  return [range, useCallback(next => update({ range: next }), [update])];
}