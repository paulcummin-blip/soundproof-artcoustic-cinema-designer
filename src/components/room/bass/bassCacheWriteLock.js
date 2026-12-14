// One version-scoped critical section for both writers of ProjectAnalysisCache.
// Web Locks also serialise same-origin browser tabs. Failures release the lock.
const chains = new Map();
// Publication first settles its own foreground write, then takes the same
// version lock. Do not let a speculative bank or standalone recommendation
// take that slot in between. No lock is held while awaiting a reservation.
const publications = new Map();
export function reserveBassPublication(key) {
  let group = publications.get(key);
  if (!group) {
    group = { count: 0 };
    group.done = new Promise(resolve => { group.resolve = resolve; });
    publications.set(key, group);
  }
  group.count++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--group.count === 0) {
      publications.delete(key);
      group.resolve();
    }
  };
}

export async function withBassCacheWriteLock(key, work, { background = false } = {}) {
  if (!background) return exclusive(key, work);
  const deferred = Symbol();
  for (;;) {
    const pending = publications.get(key);
    if (pending) { await pending.done; continue; }
    // A publication may have arrived while we waited for another writer.
    const result = await exclusive(key, () => publications.has(key) ? deferred : work());
    if (result !== deferred) return result;
  }
}

function exclusive(key, work) {
  if (typeof navigator !== 'undefined' && navigator.locks?.request)
    return navigator.locks.request('sound-proof-bass-cache:' + key, work);
  const next = (chains.get(key) || Promise.resolve()).catch(() => {}).then(work);
  chains.set(key, next.catch(() => {}));
  return next;
}
