// ADI automatic absorption optimisation (EP-13, ADI-L016, M-010).
//
// Run: node --import ./test/_alias-register.mjs --test test/adi-absorption-advice.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ROOMS } from "./fixtures/primaryLedBenchmark.mjs";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";
import {
  candidateLevels, judgeAbsorptionStep, buildAbsorptionAdviceMessage, runAbsorptionAdvice,
  ABSORPTION_LEVELS, ABSORPTION_POINTS_PER_OCTAVE, DEFAULT_ABSORPTION,
} from "@/components/room/bass/absorption/absorptionAdvice";
import { runAbsorptionAdviceForDesign } from "@/components/room/bass/absorption/absorptionAdviceRun";
import { buildAbsorptionPayload, absorptionAdviceKey } from "@/components/room/bass/absorption/useAbsorptionAdvice";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const uniform = (v) => ({ front: v, back: v, left: v, right: v, ceiling: v, floor: v });
function designOf(room) {
  const sources = room.expected.cabinetCentres.map(([x, y, z], i) => ({ id: `sub-${i + 1}`, modelKey: "", x, y, z, tuning: { gainDb: 0, delayMs: 0, polarity: 0 } }));
  const seatingPositions = room.seats.map((s) => ({ id: s.id, x: s.x, y: s.y, z: s.z ?? 1.2, priority: s.priority }));
  return { roomDims: room.roomDims, rspPosition: room.rsp, seatingPositions, sources,
    physicsOptions: { ...DEFAULT_BEST_SUB_LAYOUT_PHYSICS, surfaceAbsorption: uniform(0.3) } };
}

test("the search grid is 0.20 to 0.50 in 0.10 steps and only ever offers MORE absorption", () => {
  assert.deepEqual([...ABSORPTION_LEVELS], [0.2, 0.3, 0.4, 0.5]);
  assert.deepEqual(candidateLevels([0.3]), [0.4, 0.5]);
  assert.deepEqual(candidateLevels([0.1]), [0.2, 0.3, 0.4, 0.5]);
  assert.deepEqual(candidateLevels([0.5]), []);
  assert.deepEqual(candidateLevels([0.3, 0.4]), [0.5]);
  assert.equal(DEFAULT_ABSORPTION.front, 0.3, "0.30 stays the new-room default");
});

test("a step earns its place at 2 dB and is vetoed by a 1 dB Primary deterioration", () => {
  const base = { responseDb: 6, cancellationDb: 0, consistencyDb: 4 };
  assert.equal(judgeAbsorptionStep(base, { responseDb: 6, cancellationDb: 0, consistencyDb: 2 }).worthwhile, true);
  assert.equal(judgeAbsorptionStep(base, { responseDb: 6, cancellationDb: 0, consistencyDb: 2.1 }).worthwhile, false);
  assert.equal(judgeAbsorptionStep(base, { responseDb: 7, cancellationDb: 0, consistencyDb: 1 }).worthwhile, false, "a gain bought with a 1 dB loss is rejected");
  assert.equal(judgeAbsorptionStep(base, { responseDb: 6.9, cancellationDb: 0, consistencyDb: 1 }).worthwhile, true);
  assert.equal(judgeAbsorptionStep(base, { responseDb: NaN, cancellationDb: 0, consistencyDb: 1 }).worthwhile, false);
});

test("the advice is one concise sentence naming the surfaces", () => {
  assert.equal(buildAbsorptionAdviceMessage(["front wall"]),
    "ADI suggests additional low-frequency absorption on the front wall to improve bass performance.");
  assert.match(buildAbsorptionAdviceMessage(["front wall", "rear wall"]), /on the front wall and rear wall to improve/);
  assert.match(buildAbsorptionAdviceMessage(["front wall", "rear wall", "ceiling"]), /on the front wall, rear wall and ceiling to improve/);
});

// A synthetic response whose broad Primary cancellation shrinks as absorption rises.
function syntheticEvaluate(depthAt, calls) {
  const freqs = [];
  for (let i = 0; i <= 29; i += 1) freqs.push(15 * 2 ** (i * (Math.log2(200 / 15) / 29)));
  const curve = (depth) => freqs.map((frequency) => ({
    frequency, spl: 90 - depth * Math.exp(-((Math.log2(frequency / 45)) ** 2) / (2 * 0.25 ** 2)),
  }));
  return (absorption) => {
    calls.push(absorption);
    const depth = depthAt(absorption);
    return {
      status: "complete", frequencies: freqs, rspCurve: curve(0),
      seatCurves: [
        { seatKey: "k0", originalSeatId: "a", responseData: curve(depth) },
        { seatKey: "k1", originalSeatId: "b", responseData: curve(0) },
      ],
    };
  };
}
const seats = [{ id: "a", priority: "primary" }, { id: "b", priority: "primary" }];

test("further surfaces are searched only while a broad Primary cancellation remains", async () => {
  const lift = (a) => (a.front - 0.3) + (a.back - 0.3) + (a.left - 0.3) + (a.right - 0.3) + (a.ceiling - 0.3) + (a.floor - 0.3);
  const deep = [];
  const first = await runAbsorptionAdvice({ baselineAbsorption: uniform(0.3), seatingPositions: seats,
    evaluate: syntheticEvaluate((a) => 30 - 20 * lift(a), deep) });
  assert.ok(deep.some((a) => a.ceiling > 0.3), "a deep cancellation that remains extends the search to the ceiling");
  assert.ok(deep.some((a) => a.left > 0.3 && a.right > 0.3), "side walls are tried as a pair");
  assert.ok(first.advice && first.accepted.length >= 2);

  const shallow = [];
  const second = await runAbsorptionAdvice({ baselineAbsorption: uniform(0.3), seatingPositions: seats,
    evaluate: syntheticEvaluate((a) => 6 - 4 * lift(a), shallow) });
  assert.ok(!shallow.some((a) => a.ceiling > 0.3 || a.floor > 0.3 || a.left > 0.3), "no broad cancellation remains: nothing more is calculated");
  assert.equal(second.evaluations, 5, "baseline plus two levels on each of front and rear");
});

