// buildReviewSetPayload.js
// ---------------------------------------------------------------------------
// Private Engineering Review (Phase 1): builds the compact archive payload for
// ONE completed recommendation set, from the recommendations the dealer was
// actually shown.
//
// READ-ONLY and pure. It evaluates nothing, recalculates nothing and changes no
// acoustic logic, ranking, qualification or RP22 grade. Every value is copied
// verbatim from the presented options and the Stage 2 results behind them.
//
// What is kept (everything needed to redraw and judge the recommendation):
//   Stage 1  presented 1/2/4 options: wall coordinates, verdict + rationale,
//            screening metrics, the 20-120 Hz qualified response of the RSP and
//            of EVERY occupied seat, and the best side-wall alternative.
//   Stage 2  the presented shortlist and the RP22 evidence behind each option.
//   Design   room, seats (with priority) and RSP, so layouts can be redrawn.
//
// What is deliberately NOT kept: the 32 PPO refinement response evidence
// (about three quarters of a finalist, and not what the cards plot), discovery
// screening, raw modal transfers, unselected finalists and the full optimiser
// plan. See docs/engineering-review-phase1.md for the measured sizes.
// ---------------------------------------------------------------------------

import { resolveSeatPriority } from "@/components/utils/seatPriorityAuthority";

export const REVIEW_PAYLOAD_SCHEMA = 1;

const RP22_NUMERIC_KEYS = [
  "p14TargetDb", "p14TargetLevel", "p14AchievedDb", "p14AchievedLevel", "p14ShortfallDb", "p14HeadroomDb",
  "achievedP18Hz", "p18AchievedLevel",
  "achievedP19Level", "achievedP19VariationDb", "achievedP20Level", "achievedP20VariationDb",
  "assessmentStartHz", "assessmentEndHz", "transitionHz",
];
const RP22_BOOLEAN_KEYS = ["requestedP14Pass", "limited", "p14Limited", "p18Limited"];
const STAGE2_BUCKETS = ["one_sub_result", "two_sub_result", "four_sub_result"];

const finiteOrNull = (value) => (typeof value === "number" && Number.isFinite(value) ? value : null);

function compactStage1Option(option, { nested = false } = {}) {
  const out = {
    quantity: option.quantity,
    finalistId: option.finalistId ?? null,
    familyId: option.familyId ?? null,
    familyLabel: option.familyLabel ?? null,
    coordinates: (option.coordinates || []).map((c) => ({ x: c.x, y: c.y, placement: c.placement })),
    evidenceKey: option.evidenceKey,
    placementKind: option.placementKind === "alternative" ? "alternative" : "practical",
    screening: option.screening ?? null,
    qualificationCurves: option.qualificationCurves ?? null,
    qualificationFailures: option.qualificationFailures ?? [],
    recommendation: option.recommendation ?? null,
  };
  if (!nested && option.sideWallAlternative?.ready) {
    out.sideWallAlternative = compactStage1Option(option.sideWallAlternative, { nested: true });
  }
  return out;
}

function findStage2Result(stage2State, option) {
  if (!option?.finalistId) return null;
  for (const bucket of STAGE2_BUCKETS) {
    const list = stage2State?.[bucket]?.evaluatedFinalists;
    if (!Array.isArray(list)) continue;
    const hit = list.find((r) => r?.finalistId === option.finalistId && Number(r.quantity) === option.quantity);
    if (hit) return hit;
  }
  return null;
}

function rp22Evidence(result) {
  if (!result) return null;
  const out = {};
  for (const key of RP22_NUMERIC_KEYS) out[key] = finiteOrNull(result[key]);
  for (const key of RP22_BOOLEAN_KEYS) out[key] = typeof result[key] === "boolean" ? result[key] : null;
  out.p14TargetBasis = typeof result.p14TargetBasis === "string" ? result.p14TargetBasis : null;
  const perSeat = (rows) => (Array.isArray(rows) ? rows : []).map((row) => ({
    seatId: String(row?.seatId || ""),
    isPrimary: typeof row?.isPrimary === "boolean" ? row.isPrimary : null,
    variationDbRaw: finiteOrNull(row?.variationDbRaw),
    wholeDbDeviation: finiteOrNull(row?.wholeDbDeviation),
    level: finiteOrNull(row?.level),
    worstFrequencyHz: finiteOrNull(row?.worstFrequencyHz),
  }));
  out.perSeatP19 = perSeat(result.perSeatP19);
  out.perSeatP20 = perSeat(result.perSeatP20);
  return out;
}

