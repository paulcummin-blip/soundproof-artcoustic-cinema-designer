// Primary-led occupied-seat placement: focused regression contract.
//
// Covers the handover's section 7 controls (resolution, safeguard, identity),
// the ordered selector, occupied-seat assessment, physical admission, recipes,
// commissioning orchestration, purity / Room-response independence, and the
// benchmark Room A replayed end to end through the production engine. The
// five-room replay is scripts/primaryLedReplay.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { applyBassSmoothing } from "@/components/room/bass/bassGraphSmoothing";
import { normaliseModelKey } from "@/components/models/speakers/registry";
import {
  assessOccupiedSeats, freezeOccupiedSeats, limitingSeat, seatsOutsideScreen,
} from "@/components/room/bass/primaryLed/occupiedSeatAssessment";
import { summariseRow, selectPrimaryLedRow, classifySelection } from "@/components/room/bass/primaryLed/primaryLedSelector";
import {
  admitCandidates, admitCandidate, bindInventory, buildObstructionBoxes, isFrontRearLayout,
} from "@/components/room/bass/primaryLed/primaryLedAdmission";
import {
  alternateCrossover, buildNormalRecipes, buildProbeRecipes, applyProbe, bindSavedVector,
} from "@/components/room/bass/primaryLed/primaryLedRecipes";
import { commissionComparisonSet } from "@/components/room/bass/primaryLed/primaryLedCommissioning";
import { OUTCOME, SEAT_SCREEN_LIMIT_DB } from "@/components/room/bass/primaryLed/primaryLedConstants";
import { buildPhysicalArrangementFingerprint } from "@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint";
import { ROOMS } from "./fixtures/primaryLedBenchmark.mjs";
import { buildRunContext, toCandidate, probeKeysFor, arrangementOf } from "./fixtures/primaryLedRunContext.mjs";
import { runPrimaryLedRecommendation, primaryLedRunIdentity, markIncumbent } from "@/components/room/bass/primaryLed/primaryLedRecommendation";
import { buildPrimaryLedInputs } from "@/components/room/bass/primaryLed/primaryLedLiveInputs";
import { compactRefinedCandidates, stripRuntimeOnlyStage1Fields } from "@/components/room/bass/stage1/stage1RefinedRetention";
import { QUALIFICATION_CRITERIA_VERSION, QUALIFICATION_STATUS } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { finalistKey } from "@/components/room/bass/stage1/stage1FinalistEvidence";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

const ROOM_A = ROOMS[2];
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

// ── helpers ────────────────────────────────────────────────────────────────
const NATIVE = Array.from({ length: 360 }, (_, i) => 15 * Math.pow(2, i / 96)); // engine native grid
const minOf = (data) => Math.min(...data.map((p) => p.spl));

const GRID = Array.from({ length: 130 }, (_, i) => 15 * Math.pow(2, i / 32));
const shape = (f) => 1.5 * Math.sin(Math.log2(f) * 3);
const curve = (shift = 0, f0 = 100) => GRID.map((frequency) => ({ frequency, spl: f0 + shape(frequency) + shift }));

function confirmation(seatCurves, overrides = {}) {
  return {
    requestedP14Pass: true,
    p14AchievedLevel: 4, p18AchievedLevel: 3, achievedP19Level: 4, achievedP20Level: 4,
    assessmentStartHz: 20, assessmentEndHz: 120,
    perSeatP20: seatCurves.map((s) => ({ seatId: s.id, variationDbRaw: 1, level: 4 })),
    finalOptimisedBassResponse: {
      postEqRspCurve: curve(0),
      postEqPerSeatCurves: seatCurves.map((s) => ({ seatId: s.id, responseData: s.data })),
    },
    ...overrides,
  };
}
const seat = (id, priority, shift = 0) => ({ id, priority, data: curve(shift) });
const frozen = (list) => list.map((s) => ({ id: s.id, priority: s.priority }));
const assess = (list, overrides) => assessOccupiedSeats({ confirmation: confirmation(list, overrides), seats: frozen(list) });

const asm = ({ P = [1, 1, 1], S = [1, 1, 1], n = 0 }) => ({
  eligible: true,
  primary: { worstDb: P[0], rmsDb: P[1], spreadDb: P[2] },
  secondary: { worstDb: S[0], rmsDb: S[1], spreadDb: S[2] },
  outsideCount: n,
  seats: [],
});
const row = (id, spec, recipeName = "level-delay", incumbent = false) =>
  summariseRow({ id, layoutKey: id, recipeName, incumbent, assessment: asm(spec) });

// ── 1. Resolution controls (handover section 7) ────────────────────────────
test("smoothing control 1: one −30 dB sample reads −30 raw, −0.2800 at 1/6 and −0.1377 at 1/3 octave", () => {
  const f0 = NATIVE[203];
  assert.equal(f0.toFixed(10), "64.9597389138");
  const data = NATIVE.map((frequency, i) => ({ frequency, spl: i === 203 ? -30 : 0 }));
  assert.equal(minOf(applyBassSmoothing(data, "none")).toFixed(4), "-30.0000");
  assert.equal(minOf(applyBassSmoothing(data, "sixth")).toFixed(4), "-0.2800");
  assert.equal(minOf(applyBassSmoothing(data, "third")).toFixed(4), "-0.1377");
});

