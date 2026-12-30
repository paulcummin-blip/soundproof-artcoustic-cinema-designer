// improveBassV2Escalation.js
// Stage 11B: Iterative physical position escalation logic.
//
// Extracted from improveBassV2Engine.js to keep the engine under 2000 lines.
// Provides per-phase candidate generation, screening, promotion, transfer
// computation, proxy search, and canonical confirmation helpers.
//
// Escalation hierarchy:
//   Phase A — Symmetric → confirm → test materiality
//   Phase B — Asymmetric pair (only if A not material) → confirm → test
//   Phase C — Individual (only if B not material) → confirm → test
//
// Each phase promotes only 2-3 candidates into the expensive V2 pipeline.
// Funnel instrumentation tracks: generated → screened → promoted → confirmed.
//
// PRACTICAL PLACEMENT CONSTRAINT: every phase screens PRACTICAL candidates only
// (subwoofers horizontal along their own wall). Candidates that would place a
// subwoofer off its wall — depth moves, side or mid-room positions, wall
// crossings — are never searched by default; they are returned as labelled
// theoretical options for Engineer Details.

import {
  attachPhysicalSourceIdentity,
  generateSymmetricCandidates,
  generateAsymmetricPairCandidates,
  generateIndividualCandidatesForPhase,
  hasCompletePhysicalGeometry,
  splitPracticalCandidates,
} from "./positionCandidateGenerator.js";
import { generatePracticalWallLadderCandidates } from "./practicalWallSearch.js";
import { allowsAutomaticPlacement, automaticPositionPhases, requiresLateralSymmetry } from './lateralPlacementPolicy.js';
import { generateMirroredWallCandidates } from './mirroredPlacementCandidates.js';
import {
  generateTriadSymmetricCandidates,
  generateTriadAsymmetricCandidates,
  generateTriadIndividualCandidates,
  generateTriadWallLadderCandidates,
} from "./triadPlacementSearch.js";
import { describeTheoreticalCandidate } from "../best-layout/practicalPlacementAuthority.js";
import { screenPositionCandidates, promoteScreenedCandidates } from "./positionScreeningEngine.js";
import { isMaterialImprovement } from "./materialityGate.js";
import { isSamePlacement } from "./improveBassV2Engine.js";
import { setPositionSearchPhase } from "./improveBassV2Store.js";

const MAX_PROMOTED_PER_PHASE = 3;

// ── Per-phase generation + screening ─────────────────────────────────────

/**
 * Run one position search phase: generate → screen → promote.
 * Returns only the 2-3 promoted candidates plus funnel metrics.
 */
