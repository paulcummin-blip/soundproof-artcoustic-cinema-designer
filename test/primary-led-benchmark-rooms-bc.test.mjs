// Primary-led benchmark Rooms B and C, replayed end to end through the production
// engine (admission, in-thread evaluation, selector, commissioning).
//
// Room A is covered in primary-led-methodology.test.mjs. Rooms B and C are the
// two multi-row rooms: their recorded per-seat, formal, tuning and cabinet-centre
// evidence belongs to the "wider-diagnostic" winner (B: 26/74 rear, C: 27/73 front
// and rear), a geometry outside the compact candidate pool. The compact pool is
// therefore asserted for its own winner, and the recorded winner is admitted and
// commissioned through the same production path to verify the recorded evidence.
// Nothing here changes any calculation: the fixtures are frozen receipts.
//
// Run: node --import ./test/_alias-register.mjs --test test/primary-led-benchmark-rooms-bc.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { admitCandidates } from "@/components/room/bass/primaryLed/primaryLedAdmission";
import { commissionComparisonSet, recipesForLayout } from "@/components/room/bass/primaryLed/primaryLedCommissioning";
import { evaluateLayoutRows } from "@/components/room/bass/primaryLed/primaryLedEvaluation";
import { OUTCOME } from "@/components/room/bass/primaryLed/primaryLedConstants";
import { ROOMS } from "./fixtures/primaryLedBenchmark.mjs";
import { buildRunContext, toCandidate, probeKeysFor, arrangementOf } from "./fixtures/primaryLedRunContext.mjs";

// Memoised in-thread evaluation, so the refined, combined and wider pools share
// each layout's single evaluation (the production worker pool does the same work).
function memoisedEvaluator() {
  const cache = new Map();
  return async ({ layout, run, recipes, includeCurves }) => {
    const signature = `${layout.key}|${recipes.map((r) => r.name).join(",")}`;
    if (!includeCurves && cache.has(signature)) return cache.get(signature);
    const result = evaluateLayoutRows({ layout, run, recipes, includeCurves });
    if (!includeCurves) cache.set(signature, result);
    return result;
  };
}

async function replay(room) {
  const run = buildRunContext(room);
  const ctx = { inventory: room.inventory, roomDims: room.roomDims, obstructions: room.obstructions };
  const admission = admitCandidates(room.union.map(toCandidate), ctx);
  const probeKeys = probeKeysFor(room);
  const evaluateLayout = memoisedEvaluator();
  const commission = (layouts) => commissionComparisonSet({ layouts, run, probeKeys, evaluateLayout });
  const refinedLayouts = admission.layouts.filter((l) => l.refined);
  const refined = await commission(refinedLayouts);
  const combined = await commission(admission.layouts);

  const E = room.expected;
  const refs = [...E.wider.front.map((p) => [p / 100, 0]), ...E.wider.rear.map((p) => [p / 100, 1])];
  const extra = admitCandidates([{ id: "recorded-wider", familyId: "recorded-wider", refined: false, incumbent: false,
    sources: refs.map(([xNorm, yNorm]) => ({ xNorm, yNorm })) }], ctx);
  const widerLayout = extra.layouts[0] || null;
  const widerResult = widerLayout
    ? await evaluateLayout({ layout: widerLayout, run, recipes: recipesForLayout(widerLayout, run, probeKeys), includeCurves: false })
    : null;
  const widerRow = widerResult?.rows?.find((row) => row.recipeName === E.wider.recipe) || null;
  const widerPool = widerLayout ? await commission([...admission.layouts, widerLayout]) : null;
  return { admission, refinedLayouts, refined, combined, widerLayout, widerRow, widerPool };
}