test("smoothing control 2: a 32-sample −12 dB depression reads −12, −12 and −10.3864 dB", () => {
  const f0 = NATIVE[203];
  const inside = (f) => Math.abs(Math.log2(f / f0)) <= 1 / 6;
  assert.equal(NATIVE.filter(inside).length, 32);
  const data = NATIVE.map((frequency) => ({ frequency, spl: inside(frequency) ? -12 : 0 }));
  assert.equal(minOf(applyBassSmoothing(data, "none")).toFixed(4), "-12.0000");
  assert.equal(minOf(applyBassSmoothing(data, "sixth")).toFixed(4), "-12.0000");
  assert.equal(minOf(applyBassSmoothing(data, "third")).toFixed(4), "-10.3864");
});

// ── 2. Occupied-seat assessment ───────────────────────────────────────────
test("legacy seats without a priority resolve to Primary and the synthetic RSP is not an occupied seat", () => {
  const seats = freezeOccupiedSeats([{ id: "a", x: 1, y: 1 }, { id: "b", x: 2, y: 1, priority: "secondary" }]);
  assert.deepEqual(seats, [{ id: "a", priority: "primary" }, { id: "b", priority: "secondary" }]);
  assert.equal(freezeOccupiedSeats(ROOM_A.seats).length, 3);
  assert.ok(!freezeOccupiedSeats(ROOM_A.seats).some((s) => s.id === "rsp"));
});

test("±5.000 dB passes and an unrounded 5.01 dB seat blocks the all-seat pass, whatever its priority", () => {
  // One Primary fixes the target; a Secondary at +d dB moves its error by
  // exactly d (power-domain smoothing is scale-equivariant).
  const at = (d) => assess([seat("p", "primary"), seat("s", "secondary", d)]);
  const s6 = at(6).seats.find((x) => x.seatId === "s");
  const s9 = at(9).seats.find((x) => x.seatId === "s");
  assert.ok(Math.abs(Math.abs(s9.thirdDb) - Math.abs(s6.thirdDb) - 3) < 1e-9);
  const sign = Math.sign(s6.thirdDb);
  const dPass = 6 + sign * (SEAT_SCREEN_LIMIT_DB - 1e-7 - Math.abs(s6.thirdDb));
  const dFail = dPass + sign * (0.01 + 1e-7);
  const pass = at(dPass);
  const fail = at(dFail);
  assert.equal(pass.outsideCount, 0);
  assert.ok(Math.abs(fail.seats.find((x) => x.seatId === "s").thirdDb) > 5.009);
  assert.equal(fail.outsideCount, 1);
  assert.equal(classifySelection(summariseRow({ id: "x", assessment: pass })), "passing");
  assert.equal(classifySelection(summariseRow({ id: "x", assessment: fail })), "limited");

  // Same decision for PRIMARY seats: two Primaries d apart sit ±d/2 either
  // side of their mean, so the worst error moves at half the rate of d.
  const prim = (d) => assess([seat("p1", "primary"), seat("p2", "primary", d)]);
  const worstOf = (result) => Math.max(...result.seats.map((x) => Math.abs(x.thirdDb)));
  const dPrimaryPass = 10 + 2 * (SEAT_SCREEN_LIMIT_DB - 1e-7 - worstOf(prim(10)));
  const primaryPass = prim(dPrimaryPass);
  assert.ok(worstOf(primaryPass) <= SEAT_SCREEN_LIMIT_DB);
  assert.equal(primaryPass.outsideCount, 0);
  const primaryFail = prim(dPrimaryPass + 2 * 0.0100002);
  assert.ok(worstOf(primaryFail) > 5.0099 && worstOf(primaryFail) < 5.0101);
  assert.ok(primaryFail.outsideCount >= 1);
  assert.ok(primaryFail.seats.filter((x) => x.outside).every((x) => x.group === "primary"));
});

test("a shared depression counts in every affected seat and one outside seat limits the whole row", () => {
  const list = [seat("p", "primary"), seat("s1", "secondary", 12), seat("s2", "secondary", 12)];
  const result = assess(list);
  assert.equal(result.outsideCount, 2);
  assert.equal(result.secondary.spreadDb, 0);
  assert.deepEqual(seatsOutsideScreen(result).map((s) => s.seatId).sort(), ["s1", "s2"]);
  assert.equal(limitingSeat(result).group, "secondary");
});

test("the RSP is not an input: changing the RSP curve cannot change any seat summary", () => {
  const list = [seat("p1", "primary"), seat("p2", "primary", 1), seat("s", "secondary", 2)];
  const base = assess(list);
  const moved = assessOccupiedSeats({
    confirmation: confirmation(list, {
      finalOptimisedBassResponse: {
        postEqRspCurve: curve(37),
        postEqPerSeatCurves: list.map((s) => ({ seatId: s.id, responseData: s.data })),
      },
    }),
    seats: frozen(list),
  });
  assert.deepEqual(moved, base);
});

