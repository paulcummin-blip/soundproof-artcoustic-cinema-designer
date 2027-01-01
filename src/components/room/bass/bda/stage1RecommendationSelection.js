// stage1RecommendationSelection.js
// ---------------------------------------------------------------------------
// Model-independent Stage 1 placement recommendation selection.
//
// Reads the Stage 1 placement store (which holds product-independent, P14-
// independent geometric discovery results) and builds one recommendation
// option per quantity (1, 2, 4). Each option carries the best practical
// front/rear-wall arrangement's actual evaluated coordinates and screening
// evidence. The best side-wall candidate is retained per quantity as
// comparative evidence, but is NOT shown as a recommendation — the
// exceptional side-wall threshold is validated separately.
//
// This module is READ-ONLY: it reads the Stage 1 store and the design
// context. It compares saved refined curves for preliminary advice without
// rerunning the search, changing engineering or replacing a validated commissioned choice.
// The finalists it reads are already wall-only (the engine applies the
// wall-only filter before finalist selection).
//
// No RP22 grades are fabricated from Stage 1 screening metrics. The
// screening values (smoothness, nulls, spatial variation) are presented as
// comparative acoustic evidence, not as RP22 Performance Levels.
// ---------------------------------------------------------------------------

import { compareScreeningResults } from "../stage1/stage1Screening";
import { finalistKey, verifiedFinalist } from "../stage1/stage1FinalistEvidence";
import { getFamilyDisplayMetadata, isApprovedStage1Arrangement } from "../stage1/stage1FamilyRegistry";
import { buildRecommendationVerdict, markAcousticRanking } from "./stage1RecommendationVerdict";
import { assessPracticalEvidence } from "./stage1PracticalEvidence";
import { QUALIFICATION_CRITERIA_VERSION } from "../stage1/stage1AcousticQualification";
import { finalistMethodCurrent } from "../stage1/stage1EvidenceMethod";
import { allowsStage1AutomaticPlacement } from "../stage1/stage1AutomaticPlacementPolicy";
import { selectPreliminaryPlacement } from "./stage1CancellationJudgement";
import { stage1Installation } from "../stage1/stage1Installation";
import { PRELIMINARY_CANCELLATION_VERSION } from './stage1PrimaryNullMarkers';

const QUANTITY_BUCKETS = [
  { quantity: 1, key: "one_sub_result" },
  { quantity: 2, key: "two_sub_result" },
  { quantity: 4, key: "four_sub_result" },
];

/**
 * Is a source on a front or rear wall (yNorm = 0 or 1)? Corner positions
 * (xNorm = 0/1 AND yNorm = 0/1) count as front/rear — a corner subwoofer is
 * practically a front/rear-wall placement.
 * @private
 */
function isFrontRearWallSource(source) {
  const y = source?.yNorm;
  return Number.isFinite(y) && (y <= 0 || y >= 1);
}

/**
 * Is a source on a side wall ONLY (xNorm = 0/1 with 0 < yNorm < 1)?
 * A corner is NOT side-only — it is front/rear.
 * @private
 */
function isSideWallOnlySource(source) {
  const x = source?.xNorm;
  const y = source?.yNorm;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const onSide = x <= 0 || x >= 1;
  const onFrontRear = y <= 0 || y >= 1;
  return onSide && !onFrontRear;
}

/**
 * Is a finalist a practical front/rear-wall arrangement? Every source must
 * be on a front or rear wall.
 * @private
 */
function isFrontRearArrangement(finalist) {
  const sources = Array.isArray(finalist?.sources) ? finalist.sources : [];
  if (sources.length === 0) return false;
  return allowsStage1AutomaticPlacement(finalist) && isApprovedStage1Arrangement(sources) && sources.every(isFrontRearWallSource);
}

/**
 * Is a finalist a side-wall arrangement? At least one source is on a side
 * wall only (not on a front/rear wall).
 * @private
 */
function isSideWallArrangement(finalist) {
  const sources = Array.isArray(finalist?.sources) ? finalist.sources : [];
  if (sources.length === 0) return false;
  return sources.some(isSideWallOnlySource);
}

/**
 * Derive the wall placement ("front" | "rear") for a source from its yNorm.
 * @private
 */
function placementForSource(source) {
  const y = source?.yNorm;
  if (!Number.isFinite(y)) return "front";
  return y >= 1 ? "rear" : "front";
}

/**
 * Build the coordinate array for a Stage 1 finalist. Each coordinate
 * carries the virtual-source position (x, y in metres) and the wall
 * placement ("front" | "rear"). These are WALL positions, not cabinet
 * centres — cabinet offsets belong to subsequent product evaluation.
 * @private
 */
