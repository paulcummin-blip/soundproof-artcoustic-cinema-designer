// alternativeResultCache.js — bounded, memory-only store for prepared ADI
// alternatives (other subwoofer models / performance objectives).
//
// Not a second persistence architecture: nothing here is written to
// localStorage, the database or the P14 target bank. Entries are compact
// contracts that already passed the production readiness gate, kept only so the
// existing cache-hit publication path can reuse one when the designer selects
// that product. Bounded (LRU), scoped to a project version and discarded when
// the baseline design moves on.

// Sized to the plan (two alternative models x the selected objective plus two more
// objectives each). A stored compact contract measured 0.6-1.9 MB serialised
// (median 0.9 MB) in Production target banks, so the bound is kept tight: at most
// six entries, about 5-6 MB serialised at the median and 11 MB at the largest.
export const ALTERNATIVE_CACHE_MAX_ENTRIES = 6;
export const ALTERNATIVE_CACHE_MAX_PER_MODEL = 3;

const entries = new Map(); // key -> { key, scope, modelKey, targetKey, baseDesignFingerprint, contract, limited, touchedAt, storedAt }
let revision = 0;
const listeners = new Set();

const scopeOf = (projectId, versionId) => `${projectId || "free"}::${versionId || "free"}`;
const keyOf = (projectId, versionId, baseDesignFingerprint, targetKey) =>
  `${scopeOf(projectId, versionId)}::${baseDesignFingerprint}::${targetKey}`;
const bump = () => { revision += 1; listeners.forEach((listener) => { try { listener(); } catch { /* non-fatal */ } }); };
let clock = 0;
const tick = () => { clock += 1; return clock; };

function drop(key) {
  const entry = entries.get(key);
  if (!entry) return false;
  entry.contract = null; // release the large arrays immediately
  entries.delete(key);
  return true;
}

function enforceBounds(scope, modelKey) {
  const evictOldest = (predicate) => {
    let oldest = null;
    for (const entry of entries.values()) {
      if (predicate(entry) && (!oldest || entry.touchedAt < oldest.touchedAt)) oldest = entry;
    }
    if (oldest) drop(oldest.key);
    return !!oldest;
  };
  while ([...entries.values()].filter((e) => e.modelKey === modelKey && e.scope === scope).length > ALTERNATIVE_CACHE_MAX_PER_MODEL) {
    if (!evictOldest((e) => e.modelKey === modelKey && e.scope === scope)) break;
  }
  while (entries.size > ALTERNATIVE_CACHE_MAX_ENTRIES) {
    if (!evictOldest(() => true)) break;
  }
}

export function setAlternativeResult({ projectId, versionId, baseDesignFingerprint, targetKey, modelKey, contract, limited = false }) {
  if (!baseDesignFingerprint || !targetKey || !modelKey || !contract) return false;
  const key = keyOf(projectId, versionId, baseDesignFingerprint, targetKey);
  const scope = scopeOf(projectId, versionId);
  drop(key);
  entries.set(key, { key, scope, modelKey, targetKey, baseDesignFingerprint, contract, limited, touchedAt: tick(), storedAt: Date.now() });
  enforceBounds(scope, modelKey);
  bump();
  return entries.has(key);
}

export function getAlternativeResult(projectId, versionId, baseDesignFingerprint, targetKey) {
  const entry = entries.get(keyOf(projectId, versionId, baseDesignFingerprint, targetKey));
  if (!entry) return null;
  entry.touchedAt = tick();
  return entry;
}

export const hasAlternativeResult = (projectId, versionId, baseDesignFingerprint, targetKey) =>
  entries.has(keyOf(projectId, versionId, baseDesignFingerprint, targetKey));

/** Read-only view for status/diagnostics: never exposes the contract arrays. */
export function listAlternativeSummaries(projectId, versionId) {
  const scope = scopeOf(projectId, versionId);
  return [...entries.values()].filter((e) => e.scope === scope)
    .map(({ modelKey, targetKey, baseDesignFingerprint, limited, storedAt }) => ({ modelKey, targetKey, baseDesignFingerprint, limited, storedAt }));
}

/** Discard everything in a scope not belonging to one of the live alternative identities. */
export function retainOnlyAlternativeIdentities(projectId, versionId, liveBaseDesignFingerprints) {
  const scope = scopeOf(projectId, versionId);
  const live = new Set(liveBaseDesignFingerprints || []);
  let released = 0;
  for (const entry of [...entries.values()]) {
    if (entry.scope === scope && !live.has(entry.baseDesignFingerprint) && drop(entry.key)) released += 1;
  }
  if (released) bump();
  return released;
}

export function clearAlternativeResults(projectId = null, versionId = null) {
  const scope = projectId == null ? null : scopeOf(projectId, versionId);
  let released = 0;
  for (const entry of [...entries.values()]) {
    if ((scope == null || entry.scope === scope) && drop(entry.key)) released += 1;
  }
  if (released) bump();
  return released;
}

export const alternativeCacheSize = () => entries.size;
export const alternativeCacheRevision = () => revision;
export function subscribeAlternativeResults(listener) { listeners.add(listener); return () => listeners.delete(listener); }

// Keep only the last two foreground choices in the mounted editor. References
// only, no copies, speculation, network or storage. The normal admission and
// target publication checks still run on a hit.
export function recentComparisons() {
  let recent = [];
  return {
    remember(base, target, key, contract) {
      if (!base || !target || !key || contract?.job?.resultFingerprint !== key
          || contract?.fingerprints?.baseDesign !== base) return;
      recent = [{base,target,key,contract},...recent.filter(item=>item.base!==base)].slice(0,2);
    },
    find(base,target,key) {
      const entry=recent.find(item=>item.base===base && item.target===target && item.key===key);
      return entry?.contract?.job?.resultFingerprint===key && entry?.contract?.fingerprints?.baseDesign===base
        ? entry?.contract || null : null;
    },
  };
}

export function selectedPreparedProduct(entry, project, version, key, selected, editable) {
  return !!entry && !!key && !!editable && entry.key === key && entry.project === project
    && entry.version === version && selected === key;
}
