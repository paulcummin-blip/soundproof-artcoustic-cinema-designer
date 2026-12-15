import { readPublicationAttempt, subscribePublicationAttempt } from "@/components/engineering/publicationAcknowledgementStore";
import { getEngineeringReadScope, subscribeSharedProjects } from "@/components/state/sharedProjectStore";
// stage2PlacementStore.js
// Controller for Stage 2 canonical placement evaluation.
// Owns: worker pool (max 2), queue, fingerprint, cancellation, memory cache.
// Reuses the existing canonical bass authority pipeline per finalist.

import {
  STAGE2_MAX_CONCURRENT_JOBS,
  STAGE2_FINALISTS_NORMAL,
  STAGE2_START_DELAY_MS,
  STAGE2_WORKER_TIMEOUT_MS,
} from "./stage2Constants.js";
import {
  buildStage2RankingTuple,
  compareStage2Results,
  meetsStopCondition,
} from "./stage2Ranking.js";
import { betterOverallBest } from "./stage2OverallBestSelection.js";
import { shouldEvaluateThirdFinalist } from "./stage2FinalistPromotion.js";
import { evaluateBEligibility, generateBFinalist } from "./stage2BLastResort.js";
import { isBFamily, isProhibitedFamily } from "../stage1/stage1FamilyRegistry.js";
import { buildPlacementRankingTuple, comparePlacementResults, isPlacementTied } from "./stage2PlacementRanking.js";
import { selectPracticalBest, isSideOrMixedWallFamily } from "./stage2PracticalPlacementPreference.js";
import { candidateRecommendationEligibility, isCandidateEligibleForRecommendation } from "./stage2CandidateEligibility.js";
import {
  getCachedRawTransfer,
  setCachedRawTransfer,
  hasCachedRawTransfer,
  getCachedRawTransfersForFingerprint,
} from "./stage2RawTransferCache.js";
import { searchDelayOnly, searchLevelAndDelay } from "./stage2TuningSearch.js";
import { stage1ElectronicTuning } from "../stage1/stage1ElectronicCarryForward";
import { bassCacheKey } from "../bassCacheKey";

const listeners = new Set();
const memoryByProject = new Map();

function notify() { listeners.forEach((l) => l()); }

function emptyState(projectId, versionId) {
  return {
    projectId: bassCacheKey(projectId, versionId),
    status: "idle",
    fingerprint: null,
    placementFingerprint: null,
    one_sub_result: null,
    two_sub_result: null,
    three_sub_result: null,
    four_sub_result: null,
    overall_best: null,
    canonicalJobsRun: 0,
    completedJobs: 0,
    totalJobsPlanned: 0,
    phase: "idle",
    totalRuntimeMs: 0,
    errorMessage: null,
    hydratedFromCache: false,
    verifiedReadScope: null,
    scopeQuantity: null,
    bEligible: false,
    bEvaluated: false,
    bEligibilityReason: null,
    bFailedCandidates: [],
    bResult: null,
  };
}

function getMemory(projectId, versionId) {
  const key = bassCacheKey(projectId, versionId);
  const saved = memoryByProject.get(key);
  if (saved && (!saved.verifiedReadScope || saved.verifiedReadScope === getEngineeringReadScope(projectId))) return saved;
  const next = emptyState(projectId, versionId);
  memoryByProject.set(key, next);
  return next;
}

function setMemory(projectId, versionId, patch) {
  const key = bassCacheKey(projectId, versionId);
  const prev = getMemory(projectId, versionId);
  const next = { ...prev, ...patch };
  memoryByProject.set(key, next);
  notify();
  return next;
}

export function getStage2State(projectId, versionId) {
  return getMemory(projectId, versionId);
}

export function adoptStage2Request(projectId, versionId, ownerRequestId) {
  return setMemory(projectId, versionId, { ownerRequestId });
}

export function subscribeStage2(listener) {
  listeners.add(listener);
  const unsubscribeScope = subscribeSharedProjects(listener);
  return () => { listeners.delete(listener); unsubscribeScope(); };
}

// Test-only helper: directly set Stage 2 state for unit tests.
// Not used in production — production state transitions go through
// markStage2Updating / publishStage2Complete / publishStage2Error.
export function setStage2StateForTest(projectId, versionId, patch) {
  return setMemory(projectId, versionId, patch);
}

export function publishHydratedStage2(projectId, versionId, fingerprint, results) {
  // Re-apply the SAME canonical eligibility and practical-selection authority
  // used by fresh Stage 2 construction (buildResultsSnapshot), so a saved
  // invalid bestFinalist — e.g. a physically rejected RP22_E four-sub
  // arrangement (cabinet-boundary-violation / left-wall-intersection) that
  // pre-dates the eligibility gate — is not restored as the actionable
  // recommendation merely because it was copied verbatim from the cache.
  //
  // Hydration re-derives bestFinalist from the retained canonical evidence and
  // physical-validity records: it runs NO acoustic simulation, mutates no
  // candidate metric / ranking / curve / evidence, and invents no P19/P20
  // values. A still-eligible historical bestFinalist (by finalistId) is
  // preserved verbatim — including a side/mixed candidate chosen via the
  // shared-null exception — so valid historical recommendations are unchanged.
  // A historical bestFinalist that is no longer eligible is replaced by the
  // practical front/rear preference over the eligible ranked pool, or null
  // when no eligible candidate exists. Rejected candidates and their original
  // rejection reasons are retained for diagnostics.
  const placementFingerprint = results?.placement_fingerprint || null;
  const quantityKeys = [
    ["one_sub_result", 1],
    ["two_sub_result", 2],
    ["three_sub_result", 3],
    ["four_sub_result", 4],
  ];
  const rehydrated = {};
  let overallBest = null;
  for (const [key, qty] of quantityKeys) {
    const saved = results?.[key] || null;
    if (!saved) {
      rehydrated[key] = null;
      continue;
    }
    // The saved evidence may be in either shape: pre-fix (evaluatedFinalists
    // holds ALL evaluated candidates, eligible and rejected together) or
    // post-fix (evaluatedFinalists holds only the eligible ranked set and
    // rejectedCandidates holds the rejected ones). Reconstruct the full
    // evaluated list from both, then let the shared authority re-split it.
    const evaluated = [
      ...(Array.isArray(saved.evaluatedFinalists) ? saved.evaluatedFinalists : []),
      ...(Array.isArray(saved.rejectedCandidates) ? saved.rejectedCandidates : []),
    ];
    const qtySnapshot = buildCanonicalQuantitySnapshot(evaluated, qty, {
      // Best-effort raw-transfer accessor: the shared-null compelling-benefit
      // exception is best-effort and only fires when raw transfers are already
      // restored to the in-memory cache. The default front/rear preference and
      // the P19/P20 Level comparisons need no raw transfer, so hydration is
      // deterministic and idempotent regardless of restore timing. A
      // still-eligible historical bestFinalist is preserved (above), so the
      // shared-null selection made at construction time is never reverted
      // merely because raw transfers are absent on cold reopen.
      getRawTransfer: (result) => {
        if (!result?.finalistId || !placementFingerprint) return null;
        try {
          return getCachedRawTransfer(projectId, versionId, placementFingerprint, result.finalistId) || null;
        } catch { return null; }
      },
      preserveBest: saved.bestFinalist || null,
    });
    rehydrated[key] = qtySnapshot;
    if (qtySnapshot.bestFinalist) {
      overallBest = betterOverallBest(overallBest, { quantity: qty, ...qtySnapshot.bestFinalist });
    }
  }

  return setMemory(projectId, versionId, {
    status: "complete",
    fingerprint,
    placementFingerprint,
    ownerRequestId: null,
    one_sub_result: rehydrated.one_sub_result || null,
    two_sub_result: rehydrated.two_sub_result || null,
    three_sub_result: rehydrated.three_sub_result || null,
    four_sub_result: rehydrated.four_sub_result || null,
    overall_best: overallBest,
    canonicalJobsRun: results?.canonical_jobs_run || 0,
    runtimeDiagnostics: results?.runtime_diagnostics || null,
    completedJobs: results?.canonical_jobs_run || 0,
    totalJobsPlanned: results?.canonical_jobs_run || 0,
    phase: "ready",
    totalRuntimeMs: results?.total_runtime_ms || 0,
    bEligible: results?.b_eligible || false,
    bEvaluated: results?.b_evaluated || false,
    bEligibilityReason: results?.b_eligibility_reason || null,
    bFailedCandidates: results?.b_failed_candidates || [],
    bResult: results?.b_result || null,
    errorMessage: null,
    hydratedFromCache: true,
    verifiedReadScope: getEngineeringReadScope(projectId),
    scopeQuantity: null,
  });
}

