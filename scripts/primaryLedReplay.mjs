// Five-room, 27-seat Primary-led benchmark replay (in-memory, read-only).
//
// Usage:
//   node --import ./test/_alias-register.mjs scripts/primaryLedReplay.mjs <roomIndex 0-4> <out.json> [--limit N]
//
// Commissions the frozen fixture rooms through the production Primary-led
// modules (admission, evaluation, selector, commissioning) and compares the
// selected layout, per-seat evidence and formal RP22 results with the recorded
// benchmark. Writes nothing to the app, its entities or its caches.

import fs from "node:fs";
import crypto from "node:crypto";
import { ROOMS, SUB312_PHYSICS } from "../test/fixtures/primaryLedBenchmark.mjs";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";
import { resolveSharedCrossoverLimits, normaliseCrossoverConfig } from "@/components/room/bass/crossoverAuthority";
import { admitCandidates } from "@/components/room/bass/primaryLed/primaryLedAdmission";
import { commissionComparisonSet, recipesForLayout } from "@/components/room/bass/primaryLed/primaryLedCommissioning";
import { evaluateLayoutRows } from "@/components/room/bass/primaryLed/primaryLedEvaluation";
import { alternateCrossover } from "@/components/room/bass/primaryLed/primaryLedRecipes";
import { freezeOccupiedSeats } from "@/components/room/bass/primaryLed/occupiedSeatAssessment";
import { buildPhysicalArrangementFingerprint } from "@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint";

const [roomArg, outPath, ...rest] = process.argv.slice(2);
const limitIndex = rest.indexOf("--limit");
const LIMIT = limitIndex >= 0 ? Number(rest[limitIndex + 1]) : Infinity;
// Resumable runs: each assessed layout is persisted under /tmp so a bounded
// invocation can be repeated until the whole set is confirmed. Re-reading a
// persisted layout reuses its recorded rows AND its recorded compute time.
const budgetIndex = rest.indexOf("--budget-seconds");
const BUDGET_MS = budgetIndex >= 0 ? Number(rest[budgetIndex + 1]) * 1000 : Infinity;
const STARTED_AT = Number(process.hrtime.bigint()) / 1e6;
const CACHE_DIR = `/tmp/plcache/room${roomArg}`;
fs.mkdirSync(CACHE_DIR, { recursive: true });
const room = ROOMS[Number(roomArg)];
if (!room) throw new Error(`room index 0-${ROOMS.length - 1} required`);

const now = () => Number(process.hrtime.bigint()) / 1e6;
const toCandidate = (entry, index) => ({
  id: `${entry.family}#${index}`,
  familyId: entry.family,
  refined: entry.refined,
  incumbent: entry.incumbent,
  sources: entry.refs.map(([xNorm, yNorm]) => ({ xNorm, yNorm })),
});