test("front wall is favoured, then rear wall, and the room's coefficients are never altered", async () => {
  const baseline = Object.freeze(uniform(0.3));
  const calls = [];
  const result = await runAbsorptionAdvice({ baselineAbsorption: baseline, seatingPositions: seats,
    evaluate: syntheticEvaluate((a) => 30 - 20 * ((a.front - 0.3) + (a.back - 0.3)), calls) });
  assert.deepEqual(result.accepted.map((a) => a.stage).slice(0, 2), ["front", "rear"]);
  assert.deepEqual(calls[0], uniform(0.3), "the current coefficients are the baseline");
  assert.deepEqual(baseline, uniform(0.3));
});

test("no worthwhile improvement produces no advice at all", async () => {
  const result = await runAbsorptionAdvice({ baselineAbsorption: uniform(0.3), seatingPositions: seats,
    evaluate: syntheticEvaluate(() => 4, []) });
  assert.equal(result.advice, null);
  assert.deepEqual(result.accepted, []);
});

test("real benchmark rooms: bounded work, no RSP-only advice, physically plausible", async () => {
  const records = [];
  for (const room of ROOMS) {
    const design = designOf(room);
    const before = JSON.stringify(design.physicsOptions);
    const run = await runAbsorptionAdviceForDesign(design);
    assert.equal(JSON.stringify(design.physicsOptions), before, `${room.name}: design physics untouched`);
    assert.ok(run.evaluations <= 11, `${room.name}: at most 1 + 4 + 6 simulations`);
    assert.ok(run.baseline && Number.isFinite(run.baseline.responseDb));
    if (run.advice) {
      assert.match(run.advice.message, /^ADI suggests additional low-frequency absorption on the .+ to improve bass performance\.$/);
      assert.ok(run.final.responseDb <= run.baseline.responseDb + 1, `${room.name}: Primary response never worse by 1 dB`);
      assert.ok(run.final.consistencyDb < run.baseline.consistencyDb || run.final.cancellationDb < run.baseline.cancellationDb
        || run.final.responseDb < run.baseline.responseDb, `${room.name}: advice only with a Primary improvement`);
    }
    records.push({ room: room.name, evaluations: run.evaluations, ms: Math.round(run.elapsedMs), advice: run.advice?.message ?? null });
  }
  console.log("[absorption benchmark]", JSON.stringify(records), `ppo=${ABSORPTION_POINTS_PER_OCTAVE}`);
  const rows = Object.fromEntries(records.map((r) => [r.room, r]));
  assert.equal(rows["A · Primary only"].advice, null, "a room with nothing worthwhile shows nothing");
});

test("advice refreshes when a relevant design input changes, and not otherwise", () => {
  const design = designOf(ROOMS[0]);
  const authoritative = { ...design, normalizedPhysicsOptions: design.physicsOptions };
  const key = (a) => absorptionAdviceKey(buildAbsorptionPayload(a));
  const base = key(authoritative);
  assert.equal(key({ ...authoritative }), base, "same design, same identity");
  assert.notEqual(key({ ...authoritative, normalizedPhysicsOptions: { ...design.physicsOptions, surfaceAbsorption: { ...uniform(0.3), front: 0.4 } } }), base, "absorption");
  assert.notEqual(key({ ...authoritative, sources: design.sources.map((s, i) => (i ? s : { ...s, x: s.x + 0.1 })) }), base, "subwoofer position");
  assert.notEqual(key({ ...authoritative, roomDims: { ...design.roomDims, lengthM: 6.5 } }), base, "room");
  assert.notEqual(key({ ...authoritative, seatingPositions: design.seatingPositions.map((s) => (s.priority === "primary" ? { ...s, priority: "secondary" } : s)) }), base, "seat priority");
  assert.equal(buildAbsorptionPayload({ ...authoritative, sources: [] }), null, "no subwoofers: nothing to assess");
});

test("the advice sits directly beneath the Absorption Coefficients panel, outside it", () => {
  const source = read("src/components/room/BassResponse.jsx");
  const panel = source.indexOf('<CollapsiblePanel title="Absorption Coefficients"');
  const advice = source.indexOf("<AbsorptionAdvice />");
  const panelEnd = source.indexOf("</CollapsiblePanel>", panel);
  assert.ok(panel > 0 && advice > panelEnd, "rendered after the panel closes, so visible when it is collapsed");
  assert.ok(!source.slice(panel, panelEnd).includes("<AbsorptionAdvice"), "not inside the collapsible content");
  assert.equal(source.slice(panelEnd, advice).includes("<CollapsiblePanel"), false, "immediately beneath it");
});

test("advice never writes room assumptions, design state or ratings", () => {
  for (const file of ["absorptionAdvice.js", "absorptionAdviceRun.js", "useAbsorptionAdvice.js", "AbsorptionAdvice.jsx", "absorptionAdvice.worker.js"]) {
    const source = read(`src/components/room/bass/absorption/${file}`);
    assert.doesNotMatch(source, /setSurfaceAbsorptionInputs|updateGlobalSpl|base44\.|localStorage|sessionStorage|commitInstances/, `${file} is read-only`);
  }
});