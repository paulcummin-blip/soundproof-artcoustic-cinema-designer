// stage2PlacementPersistence.js
// DB persistence for Stage 2 placement canonical evaluation cache.
// Separate from Stage 1 placement search, applied-layout canonical authority,
// and eight-target P14 cache.

import { engineeringEntity } from "@/components/state/engineeringEntityAccess";
import { bassDbFilter } from "../bassCacheKey";
import {
  STAGE2_CACHE_VERSION,
  STAGE2_RANKING_VERSION,
  STAGE2_CANONICAL_VERSION,
} from "./stage2Constants";
import { hasStage2ConfirmationCoverage } from "./stage2ConfirmationCoverage";

/**
 * Hydrate the Stage 2 placement cache from the database.
 * @param {string} projectId
 * @param {string} versionId
 * @returns {Promise<object|null>} persisted cache, or null if not found
 */
export async function hydrateStage2PlacementCache(projectId, versionId) {
  if (!projectId || !versionId) return null;
  try {
    // Only eligible rows (accepted, not pending, not quarantined) come back, newest
    // first. The newest is the default; the rest are alternates for validate-then-select.
    const records = await engineeringEntity("Stage2PlacementCache", projectId, versionId).filter(bassDbFilter(projectId, versionId), "-updated_date", 5);
    const list = (Array.isArray(records) ? records : []).filter(Boolean).map(mapStage2Record);
    if (!list.length) return null;
    return { ...list[0], alternates: list.slice(1) };
  } catch {
    return null;
  }
}

function mapStage2Record(record) {
  return {
    recordId: record.id,
    stage2_cache_version: record.stage2_cache_version,
    stage2_ranking_version: record.stage2_ranking_version,
    stage2_canonical_version: record.stage2_canonical_version,
    current_fingerprint: record.current_fingerprint,
    status: record.status,
    one_sub_result: record.one_sub_result || null,
    two_sub_result: record.two_sub_result || null,
    three_sub_result: record.three_sub_result || null,
    four_sub_result: record.four_sub_result || null,
    overall_best: record.overall_best || null,
    canonical_jobs_run: record.canonical_jobs_run || 0,
    total_runtime_ms: record.total_runtime_ms || 0,
    b_eligible: record.b_eligible || false,
    b_evaluated: record.b_evaluated || false,
    b_eligibility_reason: record.b_eligibility_reason || null,
    b_failed_candidates: record.b_failed_candidates || [],
    b_result: record.b_result || null,
    placement_fingerprint: record.placement_fingerprint || null,
    raw_transfers: record.raw_transfers || null,
  };
}

/**
 * SHARE-02R3: validate before selecting. A newer invalid eligible record must not
 * hide an older eligible one that is valid for the fingerprint. `isValid` is
 * isStage2CacheValid (confirmation fingerprint) or isRawTransferCacheValid
 * (placement fingerprint). With no valid candidate the newest is returned and
 * the existing workflow recalculates.
 */
export function selectStage2Candidate(hydrated, fingerprint, isValid = isStage2CacheValid) {
  if (!hydrated) return hydrated;
  const list = [hydrated, ...(Array.isArray(hydrated.alternates) ? hydrated.alternates : [])];
  return list.find((c) => isValid(c, fingerprint)) || hydrated;
}

/**
 * Check whether a hydrated cache is valid for the current fingerprint and versions.
 */
export function isStage2CacheValid(hydrated, fingerprint) {
  if (!hydrated || !fingerprint) return false;
  if (hydrated.stage2_cache_version !== STAGE2_CACHE_VERSION) return false;
  if (hydrated.stage2_ranking_version !== STAGE2_RANKING_VERSION) return false;
  if (hydrated.stage2_canonical_version !== STAGE2_CANONICAL_VERSION) return false;
  if (hydrated.current_fingerprint !== fingerprint) return false;
  if (hydrated.status !== "complete") return false;
  // Confirmation coverage safeguard: a saved result produced before the
  // front/rear coverage safeguard may have a side/mixed raw winner with no
  // front/rear canonical receipt (Room B: RP22_G winner, five G
  // confirmations, no RP22_F confirmation). Do not hydrate it as a fully
  // current recommendation. The hook falls through to a fresh schedule() that
  // reuses the cached raw transfers (no Stage 1 / physical placement rerun)
  // and re-runs the safeguard's confirmation set. See
  // stage2ConfirmationCoverage.js for the targeted-continuation limitation.
  if (!hasStage2ConfirmationCoverage(hydrated)) return false;
  return true;
}

/**
 * Check whether a hydrated raw transfer cache is valid for the current
 * placement fingerprint. Raw transfers survive P14 changes — they are only
 * invalidated by physics/source-model changes (placement fingerprint mismatch)
 * or a cache version bump. Returns false if the placement fingerprint does
 * not match, preventing stale/mixed old-new hydration.
 */
export function isRawTransferCacheValid(hydrated, placementFingerprint) {
  if (!hydrated || !placementFingerprint) return false;
  if (hydrated.stage2_cache_version !== STAGE2_CACHE_VERSION) return false;
  if (hydrated.placement_fingerprint !== placementFingerprint) return false;
  if (!hydrated.raw_transfers || typeof hydrated.raw_transfers !== "object") return false;
  return true;
}

/**
 * Persist Stage 2 results and raw transfers to the database.
 * @param {string} projectId
 * @param {string} fingerprint — confirmation fingerprint (legacy combined)
 * @param {object} results — canonical results snapshot
 * @param {string|null} placementFingerprint — P14-independent placement fingerprint
 * @param {object|null} rawTransfers — { finalistId → rawTransfer } for the placement fingerprint
 * @param {string|null} existingRecordId
 */
export async function syncStage2PlacementCache(projectId, versionId, fingerprint, results, placementFingerprint, rawTransfers, existingRecordId) {
  if (!projectId || !versionId || !fingerprint || !results) return null;
  try {
    const payload = {
      ...bassDbFilter(projectId, versionId),
      stage2_cache_version: STAGE2_CACHE_VERSION,
      stage2_ranking_version: STAGE2_RANKING_VERSION,
      stage2_canonical_version: STAGE2_CANONICAL_VERSION,
      current_fingerprint: fingerprint,
      status: "complete",
      one_sub_result: results.one_sub_result || null,
      two_sub_result: results.two_sub_result || null,
      three_sub_result: results.three_sub_result || null,
      four_sub_result: results.four_sub_result || null,
      overall_best: results.overall_best || null,
      canonical_jobs_run: results.canonical_jobs_run || 0,
      total_runtime_ms: results.total_runtime_ms || 0,
      b_eligible: results.b_eligible || false,
      b_evaluated: results.b_evaluated || false,
      b_eligibility_reason: results.b_eligibility_reason || null,
      b_failed_candidates: results.b_failed_candidates || [],
      b_result: results.b_result || null,
      placement_fingerprint: placementFingerprint || null,
      raw_transfers: rawTransfers || null,
    };
    const cache = engineeringEntity("Stage2PlacementCache", projectId, versionId);
    if (existingRecordId) {
      await cache.update(existingRecordId, payload);
    } else {
      const records = await cache.filter(bassDbFilter(projectId, versionId), "-updated_date", 1);
      const record = Array.isArray(records) ? records[0] : null;
      if (record?.id) {
        await cache.update(record.id, payload);
      } else {
        await cache.create(payload);
      }
    }
    return payload;
  } catch {
    return null;
  }
}