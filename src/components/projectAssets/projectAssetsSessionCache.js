/**
 * HEALTH-14A: session cache and fetch policy for Project Assets.
 * Collapsed project cards make no asset requests. Records are fetched when a
 * section is expanded, reused for the page session, and dropped when an asset
 * of that project changes (the issued-export signal) or after a short TTL.
 */
import { subscribeIssuedExportStored } from '@/components/library/issuedExportSignal';

const TTL_MS = 5 * 60 * 1000;
const cache = new Map();

/** Cards (compact) only fetch once the user asks; other surfaces fetch eagerly. */
export function assetFetchPolicy({ compact = false, requested = false, alwaysLoad = false } = {}) {
  const eager = !compact || alwaysLoad;
  return { loadRecords: eager || requested, eagerCounts: eager };
}

export function readAssetsCache(projectId, now = Date.now()) {
  const hit = cache.get(String(projectId));
  if (!hit) return null;
  if (now - hit.at > TTL_MS) { cache.delete(String(projectId)); return null; }
  return hit.value;
}

export function writeAssetsCache(projectId, value, now = Date.now()) {
  if (projectId) cache.set(String(projectId), { at: now, value });
}

export function invalidateAssetsCache(projectId) {
  if (projectId) cache.delete(String(projectId));
}

export function clearAssetsCache() { cache.clear(); }

let subscribed = false;
export function ensureAssetsCacheInvalidation() {
  if (subscribed) return;
  subscribed = true;
  subscribeIssuedExportStored((projectId) => invalidateAssetsCache(projectId));
}