function buildCoordinates(finalist, roomDims) {
  return finalist.sources.map(source => ({
    x: Number((source.xNorm * roomDims.widthM).toFixed(3)),
    y: Number((source.yNorm * roomDims.lengthM).toFixed(3)),
    placement: placementForSource(source),
  }));
}

// UAT-11A: display-only comparison centres. Read the same installation
// authority used for the actual transfer, not the rounded wall-plan coordinates.
// The independently assessed current design already carries exact acoustic centres.
function comparisonCentres(finalist, roomDims, placementKind) {
  try {
    const installation = stage1Installation(roomDims);
    const centres = finalist.sources.map(source => {
      const xyz = placementKind === "current" ? source.centreM : installation.centre(source);
      if (!xyz || ![xyz.x, xyz.y, xyz.z].every(Number.isFinite)) return null;
      return { x: xyz.x, y: xyz.y, z: xyz.z, placement: placementKind === "current"
        ? (xyz.y < roomDims.lengthM / 2 ? "front" : "rear") : placementForSource(source) };
    });
    return centres.every(Boolean) ? centres : null;
  } catch {
    return null;
  }
}

/**
 * Format a screening metric for display. Returns a compact, human-readable
 * comparative string without RP22 grade language.
 * @private
 */
function formatScreeningMetrics(screening) {
  const s = screening || {};
  return {
    primarySevereProblemCount: Number.isFinite(s.primarySevereProblemCount)
      ? Number(s.primarySevereProblemCount) : null,
    worstPrimarySpatialVariation: Number.isFinite(s.worstPrimarySpatialVariation)
      ? Number(s.worstPrimarySpatialVariation) : null,
    primaryResponseSmoothness: Number.isFinite(s.primaryResponseSmoothness)
      ? Number(s.primaryResponseSmoothness) : null,
    primaryRspCoherence: Number.isFinite(s.primaryRspCoherence)
      ? Number(s.primaryRspCoherence) : null,
    secondarySpatialConsistency: Number.isFinite(s.secondarySpatialConsistency)
      ? Number(s.secondarySpatialConsistency) : null,
    efficiencyIndicator: Number.isFinite(s.efficiencyIndicator)
      ? Number(s.efficiencyIndicator) : null,
    // Validated frequency-defined depression metrics (comparative Stage 1
    // evidence, never RP22 Performance Levels).
    deepestRspDepression: s.deepestRspDepression
      ? {
          depthDb: Number.isFinite(s.deepestRspDepression.depthDb) ? Number(s.deepestRspDepression.depthDb) : null,
          centreHz: Number.isFinite(s.deepestRspDepression.centreHz) ? Number(s.deepestRspDepression.centreHz) : null,
        }
      : null,
    deepestPrimaryDepression: s.deepestPrimaryDepression
      ? {
          depthDb: Number.isFinite(s.deepestPrimaryDepression.depthDb) ? Number(s.deepestPrimaryDepression.depthDb) : null,
          centreHz: Number.isFinite(s.deepestPrimaryDepression.centreHz) ? Number(s.deepestPrimaryDepression.centreHz) : null,
        }
      : null,
    primarySeatsWithSevereBroadNulls: Number.isFinite(s.primarySeatsWithSevereBroadNulls)
      ? Number(s.primarySeatsWithSevereBroadNulls) : null,
    primarySeatCount: Number.isFinite(s.primarySeatCount) ? Number(s.primarySeatCount) : null,
  };
}

/**
 * Build a compact Stage 1 recommendation option from a finalist.
 * @private
 */
export function buildStage1Option(finalist, quantity, placementKind, fingerprint, context, result = null) {
  if (!finalist) return null;
  const key = finalistKey(finalist, quantity, fingerprint);
  if (!key || !context?.roomDims) return null;
  // Evidence from an earlier assessment method is refreshed through the same
  // recovery as a missing response: the design and its other evidence are untouched.
  const ready = verifiedFinalist(finalist, quantity, fingerprint, context.seatingPositions)
    && (!result || finalistMethodCurrent(finalist));
  const coordinates = buildCoordinates(finalist, context.roomDims);
  if (coordinates.length === 0) return null;
  if (coordinates.some((c) => !Number.isFinite(c.x) || !Number.isFinite(c.y))) return null;

  const meta = getFamilyDisplayMetadata(finalist.familyId) || {};
  const qualificationCurves = ready && finalist.qualification?.key === key && finalist.qualification?.version === QUALIFICATION_CRITERIA_VERSION
    ? finalist.qualification.curves || null : null;
  return {
    quantity,
    finalistId: finalist.id || null,
    familyId: finalist.familyId || null,
    familyLabel: meta.label || finalist.familyId || null,
    coordinates,
    comparisonCentres: ready ? comparisonCentres(finalist, context.roomDims, placementKind) : null,
    fingerprint, evidenceKey: key, ready,
    screening: ready ? formatScreeningMetrics(finalist.screening) : null,
    responseEvidence: ready ? finalist.responseEvidence : null,
    // ADI: the demonstrated electronic settings behind that (optimised) evidence, and the
    // neutral evidence they were optimised from. Null when Stage 1 kept the neutral response.
    electronic: ready ? finalist.electronic || null : null,
    // 20–120 Hz qualified response of THIS finalist, only when keyed to it.
    qualificationCurves,
    preliminaryAcoustics: ready ? finalist.preliminaryAcoustics : null,
    primaryCancellations: ready ? finalist.preliminaryAcoustics?.primary ?? null : null,
    // Older saved evidence can show its curves, but not assert a clipped cancellation.
    practical: qualificationCurves ? assessPracticalEvidence({ curves: qualificationCurves, roomDims: context.roomDims,
      cancellationEvents: finalist.preliminaryAcoustics?.occupied ?? [] }) : null,
    qualificationFailures: ready && finalist.qualification?.key === key
      ? (finalist.qualification.failures || []).map((f) => ({ parameter: f.parameter, group: f.group, hz: f.hz })) : [],
    placementKind,
    // ADI-03: qualification verdict. A side-wall alternative (result = null)
    // is comparative evidence only and carries no verdict.
    recommendation: result ? buildRecommendationVerdict(result, finalist, key, ready) : null,
    isStage1: true,
  };
}

