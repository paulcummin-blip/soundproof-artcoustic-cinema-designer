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
// Practicality: an added candidate is kept only if the representative cabinet that
// Stage 1 already uses for its illustrations (SUB3-12) physically fits it: inside the
// room with the wall buffer, and no two cabinets overlapping. This only keeps Stage 1
// from recommending an added arrangement that no cabinet can occupy. Product-specific
// clearance is still verified in Stage 2 for every candidate, unchanged.

import { FAMILY_IDS } from "./stage1FamilyRegistry";
import {
  resolveInstallableWallCentre, validateCabinetBoundary, validateCabinetOverlap,
} from "../stage2/installableWallCentreAuthority";
import { getCabinetHeightM } from "@/components/utils/subwooferInstanceMigration";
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

const REPRESENTATIVE_MODEL = "sub3-12";

/** Does the representative cabinet fit every source of the candidate in this room? */
function fitsRepresentativeCabinet(candidate, roomDims) {
  const sources = candidate.sources.map((s) => ({
    ...resolveInstallableWallCentre({
      roomDims, xNorm: s.xNorm, yNorm: s.yNorm, modelKey: REPRESENTATIVE_MODEL,
    }),
    z: 0.05,
    cabinetHeightM: getCabinetHeightM(REPRESENTATIVE_MODEL, "vertical"),
  }));
  const insideRoom = sources.every((s) => validateCabinetBoundary({
    centre: s, roomDims, cabinetWidthM: s.cabinetWidthM, cabinetDepthM: s.cabinetDepthM,
  }).valid);
  return insideRoom && validateCabinetOverlap({ sources }).valid;
}

/**
 * Added coverage for one quantity. Candidates that occupy a physical arrangement the
 * existing search already generates are dropped, so nothing is evaluated twice.
 * @param {number} quantity
 * @param {Array} existingCandidates — the existing search's coarse candidates
 * @param {{widthM:number,lengthM:number}} roomDims — for the representative-cabinet fit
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
    if (roomDims && !fitsRepresentativeCabinet(candidate, roomDims)) continue;
    fresh.push(candidate);
  }
  return filterAProhibited(fresh).accepted;
}