export function markStage2Updating(projectId, versionId, fingerprint, progress = {}) {
  return setMemory(projectId, versionId, {
    status: "updating",
    fingerprint,
    one_sub_result: null,
    two_sub_result: null,
    three_sub_result: null,
    four_sub_result: null,
    overall_best: null,
    canonicalJobsRun: 0,
    completedJobs: 0,
    totalJobsPlanned: 0,
    phase: "preparing",
    errorMessage: null,
    hydratedFromCache: false,
    bEligible: false,
    bEvaluated: false,
    bEligibilityReason: null,
    bFailedCandidates: [],
    bResult: null,
    ...progress,
  });
}

export function markStage2Waiting(projectId, versionId, fingerprint, phase = "waiting_for_bass", ownerRequestId = null) {
  return markStage2Updating(projectId, versionId, fingerprint, { phase, ownerRequestId });
}

// Keep the existing two-minute inactivity allowance. The enclosing
// optimisation also retains its independent five-minute safety deadline.
export function watchStage1Prerequisite(projectId, versionId, {
  ownerRequestId, expectedFingerprint, readStage1,
  inactivityMs = 120000, maxWaitMs = 300000,
}) {
  const startedAt = Date.now();
  const deadline = startedAt + maxWaitMs;
  let timer;

  function check() {
    const waiting = getStage2State(projectId, versionId);
    if (!ownerRequestId || !expectedFingerprint || waiting.ownerRequestId !== ownerRequestId
        || waiting.status !== "updating" || waiting.phase !== "waiting_for_stage1") return;

    const stage1 = readStage1();
    const matches = stage1.fingerprint === expectedFingerprint;
    // An exact-fingerprint completed result can be reused. Only this
    // request's worker can extend its inactivity deadline.
    if (matches && stage1.status === "complete") return;
    const active = matches && stage1.ownerRequestId === ownerRequestId && stage1.status === "updating";
    const now = Date.now();
    const lastCompletion = active ? stage1.runtimeDiagnostics?.lastCompletedJobAtMs : null;
    const lastProgress = Number.isFinite(lastCompletion) && lastCompletion <= now
      ? Math.max(startedAt, lastCompletion) : startedAt;
    const remaining = Math.min(deadline, lastProgress + inactivityMs) - now;
    if (remaining > 0) {
      timer = setTimeout(check, remaining);
      return;
    }

    const reason = now >= deadline
      ? "Stage 1 placement search reached its safety time limit."
      : active
        ? "Stage 1 placement search stopped making progress."
        : "Stage 1 placement prerequisite missing — no matching result arrived.";
    markStage2Error(projectId, versionId, null, reason);
  }

  check();
  return () => clearTimeout(timer);
}

export function markStage2Idle(projectId, versionId) {
  return setMemory(projectId, versionId, {
    ...emptyState(projectId, versionId),
    status: "idle",
  });
}

export function markStage2Error(projectId, versionId, fingerprint, errorMessage) {
  return setMemory(projectId, versionId, {
    status: "error",
    fingerprint,
    errorMessage,
  });
}

function publishStage2Progress(projectId, versionId, fingerprint, results, placementFingerprint) {
  return setMemory(projectId, versionId, {
    status: "updating",
    fingerprint,
    placementFingerprint: placementFingerprint || null,
    one_sub_result: results?.one_sub_result || null,
    two_sub_result: results?.two_sub_result || null,
    three_sub_result: results?.three_sub_result || null,
    four_sub_result: results?.four_sub_result || null,
    overall_best: results?.overall_best || null,
    canonicalJobsRun: results?.canonical_jobs_run || 0,
    runtimeDiagnostics: results?.runtime_diagnostics || null,
    completedJobs: results?.completed_jobs || 0,
    totalJobsPlanned: results?.total_jobs_planned || 0,
    phase: results?.phase || "preparing",
    scopeQuantity: results?.scope_quantity ?? null,
    bEligible: results?.b_eligible || false,
    bEvaluated: results?.b_evaluated || false,
    bEligibilityReason: results?.b_eligibility_reason || null,
    bFailedCandidates: results?.b_failed_candidates || [],
    bResult: results?.b_result || null,
  });
}

function publishStage2Complete(projectId, versionId, fingerprint, results, placementFingerprint) {
  return setMemory(projectId, versionId, {
    status: "complete",
    fingerprint,
    placementFingerprint: placementFingerprint || null,
    one_sub_result: results?.one_sub_result || null,
    two_sub_result: results?.two_sub_result || null,
    three_sub_result: results?.three_sub_result || null,
    four_sub_result: results?.four_sub_result || null,
    overall_best: results?.overall_best || null,
    canonicalJobsRun: results?.canonical_jobs_run || 0,
    runtimeDiagnostics: results?.runtime_diagnostics || null,
    completedJobs: results?.completed_jobs ?? results?.canonical_jobs_run ?? 0,
    totalJobsPlanned: results?.total_jobs_planned ?? results?.canonical_jobs_run ?? 0,
    phase: "ready",
    totalRuntimeMs: results?.total_runtime_ms || 0,
    bEligible: results?.b_eligible || false,
    bEvaluated: results?.b_evaluated || false,
    bEligibilityReason: results?.b_eligibility_reason || null,
    bFailedCandidates: results?.b_failed_candidates || [],
    bResult: results?.b_result || null,
    errorMessage: null,
    hydratedFromCache: false,
    scopeQuantity: results?.scope_quantity ?? null,
  });
}

/**
 * Build the canonical per-quantity Stage 2 snapshot from a list of evaluated
 * finalist results, applying the SAME eligibility gate and practical
 * front/rear selection authority used by fresh Stage 2 construction.
 *
 * This is the single authority shared by:
 *  - `Stage2PlacementController.buildResultsSnapshot()` (fresh construction),
 *  - `publishHydratedStage2()` (rehydration of a saved Stage 2 cache).
 *
 * A candidate is eligible for actionable recommendation only when its physical
 * geometry is valid (no physical rejection, physicalValidation passed), its
 * canonical evaluation completed, and its candidate-specific P19/P20 evidence
 * is valid. A physically rejected candidate still receives a degenerate ranking
 * tuple (no per-seat evidence → zero failing seats), so ranking alone is NOT a
 * sufficient eligibility test and a rejected candidate must never become
 * bestFinalist regardless of its tuple.
 *
 * Rejected candidates are preserved in `rejectedCandidates` carrying their
 * original rejection reasons — never erased, never falsely described as
 * unevaluated. `evaluatedFinalists` is the ranked ELIGIBLE set so downstream
 * Pareto/family consumers only ever see physically and evidentially valid
 * candidates. No acoustic simulation is run, no candidate metric, ranking,
 * curve or evidence is mutated — only the selected bestFinalist may differ.
 *
 * @param {Array} evaluated — evaluated finalist results for one quantity
 * @param {number} quantity — 1 | 2 | 3 | 4
 * @param {object} [opts]
 * @param {function|null} [opts.getRawTransfer] — (result) => rawTransfer|null,
 *   best-effort accessor for the cached placement raw transfer, used only by
 *   the shared-null compelling-benefit exception. Null = evidence unavailable.
 * @param {object|null} [opts.preserveBest] — a previously-selected bestFinalist
 *   to KEEP when it is still eligible (by finalistId). Used by hydration so a
 *   valid historical recommendation — including a side/mixed candidate chosen
 *   via the shared-null exception — is not reverted to the default front/rear
 *   preference merely because raw transfers are not yet restored. Null
 *   (fresh construction) always re-selects via the practical preference.
 * @returns {object} per-quantity snapshot
 *   { quantity, evaluatedFinalists, rejectedCandidates, bestFinalist, finalistCount }
 */
