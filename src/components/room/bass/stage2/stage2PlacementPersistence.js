// stage2PlacementPersistence.js
// DB persistence for Stage 2 placement canonical evaluation cache.
// Separate from Stage 1 placement search, applied-layout canonical authority,
// and eight-target P14 cache.

import { engineeringEntity, readEngineeringEvidence } from "@/components/state/engineeringEntityAccess";
import { encodeEvidence, decodeEvidence, canCompressEvidence } from "./stage2EvidenceCodec";
import { bassDbFilter } from "../bassCacheKey";
import { extractBackendCode, extractHttpStatus } from "@/components/state/projectReadFailureMeta";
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
  return (await readStage2PlacementCache(projectId, versionId)).cache;
}

export async function readStage2PlacementCache(projectId, versionId) {
  if (!projectId || !versionId) return { status: "unavailable", cache: null };
  try {
    // Only eligible rows (accepted, not pending, not quarantined) come back, newest
    // first. The newest is the default; the rest are alternates for validate-then-select.
    const records = await engineeringEntity("Stage2PlacementCache", projectId, versionId).filter(bassDbFilter(projectId, versionId), "-updated_date", 5);
    // ADI-STORAGE-01: complete raw-transfer evidence is restored from private storage
    // (through the same authorised gateway) before hydration is reported done, so a
    // valid cache is reused without recalculating placement.
    const list = await Promise.all((Array.isArray(records) ? records : []).filter(Boolean).map(mapStage2Record)
      .map((record) => attachStage2Evidence(projectId, versionId, record)));
    if (!list.length) return { status: "missing", cache: null };
    return { status: "loaded", cache: { ...list[0], alternates: list.slice(1) } };
  } catch (error) {
    return { status: readFailureStatus(error), cache: null };
  }
}

// A record whose evidence lives in private storage restores it here. Missing,
// corrupt, mismatched or incomplete evidence marks the record unavailable: it is
// then never treated as a valid cache and the design is recalculated. A legacy
// record carrying inline raw_transfers is used as it is.
async function attachStage2Evidence(projectId, versionId, record) {
  const ref = record.raw_transfers_ref;
  if (!ref || record.raw_transfers) return record;
  let response;
  try {
    response = await readEngineeringEvidence("Stage2PlacementCache", projectId, versionId, record.recordId);
  } catch (error) {
    return { ...record, evidence_unavailable: true, evidenceReadStatus: readFailureStatus(error) };
  }
  try {
    if (response?.placement_fingerprint !== record.placement_fingerprint || response?.sha256 !== ref.sha256) throw new Error("EVIDENCE_MISMATCH");
    return { ...record, raw_transfers: await decodeEvidence(response) };
  } catch {
    return { ...record, evidence_unavailable: true, evidenceReadStatus: "stale" };
  }
}

function readFailureStatus(error) {
  const status = extractHttpStatus(error);
  if (status === 401 || status === 403) return "denied";
  if (status === 422 && extractBackendCode(error) === "EVIDENCE_INVALID") return "stale";
  return "unavailable";
}

export function classifyStage2Evidence(read, fingerprint, placementFingerprint) {
  if (!read || read.status !== "loaded") return read?.status || "loading";
  const candidates = [read.cache, ...(read.cache.alternates || [])];
  const candidate = selectStage2Candidate(read.cache, fingerprint);
  if (isStage2CacheValid(candidate, fingerprint)) return "current";
  const comparable = candidates.filter((record) => record.stage2_cache_version === STAGE2_CACHE_VERSION
    && ((fingerprint && record.current_fingerprint === fingerprint)
      || (placementFingerprint && record.placement_fingerprint === placementFingerprint)));
  if (comparable.some((record) => record.evidenceReadStatus === "denied")) return "denied";
  if (comparable.some((record) => record.evidenceReadStatus === "unavailable")) return "unavailable";
  return "stale";
}

export function canScheduleStage2FromEvidence(status) {
  return status === "missing" || status === "stale";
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
    raw_transfers_ref: record.raw_transfers_ref || null,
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
  // Stored evidence that cannot be restored and verified is never authoritative.
  if (hydrated.evidence_unavailable) return false;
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
    // ADI-STORAGE-01: the large raw-transfer map travels losslessly compressed and is
    // stored by the server in private file storage; the entity keeps compact metadata.
    const wire = rawTransfers && typeof rawTransfers === "object" && Object.keys(rawTransfers).length && canCompressEvidence()
      ? { ...payload, raw_transfers: null, raw_transfers_gz: await encodeEvidence(rawTransfers) }
      : payload;
    const cache = engineeringEntity("Stage2PlacementCache", projectId, versionId);
    if (existingRecordId) {
      await cache.update(existingRecordId, wire);
    } else {
      const records = await cache.filter(bassDbFilter(projectId, versionId), "-updated_date", 1);
      const record = Array.isArray(records) ? records[0] : null;
      if (record?.id) {
        await cache.update(record.id, wire);
      } else {
        await cache.create(wire);
      }
    }
    return payload;
  } catch {
    return null;
  }
}