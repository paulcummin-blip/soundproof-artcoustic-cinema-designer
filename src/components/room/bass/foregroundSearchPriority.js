// ADI and placement share CPU in this tab. Let active layouts finish and
// retain their evidence, but defer dispatch of further layouts until all
// foreground searches have exited, including cancellation and errors.
const pools = new Set();
let foregroundSearches = 0;
export function beginForegroundSearch() {
  foregroundSearches++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--foregroundSearches === 0) for (const resume of pools) resume();
  };
}

export const isForegroundSearchActive = () => foregroundSearches > 0;
export function onForegroundSearchIdle(resume) {
  pools.add(resume);
  return () => pools.delete(resume);
}