function buildCanonicalQuantitySnapshot(evaluated, quantity, opts = {}) {
  const getRawTransfer = typeof opts.getRawTransfer === "function" ? opts.getRawTransfer : null;
  const preserveBest = opts.preserveBest || null;

  if (!Array.isArray(evaluated) || !evaluated.length) {
    return {
      quantity,
      evaluatedFinalists: [],
      rejectedCandidates: [],
      bestFinalist: null,
      finalistCount: 0,
    };
  }

  const eligible = evaluated.filter((r) => isCandidateEligibleForRecommendation(r));
  const rejected = evaluated
    .filter((r) => !isCandidateEligibleForRecommendation(r))
    .map((r) => {
      // Preserve an existing stamped reason (e.g. from a saved
      // rejectedCandidates entry) and only derive one when absent.
      if (r && typeof r.eligibilityReason === "string" && r.eligibilityReason) return r;
      const verdict = candidateRecommendationEligibility(r);
      return { ...r, eligibilityReason: verdict.reason };
    });

  if (!eligible.length) {
    return {
      quantity,
      evaluatedFinalists: [],
      rejectedCandidates: rejected,
      bestFinalist: null,
      finalistCount: 0,
    };
  }

  // B is ranked identically to every other candidate through the normal
  // lexicographic ranking. Family preference (tuple position 12) ensures a
  // practical candidate wins any acoustic tie against B.
  const ranked = [...eligible].sort(compareStage2Results);

  let best;
  if (preserveBest && isCandidateEligibleForRecommendation(preserveBest)
      && !isSideOrMixedWallFamily(preserveBest?.familyId)) {
    // Hydration: keep a still-eligible historical CONVENTIONAL bestFinalist
    // (by finalistId) so a valid saved front/rear recommendation is preserved
    // verbatim. A side/mixed historical bestFinalist (from the former
    // displacement behaviour) is NOT preserved — under the new contract the
    // practical front/rear is always the normal recommendation and the
    // side/mixed candidate is surfaced as an alternative when it qualifies.
    const preserved = ranked.find((r) => r?.finalistId && r.finalistId === preserveBest.finalistId);
    if (preserved) {
      best = preserved;
    } else {
      best = selectPracticalBest(ranked, { getRawTransfer });
    }
  } else {
    // Fresh construction (or a side/mixed / stale / unmatched historical
    // best): apply the practical front/rear preference to the eligible
    // ranked pool.
    best = selectPracticalBest(ranked, { getRawTransfer });
  }

  return {
    quantity,
    evaluatedFinalists: ranked,
    rejectedCandidates: rejected,
    bestFinalist: best,
    finalistCount: ranked.length,
  };
}

// ── Worker pool controller ───────────────────────────────────────────────

