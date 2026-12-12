// Representative electronic optimisation run (NON-PRODUCTION, read-only).
//
// Runs the accepted Room D reference room (3.5 x 8.0 x 3.0 m, four SUB3-12 at the
// rear/front walls, three sp-2-8 screen channels, six saved seats with the front
// row Primary) through the production combined electronic optimisation: the
// combined LCR/sub transfer capture, the joint crossover and electronic search
// with Primary-seat response screening, and canonical confirmation of every
// finalist (EQ pool and EQ safety limits, P14/P18/P19/P20, per-seat protections).
//
// No acoustic maths, threshold or production file is changed; no project is
// touched. Timings are headless single-thread Node timings (the app runs the same
// search in a worker).
//
// Usage: node scripts/runElectronicOptimisationRepresentative.mjs
import { register } from "node:module";
register("../test/_alias-loader.mjs", import.meta.url);

const { buildRoomDBundle, ROOM_D_DIMS, ROOM_D_P14_TARGET } = await import("../src/components/room/bass/improveBassV2/coordinatedCandidateFixture.js");
const { buildCandidateTransfer } = await import("../src/components/room/bass/improveBassV2/coordinatedCandidateEvaluation.js");
const { runCrossoverIntegrationSearch } = await import("../src/components/room/bass/improveBassV2/crossoverIntegrationSearch.js");
const { BASS_NORMALIZED_PHYSICS_DEFAULTS } = await import("../src/components/room/bass/bassPhysicsDefaults.js");

const LCR = [
  { id: "lcr-FL", role: "FL", channelWeight: 1, modelKey: "sp-2-8", x: 0.5, y: 0.3, z: 1.2 },
  { id: "lcr-FC", role: "FC", channelWeight: 1, modelKey: "sp-2-8", x: 1.75, y: 0.3, z: 1.2 },
  { id: "lcr-FR", role: "FR", channelWeight: 1, modelKey: "sp-2-8", x: 3.0, y: 0.3, z: 1.2 },
];
const CROSSOVER = { frequencyHz: 95, subwooferFrequencyHz: 95, linkFrequencies: true, speakerHpSlopeDbPerOct: 24, subwooferLpSlopeDbPerOct: 24 };
const round = (v, d = 2) => (Number.isFinite(Number(v)) ? Number(Number(v).toFixed(d)) : null);

const savedSeating = [];
let n = 0;
for (const [r, y, z, priority] of [[0, 4.0, 1.2, "primary"], [1, 5.8, 1.7, "secondary"]]) {
  for (const x of [1.15, 1.75, 2.35]) {
    n += 1;
    savedSeating.push({ id: `seat-r${r + 1}-c${n - r * 3}`, rowNumber: r + 1, priority, x, y, z, earHeight: z, platformHeight: 0.4 });
  }
}

const integrationContext = {
  roomDims: ROOM_D_DIMS, seatingPositions: [], rspPosition: { x: 1.75, y: 3.4, z: 1.2 },
  speakerSources: LCR, crossover: CROSSOVER, physics: BASS_NORMALIZED_PHYSICS_DEFAULTS,
};

const t0 = performance.now();
const bundle = buildRoomDBundle({ savedSeating, integrationContext, responseBasis: "combined-lcr-sub", p14Target: ROOM_D_P14_TARGET, crossover: CROSSOVER });
const built = buildCandidateTransfer({ bundle, roomDims: ROOM_D_DIMS, amplifierPowerPerSubW: 500 });
if (built.status !== "built") throw new Error("Transfer build failed: " + JSON.stringify(built.issues));
const transferMs = performance.now() - t0;
const rawTransfer = built.transfer;

const effectiveBaseline = rawTransfer.sources.map((s) => ({
  sourceId: s.id, delayMs: 0, gainDb: 0, phaseControlDeg: 0, polarity: 0, ...(s.tuning || {}),
}));

const t1 = performance.now();
const result = runCrossoverIntegrationSearch({
  rawTransfer, effectiveBaseline, crossover: CROSSOVER, speakerModels: ["sp-2-8"],
  p14TargetBasis: ROOM_D_P14_TARGET.p14TargetBasis, p14TargetLevel: ROOM_D_P14_TARGET.p14TargetLevel,
  p14TargetDb: ROOM_D_P14_TARGET.p14TargetDb, p18TargetBasis: ROOM_D_P14_TARGET.p18TargetBasis,
});
const searchMs = performance.now() - t1;

const base = result.baseline;
const seatLine = (r) => (r?.perSeatP20 || []).map((s) => `${s.seatId}${s.isPrimary ? "*" : ""}:${round(s.variationDbRaw)}`).join(" ");
const out = {
  room: "Room D (3.5 x 8.0 x 3.0 m), 4 x SUB3-12, 3 x sp-2-8, front row Primary",
  status: result.diagnostics?.status,
  timingMs: {
    transferCapture: round(transferMs, 0), jointSearchAndConfirmation: round(searchMs, 0),
    total: round(transferMs + searchMs, 0), screened: result.diagnostics?.screened, confirmed: result.diagnostics?.confirmed,
    stages: Object.fromEntries(["baselineMs", "crossoverScreeningMs", "jointSearchMs", "refinementMs", "confirmationMs"]
      .map((k) => [k, round(result.diagnostics?.[k], 0)])),
  },
  baseline: { p19: round(base?.achievedP19VariationDb), p20: round(base?.achievedP20VariationDb), headroom: round(base?.p14HeadroomDb), seatsP20: seatLine(base) },
  shortlisting: result.diagnostics?.shortlisting,
  candidates: (result.candidates || []).map((c) => ({
    crossover: [c.crossover.frequencyHz, c.crossover.subwooferFrequencyHz, c.crossover.speakerHpSlopeDbPerOct, c.crossover.subwooferLpSlopeDbPerOct],
    objective: c.integrationObjective, p19: round(c.achievedP19VariationDb), p20: round(c.achievedP20VariationDb),
    headroom: round(c.p14HeadroomDb), seatsP20: seatLine(c),
    tuning: (c.appliedTuning || []).map((t) => [t.sourceId, round(t.delayMs), round(t.gainDb), t.phaseControlDeg, t.polarity]),
  })),
  rejectedFinalists: (result.diagnostics?.rejected || []).length,
};
console.log(JSON.stringify(out, null, 2));