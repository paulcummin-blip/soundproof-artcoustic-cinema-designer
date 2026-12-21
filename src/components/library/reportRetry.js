// Only a targeted retry retains the original captured composition object.
// Keep no cross-project/global raster keys. Discard on success or when the
// snapshot leaves memory. A new attempt never writes into an older cache.
const retained = new WeakMap();
export function beginReportRetry(snapshot, pages, signal) {
  if (!snapshot || snapshot.bodyClass !== 'client-report-printing') return null;
  const prior = retained.get(snapshot);
  const valid = prior && prior.html === snapshot.nodeHtml && prior.styles === snapshot.styles &&
    prior.count === pages.length && prior.selector === snapshot.pageSelector;
  const current = { html:snapshot.nodeHtml, styles:snapshot.styles, count:pages.length,
    selector:snapshot.pageSelector, drawings:valid ? new Map(prior.drawings) : new Map(), rasters:valid ? new Map(prior.rasters) : new Map() };
  retained.set(snapshot,current);
  return {
    drawings: current.drawings,
    get(index, signature) {
      const entry = current.rasters.get(index);
      return entry?.signature === signature ? entry.raster : null;
    },
    put(index, signature, raster) {
      if (!signal.aborted && raster?.dataUrl && retained.get(snapshot) === current)
        current.rasters.set(index, {signature,raster});
    },
    complete() {
      if (retained.get(snapshot) === current) retained.delete(snapshot);
    }
  };
}
