// Local storage write guard.
//
// Browser local storage is a convenience copy, never authority. Replacing a large value
// with identical content still costs the browser a full database write, so callers ask
// this guard first. The guard reads the CURRENT stored value (a read, not a write) and
// compares it with what would be written. It keeps no cache of its own, so a record that
// another tab or a cleanup removed is always written again.

/**
 * True when the stored value already holds the content about to be written.
 * `startsWith` / `endsWith` let a caller exclude a volatile stamp (such as a save time)
 * from the comparison without parsing the stored value.
 */
export function isStoredContentUnchanged(key, { startsWith = '', endsWith = '', equals = null } = {}) {
  try {
    const current = window.localStorage.getItem(key);
    if (typeof current !== 'string') return false;
    if (equals !== null) return current === equals;
    return current.startsWith(startsWith) && current.endsWith(endsWith);
  } catch {
    return false;
  }
}

/**
 * Write a string unless the stored value is already identical.
 * Returns 'unchanged', 'written' or 'failed'.
 */
export function writeLocalUnlessUnchanged(key, value) {
  if (isStoredContentUnchanged(key, { equals: value })) return 'unchanged';
  try {
    window.localStorage.setItem(key, value);
    return 'written';
  } catch {
    return 'failed';
  }
}