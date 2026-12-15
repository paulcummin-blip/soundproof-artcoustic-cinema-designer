// Retention for the Design Review handoff cache in browser local storage.
//
// Each handoff entry is a derived transport copy of a version's settled engineering
// result. The authoritative result is the published engineering held with the saved
// version on the server; a handoff entry is rebuilt whenever that version is opened in
// the Room Designer, and a missing entry makes readers fail closed to that authority.
// That is the only reason an entry may be retired, and only under these protections:
//
//   * the entry just written (the active working design) is never retired;
//   * an entry for a version that still has a browser recovery copy (unsaved design
//     changes or an unresolved recovery) is never retired;
//   * only handoff entries are ever considered: recovery copies and every other key
//     are never read, modified or removed here.
//
// The cache is kept to the most recently published entries rather than being cleared.

export const HANDOFF_STORAGE_PREFIX = 'soundproof:design-review-handoff:v2:';
export const HANDOFF_RETAINED_ENTRIES = 12;
const RECOVERY_COPY_PREFIX = 'b44_roomdesigner_autosave_v3:';

// publishedAt is the last field of a newly written entry and an early field of an older
// one, so it is read from the ends of the stored text without parsing the large value.
export function readStoredPublishedAt(raw) {
  if (typeof raw !== 'string') return 0;
  const tail = raw.slice(-48).match(/"publishedAt":(\d+)\}$/);
  if (tail) return Number(tail[1]);
  const head = raw.slice(0, 400).match(/"publishedAt":(\d+)/);
  return head ? Number(head[1]) : 0;
}

function versionIdOfKey(key) {
  const tail = key.slice(HANDOFF_STORAGE_PREFIX.length);
  const at = tail.indexOf('::');
  return at < 0 ? '' : tail.slice(at + 2);
}

/**
 * Retire the oldest handoff entries beyond the retained count.
 * Returns the keys removed. Never throws.
 */
export function pruneHandoffCache(protectedKey, { storage, limit = HANDOFF_RETAINED_ENTRIES, incomingChars = 0, budget = Infinity } = {}) {
  const removed = [];
  try {
    const store = storage || window.localStorage;
    const entries = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key && key.startsWith(HANDOFF_STORAGE_PREFIX)) entries.push(key);
    }
    // Reserve space before a large setItem, including replacement of an
    // existing version. Recovery records and the active handoff are excluded.
    let chars = incomingChars;
    if(Number.isFinite(budget)) for(const key of entries) {
      if(key!==protectedKey || !incomingChars)chars+=key.length+(store.getItem(key)?.length||0);
    }
    if (entries.length <= limit && chars <= budget) return removed;

    const candidates = entries
      .filter((key) => key !== protectedKey)
      .filter((key) => {
        const versionId = versionIdOfKey(key);
        // A version with a recovery copy may hold unsaved work: its handoff is kept.
        return !versionId || store.getItem(`${RECOVERY_COPY_PREFIX}${versionId}`) === null;
      })
      .map((key) => ({ key, publishedAt: readStoredPublishedAt(store.getItem(key)) }))
      .sort((a, b) => a.publishedAt - b.publishedAt);

    let excess = entries.length - limit;
    for (const { key } of candidates) {
      if (excess <= 0 && chars <= budget) break;
      chars-=key.length+(store.getItem(key)?.length||0);
      store.removeItem(key);
      removed.push(key);
      excess -= 1;
    }
  } catch {
    // Retention is housekeeping only; a failure leaves every entry in place.
  }
  return removed;
}