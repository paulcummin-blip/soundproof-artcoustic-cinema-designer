// stage1AddedCoverage.js
// The small set of ADDITIONAL Stage 1 placement candidates, generated alongside the
// existing families. Point-source, normalised coordinates, wall positions only.
// This is NOT an extended grid and NOT independent refinement: each addition is a
// specific practical topology that the benchmark showed the existing families miss.
//
//   1 source : rear-wall sweep (the existing search sweeps the front wall only)
//   2 sources: asymmetric front-singleton + rear-singleton pairs
//   4 sources: four in one row along the front wall or the rear wall
//
// Model independence: Stage 1 is product-independent, so no specific product's cabinet
// decides whether a placement is eligible. An added candidate is kept only if it meets
// the model-independent physical limits below (inside the room, and no two sources on
// one wall closer than the narrowest catalogued subwoofer cabinet could physically sit).
// Product-specific cabinet clearance is verified in Stage 2 for the product actually
// selected, unchanged.

import { FAMILY_IDS } from "./stage1FamilyRegistry";
import { WALL_BUFFER_M } from "@/components/utils/subwooferInstanceMigration";
import { subDimsMM } from "@/components/data/subwooferData";
import { STAGE1_LOCAL_SEARCH } from "./stage1Constants";
import { filterAProhibited } from "./stage1GeometryValidator";
import { buildPhysicalArrangementFingerprint } from "./stage1PhysicalArrangementFingerprint";

const roundNorm = (v) => Math.round(v * 1000) / 1000;
const src = (xNorm, yNorm) => ({ xNorm: roundNorm(xNorm), yNorm: roundNorm(yNorm) });
function cand(familyId, sources, symmetryState) {
  const id = `${familyId}:${sources.map((s) => `${s.xNorm}_${s.yNorm}`).join("|")}`;
  return { id, familyId, sources, searchTier: 2, symmetryState, seedDisplacement: 0 };
}
const steps = (min, max, step) => {
  const out = [];
  for (let v = min; v <= max + 1e-9; v += step) out.push(roundNorm(v));
  return out;
};

// Front/rear singleton positions for the asymmetric pair (coarse, 5 x 5).
const ASYMMETRIC_PAIR_POSITIONS = Object.freeze([0.2, 0.35, 0.5, 0.65, 0.8]);
// Mirrored-pair parameters for a four-source row (outer and inner pair).
const ROW_PAIR_PARAMS = Object.freeze([0.05, 0.15, 0.25, 0.35, 0.45]);

function rearWallSweep() {
  const { frontWallRange, coarseStep } = STAGE1_LOCAL_SEARCH;
  return steps(frontWallRange.min, frontWallRange.max, coarseStep)
    .map((x) => cand(FAMILY_IDS.ONE_BOUNDARY_CUSTOM, [src(x, 1)], "symmetric"));
}

function asymmetricPairs() {
  const out = [];
  for (const xf of ASYMMETRIC_PAIR_POSITIONS) {
    for (const xr of ASYMMETRIC_PAIR_POSITIONS) {
      out.push(cand(FAMILY_IDS.TWO_ASYMMETRIC_BOUNDARY_CUSTOM, [src(xf, 0), src(xr, 1)], "asymmetric"));
    }
  }
  return out;
}

function singleWallRows() {
  const out = [];
  for (const wall of [0, 1]) {
    for (let i = 0; i < ROW_PAIR_PARAMS.length; i += 1) {
      for (let j = i + 1; j < ROW_PAIR_PARAMS.length; j += 1) {
        const a = ROW_PAIR_PARAMS[i];
        const b = ROW_PAIR_PARAMS[j];
        out.push(cand(FAMILY_IDS.FOUR_SINGLE_WALL_ROW, [
          src(a, wall), src(1 - a, wall), src(b, wall), src(1 - b, wall),
        ], "symmetric"));
      }
    }
  }
  return out;
}

// Narrowest cabinet width in the catalogue (metres). A model-independent physical
// floor: no catalogued subwoofer can sit closer to a side wall, or to another cabinet
// on the same wall, than this allows. It reflects no selected or single model.
const MIN_CABINET_WIDTH_M = Math.min(...Object.values(subDimsMM).map((d) => d.w)) / 1000;

/** Model-independent physical limits for sources placed along the front or rear wall. */
function passesModelIndependentLimits(candidate, roomDims) {
  const W = Number(roomDims?.widthM);
  if (!Number.isFinite(W) || W <= 0) return true;
  const edge = MIN_CABINET_WIDTH_M / 2 + WALL_BUFFER_M;
  const byWall = new Map();
  for (const s of candidate.sources) {
    const x = s.xNorm * W;
    if (x < edge - 1e-9 || x > W - edge + 1e-9) return false;
    if (!byWall.has(s.yNorm)) byWall.set(s.yNorm, []);
    byWall.get(s.yNorm).push(x);
  }
  for (const xs of byWall.values()) {
    xs.sort((p, q) => p - q);
    for (let i = 1; i < xs.length; i += 1) {
      if (xs[i] - xs[i - 1] < MIN_CABINET_WIDTH_M - 1e-9) return false;
    }
  }
  return true;
}

/**
 * Added coverage for one quantity. Candidates that occupy a physical arrangement the
 * existing search already generates are dropped, so nothing is evaluated twice.
 * @param {number} quantity
 * @param {Array} existingCandidates — the existing search's coarse candidates
 * @param {{widthM:number,lengthM:number}} roomDims — for the model-independent physical limits
 * @returns {Array} added candidates (A-prohibition filter applied, as for every candidate)
 */
export function generateAddedCoverageCandidates(quantity, existingCandidates = [], roomDims = null) {
  const raw = quantity === 1 ? rearWallSweep()
    : quantity === 2 ? asymmetricPairs()
      : quantity === 4 ? singleWallRows()
        : [];
  const have = new Set(existingCandidates.map(buildPhysicalArrangementFingerprint));
  const fresh = [];
  for (const candidate of raw) {
    const fp = buildPhysicalArrangementFingerprint(candidate);
    if (have.has(fp)) continue;
    have.add(fp);
    if (roomDims && !passesModelIndependentLimits(candidate, roomDims)) continue;
    fresh.push(candidate);
  }
  return filterAProhibited(fresh).accepted;
}