test("Primary-only seating: the absent Secondary triple is zero and never influences ranking", () => {
  const result = assess([seat("p1", "primary"), seat("p2", "primary", 1)]);
  assert.deepEqual(result.secondary, { worstDb: 0, rmsDb: 0, spreadDb: 0, present: false });
  assert.equal(result.worstDb, result.primary.worstDb);
});

test("a single seat in a group has zero spread but its target error still counts", () => {
  const result = assess([seat("p", "primary"), seat("s", "secondary", 3)]);
  assert.equal(result.secondary.spreadDb, 0);
  assert.ok(result.secondary.worstDb > 0);
});

test("every unavailable input makes the row unassessable and never a zero", () => {
  const two = [seat("p", "primary"), seat("s", "secondary", 1)];
  const reason = (overrides, list = two, seats = frozen(list)) =>
    assessOccupiedSeats({ confirmation: confirmation(list, overrides), seats }).reason;
  assert.equal(assessOccupiedSeats({ confirmation: null, seats: frozen(two) }).reason, "confirmation-unavailable");
  assert.equal(reason({ requestedP14Pass: false }), "requested-p14-not-achieved");
  assert.equal(reason({ physicalValidation: { passed: false } }), "physical-validation-failed");
  assert.equal(reason({ terminal: true }), "physical-rejection");
  assert.equal(reason({ p18AchievedLevel: null }), "formal-levels-incomplete");
  assert.equal(reason({ achievedP20Level: 0 }), "formal-levels-incomplete");
  assert.equal(reason({ assessmentStartHz: undefined }), "assessment-band-unavailable");
  assert.equal(reason({ assessmentStartHz: 120, assessmentEndHz: 20 }), "assessment-band-unavailable");
  assert.equal(reason({ assessmentStartHz: 1, assessmentEndHz: 2 }), "assessment-band-unavailable");
  assert.equal(reason({}, two, []), "no-occupied-seats");
  assert.equal(reason({}, two, [{ id: "p", priority: "primary" }, { id: "p", priority: "primary" }]), "duplicate-seat-identity");
  assert.equal(reason({ perSeatP20: [{ seatId: "p", variationDbRaw: 1 }] }), "per-seat-p20-incomplete");
  const allSecondary = [seat("a", "secondary"), seat("b", "secondary")];
  assert.equal(assessOccupiedSeats({ confirmation: confirmation(allSecondary), seats: frozen(allSecondary) }).reason, "no-primary-seat");
  const missing = confirmation(two);
  missing.finalOptimisedBassResponse.postEqPerSeatCurves.pop();
  assert.equal(assessOccupiedSeats({ confirmation: missing, seats: frozen(two) }).reason, "post-eq-seat-curves-incomplete");
  const gap = confirmation(two);
  gap.finalOptimisedBassResponse.postEqPerSeatCurves[1].responseData[10] = { frequency: GRID[10], spl: NaN };
  assert.equal(assessOccupiedSeats({ confirmation: gap, seats: frozen(two) }).reason, "post-eq-seat-curves-incomplete");
  const grid = confirmation(two);
  grid.finalOptimisedBassResponse.postEqPerSeatCurves[1].responseData = curve(1).map((p, i) => (i === 5 ? { ...p, frequency: p.frequency * 1.001 } : p));
  assert.equal(assessOccupiedSeats({ confirmation: grid, seats: frozen(two) }).reason, "post-eq-seat-curves-incomplete");
});

// ── 3. Selector: the ordered set operation ─────────────────────────────────
test("selector: a passing row beats every limited row, however good the limited worst case", () => {
  const picked = selectPrimaryLedRow([row("limited", { P: [1, 1, 1], S: [2, 1, 1], n: 1 }), row("passing", { P: [4.9, 4, 4], S: [4.9, 4, 4], n: 0 })]);
  assert.equal(picked.id, "passing");
  assert.equal(classifySelection(picked), "passing");
});

test("selector: among limited rows keep those within 1 dB of the best worst, then the lowest outside count", () => {
  assert.equal(selectPrimaryLedRow([
    row("X", { P: [6.0, 1, 1], S: [6.0, 1, 1], n: 3 }),
    row("Y", { P: [6.9, 1, 1], S: [6.9, 1, 1], n: 1 }),
    row("Z", { P: [7.2, 1, 1], S: [7.2, 1, 1], n: 1 }),
  ]).id, "Y");
  assert.equal(selectPrimaryLedRow([
    row("X", { P: [6.0, 1, 1], S: [6.0, 1, 1], n: 3 }),
    row("Y", { P: [7.01, 1, 1], S: [7.01, 1, 1], n: 1 }),
  ]).id, "X");
});

test("selector: the 1 dB margin keeps best + 1 dB and drops best + 1.0000001 dB", () => {
  assert.equal(selectPrimaryLedRow([row("a", { P: [2, 3, 1] }), row("b", { P: [3, 1, 1] })]).id, "b");
  assert.equal(selectPrimaryLedRow([row("a", { P: [2, 3, 1] }), row("b", { P: [3.0000001, 1, 1] })]).id, "a");
});

