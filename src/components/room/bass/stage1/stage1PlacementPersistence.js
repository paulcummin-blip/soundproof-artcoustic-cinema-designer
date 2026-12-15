// stage1PlacementPersistence.js
// DB persistence for Stage 1 placement cache.
// Clearly separate from canonical completed bass authority.

import { engineeringEntity } from "@/components/state/engineeringEntityAccess";
import { findPlacementWriteTarget, verifyPersistencePrerequisite, writePlacementCache, PERSISTENCE_OUTCOME as OUTCOME, persistenceError, verificationError } from "../persistenceOutcome.js";
import { bassDbFilter } from "../bassCacheKey";
import {
  STAGE1_CACHE_VERSION,
  STAGE1_PLACEMENT_ALGORITHM_VERSION,
  STAGE1_FAMILY_POLICY_VERSION,
} from "./stage1Constants";
import { parseStage1FingerprintScope } from "./stage1RecommendationScope";

import { recommendationTarget } from "../bda/stage1RecommendationSelection";
import { finalistKey, verifiedFinalist } from "./stage1FinalistEvidence";
import { finalistMethodCurrent } from "./stage1EvidenceMethod";
import { replaceRecommendation, resultField } from "../bda/repairStage1Recommendation";
import { stripRuntimeOnlyStage1Fields } from "./stage1RefinedRetention";

const BASS_PHYSICS_VERSION = "normalized-physics-v1";

// Per-quantity result slots, in quantity order.
const STAGE1_RESULT_FIELDS = Object.freeze({
  1: "one_sub_result",
  2: "two_sub_result",
  3: "three_sub_result",
  4: "four_sub_result",
});

function buildPersistedCache(existing, fingerprint, fullResults, status) {
  // Runtime-only inputs (the commissioning refinement set) are never persisted:
  // saved Stage 1 evidence keeps exactly its prior shape and size.
  const results = stripRuntimeOnlyStage1Fields(fullResults);
  // The A-prohibition aggregate is computed only over the quantities the run
  // actually searched. A recommendation-scope `[1,2,4]` run has no
  // three_sub_result; the old logic AND-ed the (absent) three-sub check and
  // stamped a perfectly valid 1/2/4 run as "FAIL". Aggregate over present
  // results only, so a scoped run records the prohibition status of the
  // quantities it actually evaluated. The validator re-derives per quantity
  // from each result's own aProhibitionValidation, so historical records
  // stamped by the old logic are not misread either.
  const prohibitionResults = results
    ? [results.one_sub_result, results.two_sub_result, results.three_sub_result, results.four_sub_result]
        .filter((r) => r && typeof r.aProhibitionValidation === "string")
    : [];
  const allPass = prohibitionResults.length > 0
    && prohibitionResults.every((r) => r.aProhibitionValidation === "PASS");

  return {
    stage1_cache_version: STAGE1_CACHE_VERSION,
    placement_algorithm_version: STAGE1_PLACEMENT_ALGORITHM_VERSION,
    family_policy_version: STAGE1_FAMILY_POLICY_VERSION,
    modal_physics_version: BASS_PHYSICS_VERSION,
    current_fingerprint: fingerprint,
    status: status || (results ? "complete" : "uncalculated"),
    completed_by_fingerprint: results
      ? { [fingerprint]: results }
      : existing?.completed_by_fingerprint || {},
    one_sub_result: results?.one_sub_result || null,
    two_sub_result: results?.two_sub_result || null,
    three_sub_result: results?.three_sub_result || null,
    four_sub_result: results?.four_sub_result || null,
    a_prohibition_validation: results ? (allPass ? "PASS" : "FAIL") : "PASS",
    b_evaluated: false,
  };
}

/**
 * Hydrate the Stage 1 placement cache from the database.
 * @param {string} projectId
 * @returns {Promise<object|null>} persisted cache, or null if not found
 */
export async function hydrateStage1PlacementCache(projectId, versionId, entity = engineeringEntity("Stage1PlacementCache", projectId, versionId), { throwOnFailure = false } = {}) {
  if (!projectId || !versionId) return null;
  try {
    // The server returns only eligible rows (accepted, not pending, not quarantined),
    // newest first. Several may exist; the newest is the default and the rest are
    // kept as alternates so selectStage1Candidate can validate before it selects.
    const records = await entity.filter(bassDbFilter(projectId, versionId), "-updated_date", 5);
    if (!Array.isArray(records)) throw new Error("Invalid Stage 1 evidence response.");
    const list = records.filter(Boolean).map(mapStage1Record);
    if (!list.length) return null;
    return { ...list[0], alternates: list.slice(1) };
  } catch (error) {
    if (throwOnFailure) throw error;
    return null;
  }
}