// ---- run context ---------------------------------------------------------
const limits = resolveSharedCrossoverLimits(room.lcr.map((s) => s.modelKey));
const nominal = normaliseCrossoverConfig(room.savedCrossover, limits);
const run = {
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

// ---- admission -----------------------------------------------------------
const candidates = room.union.map(toCandidate).slice(0, Number.isFinite(LIMIT) ? LIMIT : undefined);
const admission = admitCandidates(candidates, { inventory: room.inventory, roomDims: room.roomDims, obstructions: room.obstructions });
const refinedLayouts = admission.layouts.filter((l) => l.refined);
const probeKeys = new Set(room.bankProbes.map((refs) => buildPhysicalArrangementFingerprint({
  sources: refs.map(([xNorm, yNorm]) => ({ xNorm, yNorm })),
})));

// ---- memoised in-thread evaluation + timing -------------------------------
const cache = new Map();
const layoutMs = new Map();
let displayMs = 0;
const evaluateLayout = async ({ layout, run: r, recipes, includeCurves }) => {
  const signature = `${layout.key}|${recipes.map((x) => x.name).join(",")}`;
  if (!includeCurves && cache.has(signature)) return cache.get(signature);
  const file = `${CACHE_DIR}/${crypto.createHash("sha1").update(signature).digest("hex")}.json`;
  if (!includeCurves && fs.existsSync(file)) {
    const stored = JSON.parse(fs.readFileSync(file, "utf8"));
    layoutMs.set(layout.key, stored.elapsed);
    cache.set(signature, stored.result);
    return stored.result;
  }
  if (now() - STARTED_AT > BUDGET_MS) { console.log("BUDGET-PAUSE"); process.exit(3); }
  const started = now();
  const result = evaluateLayoutRows({ layout, run: r, recipes, includeCurves });
  const elapsed = now() - started;
  if (includeCurves) displayMs += elapsed;
  else {
    layoutMs.set(layout.key, elapsed);
    cache.set(signature, result);
    fs.writeFileSync(file, JSON.stringify({ elapsed, result }));
  }
  return result;
};

const compact = async (layouts) => {
  const started = now();
  const before = displayMs;
  const result = await commissionComparisonSet({ layouts, run, probeKeys, evaluateLayout });
  return { result, extraMs: displayMs - before, wallMs: now() - started };
};

const refined = await compact(refinedLayouts);
const refinedCompute = refinedLayouts.reduce((sum, l) => sum + (layoutMs.get(l.key) || 0), 0) + refined.extraMs;
const combined = await compact(admission.layouts);
const combinedCompute = admission.layouts.reduce((sum, l) => sum + (layoutMs.get(l.key) || 0), 0) + combined.extraMs;

// ---- comparison with the recorded benchmark -------------------------------
const checks = [];
const record = (test, expected, actual, tolerance = 0) => {
  const numeric = typeof expected === "number" && typeof actual === "number";
  const delta = numeric ? actual - expected : null;
  const pass = numeric ? Math.abs(delta) <= tolerance : JSON.stringify(expected) === JSON.stringify(actual);
  checks.push({ test, expected, actual, delta, pass });
};
const arrangement = (layout) => {
  const pct = (s) => Math.round(s.xNorm * 1000) / 10;
  const sorted = (list) => list.map(pct).sort((a, b) => a - b);
  return {
    front: sorted(layout.sources.filter((s) => s.yNorm < 0.5)),
    rear: sorted(layout.sources.filter((s) => s.yNorm >= 0.5)),
  };
};
const verify = (label, run1, expected) => {
  const r = run1.result;
  record(`${label} outcome`, room.expected.outcome, r.outcome);
  if (!r.selected) return;
  const arr = arrangement(r.selectedLayout);
  record(`${label} front wall`, expected.front, arr.front);
  record(`${label} rear wall`, expected.rear, arr.rear);
  record(`${label} recipe`, expected.recipe, r.selected.recipeName);
};
verify("refined", refined, room.expected.refined);
verify("combined", combined, room.expected.combined);

const E = room.expected;
const sel = refined.result.selected;
if (sel) {
  const a = sel.assessment;
  const f = sel.formal;
  record("anchor dB", E.anchor, a.anchorDb, 0.0015);
  record("band lo Hz", E.band[0], a.assessmentStartHz, 0.002);
  record("band hi Hz", E.band[1], a.assessmentEndHz, 0.002);
  record("Primary worst dB", E.worst[0], a.primary.worstDb, 0.0015);
  if (E.worst[1] != null) record("Secondary worst dB", E.worst[1], a.secondary.worstDb, 0.0015);
  record("seats outside ±5 dB", E.outside, a.outsideCount);
  record("occupied seats", E.occupied, a.seats.length);
  record("P14 dB", E.p14Db, f.p14Db, 0.002);
  record("P18 Hz", E.p18Hz, f.p18Hz, 0.002);
  record("P19 dB", E.p19Db, f.p19Db, 0.002);
  record("P20 dB", E.p20Db, f.p20Db, 0.002);
  record("levels P14/P18/P19/P20", E.levels, [a.levels.p14, a.levels.p18, a.levels.p19, a.levels.p20]);
  E.seats.forEach(([id, group, signed, hz, outside, p20, level]) => {
    const seat = a.seats.find((s) => s.seatId === id);
    record(`${id} group`, group, seat?.group);
    record(`${id} signed dB`, signed, seat?.thirdDb, 0.0015);
    record(`${id} worst Hz`, hz, seat?.thirdHz, 0.002);
    record(`${id} outside`, outside, seat?.outside);
    record(`${id} P20 dB`, p20, seat?.formalP20Db, 0.002);
    record(`${id} P20 level`, level, seat?.formalP20Level);
  });
  const tuning = (sel.appliedTuning || []).map((t) => ({ delayMs: t.delayMs || 0, gainDb: t.gainDb || 0, polarity: t.polarity || 0 }));
  E.tuning.forEach((t, i) => {
    record(`source ${i + 1} delay ms`, t.delayMs, tuning[i]?.delayMs, 1e-6);
    record(`source ${i + 1} gain dB`, t.gainDb, tuning[i]?.gainDb, 1e-9);
    record(`source ${i + 1} polarity`, t.polarity, tuning[i]?.polarity);
  });
  E.cabinetCentres.forEach((c, i) => {
    const actual = sel.cabinetCentres[i];
    ["x", "y", "z"].forEach((axis, k) => record(`cabinet ${i + 1} ${axis} m`, c[k], actual?.[axis], 1e-9));
  });
}
record("admitted union layouts", room.counts.union, admission.layouts.length);
record("refined layouts", room.counts.refined, refinedLayouts.length);

const report = {
  room: room.name,
  admitted: admission.layouts.length,
  rejected: admission.rejected,
  refined: refinedLayouts.length,
  outcomeRefined: refined.result.outcome,
  outcomeCombined: combined.result.outcome,
  scope: refined.result.scope,
  counts: { refined: refined.result.counts, combined: combined.result.counts },
  runtime: {
    refinedComputeMs: Math.round(refinedCompute),
    combinedComputeMs: Math.round(combinedCompute),
    layoutMs: Object.fromEntries([...layoutMs.entries()].map(([k, v]) => [k.slice(0, 40), Math.round(v)])),
    winnerDisplayMs: Math.round(displayMs),
    layoutsEvaluated: layoutMs.size,
  },
  limitingSeat: refined.result.limitingSeat ? { seatId: refined.result.limitingSeat.seatId, signedDb: refined.result.limitingSeat.thirdDb } : null,
  seatsOutside: refined.result.seatsOutside || [],
  checks,
  failed: checks.filter((c) => !c.pass),
  passed: checks.filter((c) => c.pass).length,
  total: checks.length,
};
fs.writeFileSync(outPath, JSON.stringify(report, null, 1));
console.log(JSON.stringify({ room: report.room, passed: report.passed, total: report.total, failed: report.failed, runtime: { ...report.runtime, layoutMs: undefined } }, null, 1));