test("selector: Primary worst, RMS and spread precede Secondary, and the best is recalculated among survivors", () => {
  assert.equal(selectPrimaryLedRow([
    row("X", { P: [2.0, 1, 1], S: [3.0, 1, 1] }),
    row("Y", { P: [2.5, 1, 1], S: [1.0, 1, 1] }),
    row("Z", { P: [3.2, 1, 1], S: [0, 0, 0] }),
  ]).id, "Y");
  // C leaves at Primary worst, so its tiny RMS cannot set the RMS threshold.
  assert.equal(selectPrimaryLedRow([
    row("A", { P: [2.0, 5.0, 1] }),
    row("B", { P: [2.9, 3.9, 1] }),
    row("C", { P: [3.5, 2.0, 1] }),
  ]).id, "B");
});

test("selector: equal simple preference for auto and saved, then the incumbent, then the exact minimum, then order", () => {
  const same = { P: [2, 2, 2], S: [2, 2, 2] };
  assert.equal(selectPrimaryLedRow([row("L", same, "level-delay"), row("A", same, "auto")]).id, "A");
  assert.equal(selectPrimaryLedRow([row("A", same, "auto"), row("S", same, "saved")]).id, "A");
  assert.equal(selectPrimaryLedRow([row("S", same, "saved"), row("A", same, "auto")]).id, "S");
  assert.equal(selectPrimaryLedRow([row("one", same, "auto"), row("inc", same, "auto", true)]).id, "inc");
  assert.equal(selectPrimaryLedRow([row("second", { P: [2.4, 2, 2], S: [2, 2, 2] }, "auto"), row("first", { P: [2.0, 2, 2], S: [2, 2, 2] }, "auto")]).id, "first");
  assert.equal(selectPrimaryLedRow([row("e1", same, "auto"), row("e2", same, "auto"), row("e3", same, "auto")]).id, "e1");
});

test("selector: an unassessable row is never a fallback", () => {
  const bad = summariseRow({ id: "bad", assessment: { eligible: false, reason: "assessment-band-unavailable" } });
  assert.equal(selectPrimaryLedRow([bad]), null);
  assert.equal(selectPrimaryLedRow([bad, row("ok", { P: [9, 9, 9], S: [9, 9, 9], n: 6 })]).id, "ok");
  assert.equal(selectPrimaryLedRow([]), null);
  assert.equal(classifySelection(null), "unavailable");
});

// ── 4. Physical admission ──────────────────────────────────────────────────
const ctxA = { inventory: ROOM_A.inventory, roomDims: ROOM_A.roomDims, obstructions: [] };
const cand = (id, refs, extra = {}) => ({ id, familyId: id, refined: true, incumbent: false, sources: refs.map(([xNorm, yNorm]) => ({ xNorm, yNorm })), ...extra });

test("admission: front/rear only, inventory-bound, resolved once into the installable centre", () => {
  assert.equal(isFrontRearLayout(cand("a", [[0.3, 0], [0.7, 0]]).sources), true);
  assert.equal(admitCandidate(cand("side", [[0.3, 0.5], [0.7, 0.5]]), ctxA).reason, "not-front-rear");
  assert.equal(admitCandidate(cand("short", [[0.2, 0], [0.5, 0], [0.8, 0]]), ctxA).reason, "inventory-unavailable");
  const ok = admitCandidate(cand("ok", [[0.38, 0], [0.62, 0]]), ctxA);
  assert.equal(ok.admitted, true);
  assert.deepEqual(ok.layout.cabinets.map((c) => [c.x, c.y, c.z]), [[1.52, 0.1375, 0.3], [2.48, 0.1375, 0.3]].map((c) => c.map((v) => v)));
  assert.deepEqual(ok.layout.sources.map((s) => s.sourceId), ["sub-front-1", "sub-front-2"]);
  assert.equal(ok.layout.sources[0].modelKey, normaliseModelKey(ROOM_A.inventory[0].model));
});

test("admission: inventory binding reserves the original group first, then fills in saved order", () => {
  const inventory = ROOMS[1].inventory; // Dixon: two front, two rear, different bottom heights
  const sources = [{ yNorm: 0 }, { yNorm: 0 }, { yNorm: 0 }, { yNorm: 0 }];
  assert.deepEqual(bindInventory(sources, inventory).map((i) => i.id), ["sub-front-1", "sub-front-2", "sub-rear-1", "sub-rear-2"]);
  const mixed = [{ yNorm: 0 }, { yNorm: 1 }, { yNorm: 1 }];
  const three = ROOMS[3].inventory; // B: two front, one rear
  assert.deepEqual(bindInventory(mixed, three).map((i) => i.id), ["sub-front-1", "sub-rear-1", "sub-front-2"]);
  assert.equal(bindInventory(mixed, three.slice(0, 2)), null);
});