function compactStage2Option(option, stage2State) {
  return {
    quantity: option.quantity,
    finalistId: option.finalistId ?? null,
    familyId: option.familyId ?? null,
    coordinates: (option.coordinates || []).map((c) => ({ x: c.x, y: c.y, placement: c.placement })),
    model: option.model ?? null,
    bottomHeightM: finiteOrNull(option.bottomHeightM),
    p19: option.p19 ?? null,
    p20Primary: option.p20Primary ?? null,
    p20Secondary: option.p20Secondary ?? null,
    valid: option.valid === true,
    terminal: option.terminal === true,
    physicalRejection: option.physicalRejection === true,
    placementKind: option.placementKind === "alternative" ? "alternative" : "practical",
    isSideOrMixed: option.isSideOrMixed === true,
    improvement: option.improvement ?? null,
    compromises: option.compromises ?? [],
    rp22: rp22Evidence(findStage2Result(stage2State, option)),
  };
}

/**
 * @param {object} input
 * @param {string} input.projectId
 * @param {string} input.versionId
 * @param {object} input.stage1 — { fingerprint, candidateCount, criteriaVersion, options }
 * @param {object|null} input.stage2 — { fingerprint, model, p14TargetKey, options, state } or null
 * @param {object} input.design — { roomDims, rspPosition, seatingPositions, subModel, p14TargetKey, amplifierPowerPerSubW }
 * @returns {object|null} a JSON-safe payload, or null when the set is not complete
 */
export function buildReviewSetPayload({ projectId, versionId, stage1, stage2, design }) {
  const options = (stage1?.options || []).filter((o) => o && o.ready === true);
  if (!projectId || !versionId || !stage1?.fingerprint || options.length === 0 || !design?.roomDims) return null;

  const seats = (design.seatingPositions || [])
    .filter((s) => Number.isFinite(s?.x) && Number.isFinite(s?.y))
    .map((s) => ({
      id: String(s.id ?? ""),
      x: s.x,
      y: s.y,
      z: finiteOrNull(s.z),
      rowNumber: finiteOrNull(s.rowNumber),
      priority: resolveSeatPriority(s),
    }));
  const rsp = Number.isFinite(design.rspPosition?.x) && Number.isFinite(design.rspPosition?.y)
    ? { x: design.rspPosition.x, y: design.rspPosition.y } : null;

  const payload = {
    schema: REVIEW_PAYLOAD_SCHEMA,
    project_id: projectId,
    version_id: versionId,
    stage1: {
      fingerprint: stage1.fingerprint,
      candidate_count: Number.isInteger(stage1.candidateCount) && stage1.candidateCount > 0 ? stage1.candidateCount : null,
      criteria_version: stage1.criteriaVersion ?? null,
      options: options.map((o) => compactStage1Option(o)),
    },
    stage2: stage2?.fingerprint
      ? {
          fingerprint: stage2.fingerprint,
          model: stage2.model ?? null,
          p14_target_key: stage2.p14TargetKey ?? null,
          options: (stage2.options || []).map((o) => compactStage2Option(o, stage2.state)),
        }
      : null,
    design: {
      room: { widthM: design.roomDims.widthM, lengthM: design.roomDims.lengthM, heightM: design.roomDims.heightM },
      rsp,
      seats,
      sub_model: design.subModel ?? null,
      p14_target_key: design.p14TargetKey ?? null,
      amplifier_power_per_sub_w: finiteOrNull(design.amplifierPowerPerSubW),
    },
  };
  // JSON-normalise (drops undefined) so what is sent is exactly what is hashed.
  return JSON.parse(JSON.stringify(payload));
}