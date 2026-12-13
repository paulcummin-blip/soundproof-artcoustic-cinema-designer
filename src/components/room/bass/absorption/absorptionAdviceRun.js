// absorptionAdviceRun.js
// ---------------------------------------------------------------------------
// Binds the pure absorption search to the EXISTING product-independent room
// transfer simulation (computeNormalizedRoomTransfer). Used by the worker, and
// identically by the benchmark and tests. Hypothetical coefficients exist only
// inside the physics options of these calls; they never reach design state.
// ---------------------------------------------------------------------------

import { computeNormalizedRoomTransfer } from "@/components/room/bass/normalizedRoomTransferEngine";
import { buildPreviewPhysicsOptions } from "@/components/room/bass/normalizedPhysicsOptionsBuilder";
import { runAbsorptionAdvice, ABSORPTION_POINTS_PER_OCTAVE } from "./absorptionAdvice";

/**
 * @param {object} payload { roomDims, rspPosition, seatingPositions, sources, physicsOptions }
 *   physicsOptions is the design's own normalized physics; its surfaceAbsorption is the baseline.
 */
export function runAbsorptionAdviceForDesign(payload, { isCancelled, now } = {}) {
  const { roomDims, rspPosition, seatingPositions, sources, physicsOptions } = payload;
  // Comparative advice uses the preview physics (image-source reflections off, as the
  // live Room response preview does). Identical to the settled physics by default.
  const physics = buildPreviewPhysicsOptions(physicsOptions);
  const evaluate = (surfaceAbsorption) => computeNormalizedRoomTransfer({
    roomDims,
    rspPosition,
    seatingPositions,
    subsForSimulation: sources,
    physicsOptions: { ...physics, surfaceAbsorption },
    pointsPerOctave: ABSORPTION_POINTS_PER_OCTAVE,
  });
  return runAbsorptionAdvice({
    baselineAbsorption: physicsOptions?.surfaceAbsorption,
    evaluate, seatingPositions, sources, isCancelled, now,
  });
}