test("admission: a cabinet overlap, a boundary breach and a modelled obstruction are physical rejections", () => {
  const wide = { inventory: ROOMS[4].inventory.slice(0, 2), roomDims: ROOMS[4].roomDims, obstructions: [] };
  assert.equal(admitCandidate(cand("overlap", [[0.4, 0], [0.6, 0]]), wide).reason, "cabinet-overlap");
  const blocked = admitCandidate(cand("blocked", [[0.35, 0], [0.65, 0]]), {
    ...ctxA,
    obstructions: [{ id: "unit", wall: "front", pos_m: 1, length_m: 1, thickness_m: 0.3, z_position: 0, height: 2 }],
  });
  assert.equal(blocked.reason, "obstruction");
  const boxes = buildObstructionBoxes({ widthM: 4, lengthM: 6 }, [
    { id: "d", wall: "left", pos_m: 1, length_m: 2, thickness_m: 0.05, z_position: 0, height: 2.1 },
    { id: "w", wall: "right", pos_m: 1, length_m: 2, thickness_m: 0.05, z_position: 0, height: 2.1 },
    { id: "p", type: "projector", body_width_m: 0.4, body_depth_m: 0.5, body_height_m: 0.2, x_lens_m: 2, y_lens_m: 5, z_lens_m: 2.4 },
  ]);
  assert.deepEqual(boxes[0], { id: "d", x: [0, 0.05], y: [1, 3], z: [0, 2.1] });
  assert.deepEqual(boxes[1], { id: "w", x: [3.95, 4], y: [1, 3], z: [0, 2.1] });
  assert.deepEqual(boxes[2].x.map((v) => +v.toFixed(6)), [1.8, 2.2]);
});

test("admission: physical duplicates keep the first representative and never lose a refined or incumbent flag", () => {
  const first = cand("first", [[0.35, 0], [0.65, 0]], { refined: false, incumbent: false });
  const alias = cand("alias", [[0.65, 0], [0.35, 0]], { familyId: "OTHER_FAMILY", refined: true, incumbent: true });
  const { layouts } = admitCandidates([first, alias, cand("distinct", [[0.3, 0], [0.7, 0]])], ctxA);
  assert.equal(layouts.length, 2);
  assert.equal(layouts[0].id, "first");
  assert.equal(layouts[0].refined, true);
  assert.equal(layouts[0].incumbent, true);
  assert.equal(layouts[0].key, buildPhysicalArrangementFingerprint(first));
});

test("admission: replaying every fixture union reproduces the recorded feasible counts and rejects nothing", () => {
  for (const room of ROOMS) {
    const { layouts, rejected } = admitCandidates(room.union.map(toCandidate), { inventory: room.inventory, roomDims: room.roomDims, obstructions: room.obstructions });
    assert.equal(layouts.length, room.counts.union, room.name);
    assert.equal(layouts.filter((l) => l.refined).length, room.counts.refined, room.name);
    assert.deepEqual(rejected, [], room.name);
    assert.equal(layouts.filter((l) => l.incumbent).length, 1, `${room.name} has one feasible incumbent`);
  }
});

// ── 5. Commissioning recipes ───────────────────────────────────────────────
test("recipes: baseline, auto, level/delay and the legal linked alternate crossover", () => {
  const nominal = { frequencyHz: 80, speakerHpSlopeDbPerOct: 24, subwooferLpSlopeDbPerOct: 12, linkFrequencies: true, subwooferFrequencyHz: 80 };
  assert.deepEqual(alternateCrossover(nominal, { minHz: 80, maxHz: 200 }), { ...nominal, frequencyHz: 100, subwooferFrequencyHz: 100 });
  assert.equal(alternateCrossover({ ...nominal, frequencyHz: 100 }, { minHz: 80, maxHz: 200 }).frequencyHz, 80);
  assert.equal(alternateCrossover({ ...nominal, frequencyHz: 100 }, { minHz: 100, maxHz: 200 }), null);
  assert.equal(alternateCrossover(nominal, { minHz: 80, maxHz: 90 }), null);
  assert.deepEqual(buildNormalRecipes({ hasSavedVector: true, alternateAvailable: true }).map((r) => r.name), ["saved", "auto", "level-delay", "alternate-crossover"]);
  assert.deepEqual(buildNormalRecipes({ hasSavedVector: false, alternateAvailable: false }).map((r) => r.name), ["auto", "level-delay"]);
  assert.equal(buildNormalRecipes({ hasSavedVector: true, alternateAvailable: true })[3].tuning, "saved");
  assert.deepEqual(buildProbeRecipes().map((r) => r.probe), ["rear-polarity", "rear-delay", "front-delay", "rear-gain"]);
});

test("recipes: a saved vector binds by source id in candidate order, exactly once; a missing id is no saved baseline", () => {
  const saved = ROOMS[0].savedEffectiveTuning;
  const sources = [{ sourceId: "sub-rear-1" }, { sourceId: "sub-front-1" }];
  const bound = bindSavedVector(saved, sources);
  assert.equal(bound[0].delayMs, saved.find((s) => s.sourceId === "sub-rear-1").delayMs);
  assert.equal(bound[1].gainDb, -0.5);
  assert.equal(bindSavedVector(saved, [{ sourceId: "unknown" }]), null);
  assert.equal(bindSavedVector(null, sources), null);
});

