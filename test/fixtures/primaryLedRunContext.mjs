// Builds the frozen run context of one benchmark fixture room exactly as the
// production commissioning path consumes it. Shared by the five-room replay
// script and the focused regression tests so both exercise the same inputs.

import { SUB312_PHYSICS } from "./primaryLedBenchmark.mjs";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";
import { resolveSharedCrossoverLimits, normaliseCrossoverConfig } from "@/components/room/bass/crossoverAuthority";
import { alternateCrossover } from "@/components/room/bass/primaryLed/primaryLedRecipes";
import { freezeOccupiedSeats } from "@/components/room/bass/primaryLed/occupiedSeatAssessment";
import { buildPhysicalArrangementFingerprint } from "@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint";

export const toCandidate = (entry, index) => ({
  id: `${entry.family}#${index}`,
  familyId: entry.family,
  refined: entry.refined,
  incumbent: entry.incumbent,
  sources: entry.refs.map(([xNorm, yNorm]) => ({ xNorm, yNorm })),
});

export function buildRunContext(room) {
  const limits = resolveSharedCrossoverLimits(room.lcr.map((s) => s.modelKey));
  const nominal = normaliseCrossoverConfig(room.savedCrossover, limits);
  return {
    roomDims: room.roomDims,
    rspPosition: room.rsp,
    seatingPositions: room.seats,
    seats: freezeOccupiedSeats(room.seats),
    amplifierPowerPerSubW: 1000,
    integration: {
      speakerSources: room.lcr,
      crossover: nominal,
      alternateCrossover: alternateCrossover(nominal, limits),
      physics: room.physics === "SUB3-12" ? SUB312_PHYSICS : DEFAULT_BEST_SUB_LAYOUT_PHYSICS,
    },
    savedEffectiveTuning: room.savedEffectiveTuning,
    operating: room.operating,
    correctabilityAssessment: room.correctabilityAssessment,
    probeDelayMs: room.probeDelayMs,
  };
}

export const probeKeysFor = (room) => new Set(room.bankProbes.map((refs) => buildPhysicalArrangementFingerprint({
  sources: refs.map(([xNorm, yNorm]) => ({ xNorm, yNorm })),
})));

/** Wall-centre positions in percent of width, source order irrelevant. */
export function arrangementOf(layout) {
  const pct = (s) => Math.round(s.xNorm * 1000) / 10;
  const sorted = (list) => list.map(pct).sort((a, b) => a - b);
  return {
    front: sorted(layout.sources.filter((s) => s.yNorm < 0.5)),
    rear: sorted(layout.sources.filter((s) => s.yNorm >= 0.5)),
  };
}