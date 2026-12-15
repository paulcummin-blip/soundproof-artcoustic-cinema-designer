import { packPlacement } from "../../../../../shared/placementPacking.js";
// stage2PlacementPersistence.js
// DB persistence for Stage 2 placement canonical evaluation cache.
// Separate from Stage 1 placement search, applied-layout canonical authority,
// and eight-target P14 cache.

import { engineeringEntity, readStage2Candidates, readStage2Candidate } from "@/components/state/engineeringEntityAccess";
import { encodeEvidence, decodeEvidence, canCompressEvidence } from "./stage2EvidenceCodec";
import { findPlacementWriteTarget, verifyPersistencePrerequisite, writePlacementCache } from "../persistenceOutcome.js";
import { bassDbFilter } from "../bassCacheKey";
import { extractBackendCode, extractHttpStatus } from "@/components/state/projectReadFailureMeta";
import {
  STAGE2_CACHE_VERSION,
  STAGE2_RANKING_VERSION,
  STAGE2_CANONICAL_VERSION,
} from "./stage2Constants";
import { hasStage2ConfirmationCoverage } from "./stage2ConfirmationCoverage";

const CANDIDATE_FIELDS = [
  "id", "updated_date", "stage2_cache_version", "stage2_ranking_version",
  "stage2_canonical_version", "current_fingerprint", "placement_fingerprint", "status",
];

function canConfirm(record, fingerprint) {
  return !!fingerprint && record.current_fingerprint === fingerprint
    && record.stage2_cache_version === STAGE2_CACHE_VERSION
    && record.stage2_ranking_version === STAGE2_RANKING_VERSION
    && record.stage2_canonical_version === STAGE2_CANONICAL_VERSION
    && record.status === "complete";
}

/** Select by compact metadata, then verify only the candidates each identity needs. */
export async function readStage2PlacementCache(projectId, versionId, { fingerprint, placementFingerprint, restoreRaw = true } = {},
  { list = readStage2Candidates, get = readStage2Candidate } = {}) {
  if (!projectId || !versionId || (!fingerprint && !placementFingerprint)) {
    return { status: "unavailable", cache: null };
  }
  try {
    const { records, selection_incomplete: incomplete } = await list(projectId, versionId, CANDIDATE_FIELDS);
    if (!Array.isArray(records) || typeof incomplete !== "boolean"
        || records.some(record => !record?.id || typeof record.updated_date !== "string")) {
      return { status: "unavailable", cache: null };
    }
    if (!records.length) return { status: incomplete ? "unavailable" : "missing", cache: null };

    const selected = new Map();
    const loadCandidate = async (metadata, variant) => {
      const response = await get(projectId, versionId, metadata.id, metadata.updated_date, variant);
      const row = response?.record;
      if (!row || row.project_id !== projectId || row.version_id !== versionId
          || !CANDIDATE_FIELDS.every(field => row[field] === metadata[field])) {
        throw new Error("The Stage 2 candidate changed during verification.");
      }
      const record = mapStage2Record(row);
      if (variant === "canonical") {
        if (typeof response.confirmation_coverage !== "boolean") throw new Error("Stage 2 confirmation coverage was not verified.");
        record.confirmation_coverage = response.confirmation_coverage;
      } else if (record.raw_transfers_ref && !record.raw_transfers) {
        try {
          if (response.placement_fingerprint !== record.placement_fingerprint
              || response.sha256 !== record.raw_transfers_ref.sha256) throw new Error("EVIDENCE_MISMATCH");
          record.raw_transfers = await decodeEvidence(response);
        } catch {
          record.evidence_unavailable = true;
        }
      }
      return record;
    };
    const find = async (variant, canUse, isValid) => {
      for (const metadata of records.filter(canUse)) {
        let record;
        const key = JSON.stringify([metadata.id, variant]);
        if (!selected.has(key)) selected.set(key, loadCandidate(metadata, variant));
        try { record = await selected.get(key); }
        catch (error) {
          if (readFailureStatus(error) !== "stale") throw error;
          continue;
        }
        if (isValid(record)) return record;
      }
      return null;
    };

    const confirmation = await find("canonical", record => canConfirm(record, fingerprint),
      record => isStage2CacheValid(record, fingerprint));
    // A valid confirmation can restore as-is, including pre-raw legacy rows.
    // Only a continuation needs a separate raw-placement candidate.
    const raw = confirmation || !restoreRaw ? null
      : await find("raw", record => !!placementFingerprint && record.placement_fingerprint === placementFingerprint
        && record.stage2_cache_version === STAGE2_CACHE_VERSION,
      record => isRawTransferCacheValid(record, placementFingerprint));
    const primary = confirmation || raw;
    if (!primary) return { status: incomplete ? "unavailable" : "stale", cache: null };
    return { status: "loaded", cache: { ...primary, alternates: raw && primary !== raw ? [raw] : [] },
      selectionIncomplete: incomplete };
  } catch (error) {
    return { status: readFailureStatus(error), cache: null };
  }
}

function readFailureStatus(error) {
  const status = extractHttpStatus(error);
  if (status === 401 || status === 403) return "denied";
  const code = extractBackendCode(error);
  if ((status === 422 && code === "EVIDENCE_INVALID")
      || (status === 409 && code === "CACHE_RECORD_INELIGIBLE")) return "stale";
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
  return read.selectionIncomplete ? "unavailable" : "stale";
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
  if (!hydrated || !canConfirm(hydrated, fingerprint)) return false;
  // Stored evidence that cannot be restored and verified is never authoritative.
  if (hydrated.evidence_unavailable || hydrated.confirmation_coverage === false) return false;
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
export async function syncStage2PlacementCache(projectId, versionId, fingerprint, results, placementFingerprint, rawTransfers, existingRecordId, stillSelected = () => true) {
  if (!projectId || !versionId || !fingerprint || !results) return null;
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
  const compressed = await packPlacement(payload);
  if (!stillSelected()) return null;
  const wire = rawTransfers && typeof rawTransfers === "object" && Object.keys(rawTransfers).length && canCompressEvidence()
    ? { ...compressed, raw_transfers: null, raw_transfers_gz: await verifyPersistencePrerequisite(
      () => encodeEvidence(rawTransfers), "Stage 2 evidence could not be prepared for saving.",
    ) }
    : compressed;
  const cache = engineeringEntity("Stage2PlacementCache", projectId, versionId);
  const id = existingRecordId || await findPlacementWriteTarget(cache, bassDbFilter(projectId, versionId), "Stage 2");
  if (!stillSelected()) return null;
  await writePlacementCache(() => id ? cache.update(id, wire) : cache.create(wire), "Stage 2");
  return payload;
}