test("recipes: a probe modifies only the affected mounting wall and starts from the auto vector", () => {
  const auto = [{ delayMs: 0.5, gainDb: 0, polarity: 0 }, { delayMs: 1, gainDb: 0, polarity: 0 }];
  const sources = [{ yNorm: 0 }, { yNorm: 1 }];
  assert.deepEqual(applyProbe(auto, sources, "rear-polarity", 7.6), [auto[0], { delayMs: 1, gainDb: 0, polarity: 180 }]);
  assert.deepEqual(applyProbe(auto, sources, "rear-delay", 7.6), [auto[0], { delayMs: 8.6, gainDb: 0, polarity: 0 }]);
  assert.deepEqual(applyProbe(auto, sources, "front-delay", 3.9), [{ delayMs: 4.4, gainDb: 0, polarity: 0 }, auto[1]]);
  assert.deepEqual(applyProbe(auto, sources, "rear-gain", 0), [auto[0], { delayMs: 1, gainDb: -3, polarity: 0 }]);
  assert.equal(auto[1].polarity, 0, "the auto vector itself is not mutated");
});

// ── 6. Commissioning orchestration (injected evaluator) ────────────────────
const fakeLayouts = (n) => Array.from({ length: n }, (_, i) => ({ key: `L${i}`, id: `L${i}`, sources: [{ sourceId: "s", yNorm: 0 }], incumbent: false }));
const fakeRun = { savedEffectiveTuning: null, integration: { alternateCrossover: null } };
const assessed = (layout, spec, recipeName = "auto") => ({
  status: "assessed",
  rows: [summariseRow({ layoutKey: layout.key, layoutId: layout.id, recipeName, incumbent: false, assessment: asm(spec) })],
});

test("commissioning: row order is stable whatever order the workers finish in", async () => {
  const layouts = fakeLayouts(4);
  const delays = [40, 5, 25, 1];
  const specs = layouts.map((_, i) => ({ P: [2, 2, 2], S: [2, 2, 2], n: 0, tag: i }));
  const evaluate = async ({ layout, includeCurves }) => {
    await new Promise((resolve) => setTimeout(resolve, delays[Number(layout.id.slice(1))]));
    return { ...assessed(layout, specs[Number(layout.id.slice(1))]), includeCurves };
  };
  const result = await commissionComparisonSet({ layouts, run: fakeRun, evaluateLayout: evaluate, concurrency: 4 });
  assert.deepEqual(result.rows.map((r) => r.layoutKey), ["L0", "L1", "L2", "L3"]);
  assert.equal(result.selected.layoutKey, "L0", "a full tie preserves enumeration order");
  assert.equal(result.outcome, OUTCOME.PASSING);
});

test("commissioning: a skipped or missing evaluation is incomplete evidence, never a failure or a pass", async () => {
  const layouts = fakeLayouts(3);
  const evaluate = async ({ layout }) => (layout.id === "L1" ? { status: "incomplete", reason: "placement-failed", rows: [] } : assessed(layout, { P: [1, 1, 1] }));
  const result = await commissionComparisonSet({ layouts, run: fakeRun, evaluateLayout: evaluate });
  assert.equal(result.outcome, OUTCOME.INCOMPLETE);
  assert.equal(result.reason, "incomplete-evidence");
  assert.equal(result.selected, undefined);
  const missing = await commissionComparisonSet({ layouts: fakeLayouts(2), run: fakeRun, evaluateLayout: async () => undefined });
  assert.equal(missing.outcome, OUTCOME.INCOMPLETE);
});

test("commissioning: cancellation never produces a verdict", async () => {
  const layouts = fakeLayouts(3);
  let cancelled = false;
  const evaluate = async ({ layout }) => { cancelled = true; return assessed(layout, { P: [1, 1, 1] }); };
  const result = await commissionComparisonSet({ layouts, run: fakeRun, evaluateLayout: evaluate, isCancelled: () => cancelled });
  assert.equal(result.outcome, OUTCOME.INCOMPLETE);
  assert.equal(result.reason, "cancelled");
});

test("commissioning: terminal rejections and unassessable rows are distinct from incomplete evidence", async () => {
  const layouts = fakeLayouts(3);
  const evaluate = async ({ layout }) => {
    if (layout.id === "L0") return { status: "rejected", reason: "cabinet-overlap-violation", rows: [] };
    return { status: "assessed", rows: [summariseRow({ layoutKey: layout.key, layoutId: layout.id, recipeName: "auto", assessment: { eligible: false, reason: "assessment-band-unavailable" } })] };
  };
  const result = await commissionComparisonSet({ layouts, run: fakeRun, evaluateLayout: evaluate });
  assert.equal(result.outcome, OUTCOME.UNAVAILABLE);
  assert.equal(result.reason, "no-assessable-row");
  assert.equal(result.counts.rejected, 1);
  assert.equal(result.counts.incomplete, 0);
});