function mapStage1Record(record) {
  return {
    recordId: record.id,
    stage1_cache_version: record.stage1_cache_version,
    placement_algorithm_version: record.placement_algorithm_version,
    family_policy_version: record.family_policy_version,
    modal_physics_version: record.modal_physics_version,
    current_fingerprint: record.current_fingerprint,
    status: record.status,
    completed_by_fingerprint: record.completed_by_fingerprint || {},
    one_sub_result: record.one_sub_result || null,
    two_sub_result: record.two_sub_result || null,
    three_sub_result: record.three_sub_result || null,
    four_sub_result: record.four_sub_result || null,
    a_prohibition_validation: record.a_prohibition_validation || "PASS",
    b_evaluated: record.b_evaluated || false,
  };
}

/**
 * SHARE-02R3: validate candidates BEFORE choosing. The newest eligible record
 * must not hide an older eligible record that is valid for this fingerprint.
 * When none is valid the newest is returned so the existing workflow sees an
 * invalid cache and recalculates.
 */
export function selectStage1Candidate(hydrated, fingerprint) {
  if (!hydrated) return hydrated;
  const list = [hydrated, ...(Array.isArray(hydrated.alternates) ? hydrated.alternates : [])];
  return list.find((c) => isStage1CacheValid(c, fingerprint)) || hydrated;
}

/**
 * Check whether a hydrated cache is valid for the current run.
 *
 * Scope-aware: the `fingerprint` argument is the CURRENT run's fingerprint
 * (which may carry a `|rec:1,2,4` or `|sel:N` suffix). The validator compares
 * the base identity (room, RSP, seating, modal physics, algorithm, family
 * policy) and then checks that the saved cache SEARCHED every quantity the
 * current run requests — so a valid `[1,2,4]` cache hydrates a `[1,2,4]`
 * request without requiring a three-subwoofer result that was never searched.
 *
 * Per-quantity A-prohibition is read from each requested result's own
 * `aProhibitionValidation`, so an irrelevant three-sub prohibition result
 * (or a stale aggregate stamped by an older writer) cannot invalidate a
 * 1/2/4 recommendation cache. A full `[1,2,3,4]` request still validates
 * quantity 3, preserving the legitimate three-sub check where it is required.
 *
 * Partial or incompatible caches (wrong base, or missing a requested
 * quantity's evidence) are rejected, so a stale or narrower cache is never
 * accepted as complete.
 *
 * @param {object} hydrated — from hydrateStage1PlacementCache
 * @param {string} fingerprint — current run's (possibly scoped) fingerprint
 * @returns {boolean}
 */
export function isStage1CacheValid(hydrated, fingerprint) {
  if (!hydrated || !fingerprint) return false;
  if (hydrated.stage1_cache_version !== STAGE1_CACHE_VERSION) return false;
  if (hydrated.placement_algorithm_version !== STAGE1_PLACEMENT_ALGORITHM_VERSION) return false;
  if (hydrated.family_policy_version !== STAGE1_FAMILY_POLICY_VERSION) return false;
  if (hydrated.status !== "complete") return false;

  const requested = parseStage1FingerprintScope(fingerprint);
  const saved = parseStage1FingerprintScope(hydrated.current_fingerprint);
  // Base identity protects room dimensions, RSP, seating, modal physics,
  // algorithm and family policy. A mismatch means the design moved on.
  if (!requested.base || requested.base !== saved.base) return false;
  // The saved cache must have searched every quantity the current run needs.
  const requestedQuantities = requested.quantities;
  if (!Array.isArray(requestedQuantities) || requestedQuantities.length === 0) return false;
  const savedSet = new Set(Array.isArray(saved.quantities) ? saved.quantities : []);
  if (!requestedQuantities.every((q) => savedSet.has(q))) return false;

  for (const q of requestedQuantities) {
    const result = hydrated[STAGE1_RESULT_FIELDS[q]];
    if (!result || result.status !== "complete" || !Array.isArray(result.finalists)) return false;
    // Per-quantity A-prohibition for the requested quantities only. A missing
    // field (legacy result without it) does not fail validation here — the
    // version checks above already guard incompatible old records.
    if (typeof result.aProhibitionValidation === "string" && result.aProhibitionValidation !== "PASS") {
      return false;
    }
  }

  return true;
}