const now = () => (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();

export class Stage2PlacementController {
  constructor() {
    this.workers = [];
    this.activeJobs = new Map();
    this.queue = [];
    this.currentFingerprint = null;
    this.projectId = null;
    this.params = null;
    this.requestSequence = 0;
    this.completedResults = {};
    this.quantityFinalists = {};
    this.quantityEvaluated = {};
    this.quantityFinal = {};
    this.quantityOrder = [];
    this.startTime = 0;
    this.canonicalJobsRun = 0;
    this.runtimeDiagnostics = { roomSimulationCalls: 0, placementCount: 0, confirmationCount: 0, placementMs: 0, confirmationMs: 0 };
    this.completedJobs = 0;
    this.totalJobsPlanned = 0;
    // B last-resort state
    this.bState = "not_checked"; // not_checked | evaluating_representatives | queued | evaluated | not_eligible
    this.bEligibilityReason = null;
    this.bFailedCandidates = [];
    this.bResult = null;
    // Practical family evidence tracking (4-sub only)
    this.evaluatedFamilyIds = new Set();
    this.failedFamilyIds = new Set();
    this.allStage1FourSubFinalists = [];
    this.stage1Complete = false;
    // B-representative lifecycle state: finalistId → "placement" | "confirmation" | "evaluated" | "failed".
    // Prevents the infinite loop where a missing representative's placement
    // completes but no confirmation is ever queued, so evaluatedFamilyIds
    // never records the family and B eligibility re-queues it indefinitely.
    this.representativeState = new Map();
    // Two-phase architecture: placement (P14-independent) → confirmation (P14-dependent)
    this.placementFingerprint = null;
    this.confirmationFingerprint = null;
    this.controllerPhase = "idle"; // idle | placement | confirmation | ready
    this.placementResults = {};   // { qty -> [{ finalistId, rawTransfer, placementRanking }] }
    this.bestPerQuantity = {};    // { qty -> { finalist, rawTransfer } }
    this.confirmationJobsPlanned = 0;
    this.confirmationJobsDone = 0;
    this.confirmationJobsExpectedByQty = {}; // qty -> expected confirmation count
    this.confirmationJobsDoneByQty = {};     // qty -> completed confirmation count
    // Watchdog timers: workerIndex -> setTimeout handle. Ensures a silent
    // worker can never hang Stage 2 — the job settles as failure on timeout.
    this.watchdogs = new Map();
  }

  schedule({ projectId, versionId, fingerprint, placementFingerprint, confirmationFingerprint, promotionPlan, allStage1Finalists, stage1Complete, params, quantityOrder, delay, scopeQuantity = null, ownerRequestId = null }) {
    this.cancelAll("superseded");
    // SELECTED-QUANTITY SCOPE: when the caller consumes ONE quantity (ADI
    // optimisation of the installed sub count), only that quantity is placed and
    // confirmed. Every candidate family, confirmation and tuning variant for it
    // still runs; other quantities are never queued, so they cannot compete for
    // workers, delay completion or overwrite the result.
    this.scopeQuantity = Number.isFinite(scopeQuantity) ? scopeQuantity : null;
    if (this.scopeQuantity) quantityOrder = [this.scopeQuantity];
    if (!fingerprint) {
      markStage2Idle(projectId, versionId);
      return;
    }

    this.projectId = projectId;
    this.versionId = versionId;
    this.currentFingerprint = fingerprint;
    this.placementFingerprint = placementFingerprint || null;
    this.confirmationFingerprint = confirmationFingerprint || null;
    this.params = params;
    this.ownerRequestId = ownerRequestId;
    this.completedResults = {};
    this.quantityEvaluated = {};
    this.quantityFinal = {};
    this.quantityFinalists = {};
    this.placementResults = {};
    this.bestPerQuantity = {};
    this.confirmationQueued = {}; // track per-qty: confirmation already queued?
    this.quantityPlacementProcessed = {}; // qty -> count of processed (cached + completed + failed)
    this.canonicalJobsRun = 0;
    this.runtimeDiagnostics = { roomSimulationCalls: 0, placementCount: 0, confirmationCount: 0, placementMs: 0, confirmationMs: 0 };
    this.completedJobs = 0;
    this.totalJobsPlanned = 0;
    this.confirmationJobsPlanned = 0;
    this.confirmationJobsDone = 0;
    this.startTime = now();
    this.quantityOrder = quantityOrder;
    // Reset B last-resort state
    this.bState = "not_checked";
    this.bEligibilityReason = null;
    this.bFailedCandidates = [];
    this.bResult = null;
    // Reset practical family evidence tracking
    this.evaluatedFamilyIds = new Set();
    this.failedFamilyIds = new Set();
    this.allStage1FourSubFinalists = (allStage1Finalists && allStage1Finalists[4]) || [];
    this.stage1Complete = !!stage1Complete;
    this.representativeState = new Map();

    // Build the promotion plan per quantity. Iterate quantityOrder so the
    // selected quantity's placement jobs are queued first — its confirmation
    // starts as soon as its placement completes, before other quantities.
    this.controllerPhase = "placement";
    this.queue = [];
    for (const qty of quantityOrder) {
      const finalists = promotionPlan[qty] || [];
      this.quantityFinalists[qty] = finalists;
      this.quantityEvaluated[qty] = 0;
      this.quantityFinal[qty] = finalists.length === 0;
      this.confirmationQueued[qty] = false;
      this.placementResults[qty] = [];
      this.quantityPlacementProcessed[qty] = 0;
      this.confirmationJobsExpectedByQty[qty] = 0;
      this.confirmationJobsDoneByQty[qty] = 0;

      for (const f of finalists) {
        if (placementFingerprint && hasCachedRawTransfer(this.projectId, this.versionId, placementFingerprint, f.id)) {
          this.runtimeDiagnostics.transferCacheHits = (this.runtimeDiagnostics.transferCacheHits || 0) + 1;
          const rawTransfer = getCachedRawTransfer(this.projectId, this.versionId, placementFingerprint, f.id);
          const seatPriorityMap = new Map(rawTransfer.seatPriorityMap || []);
          const placementRanking = buildPlacementRankingTuple(rawTransfer, seatPriorityMap);
          this.placementResults[qty].push({ finalistId: f.id, rawTransfer, placementRanking });
          this.quantityPlacementProcessed[qty]++;
        } else {
          this.runtimeDiagnostics.transferCacheMisses = (this.runtimeDiagnostics.transferCacheMisses || 0) + 1;
          this.queue.push({ finalist: f, quantity: qty, phase: "placement" });
        }
      }
    }

    this.totalJobsPlanned = this.queue.length;

    // Start confirmation for any quantity whose placement is already complete
    // (all finalists were cached). The selected quantity (quantityOrder[0])
    // is processed first so its authoritative result is published ASAP.
    for (const qty of quantityOrder) {
      if (this.isQuantityPlacementComplete(qty) && !this.confirmationQueued[qty]) {
        this.startConfirmationForQuantity(qty);
      }
    }

    markStage2Updating(projectId, versionId, fingerprint, {
      ownerRequestId,
      phase: this.queue.length > 0 ? "placement" : "confirmation",
      completedJobs: 0,
      totalJobsPlanned: this.totalJobsPlanned,
      placementFingerprint: this.placementFingerprint,
    });

    if (this.queue.length === 0 && this.activeJobs.size === 0) {
      // All placement was cached and confirmations are queued — dispatch now.
      this.dispatchNext();
      // EMPTY-QUEUE RULE: if there are still no jobs to run (no placement, no
      // confirmation, no cached transfers) the run must terminate immediately
      // with an explicit outcome. It must NEVER sit in "updating" until the
      // global safety timeout. maybeCheckBAndComplete either completes now
      // (all quantities final, B not eligible) or queues B work — either way
      // the run ends honestly instead of idling for ~300 s doing no work.
      if (this.queue.length === 0 && this.activeJobs.size === 0) {
        this.maybeCheckBAndComplete();
      }
      return;
    }

    const waitMs = Number.isFinite(delay) ? delay : STAGE2_START_DELAY_MS;
    this.startTimer = setTimeout(() => {
      this.startTimer = null;
      if (this.currentFingerprint !== fingerprint) return; // stale
      this.dispatchNext();
    }, waitMs);
  }

  /**
   * Check whether all placement jobs for a quantity are complete (all
   * finalists have raw transfers in placementResults).
   */
  isQuantityPlacementComplete(qty) {
    const finalists = this.quantityFinalists[qty] || [];
    if (finalists.length === 0) return true;
    // Complete when all finalists have been processed (cached, successfully
    // placed, or failed). Failed placements still count as processed — the
    // quantity's confirmation can proceed with whatever placements succeeded.
    return (this.quantityPlacementProcessed[qty] || 0) >= finalists.length;
  }

  /**
   * Start confirmation for a SINGLE quantity after its placement completes.
   * Ranks the quantity's placements P14-independently, selects the best, and
   * queues a confirmation job. Confirmation jobs are inserted at the FRONT of
   * the queue so they are dispatched before remaining placement jobs for other
   * quantities — the selected quantity's authoritative result is published
   * without waiting for non-selected placement to finish.
   */
  startConfirmationForQuantity(qty) {
    if (this.confirmationQueued[qty]) return;
    this.confirmationQueued[qty] = true;

    const placements = this.placementResults[qty] || [];
    this.quantityEvaluated[qty] = 0;
    if (placements.length === 0) {
      this.quantityFinal[qty] = true;
      return;
    }

    // Rank P14-independently and select best
    const ranked = [...placements].sort(comparePlacementResults);
    const best = ranked[0];
    this.bestPerQuantity[qty] = best;

    const W = Number(this.params.roomDims?.widthM);
    const L = Number(this.params.roomDims?.lengthM);

    // Insert confirmation jobs at the FRONT of the queue so they are
    // dispatched before remaining placement jobs for other quantities.
    // For each shortlisted coordinate set, queue:
    //   1. Placement-only (geometric auto-align, 0 dB trims) — existing
    //   2. Delay-only finalists (up to 2: best + second credible variant)
    //   3. Level+delay finalists (up to 2: best + second credible variant)
    // The independent per-source tuning search is run in the MAIN THREAD
    // (cheap re-summation, ~2-20 ms) using the cached RSP transfers. Each
    // finalist's specific tuning is passed to the worker, which only needs
    // to re-sum and run the canonical chain — no search in the worker.
    // Current is supplied by the adapter's buildCurrentCanonicalLayout.
    const confirmationJobs = [];

    // Best raw candidate: full tuning confirmation (placement-only +
    // delay-only + level-delay), reusing its cached raw transfer.
    confirmationJobs.push(...this._buildConfirmationJobsForPlacement(best, qty, W, L));

    // Front/rear coverage safeguard: when the leading raw candidate uses a
    // side/mixed-wall arrangement, the best already-evaluated, physically
    // feasible front/rear-wall candidate also receives canonical confirmation
    // — even when its raw ranking is not tied with the leader. Both
    // candidates receive the SAME processing opportunities (placement-only +
    // delay-only + level-delay), limits and RP22 calculations, reusing the
    // existing Stage 2 per-source transfers (no Stage 1 / physical rerun).
    // Only placements present in `ranked` are eligible — physically rejected
    // or incomplete candidates never enter the promotion set. If no feasible
    // front/rear candidate exists, the existing fallback behaviour stands.
    const bestIsSideMixed = isSideOrMixedWallFamily(best.rawTransfer?.familyId);
    let frontRearSafeguardPlacement = null;
    if (bestIsSideMixed) {
      frontRearSafeguardPlacement = ranked.find((p) =>
        p !== best && !isSideOrMixedWallFamily(p.rawTransfer?.familyId)) || null;
      if (frontRearSafeguardPlacement) {
        confirmationJobs.push(...this._buildConfirmationJobsForPlacement(frontRearSafeguardPlacement, qty, W, L));
      }
    }

    // If there's a tie, queue an alternate confirmation (placement-only).
    // Skip the duplicate placement-only job when the tie alternate is the
    // same placement as the front/rear safeguard — its full tuning search
    // already includes placement-only, so a second placement-only job would
    // process the same candidate twice.
    if (ranked.length > 1 && isPlacementTied(best, ranked[1])) {
      const alternate = ranked[1];
      if (frontRearSafeguardPlacement === alternate) {
        // already covered by the full tuning search above — no duplicate
      } else {
        confirmationJobs.push({
          finalist: { id: alternate.finalistId, familyId: alternate.rawTransfer.familyId, sources: alternate.rawTransfer.sources?.map((s) => ({ xNorm: s.x / W, yNorm: s.y / L, coordinateSpace: "cabinet_centre" })) },
          quantity: qty,
          phase: "confirmation",
          rawTransfer: alternate.rawTransfer,
        });
        this.confirmationJobsPlanned++;
        this.totalJobsPlanned++;
      }
    }

    // unshift inserts at front — confirmation jobs are dispatched before
    // remaining placement jobs for non-selected quantities.
    this.queue.unshift(...confirmationJobs);

    // Track expected confirmations for this quantity
    this.confirmationJobsExpectedByQty[qty] = (this.confirmationJobsExpectedByQty[qty] || 0) + confirmationJobs.length;

    if (this.controllerPhase === "placement") {
      this.controllerPhase = "confirmation";
    }
  }

  /**
   * Build the full confirmation job set (placement-only + delay-only +
   * level-delay variants) for a single placement, reusing its cached raw
   * transfer. The same processing opportunities, limits and RP22 canonical
   * chain are applied to every candidate — no Stage 1 / physical placement
   * rerun, no new tuning search algorithm, no new grade or threshold. Each
   * job carries the placement's own finalistId, familyId, geometry and raw
   * transfer so candidate-specific P19/P20 evidence and processing identity
   * are preserved verbatim.
   *
   * @private
   * @param {object} placement - { finalistId, rawTransfer, placementRanking }
   * @param {number} qty
   * @param {number} W - room width (m) for source normalisation
   * @param {number} L - room length (m) for source normalisation
   * @returns {Array} confirmation jobs for the worker queue
   */
  _buildConfirmationJobsForPlacement(placement, qty, W, L) {
    const rawTransfer = placement.rawTransfer;
    const finalistId = placement.finalistId;
    const familyId = rawTransfer.familyId;
    const sources = rawTransfer.sources?.map((s) => ({ xNorm: s.x / W, yNorm: s.y / L, coordinateSpace: "cabinet_centre" }));
    const jobs = [];

    // 1. Placement-only (always)
    jobs.push({
      finalist: { id: finalistId, familyId, sources },
      quantity: qty,
      phase: "confirmation",
      rawTransfer,
    });
    this.confirmationJobsPlanned++;
    this.totalJobsPlanned++;

    // 2 + 3. Independent per-source tuning search (only if per-source
    // per-seat transfers are available). Run the search in the main thread
    // and queue one confirmation job per tuning finalist.
    const hasPerSourceTransfers = !!(rawTransfer.perSourcePerSeatComplexTransfers?.length);
    if (hasPerSourceTransfers) {
      const rspTransfers = rawTransfer.perSourcePerSeatComplexTransfers.filter((t) => t.seatId === "rsp");
      const searchSources = rawTransfer.sources?.map((s) => ({ yNorm: s.yNorm ?? 0 })) || [];

      // Delay-only finalists (up to 2)
      const delayResult = searchDelayOnly(rspTransfers, searchSources);
      for (const finalist of (delayResult.finalists || [])) {
        jobs.push({
          finalist: { id: finalistId, familyId, sources },
          quantity: qty,
          phase: "confirmation",
          tuningVariant: "delay-only",
          tuning: finalist.tuning,
          rawTransfer,
        });
        this.confirmationJobsPlanned++;
        this.totalJobsPlanned++;
      }

      // Level+delay finalists (up to 2)
      const levelDelayResult = searchLevelAndDelay(rspTransfers, searchSources);
      for (const finalist of (levelDelayResult.finalists || [])) {
        jobs.push({
          finalist: { id: finalistId, familyId, sources },
          quantity: qty,
          phase: "confirmation",
          tuningVariant: "level-delay",
          tuning: finalist.tuning,
          rawTransfer,
        });
        this.confirmationJobsPlanned++;
        this.totalJobsPlanned++;
      }

      // ADI: the electronic settings Stage 1 demonstrated for this arrangement are the
      // starting point of the product-specific assessment, not something to rediscover.
      // They are confirmed through the same canonical chain as every other candidate, so
      // the product's own limits decide whether they stand.
      const carried = stage1ElectronicTuning(this.quantityFinalists[qty], finalistId, sources?.length);
      if (carried) {
        jobs.push({
          finalist: { id: finalistId, familyId, sources },
          quantity: qty,
          phase: "confirmation",
          tuningVariant: "level-delay",
          tuning: carried,
          provisionalElectronic: true,
          rawTransfer,
        });
        this.confirmationJobsPlanned++;
        this.totalJobsPlanned++;
      }
    }
    return jobs;
  }

  startWorker(workerIndex) {
    let worker;
    try {
      worker = new Worker(new URL("./stage2Placement.worker.js", import.meta.url), { type: "module" });
    } catch (error) {
      const fingerprint = this.currentFingerprint;
      const message = `Stage 2 worker could not start: ${error?.message || error}`;
      this.runtimeDiagnostics.lastTerminal = { outcome: "error", error: message, atMs: Date.now() };
      this.cancelAll("superseded");
      markStage2Error(this.projectId, this.versionId, fingerprint, message);
      return false;
    }
    worker.onmessage = (event) => { if (this.workers[workerIndex] === worker) this.handleMessage(workerIndex, event.data || {}); };
    worker.onerror = (event) => { if (this.workers[workerIndex] === worker) this.handleError(workerIndex, event?.message || "Worker error"); };
    worker.onmessageerror = () => { if (this.workers[workerIndex] === worker) this.handleError(workerIndex, "Stage 2 worker message could not be decoded"); };
    this.workers[workerIndex] = worker;
    return true;
  }

  dispatchToWorker(workerIndex, job) {
    const requestId = `stage2-${++this.requestSequence}`;
    this.activeJobs.set(workerIndex, { requestId, ...job, startedAt: now() });
    // seatPriorityMap is a Map used only by the controller for ranking —
    // do not send it to the worker (it would be structured-cloned unnecessarily).
    const { seatPriorityMap, ...workerParams } = this.params;
    const phase = job.phase || "placement";
    const workerMessage = {
      requestId,
      fingerprint: this.currentFingerprint,
      phase,
      finalist: job.finalist,
      ...workerParams,
    };
    // For confirmation phase, pass the cached raw transfer
    if (phase === "confirmation" && job.rawTransfer) {
      workerMessage.rawTransfer = job.rawTransfer;
    }
    // Pass tuning variant (delay-only / level-delay) and the specific tuning
    // array for confirmation phase. The tuning is searched in the main thread
    // and passed to the worker, which only re-sums and runs the canonical chain.
    if (phase === "confirmation" && job.tuningVariant) {
      workerMessage.tuningVariant = job.tuningVariant;
      if (job.provisionalElectronic) workerMessage.provisionalElectronic = true;
      if (job.tuning) {
        workerMessage.tuning = job.tuning;
      }
    }
    // FIX 4: Wrap postMessage — a synchronous failure must enter the same
    // shared terminal settlement path. It must not strand the expected
    // confirmation count or quantity-final state.
    try {
      this.workers[workerIndex].postMessage(workerMessage);
    } catch (err) {
      this.settleJob(workerIndex, {
        type: "error",
        errorMessage: `postMessage failed: ${err?.message || err}`,
      });
      return;
    }
    // Start the watchdog — a silent worker can never hang Stage 2.
    this.startWatchdog(workerIndex);
    this.publishProgress();
  }

  // Keep valid work and watchdogs alive. As current jobs settle, admit
  // only one new speculative job alongside a foreground assessment.
  reserveForegroundSlot(projectId, versionId) {
    const slot = { projectId, versionId };
    this.foregroundSlot = slot;
    return () => {
      if (this.foregroundSlot !== slot) return;
      this.foregroundSlot = null;
      if (this.currentFingerprint && !this.startTimer && this.queue.length
          && this.projectId === projectId && this.versionId === versionId) this.dispatchNext();
    };
  }

  dispatchNext() {
    const slot = this.foregroundSlot;
    const background = slot && slot.projectId === this.projectId && slot.versionId === this.versionId
      && String(this.ownerRequestId || "").startsWith("bda-rec:");
    const limit = background ? Math.max(1, STAGE2_MAX_CONCURRENT_JOBS - 1) : STAGE2_MAX_CONCURRENT_JOBS;
    // Start workers if needed (up to max concurrent)
    while (this.workers.length < limit && this.queue.length > 0) {
      const workerIndex = this.workers.length;
      if (!this.startWorker(workerIndex)) return;
    }

    // Recreate workers terminated by the watchdog (set to null). The worker
    // pool size is preserved, but null slots must be refilled before dispatch.
    for (let i = 0; i < this.workers.length; i++) {
      if (i < limit && !this.workers[i] && this.queue.length > 0) {
        if (!this.startWorker(i)) return;
      }
    }

    // Dispatch to idle workers
    for (let i = 0; i < this.workers.length; i++) {
      if (this.activeJobs.size >= limit) break;
      if (this.workers[i] && !this.activeJobs.has(i) && this.queue.length > 0) {
        const job = this.queue.shift();
        this.dispatchToWorker(i, job);
      }
    }
  }

  handleMessage(workerIndex, message) {
    // Stale fingerprint — clear watchdog + release ownership without settlement.
    // The job belongs to a superseded run; its counters must not affect the
    // current run's expected/done convergence.
    if (message.fingerprint !== this.currentFingerprint) {
      return; // Never release ownership/watchdog of a newer job.
    }
    if (message.type === "diagnostic") {
      const active = this.activeJobs.get(workerIndex);
      if (active?.requestId !== message.requestId) return;
      for (const [key, value] of Object.entries(message.counts || {}))
        this.runtimeDiagnostics[key] = (this.runtimeDiagnostics[key] || 0) + value;
      return;
    }
    // Delegate to the shared terminal settlement path.
    this.settleJob(workerIndex, {
      type: message.type,
      result: message.result,
      requestId: message.requestId,
      errorMessage: message.error,
    });
  }

  handleError(workerIndex, errorMessage) {
    // Delegate to the shared terminal settlement path. Worker onerror is a
    // terminal signal — settle exactly once via the same authority as success.
    this.settleJob(workerIndex, {
      type: "error",
      errorMessage: errorMessage || "Worker error",
    });
  }

  /**
   * Shared terminal settlement for ALL Stage 2 job terminal conditions:
   * successful worker result, worker-reported { type: "error" }, Worker onerror,
   * synchronous postMessage() failure, and watchdog timeout.
   *
   * Every accepted Stage 2 job settles exactly once via this method. The
   * activeJobs map + requestId check is the exactly-once ownership authority:
   * if the job is no longer in activeJobs (already settled by a prior terminal
   * signal), this method returns immediately — no double-counting.
   */
  settleJob(workerIndex, outcome) {
    const active = this.activeJobs.get(workerIndex);
    if (!active) return; // already settled or stale — exactly-once guard

    if (!["complete", "error"].includes(outcome.type)) return;

    // Exactly-once: verify requestId if provided (prevents late duplicate
    // terminal events from a worker that already settled via watchdog).
    if (outcome.requestId && active.requestId !== outcome.requestId) return;

    // Clear the watchdog — the job is settling, no timeout needed.
    this.clearWatchdog(workerIndex);

    // Release ownership.
    this.activeJobs.delete(workerIndex);

    const qty = active.quantity;
    const wasBJob = active.isB === true;
    const phase = active.phase || "placement";
    const isSuccess = outcome.type === "complete" && outcome.result;

    this.runtimeDiagnostics.lastTerminal = { requestId: active.requestId, finalistId: active.finalist?.id,
      quantity: qty, phase, outcome: isSuccess ? "complete" : "error", error: outcome.errorMessage || null, atMs: Date.now() };
    if (!isSuccess) this.runtimeDiagnostics.failedJobs = (this.runtimeDiagnostics.failedJobs || 0) + 1;
    this.completedJobs++;
    this.canonicalJobsRun++;
    this.runtimeDiagnostics[phase + "Count"] = (this.runtimeDiagnostics[phase + "Count"] || 0) + 1;
    this.runtimeDiagnostics[phase + "Ms"] = (this.runtimeDiagnostics[phase + "Ms"] || 0) + Math.max(0, now() - active.startedAt);

    // ── Placement phase: cache raw transfer ──────────────────────────────
    if (phase === "placement") {
      if (isSuccess) {
        const rawTransfer = outcome.result;
        if (this.placementFingerprint) {
          setCachedRawTransfer(this.projectId, this.versionId, this.placementFingerprint, rawTransfer.finalistId, rawTransfer);
        }

        // B-representative: queue exactly one confirmation job now that the
        // raw transfer exists.
        if (active.isRepresentative) {
          const W = Number(this.params.roomDims?.widthM);
          const L = Number(this.params.roomDims?.lengthM);
          this.representativeState.set(rawTransfer.finalistId, "confirmation");
          this.queue.push({
            finalist: { id: rawTransfer.finalistId, familyId: rawTransfer.familyId, sources: rawTransfer.sources?.map((s) => ({ xNorm: s.x / W, yNorm: s.y / L, coordinateSpace: "cabinet_centre" })) },
            quantity: 4,
            phase: "confirmation",
            isRepresentative: true,
            rawTransfer,
          });
          this.confirmationJobsPlanned++;
          this.totalJobsPlanned++;
          this.confirmationJobsExpectedByQty[4] = (this.confirmationJobsExpectedByQty[4] || 0) + 1;
        } else if (wasBJob) {
          // B finalist: queue exactly one confirmation job after placement.
          const W = Number(this.params.roomDims?.widthM);
          const L = Number(this.params.roomDims?.lengthM);
          this.queue.push({
            finalist: { id: rawTransfer.finalistId, familyId: rawTransfer.familyId, sources: rawTransfer.sources?.map((s) => ({ xNorm: s.x / W, yNorm: s.y / L, coordinateSpace: "cabinet_centre" })) },
            quantity: 4,
            phase: "confirmation",
            isB: true,
            rawTransfer,
          });
          this.confirmationJobsPlanned++;
          this.totalJobsPlanned++;
          this.confirmationJobsExpectedByQty[4] = (this.confirmationJobsExpectedByQty[4] || 0) + 1;
        } else {
          const seatPriorityMap = new Map(rawTransfer.seatPriorityMap || []);
          const placementRanking = buildPlacementRankingTuple(rawTransfer, seatPriorityMap);
          if (!this.placementResults[qty]) this.placementResults[qty] = [];
          this.placementResults[qty].push({ finalistId: rawTransfer.finalistId, rawTransfer, placementRanking });
        }
      } else {
        // Placement error (worker-reported, onerror, postMessage failure, or watchdog)
        const failedFamilyId = active.finalist?.familyId;
        if (failedFamilyId && !isBFamily(failedFamilyId) && !isProhibitedFamily(failedFamilyId)) {
          this.failedFamilyIds.add(failedFamilyId);
        }
        if (active.isRepresentative) {
          this.representativeState.set(active.finalist?.id, "failed");
        }
      }
      // Track placement processing for per-quantity completion (normal
      // finalists only — representatives and B are not part of the per-quantity
      // promotion plan and must not affect quantityPlacementProcessed).
      if (!active.isRepresentative && !wasBJob) {
        this.quantityPlacementProcessed[qty] = (this.quantityPlacementProcessed[qty] || 0) + 1;
        if (this.isQuantityPlacementComplete(qty) && !this.confirmationQueued[qty]) {
          this.startConfirmationForQuantity(qty);
        }
      }

      this.publishProgress();
      if (this.queue.length > 0) {
        this.dispatchNext();
      } else if (this.activeJobs.size === 0) {
        this.maybeCheckBAndComplete();
      }
      return;
    }

    // ── Confirmation phase: process canonical result ─────────────────────
    if (isSuccess && active.provisionalElectronic && outcome.result?.localOutput?.eligible !== true) {
      // A completed comparison may be unsuitable. Only the optional variant
      // is excluded. Its ordinary product confirmations still settle normally.
      this.confirmationJobsDone++;
    } else if (isSuccess) {
      this.quantityEvaluated[qty] = (this.quantityEvaluated[qty] || 0) + 1;
      const result = outcome.result;
      if (result.familyId && !isBFamily(result.familyId) && !isProhibitedFamily(result.familyId)) {
        this.evaluatedFamilyIds.add(result.familyId);
      }
      if (active.isRepresentative) {
        this.representativeState.set(active.finalist?.id, "evaluated");
      }
      const seatPriorityMap = this.params?.seatPriorityMap;
      const rankingData = buildStage2RankingTuple(result, seatPriorityMap);
      result.rankingData = rankingData;
      if (!this.completedResults[qty]) this.completedResults[qty] = [];
      this.completedResults[qty].push(result);
      if (meetsStopCondition(rankingData)) {
        this.quantityFinal[qty] = true;
      }
      if (wasBJob) {
        this.bResult = result;
      }
      this.confirmationJobsDone++;
    } else {
      // Failed jobs also settle a progress slot, without becoming candidates.
      this.confirmationJobsDone++;
      // Confirmation error — track failed family/representative
      const failedFamilyId = active.finalist?.familyId;
      if (failedFamilyId && !isBFamily(failedFamilyId) && !isProhibitedFamily(failedFamilyId)) {
        this.failedFamilyIds.add(failedFamilyId);
      }
      if (active.isRepresentative) {
        this.representativeState.set(active.finalist?.id, "failed");
      }
    }

    if (wasBJob) {
      this.bState = "evaluated";
    }

    // KEY FIX: increment confirmationJobsDoneByQty for BOTH success AND error.
    // Previously only the success path incremented this counter, so a failed
    // confirmation job (Worker onerror) left the quantity permanently
    // non-final — confirmationJobsDoneByQty never reached
    // confirmationJobsExpectedByQty, quantityFinal stayed false, and
    // maybeCheckBAndComplete() never published completion.
    if (!wasBJob) {
      this.confirmationJobsDoneByQty[qty] = (this.confirmationJobsDoneByQty[qty] || 0) + 1;
      const expected = this.confirmationJobsExpectedByQty[qty] || 0;
      const done = this.confirmationJobsDoneByQty[qty];
      if (done >= expected && !this.quantityFinal[qty]) {
        this.quantityFinal[qty] = true;
      }
    }

    this.publishProgress();
    // Dispatch next or check B eligibility + completion
    if (this.queue.length > 0) {
      this.dispatchNext();
    } else if (this.activeJobs.size === 0) {
      this.maybeCheckBAndComplete();
    }
  }

  // ── Watchdog ───────────────────────────────────────────────────────────

  /**
   * Start a bounded watchdog for an active job. If the worker does not send
   * a terminal message within STAGE2_WORKER_TIMEOUT_MS, the job is settled
   * as failure and the worker is terminated — Stage 2 can never hang.
   */
  startWatchdog(workerIndex) {
    this.clearWatchdog(workerIndex);
    const timer = setTimeout(() => {
      this.handleWatchdogTimeout(workerIndex);
    }, STAGE2_WORKER_TIMEOUT_MS);
    this.watchdogs.set(workerIndex, timer);
  }

  clearWatchdog(workerIndex) {
    const timer = this.watchdogs.get(workerIndex);
    if (timer) {
      clearTimeout(timer);
      this.watchdogs.delete(workerIndex);
    }
  }

  handleWatchdogTimeout(workerIndex) {
    const active = this.activeJobs.get(workerIndex);
    if (!active) return; // already settled — exactly-once guard

    // Terminate the silent worker. It will be recreated by dispatchNext.
    if (this.workers[workerIndex]) {
      try { this.workers[workerIndex].terminate(); } catch { /* ignore */ }
      this.workers[workerIndex] = null;
    }
    this.clearWatchdog(workerIndex);

    // Settle the job as failure via the shared path.
    this.settleJob(workerIndex, {
      type: "error",
      errorMessage: "Stage 2 worker watchdog timeout",
    });
  }

  publishProgress() {
    const results = this.buildResultsSnapshot();
    const activeQuantities = [...this.activeJobs.values()].map((job) => job.quantity).filter(Number.isFinite);
    const nextQuantity = activeQuantities[0] ?? this.queue[0]?.quantity ?? null;
    results.canonical_jobs_run = this.canonicalJobsRun;
    results.runtime_diagnostics = { ...this.runtimeDiagnostics };
    results.completed_jobs = this.completedJobs;
    results.total_jobs_planned = this.totalJobsPlanned;
    results.scope_quantity = this.scopeQuantity;
    // Phase label reflects the interleaved two-phase architecture. Placement
    // and confirmation can overlap: the selected quantity's confirmation may
    // run while non-selected quantities' placement is still in progress.
    //   "placement" — only placement jobs running (no confirmations yet)
    //   "confirmation_N_of_M" — at least one confirmation has started
    //   "ready" — all complete
    const hasConfirmationStarted = this.confirmationJobsDone > 0
      || (this.queue.some((j) => j.phase === "confirmation"))
      || [...this.activeJobs.values()].some((j) => j.phase === "confirmation");
    if (hasConfirmationStarted || this.controllerPhase === "confirmation") {
      const done = this.confirmationJobsDone;
      const total = this.confirmationJobsPlanned || 1;
      results.phase = `confirmation_${done}_of_${total}`;
    } else if (this.controllerPhase === "placement") {
      results.phase = "placement";
    } else {
      results.phase = Number.isFinite(nextQuantity) ? `evaluating_${nextQuantity}_sub` : "preparing";
    }
    publishStage2Progress(this.projectId, this.versionId, this.currentFingerprint, results, this.placementFingerprint);
  }

  /**
   * Check B eligibility for 4-sub, then complete if ready.
   * Called when the queue is empty and no active jobs remain.
   *
   * B is only checked once all normal quantities are final. The eligibility
   * gate may require additional practical family representatives to be
   * evaluated before B can be considered (these exceed the normal
   * two-per-quantity promotion limit, but only on the exceptional B failure
   * path). If representatives are missing they are queued and completion is
   * deferred. If B is eligible it is generated and queued. Otherwise the
   * controller proceeds to normal completion.
   */
  maybeCheckBAndComplete() {
    const allFinal = this.quantityOrder.every((qty) => this.quantityFinal[qty]);
    if (!allFinal) return;

    // B only applies to 4-sub. Check eligibility (initial or re-check after
    // representative evaluations complete).
    if (!this.quantityOrder.includes(4)) {
      this.bState = "not_eligible";
    } else if (this.bState === "not_checked" || this.bState === "evaluating_representatives") {
      const fourSubResults = this.completedResults[4] || [];

      const eligibility = evaluateBEligibility({
        evaluatedResults: fourSubResults,
        allStage1Finalists: this.allStage1FourSubFinalists,
        stage1Complete: this.stage1Complete,
        evaluatedFamilyIds: this.evaluatedFamilyIds,
        failedFamilyIds: this.failedFamilyIds,
        fingerprint: this.currentFingerprint,
        currentFingerprint: this.currentFingerprint,
      });

      this.bEligibilityReason = eligibility.reason;
      this.bFailedCandidates = eligibility.failedCandidates;

      // Required practical representatives still missing — queue their best
      // finalist for canonical evaluation, then defer completion.
      if (eligibility.missingRepresentatives && eligibility.missingRepresentatives.length > 0) {
        this.bState = "evaluating_representatives";
        const W = Number(this.params.roomDims?.widthM);
        const L = Number(this.params.roomDims?.lengthM);
        let queuedAny = false;
        for (const rep of eligibility.missingRepresentatives) {
          const repId = rep.finalist?.id;
          if (!repId) continue;
          const repState = this.representativeState.get(repId);
          // Skip representatives already evaluated or failed — they must not
          // be re-queued for the same fingerprint.
          if (repState === "evaluated" || repState === "failed") continue;
          // Skip if the family already has a successful evaluation
          if (this.evaluatedFamilyIds.has(rep.familyId)) continue;
          // If a placement or confirmation job is already in-flight, don't duplicate
          if (repState === "placement" || repState === "confirmation") continue;

          // If the raw transfer is already cached (from a prior run or cold
          // hydration), queue the confirmation directly — skip placement.
          if (this.placementFingerprint && hasCachedRawTransfer(this.projectId, this.versionId, this.placementFingerprint, repId)) {
            const rawTransfer = getCachedRawTransfer(this.projectId, this.versionId, this.placementFingerprint, repId);
            this.representativeState.set(repId, "confirmation");
            this.queue.push({
              finalist: { id: repId, familyId: rep.familyId, sources: rawTransfer.sources?.map((s) => ({ xNorm: s.x / W, yNorm: s.y / L, coordinateSpace: "cabinet_centre" })) },
              quantity: 4,
              phase: "confirmation",
              isRepresentative: true,
              rawTransfer,
            });
            this.confirmationJobsPlanned++;
            this.totalJobsPlanned++;
            this.confirmationJobsExpectedByQty[4] = (this.confirmationJobsExpectedByQty[4] || 0) + 1;
            queuedAny = true;
          } else {
            // Queue for placement/raw transfer. The confirmation will be
            // queued automatically when this placement completes.
            this.representativeState.set(repId, "placement");
            this.queue.push({ finalist: rep.finalist, quantity: 4, phase: "placement", isRepresentative: true });
            this.totalJobsPlanned++;
            queuedAny = true;
          }
        }
        if (queuedAny) {
          this.dispatchNext();
        }
        return; // defer completion until representatives are evaluated
      }

      if (eligibility.eligible) {
        // Generate B finalist and queue it for evaluation
        this.bState = "queued";
        const bFinalist = generateBFinalist();
        this.queue.push({ finalist: bFinalist, quantity: 4, phase: "placement", isB: true });
        this.totalJobsPlanned++;
        this.dispatchNext();
        return; // defer completion until B is evaluated
      }

      this.bState = "not_eligible";
    }

    // B is queued and still running — wait
    if (this.bState === "queued") return;

    // B is evaluated or not eligible — proceed to completion
    this.checkComplete();
  }

  checkComplete() {
    const allFinal = this.quantityOrder.every((qty) => this.quantityFinal[qty]);
    if (!allFinal) return;

    const results = this.buildResultsSnapshot();
    results.canonical_jobs_run = this.canonicalJobsRun;
    results.runtime_diagnostics = { ...this.runtimeDiagnostics };
    results.completed_jobs = this.completedJobs;
    results.total_jobs_planned = this.totalJobsPlanned;
    results.phase = "ready";
    results.scope_quantity = this.scopeQuantity;
    results.total_runtime_ms = Math.max(0, now() - this.startTime);
    results.b_eligible = this.bState === "queued" || this.bState === "evaluated";
    results.b_evaluated = this.bState === "evaluated" && this.bResult != null;
    results.b_eligibility_reason = this.bEligibilityReason;
    results.b_failed_candidates = this.bFailedCandidates;
    results.b_result = this.bResult;

    publishStage2Complete(this.projectId, this.versionId, this.currentFingerprint, results, this.placementFingerprint);
    // A selected-quantity result is partial by design: never written to the
    // shared all-quantity cache, so it cannot be mistaken for a full study.
    if (!this.scopeQuantity) this.persist(this.projectId, this.versionId, this.currentFingerprint, results);
    this.cancelAll("complete");
  }

  buildResultsSnapshot() {
    const snapshot = {};
    const quantityMap = {
      1: "one_sub_result",
      2: "two_sub_result",
      3: "three_sub_result",
      4: "four_sub_result",
    };
    let overallBest = null;

    for (const qty of [1, 2, 3, 4]) {
      const evaluated = this.completedResults[qty] || [];
      if (!evaluated.length) {
        snapshot[quantityMap[qty]] = null;
        continue;
      }
      // PRACTICAL PLACEMENT PREFERENCE raw-transfer accessor (best-effort,
      // existing evidence only): used solely by the shared-null
      // compelling-benefit exception. The default front/rear preference and
      // the P19/P20 Level comparisons need no raw transfer.
      const practicalGetRawTransfer = (result) => {
        if (!result?.finalistId || !this.placementFingerprint) return null;
        try {
          return getCachedRawTransfer(this.projectId, this.versionId, this.placementFingerprint, result.finalistId) || null;
        } catch { return null; }
      };
      // Fresh construction: no historical bestFinalist to preserve — always
      // re-select via the practical front/rear preference over the eligible
      // ranked pool. The eligibility gate, rejected-candidate preservation and
      // overall_best selection all live in the shared authority.
      const qtySnapshot = buildCanonicalQuantitySnapshot(evaluated, qty, {
        getRawTransfer: practicalGetRawTransfer,
        preserveBest: null,
      });
      snapshot[quantityMap[qty]] = qtySnapshot;
      // overall_best is the best-RANKED candidate across ALL quantities (the
      // documented rule lives in stage2OverallBestSelection.js). It is never
      // "the first quantity that happened to be processed": a one-sub candidate
      // must not be labelled overall best merely because it was ranked first.
      if (qtySnapshot.bestFinalist) {
        overallBest = betterOverallBest(overallBest, { quantity: qty, ...qtySnapshot.bestFinalist });
      }
    }

    snapshot.overall_best = overallBest;
    return snapshot;
  }

  cancelAll(outcome = "cancelled") {
    const hadWork = this.queue.length > 0 || this.activeJobs.size > 0 || this.startTimer;
    if (this.startTimer) clearTimeout(this.startTimer);
    this.startTimer = null;
    if (hadWork && !["complete", "superseded"].includes(outcome)) {
      setMemory(this.projectId, this.versionId, {
        status: outcome === "request-fingerprint-stale" ? "stale" : "cancelled",
        errorMessage: outcome, runtimeDiagnostics: { ...this.runtimeDiagnostics },
      });
    }
    this.currentFingerprint = null;
    this.queue = [];
    // Clear all watchdogs — no terminal settlement will fire for cancelled jobs.
    for (const timer of this.watchdogs.values()) {
      clearTimeout(timer);
    }
    this.watchdogs.clear();
    for (let i = 0; i < this.workers.length; i++) {
      if (this.workers[i]) {
        try { this.workers[i].terminate(); } catch { /* ignore */ }
      }
    }
    this.workers = [];
    this.activeJobs.clear();
  }

  async persist(projectId, versionId, fingerprint, results) {
    if (!projectId || projectId === "free" || !results) return;
    try {
      const placement = this.placementFingerprint;
      const stillSelected = () => {
        const current = getMemory(projectId, versionId);
        return current.status === 'complete' && current.fingerprint === fingerprint &&
          current.placementFingerprint === placement;
      };
      // The full study is available to the UI immediately. Let a rapid
      // product/layout comparison replace it before uploading optional data.
      const finishedAt = Date.now();
      await new Promise(resolve=>setTimeout(resolve,8000));
      if (!stillSelected()) return;
      // Let the selected design claim the write budget first. Only delay
      // this reconstructable cache, never the selected design or its bank.
      const selected = () => {
        const attempt = readPublicationAttempt(projectId, versionId);
        return attempt?.status==='acknowledged' && Date.parse(attempt.at)>=finishedAt;
      };
      if (!selected()) await new Promise(resolve=>{
        const finish = () => { clearTimeout(timer); unsubscribe(); resolve(); };
        const timer = setTimeout(finish,52000);
        const unsubscribe = subscribePublicationAttempt(projectId,versionId,()=>{
          if (!stillSelected() || selected()) finish();
        });
      });
      if (!stillSelected()) return;
      const { syncStage2PlacementCache } = await import("./stage2PlacementPersistence.js");
      // Extract raw transfers from the in-memory cache for this placement
      // fingerprint so they persist across cold reopen + P14 switches.
      if (!stillSelected()) return;
      let rawTransfersObj = null;
      if (placement) {
        const rawTransfersMap = getCachedRawTransfersForFingerprint(projectId, versionId, placement);
        if (rawTransfersMap.size > 0) {
          rawTransfersObj = {};
          for (const [finalistId, rawTransfer] of rawTransfersMap.entries()) {
            rawTransfersObj[finalistId] = rawTransfer;
          }
        }
      }
      await syncStage2PlacementCache(
        projectId,
        versionId,
        fingerprint,
        results,
        placement,
        rawTransfersObj,
        null, stillSelected,
      );
    } catch (error) {
      // Persistence is diagnostic; keep the calculation in memory.
      console.warn("Placement cache", error?.persistenceOutcome || "outcome_unverified", error?.message);
    }
  }
}

export const stage2PlacementController = new Stage2PlacementController();