test("commissioning: a limited winner is disclosed with its limiting seat and every failing seat", async () => {
  const layouts = fakeLayouts(1);
  const list = [seat("p", "primary"), seat("s", "secondary", 12)];
  const real = assess(list);
  const evaluate = async ({ layout }) => ({ status: "assessed", rows: [summariseRow({ layoutKey: layout.key, layoutId: layout.id, recipeName: "auto", assessment: real })] });
  const result = await commissionComparisonSet({ layouts, run: fakeRun, evaluateLayout: evaluate });
  assert.equal(result.outcome, OUTCOME.LIMITED);
  assert.equal(result.limitingSeat.seatId, "s");
  assert.deepEqual(result.seatsOutside.map((s) => s.seatId), ["s"]);
});

// ── 7. Purity and independence of the immediate Room response ──────────────
const walk = (dir, out = []) => {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, out);
    else if (/\.(js|jsx|mjs|ts)$/.test(name)) out.push(full);
  }
  return out;
};

// The three runtime-integration modules (presentation store, background owner
// hook, Engineering panel). Everything else in the folder is the pure methodology.
const INTEGRATION = new Set(["PrimaryLedEngineeringPanel.jsx", "primaryLedStore.js", "usePrimaryLedRecommendation.js"]);
const primaryLedDir = path.join(root, "src/components/room/bass/primaryLed");

test("the Primary-led methodology modules are pure: no React, store, hook, Room preview or UI import", () => {
  const dir = primaryLedDir;
  for (const file of walk(dir).filter((f) => !INTEGRATION.has(path.basename(f)))) {
    const source = fs.readFileSync(file, "utf8");
    const imports = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    for (const spec of imports) {
      assert.doesNotMatch(spec, /^react|Store|store\/|\/hooks\/|(^|\/)use[A-Z]|roomPreview|BackgroundRunner|recommendationGate|userInteraction|\.jsx$/, `${path.basename(file)} imports ${spec}`);
    }
  }
});

test("integration modules read the design and publish to their own store: no write path, no Room response, preview or background-assessment import", () => {
  for (const name of INTEGRATION) {
    const source = fs.readFileSync(path.join(primaryLedDir, name), "utf8");
    const imports = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    for (const spec of imports) {
      assert.doesNotMatch(spec, /roomPreview|BassResponse|useAutomaticBassCalculation|useAuthoritativeBassResponse|authoritativeBassResponseEngine|BassBackgroundAnalysisOwner|bassResultsStore|completedBassResult|normalizedRoomTransfer|base44Client|engineeringEntity|Persistence/i, `${name} imports ${spec}`);
    }
  }
});

// Dealer-authority implementation: the validated Primary-led selection is the
// dealer-facing recommendation for its quantity. The recommendation hook is
// therefore a third, deliberate importer, limited to the store it reads and the
// pure bridge that pins the finalist. The protections are unchanged: the Room
// response, preview and background assessment never import the Primary-led
// modules, and the hook reaches nothing else in the folder.
const PRIMARY_LED_IMPORTERS = [
  "src/components/room/bass/BassDesignAssistant.jsx",
  "src/components/room/bass/bda/EvaluatedRecommendationBackgroundRunner.jsx",
  "src/components/room/bass/bda/useEvaluatedPlacementRecommendations.js",
];