// Some existing rows hold a second copy under completed_by_fingerprint.
export function restoreRecommendationBuckets(saved, fingerprint, seats) {
  const results = {};
  for (const field of Object.values(STAGE1_RESULT_FIELDS)) {
    const bucket = saved[field];
    results[field] = bucket;
    if (!bucket || bucket.quantity === 3) continue;
    const current = recommendationTarget(bucket);
    if (!current || verifiedFinalist(current, bucket.quantity, fingerprint, seats)) continue;
    const mirror = recommendationTarget(saved.completed_by_fingerprint?.[saved.current_fingerprint]?.[field]);
    if (verifiedFinalist(mirror, bucket.quantity, fingerprint, seats) &&
        mirror.responseEvidence.key === finalistKey(current, bucket.quantity, fingerprint)) {
      const option = { quantity: bucket.quantity, fingerprint, evidenceKey: mirror.responseEvidence.key };
      results[field] = replaceRecommendation(bucket, option, { screening: mirror.screening, responseEvidence: mirror.responseEvidence });
    }
  }
  return results;
}

/**
 * Persist Stage 1 results to the database.
 * @param {string} projectId
 * @param {string} fingerprint
 * @param {object} results — { one_sub_result, two_sub_result, three_sub_result, four_sub_result }
 * @param {string|null} existingRecordId
 * @returns {Promise<object|null>}
 */
export async function syncStage1PlacementCache(projectId, versionId, fingerprint, results, existingRecordId, entity = engineeringEntity("Stage1PlacementCache", projectId, versionId)) {
  if (!projectId || !versionId || !fingerprint || !results) return null;
  const scope = bassDbFilter(projectId, versionId);
  const persisted = buildPersistedCache(null, fingerprint, results, "complete");
  // The quantity fields are authoritative. Clear the legacy recovery mirror
  // on replacement so a stale matching bucket cannot shadow a fresh study.
  const payload = { ...scope, ...persisted, completed_by_fingerprint: {} };
  const id = existingRecordId || await findPlacementWriteTarget(entity, scope, "Stage 1");
  await writePlacementCache(() => id ? entity.update(id, payload) : entity.create(payload), "Stage 1");
  return persisted;
}

// Repair only the chosen quantity, in both existing representations. Guard
// the bucket actually read so simultaneous repairs cannot replace another layout.
export async function saveRepairedResponse(projectId, versionId, option, evidence, seats, signal, entity = engineeringEntity("Stage1PlacementCache", projectId, versionId)) {
  const field = resultField[option.quantity];
  for (let attempt = 0; attempt < 3; attempt++) {
    const hydrated = await verifyPersistencePrerequisite(
      () => hydrateStage1PlacementCache(projectId, versionId, entity, { throwOnFailure: true }),
      "The saved discovery could not be checked. Retry response recovery.",
    );
    const saved = selectStage1Candidate(hydrated, option.fingerprint);
    if (signal.aborted) throw new Error("Response recovery cancelled.");
    if (!isStage1CacheValid(saved, option.fingerprint)) throw verificationError("The saved discovery does not match this response. Reload the saved design.");
    const bucket = replaceRecommendation(saved[field], option, evidence);
    const savedTarget = recommendationTarget(saved[field]);
    if (verifiedFinalist(savedTarget, option.quantity, option.fingerprint, seats) && finalistMethodCurrent(savedTarget)) return saved[field];
    const mirror = "completed_by_fingerprint." + saved.current_fingerprint + "." + field;
    const match = { id: saved.recordId, status: "complete", current_fingerprint: saved.current_fingerprint, [field]: saved[field] };
    const result = await writePlacementCache(() => entity.updateMany(match, {
      $set: { [field]: bucket, ...(saved.completed_by_fingerprint?.[saved.current_fingerprint]?.[field] ? { [mirror]: bucket } : {}) },
    }), "Stage 1 response");
    if (result?.updated === 1) return bucket;
  }
  throw persistenceError(OUTCOME.ADMISSION_DENIED, "The saved recommendation changed during recovery. Reload the saved design.");
}

/**
 * Mark the Stage 1 cache as updating (worker in progress).
 */
export async function markStage1Updating(projectId, versionId, fingerprint, existingRecordId) {
  if (!projectId || !versionId) return null;
  try {
    const payload = {
      ...bassDbFilter(projectId, versionId),
      stage1_cache_version: STAGE1_CACHE_VERSION,
      placement_algorithm_version: STAGE1_PLACEMENT_ALGORITHM_VERSION,
      family_policy_version: STAGE1_FAMILY_POLICY_VERSION,
      modal_physics_version: BASS_PHYSICS_VERSION,
      current_fingerprint: fingerprint,
      status: "updating",
    };
    if (existingRecordId) {
      await engineeringEntity("Stage1PlacementCache", projectId, versionId).update(existingRecordId, payload);
    }
  } catch {
    // non-fatal
  }
  return null;
}