function assertRoom(room, replayed) {
  const E = room.expected;
  const { admission, refinedLayouts, refined, combined, widerLayout, widerRow, widerPool } = replayed;

  // Candidate pool identity and the compact-pool winners.
  assert.equal(admission.layouts.length, room.counts.union, "admitted union layouts");
  assert.equal(refinedLayouts.length, room.counts.refined, "refined layouts");
  for (const [label, run1, expected] of [["refined", refined, E.refined], ["combined", combined, E.combined]]) {
    assert.equal(run1.outcome, E.outcome === "limited" ? OUTCOME.LIMITED : OUTCOME.PASSING, `${label} outcome`);
    assert.deepEqual(arrangementOf(run1.selectedLayout), { front: expected.front, rear: expected.rear }, `${label} arrangement`);
    assert.equal(run1.selected.recipeName, expected.recipe, `${label} recipe`);
  }

  // The recorded wider-diagnostic winner is outside the compact pool and, once
  // admitted, is what the production selector chooses.
  assert.ok(widerLayout, "the recorded wider winner is physically admissible");
  assert.ok(!admission.layouts.includes(widerLayout));
  assert.deepEqual(arrangementOf(widerPool.selectedLayout), { front: E.wider.front, rear: E.wider.rear }, "wider-pool arrangement");
  assert.equal(widerPool.selected.recipeName, E.wider.recipe, "wider-pool recipe");

  // Recorded per-seat, formal, tuning and cabinet-centre evidence.
  assert.ok(widerRow, "the recorded winner has its recorded recipe row");
  const a = widerRow.assessment;
  const f = widerRow.formal;
  const near = (actual, expected, tol, what) => assert.ok(Math.abs(actual - expected) <= tol, `${what}: ${actual} vs ${expected}`);
  near(a.anchorDb, E.anchor, 0.0015, "anchor dB");
  near(a.assessmentStartHz, E.band[0], 0.002, "band low Hz");
  near(a.assessmentEndHz, E.band[1], 0.002, "band high Hz");
  near(a.primary.worstDb, E.worst[0], 0.0015, "Primary worst dB");
  if (E.worst[1] != null) near(a.secondary.worstDb, E.worst[1], 0.0015, "Secondary worst dB");
  assert.equal(a.outsideCount, E.outside, "seats outside the screen limit");
  assert.equal(a.seats.length, E.occupied, "occupied seats");
  near(f.p14Db, E.p14Db, 0.002, "P14");
  near(f.p18Hz, E.p18Hz, 0.002, "P18");
  near(f.p19Db, E.p19Db, 0.002, "P19");
  near(f.p20Db, E.p20Db, 0.002, "P20");
  assert.deepEqual([a.levels.p14, a.levels.p18, a.levels.p19, a.levels.p20], E.levels, "formal RP22 levels");
  for (const [id, group, signed, hz, outside, p20, level] of E.seats) {
    const s = a.seats.find((x) => x.seatId === id);
    assert.ok(s, `${id} assessed`);
    assert.equal(s.group, group, `${id} group`);
    near(s.thirdDb, signed, 0.0015, `${id} signed dB`);
    near(s.thirdHz, hz, 0.002, `${id} worst Hz`);
    assert.equal(s.outside, outside, `${id} outside`);
    near(s.formalP20Db, p20, 0.002, `${id} P20`);
    assert.equal(s.formalP20Level, level, `${id} P20 level`);
  }
  const tuning = (widerRow.appliedTuning || []).map((t) => ({ delayMs: t.delayMs || 0, gainDb: t.gainDb || 0, polarity: t.polarity || 0 }));
  E.tuning.forEach((t, i) => {
    near(tuning[i]?.delayMs, t.delayMs, 1e-6, `source ${i + 1} delay`);
    near(tuning[i]?.gainDb, t.gainDb, 1e-9, `source ${i + 1} gain`);
    assert.equal(tuning[i]?.polarity, t.polarity, `source ${i + 1} polarity`);
  });
  E.cabinetCentres.forEach((c, i) => ["x", "y", "z"].forEach((axis, k) => near(widerRow.cabinetCentres[i]?.[axis], c[k], 1e-9, `cabinet ${i + 1} ${axis}`)));
  assert.deepEqual(widerRow.sourceIds, E.sourceIds, "winning source identity order");
}

for (const [index, label] of [[3, "B"], [4, "C"]]) {
  const room = ROOMS[index];
  test(`benchmark Room ${label} (${room.name}): compact-pool winner, wider-diagnostic winner and recorded per-seat evidence`, { timeout: 290000 }, async () => {
    assert.ok(room.name.startsWith(label), "fixture index matches the room");
    assertRoom(room, await replay(room));
  });
}