/**
 * Build Stage 1 model-independent recommendation options from the Stage 1
 * placement store state. Returns exactly one option per quantity (1, 2, 4),
 * or null for a quantity with no valid wall-only finalist.
 *
 * The best practical front/rear-wall arrangement is the normal
 * recommendation. The best side-wall candidate is retained as
 * `sideWallAlternative` on the option for future threshold validation, but
 * is NOT shown as a separate recommendation card.
 *
 * @param {object} stage1State — Stage 1 placement store state
 * @param {object} context — { roomDims } (unused by this module but kept
 *   for call-site stability)
 * @returns {Array} array of 3 option-or-null entries (1-sub, 2-sub, 4-sub)
 */
export function buildStage1Recommendations(stage1State, context) {
  if (!stage1State || stage1State.status !== "complete") return [];
  const runFingerprint = stage1State.fingerprint || null;

  const options = [];
  for (const bucket of QUANTITY_BUCKETS) {
    const result = stage1State[bucket.key];
    const finalists = Array.isArray(result?.finalists) ? result.finalists : [];
    const original = recommendationTarget(result);
    const verified = (f) => isFrontRearArrangement(f)
      && verifiedFinalist(f, bucket.quantity, runFingerprint, context.seatingPositions)
      && finalistMethodCurrent(f);
    const savedAdvice = result?.preliminaryAdviceVersion === PRELIMINARY_CANCELLATION_VERSION && result.preliminaryRecommendationId && [original, result.preliminaryRecommendationFinalist, ...finalists]
      .find(f => f?.id === result.preliminaryRecommendationId);
    // Old caches can compare only their retained, fully assessed finalists.
    // Reading one never refreshes a design or writes a new cache.
    const chosen = bucket.quantity !== context.commissionedQuantity && original && verified(original) && result?.recommendationStatus !== "unable"
      ? verified(savedAdvice) && savedAdvice.preliminaryAcoustics?.version === PRELIMINARY_CANCELLATION_VERSION
        ? savedAdvice
        : selectPreliminaryPlacement(original, [...finalists, result?.preliminaryRecommendationFinalist].filter(f => f && verified(f)))
      : original;
    const option = buildStage1Option(chosen, bucket.quantity, "practical", runFingerprint, context, result);
    if (option) {
      const alternative = finalists.filter(f => allowsStage1AutomaticPlacement(f, context.roomDims) && isApprovedStage1Arrangement(f.sources) && isSideWallArrangement(f))
        .filter(f => verifiedFinalist(f, bucket.quantity, runFingerprint, context.seatingPositions))
        .sort(compareScreeningResults)[0];
      option.sideWallAlternative = buildStage1Option(alternative, bucket.quantity, "alternative", runFingerprint, context);
    }
    options.push(option);
  }

  markAcousticRanking(options);
  return options;
}
export function recommendationTarget(result) {
  if (!result) return null;
  const finalists = Array.isArray(result.finalists) ? result.finalists : [];
  if ("recommendationId" in result) {
    const target = [result.recommendationFinalist, ...finalists].find(f => f?.id && f.id === result.recommendationId);
    return isFrontRearArrangement(target) ? target : null;
  }
  // Historical caches have no pinned winner. Prefer a previously refined
  // practical arrangement. A discovery-only target must finish refinement
  // before either its graph or its screening can reach the card.
  const practical = finalists.filter(isFrontRearArrangement).sort(compareScreeningResults);
  return practical.find(f => f.discoveryScreening) || practical[0] || null;
}