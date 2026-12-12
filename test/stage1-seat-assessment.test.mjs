// Seat-by-seat Stage 1 assessment. Each seat is judged on its OWN deviation from
// the RSP; the group verdict is never copied onto a seat; a seat without
// evidence is left unmarked; the engine's verdicts are unchanged.
import test from "node:test";
import assert from "node:assert/strict";
import {
  qualifyStage1Response, QUALIFICATION_STATUS as QS, PROVISIONAL_P20_LIMIT_DB,
} from "@/components/room/bass/stage1/stage1AcousticQualification";
import { buildRecommendationVerdict } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import {
  buildSeatAssessment, anySeatAssessed, seatAssessmentTitle, SEAT_STATE,
} from "@/components/room/bass/bda/stage1SeatAssessment";

const grid = [];
for (let f = 15; f <= 200; f *= 2 ** (1 / 32)) grid.push(Number(f.toFixed(4)));
const curve = (fn) => grid.map((frequency) => ({ frequency, spl: fn(frequency) }));
const flat = (db = 80) => curve(() => db);
const notch = (db, centre, depth, widthOct = 0.4) => curve((f) => db - depth * Math.exp(-((Math.log2(f / centre) / widthOct) ** 2)));
const seats = (priorities) => priorities.map((priority, i) => ({ id: `s${i + 1}`, x: 1 + i, y: 3, z: 1.2, priority }));
const qualify = (rsp, list, positions) => qualifyStage1Response({
  rspCurve: rsp,
  seatCurves: list.map((c, i) => ({ seatKey: `k${i}`, originalSeatId: `s${i + 1}`, responseData: c })),
  seatingPositions: positions, key: "k",
});
const optionFor = (q) => ({
  ready: true,
  recommendation: buildRecommendationVerdict({ recommendationStatus: q.status === QS.QUALIFIES ? "recommended" : "not_recommended" }, { qualification: q }, "k", true),
});

test("each seat carries its own full-precision deviation, and the group worst is the worst seat", () => {
  const q = qualify(flat(), [flat(), notch(80, 40, 14), flat()], seats(["primary", "primary", "secondary"]));
  assert.equal(q.seatResults.length, 3);
  const worstPrimary = Math.max(...q.seatResults.filter((r) => r.priority === "primary").map((r) => r.deviationDb));
  assert.equal(worstPrimary, q.p20.primary.worstDb);
});

test("a failing group does not mark every seat in it: only the seat that misses is below target", () => {
  const positions = seats(["primary", "primary", "primary", "secondary"]);
  const q = qualify(flat(), [flat(), notch(80, 40, 14), flat(), flat()], positions);
  assert.equal(q.status, QS.DOES_NOT_QUALIFY);
  const a = buildSeatAssessment(optionFor(q));
  assert.equal(a.get("s2").state, SEAT_STATE.BELOW);
  assert.equal(a.get("s1").state, SEAT_STATE.MEETS);
  assert.equal(a.get("s3").state, SEAT_STATE.MEETS);
  assert.equal(a.get("s4").state, SEAT_STATE.MEETS);
});

test("a qualifying arrangement marks every seat as meeting target", () => {
  const q = qualify(flat(), [flat(), flat()], seats(["primary", "secondary"]));
  const a = buildSeatAssessment(optionFor(q));
  assert.ok([...a.values()].every((r) => r.state === SEAT_STATE.MEETS));
});

test("the seat marks agree with the verdict: a group fails exactly when one of its seats is below target", () => {
  for (const list of [[flat(), flat()], [flat(), notch(80, 40, 14)], [notch(80, 50, 9), flat()]]) {
    const q = qualify(flat(), list, seats(["primary", "secondary"]));
    const a = buildSeatAssessment(optionFor(q));
    const below = [...a.values()].filter((r) => r.state === SEAT_STATE.BELOW);
    const p20Failed = q.failures.some((f) => f.parameter === "P20");
    assert.equal(below.length > 0, p20Failed);
  }
});

test("the limit is the same provisional limit the verdict uses, for Primary and Secondary alike", () => {
  const q = qualify(flat(), [notch(80, 40, 14), notch(80, 40, 14)], seats(["primary", "secondary"]));
  const a = buildSeatAssessment(optionFor(q));
  assert.equal(a.get("s1").limitDb, PROVISIONAL_P20_LIMIT_DB);
  assert.equal(a.get("s2").limitDb, PROVISIONAL_P20_LIMIT_DB);
  assert.equal(a.get("s1").state, SEAT_STATE.BELOW);
  assert.equal(a.get("s2").state, SEAT_STATE.BELOW);
});

test("seats without evidence are unmarked: unable verdicts, missing records, saved evidence from before seat results", () => {
  const unable = qualify(flat(), [], seats(["primary"]));
  assert.equal(unable.status, QS.UNABLE);
  assert.equal(buildSeatAssessment(optionFor(unable)).size, 0);
  assert.equal(buildSeatAssessment(null).size, 0);
  assert.equal(buildSeatAssessment({ ready: true, recommendation: { evidence: { p20: {} } } }).size, 0);
  const q = qualify(flat(), [flat()], seats(["primary"]));
  assert.equal(buildSeatAssessment({ ...optionFor(q), ready: false }).size, 0);
  // Partial evidence marks only the seat that has a result.
  const partial = { ready: true, recommendation: { evidence: { limit: 6, seatResults: [{ seatId: "s1", priority: "primary", deviationDb: 2 }] } } };
  const a = buildSeatAssessment(partial);
  assert.equal(a.size, 1);
  assert.equal(a.get("s2"), undefined);
  assert.equal(anySeatAssessed([null, partial]), true);
  assert.equal(anySeatAssessed([null, { ready: true, recommendation: null }]), false);
});

test("a seat just above the limit is below target on the full-precision value, whatever whole dB shows", () => {
  const edge = { ready: true, recommendation: { evidence: { limit: 6, seatResults: [
    { seatId: "a", priority: "primary", deviationDb: 6.2 }, { seatId: "b", priority: "primary", deviationDb: 5.9 },
  ] } } };
  const a = buildSeatAssessment(edge);
  assert.equal(a.get("a").state, SEAT_STATE.BELOW);
  assert.equal(a.get("b").state, SEAT_STATE.MEETS);
});

test("hover text is provisional and never states an RP22 result", () => {
  const text = seatAssessmentTitle("Seat 1", { state: SEAT_STATE.BELOW, deviationDb: 7.4, priority: "primary" });
  assert.match(text, /provisional/);
  assert.doesNotMatch(text, /RP22/);
  assert.equal(seatAssessmentTitle("Seat 1", undefined), "Seat 1");
});