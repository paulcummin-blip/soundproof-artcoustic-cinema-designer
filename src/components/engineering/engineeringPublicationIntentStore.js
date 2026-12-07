/**
 * engineeringPublicationIntentStore
 * ---------------------------------
 * ADI-ARCH-01 Gate 1. Records that a version has a GENUINE reason to publish:
 * a design save that actually wrote a changed design, a bass calculation that
 * actually wrote a new durable result, or an explicit publication request.
 *
 * A passive reopen, editing acquisition, read retry or derived-state drift
 * records nothing here, so the automatic publication path cannot publish over a
 * verified durable publication for an unchanged saved design.
 *
 * Plain module, no React and no entity access. Session-first with a small
 * localStorage mirror so an unfinished publication is retried after a refresh.
 */

const STORAGE_KEY = 'b44_engineering_publication_intent_v1';
const intents = new Map();
let hydrated = false;

const keyOf = (projectId, versionId) => (projectId && versionId ? `${projectId}::${versionId}` : null);

function storage() {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
}

function persist() {
  const store = storage();
  if (!store) return;
  try {
    const snapshot = {};
    intents.forEach((value, key) => { snapshot[key] = value; });
    store.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch { /* the in-memory record stands */ }
}

function hydrate() {
  if (hydrated) return;
  hydrated = true;
  const store = storage();
  if (!store) return;
  try {
    const parsed = JSON.parse(store.getItem(STORAGE_KEY) || 'null');
    Object.entries(parsed || {}).forEach(([key, value]) => {
      if (value && typeof value === 'object' && Number.isFinite(value.at)) intents.set(key, value);
    });
  } catch { /* unreadable storage starts empty */ }
}

export function markEngineeringPublicationIntent(projectId, versionId, reason, at = Date.now()) {
  const key = keyOf(projectId, versionId);
  if (!key) return;
  hydrate();
  intents.set(key, { reason: String(reason || 'unspecified'), at });
  persist();
}

export function readEngineeringPublicationIntent(projectId, versionId) {
  const key = keyOf(projectId, versionId);
  if (!key) return null;
  hydrate();
  return intents.get(key) || null;
}

/** Clear only intent recorded at or before `upTo`, so a newer edit is never lost. */
export function clearEngineeringPublicationIntent(projectId, versionId, upTo = Date.now()) {
  const key = keyOf(projectId, versionId);
  if (!key) return;
  hydrate();
  const current = intents.get(key);
  if (current && current.at <= upTo) {
    intents.delete(key);
    persist();
  }
}

export function _resetEngineeringPublicationIntentForTest() {
  intents.clear();
  hydrated = true;
}