test("only the background runner, the Bass Design Assistant and the dealer recommendation hook import the Primary-led modules; the Room response, preview and background assessment do not", () => {
  const importers = walk(path.join(root, "src"))
    .filter((file) => !file.includes(`${path.sep}primaryLed${path.sep}`))
    .filter((file) => /primaryLed\//.test(fs.readFileSync(file, "utf8")))
    .map((f) => path.relative(root, f))
    .sort();
  assert.deepEqual(importers, PRIMARY_LED_IMPORTERS);
  const roomResponseAndAssessment = /(^|\/)(BassResponse|useAutomaticBassCalculation|useAuthoritativeBassResponse|authoritativeBassResponseEngine|BassBackgroundAnalysisOwner|roomPreview\w*|useNormalizedRoomTransferLive)\b/;
  for (const file of walk(path.join(root, "src")).filter((f) => roomResponseAndAssessment.test(f))) {
    assert.doesNotMatch(fs.readFileSync(file, "utf8"), /primaryLed\//, `${path.relative(root, file)} must not import the Primary-led modules`);
  }
});

test("the dealer recommendation hook reads only the Primary-led store and the pure commissioned-authority bridge", () => {
  const hook = fs.readFileSync(path.join(root, "src/components/room/bass/bda/useEvaluatedPlacementRecommendations.js"), "utf8");
  const specs = [...hook.matchAll(/from\s+["']([^"']*primaryLed\/[^"']+)["']/g)].map((m) => m[1]).sort();
  assert.deepEqual(specs, ["../primaryLed/commissionedAuthority", "../primaryLed/primaryLedStore"]);
  // The hook only reads the published verdict: it never publishes or runs one.
  assert.doesNotMatch(hook, /publishPrimaryLed|clearPrimaryLed|commissionComparisonSet|evaluateLayoutRows|createPrimaryLedWorkerPool/);
});

test("the dealer-authority bridge is pure: it pins a finalist on a copy and imports no store, React or worker", () => {
  const source = fs.readFileSync(path.join(primaryLedDir, "commissionedAuthority.js"), "utf8");
  const specs = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
  assert.deepEqual(specs.sort(), [
    "./primaryLedConstants",
    "@/components/room/bass/stage1/stage1AcousticQualification",
    "@/components/room/bass/stage1/stage1FinalistEvidence",
  ]);
  assert.doesNotMatch(source, /(bucket|stage1State)\.\w+\s*=(?!=)/, "the Stage 1 state is never mutated");
});

test("the background owner runs for every designer, waits for a quiet design and evaluates only in workers", () => {
  const hook = fs.readFileSync(path.join(primaryLedDir, "usePrimaryLedRecommendation.js"), "utf8");
  assert.match(hook, /enabled && !interacting \? buildPrimaryLedInputs/);
  assert.match(hook, /if \(!enabled \|\| !identity \|\| interacting\) return undefined/);
  assert.match(hook, /PRIMARY_LED_START_DELAY_MS/);
  assert.match(hook, /evaluateLayout: pool\.evaluateLayout/);
  assert.doesNotMatch(hook, /evaluateLayoutRows|primaryLedEvaluation/);
  const runner = fs.readFileSync(path.join(root, "src/components/room/bass/bda/EvaluatedRecommendationBackgroundRunner.jsx"), "utf8");
  // No Engineering Mode dependency: the runner neither reads the mode nor passes it.
  assert.doesNotMatch(runner, /useEngineeringMode|engineeringMode/);
  assert.match(runner, /usePrimaryLedRecommendation\(\{\s*recKey: key/);
  assert.match(hook, /enabled = true/);
  // The prerequisite, quiet-design and cancellation protections are unchanged.
  assert.match(hook, /stage1Current/);
  assert.match(hook, /useIsDragActive/);
  assert.match(hook, /isCancelled: \(\) => cancelled/);
  assert.match(hook, /pool\.terminate\(\)/);
  // A restored design retains no refinement set, so reopening starts no run.
  assert.match(hook, /stage1-refinements-not-retained/);
  // Engineering Mode only gates the diagnostic panel's visibility.
  const panel = fs.readFileSync(path.join(primaryLedDir, "PrimaryLedEngineeringPanel.jsx"), "utf8");
  assert.match(panel, /if \(!engineeringMode\) return null/);
});

// ── 8. Benchmark Room A replayed end to end through the production engine ──
test("benchmark Room A: refined 35/65, combined 38/62 · auto, passing, with the recorded evidence", { timeout: 240000 }, async () => {
  const room = ROOM_A;
  const run = buildRunContext(room);
  const { layouts } = admitCandidates(room.union.map(toCandidate), { inventory: room.inventory, roomDims: room.roomDims, obstructions: room.obstructions });
  const probeKeys = probeKeysFor(room);
  const refined = await commissionComparisonSet({ layouts: layouts.filter((l) => l.refined), run, probeKeys });
  const combined = await commissionComparisonSet({ layouts, run, probeKeys });

  assert.equal(refined.outcome, OUTCOME.PASSING);
  assert.deepEqual(arrangementOf(refined.selectedLayout), { front: [35, 65], rear: [] });
  assert.equal(refined.selected.recipeName, "auto");
  assert.equal(combined.outcome, OUTCOME.PASSING);
  assert.deepEqual(arrangementOf(combined.selectedLayout), { front: [38, 62], rear: [] });
  assert.equal(combined.selected.recipeName, "auto");
  assert.equal(combined.counts.incomplete, 0);

  const a = combined.selected.assessment;
  const E = room.expected;
  assert.ok(Math.abs(a.anchorDb - E.anchor) < 0.0015);
  assert.ok(Math.abs(a.primary.worstDb - E.worst[0]) < 0.0015);
  assert.equal(a.outsideCount, 0);
  assert.equal(a.seats.length, E.occupied);
  assert.deepEqual([a.levels.p14, a.levels.p18, a.levels.p19, a.levels.p20], E.levels);
  for (const [id, group, signed, hz, outside, p20, level] of E.seats) {
    const s = a.seats.find((x) => x.seatId === id);
    assert.equal(s.group, group);
    assert.ok(Math.abs(s.thirdDb - signed) < 0.0015, `${id} signed`);
    assert.ok(Math.abs(s.thirdHz - hz) < 0.002, `${id} frequency`);
    assert.equal(s.outside, outside);
    assert.ok(Math.abs(s.formalP20Db - p20) < 0.002, `${id} P20`);
    assert.equal(s.formalP20Level, level);
  }
  E.cabinetCentres.forEach((c, i) => ["x", "y", "z"].forEach((axis, k) => assert.ok(Math.abs(combined.selected.cabinetCentres[i][axis] - c[k]) < 1e-9)));
  assert.deepEqual(combined.selected.sourceIds, E.sourceIds);
  // Display evidence for the winner only: real seat curves were retained.
  assert.ok(Array.isArray(combined.selected.assessment.seats[0].thirdBandCurve));
});