export function runPositionScreenPhase(phase, currentPositions, roomDims, cabinetDims, seatingPositions, rspPosition, subwooferBottomHeightM, groups = [], mounts = {}) {
  const screeningPhysics = { qStrategy: "ab_corrected" };
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();

  let candidates = [];
  // Three physical sources are not two pairs and not a quad: their candidates
  // come from the three-source practical generators, which move the installed
  // pair as ONE variable while writing all three coordinates explicitly.
  const isTriad = currentPositions.length === 3;
  if (requiresLateralSymmetry(currentPositions.length)) {
    if (phase === 'symmetric') candidates = generateMirroredWallCandidates({ currentPositions, roomDims, groups, cabinetDims,
      rspPosition, bottomHeight: subwooferBottomHeightM, mounts });
  } else if (phase === "symmetric") {
    // Local refinement around the current positions PLUS the practical wall
    // ladder (horizontal positions along each subwoofer's own wall, centre →
    // quarter → third → near-corner).
    candidates = isTriad
      ? [
        ...generateTriadSymmetricCandidates(currentPositions, roomDims, cabinetDims, groups),
        ...generateTriadWallLadderCandidates({ currentPositions, roomDims, cabinetDims, groups }),
        ...generatePracticalWallLadderCandidates({ currentPositions, roomDims, cabinetDims, groups }),
      ]
      : [
        ...generateSymmetricCandidates(currentPositions, roomDims, cabinetDims),
        ...generatePracticalWallLadderCandidates({ currentPositions, roomDims, cabinetDims, groups }),
      ];
  } else if (phase === "asymmetric-pair") {
    candidates = isTriad
      ? generateTriadAsymmetricCandidates(currentPositions, roomDims, cabinetDims, groups)
      : generateAsymmetricPairCandidates(currentPositions, roomDims, cabinetDims);
  } else if (phase === "individual") {
    candidates = isTriad
      ? generateTriadIndividualCandidates(currentPositions, roomDims, cabinetDims)
      : generateIndividualCandidatesForPhase(currentPositions, roomDims, cabinetDims);
  }

  // Geometry is a physical-source contract, not a grouping contract. A valid
  // candidate has one explicit finite x/y coordinate for every active source.
  // Reject malformed rows before screening; never reconstruct a missing source
  // from a group label or allow one bad row to poison the whole family.
  const expectedSourceCount = currentPositions.length;
  const completeCandidates = candidates.filter(
    (candidate) => hasCompletePhysicalGeometry(candidate, expectedSourceCount) &&
      allowsAutomaticPlacement(candidate.coordinates, roomDims, expectedSourceCount),
  );
  const geometryRejected = candidates.length - completeCandidates.length;

  // Only practical candidates enter the default search. Theoretical candidates
  // are retained as labelled options — they are never searched or recommendable.
  const { practical, theoretical } = splitPracticalCandidates(completeCandidates);
  const theoreticalExcluded = theoretical.map((candidate) => describeTheoreticalCandidate(candidate));
  const generated = practical.length;
  if (generated === 0) {
    return {
      promoted: [],
      funnel: {
        generated: 0,
        screened: 0,
        promotedToV2: 0,
        theoreticalExcluded: theoreticalExcluded.length,
        geometryRejected,
      },
      timingMs: (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0,
      theoreticalExcluded,
    };
  }

  const screened = screenPositionCandidates(
    practical, roomDims, seatingPositions, rspPosition,
    subwooferBottomHeightM, cabinetDims.heightM, screeningPhysics,
  );

  const promotedRaw = promoteScreenedCandidates(screened.ranked, MAX_PROMOTED_PER_PHASE);

  // Convert to gatherCandidates format with origin tagging
  const W = Number(roomDims.widthM) || 0;
  const L = Number(roomDims.lengthM) || 0;
  const currentFinalist = {
    sources: currentPositions.map((p) => ({
      xNorm: W > 0 ? p.x / W : 0,
      yNorm: L > 0 ? p.y / L : 0,
      // Current installed positions are physical cabinet centres.
      coordinateSpace: "cabinet_centre",
    })),
  };

  const promoted = [];
  for (const c of promotedRaw) {
    const physicalCoordinates = attachPhysicalSourceIdentity(c.coordinates, currentPositions);
    const finalist = {
      id: c.id,
      familyId: `position-${phase}`,
      sources: physicalCoordinates.map((coord) => ({
        sourceId: coord.sourceId,
        xNorm: W > 0 ? coord.x / W : 0,
        yNorm: L > 0 ? coord.y / L : 0,
        // Promoted position candidates are resolved physical cabinet centres.
        coordinateSpace: "cabinet_centre",
      })),
    };
    // Skip if duplicates current placement
    if (isSamePlacement(finalist, currentFinalist, roomDims)) continue;

    promoted.push({
      id: c.id,
      finalist,
      isCurrent: false,
      rawTransfer: null,
      isPositionCandidate: true,
      candidateOrigin: phase === "symmetric" ? "local-symmetric"
        : phase === "asymmetric-pair" ? "local-asymmetric-pair"
        : "local-individual",
      phase,
      movement: c.movement,
      coordinates: physicalCoordinates,
    });
  }

  return {
    promoted,
    funnel: {
      generated,
      screened: generated, // every practical candidate is screened
      promotedToV2: promoted.length,
      theoreticalExcluded: theoreticalExcluded.length,
      geometryRejected,
    },
    timingMs: (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0,
    theoreticalExcluded,
  };
}

// ── Candidate origin tagging for global candidates ───────────────────────

/**
 * Tag global Stage 2 candidates with their origin.
 */
export function tagGlobalCandidates(candidates) {
  return candidates.map((c) => ({
    ...c,
    candidateOrigin: c.candidateOrigin || "global-placement",
  }));
}

// ── Materiality check for a phase ─────────────────────────────────────────

/**
 * Check if any confirmed result from the current phase is a material
 * improvement over the existing authority. Uses CANONICAL results only.
 *
 * @param {Array} confirmedResults - all confirmed results so far
 * @param {object} existingAuthority - current design canonical authority
 * @returns {{ material: boolean, winner: object|null, reason: string }}
 */
export function checkPhaseMateriality(confirmedResults, existingAuthority) {
  if (!existingAuthority) return { material: false, winner: null, reason: "No existing authority" };

  const challengers = confirmedResults.filter((r) => !r.isCurrent);
  if (!challengers.length) return { material: false, winner: null, reason: "No challengers" };

  for (const result of challengers) {
    const mat = isMaterialImprovement(existingAuthority, result);
    if (mat.material) {
      return { material: true, winner: result, reason: mat.reason };
    }
  }

  return { material: false, winner: null, reason: "No material improvement found" };
}

// ── Build per-phase exhaustion state ─────────────────────────────────────

/**
 * Build the detailed per-phase exhaustion state for the selection.
 */
export function buildPositionOptimisationState(phasesRun, funnel, existingAuthority, finalWinner, theoreticalExcluded = [], quantity) {
  const state = {
    attempted: phasesRun.length > 0,
    symmetric: {
      attempted: phasesRun.includes("symmetric"),
      generated: funnel.symmetric?.generated || 0,
      screened: funnel.symmetric?.screened || 0,
      promoted: funnel.symmetric?.promotedToV2 || 0,
      confirmed: funnel.symmetric?.confirmed || 0,
      exhausted: phasesRun.includes("symmetric") && funnel.symmetric?.completed === true,
    },
    asymmetricPair: {
      attempted: phasesRun.includes("asymmetric-pair"),
      generated: funnel.asymmetricPair?.generated || 0,
      screened: funnel.asymmetricPair?.screened || 0,
      promoted: funnel.asymmetricPair?.promotedToV2 || 0,
      confirmed: funnel.asymmetricPair?.confirmed || 0,
      exhausted: phasesRun.includes("asymmetric-pair") && funnel.asymmetricPair?.completed === true,
    },
    individual: {
      attempted: phasesRun.includes("individual"),
      generated: funnel.individual?.generated || 0,
      screened: funnel.individual?.screened || 0,
      promoted: funnel.individual?.promotedToV2 || 0,
      confirmed: funnel.individual?.confirmed || 0,
      exhausted: phasesRun.includes("individual") && funnel.individual?.completed === true,
    },
    materialSubImprovementFound: false,
    subOptimisationExhausted: false,
    bestPracticalSubResult: finalWinner || null,
  };

  // Candidates that were generated but deliberately NOT searched because they
  // are not practical placements. Recorded, labelled, for Engineer Details —
  // they were never recommendable. Capped so the record stays readable.
  state.excludedTheoretical = (Array.isArray(theoreticalExcluded) ? theoreticalExcluded : []).slice(0, 40);
  state.theoreticalExcludedCount = state.excludedTheoretical.length;

  // Materiality: only if the final winner is a position candidate and is material
  if (finalWinner && existingAuthority) {
    if (finalWinner.isPositionCandidate) {
      const mat = isMaterialImprovement(existingAuthority, finalWinner);
      state.materialSubImprovementFound = mat.material;
    }
  }

  // Exhaustion: all attempted phases are exhausted AND no material improvement
  // If a material symmetric winner stopped escalation, that is NOT "exhausted"
  const phaseStates = { symmetric: state.symmetric, 'asymmetric-pair': state.asymmetricPair, individual: state.individual };
  const allAttemptedExhausted = automaticPositionPhases(quantity).every(p => phaseStates[p].exhausted);

  state.subOptimisationExhausted = allAttemptedExhausted && !state.materialSubImprovementFound;

  return state;
}