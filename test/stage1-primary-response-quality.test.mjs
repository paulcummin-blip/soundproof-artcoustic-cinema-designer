// ADI M-005 / ADI-L008: Primary seat RESPONSE QUALITY is not Primary seat
// CONSISTENCY relative to the RSP.
//
// Reference case ("test 12/12", Stage 1 fingerprint stage1:v1:99482e238357fd85,
// one Primary seat that coincides with the RSP, two Secondary seats): the worst
// Primary seat deviates from the RSP by ~0.03 dB in every arrangement, so P20
// consistency cannot tell the arrangements apart, while the same seat's own
// response against the target is ±4.59 dB (one source), ±2.02 dB (two) and
// ±1.83 dB (four). The figures below are the full-precision values reproduced
// from the saved discovery by re-evaluating the three recommended finalists
// with the identical fingerprint (stored and recomputed P19/P20 agree to 4 dp).
//
// Run: node --import ./test/_alias-register.mjs --test test/stage1-primary-response-quality.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { QUALIFICATION_CRITERIA_VERSION, qualifyStage1Response } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { buildRecommendationVerdict, markAcousticRanking } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { buildAssessmentSummary } from "@/components/room/bass/bda/stage1AssessmentSummary";
import { buildComparisonModel } from "@/components/room/bass/bda/stage1ComparisonModel";
import { preferenceDetailLines } from "@/components/room/bass/bda/stage1PreferenceExplanation";
import {
  MEANINGFUL_IMPROVEMENT_DB as MEANINGFUL, resolveSimplerLayoutPreference, SIMPLER_LAYOUT_PREFERENCE_VERSION,
} from "@/components/room/bass/bda/stage1SimplerLayoutPreference";
import { buildFrequencyAxis } from "@/bass/core/rewCorePrimitives";

// ---- evidence builders -----------------------------------------------------
const quality = (primary, secondary = null) => ({
  basis: "seat-vs-target",
  primary: { count: 1, worstDb: primary, worstHz: 66.9, worstSeatId: "p1" },
  secondary: secondary === null ? null : { count: 2, worstDb: secondary, worstHz: 66.9, worstSeatId: "s1" },
});
const qual = ({ p19, primary, secondary, rq, failures = [] }) => ({
  version: QUALIFICATION_CRITERIA_VERSION, key: "k", status: failures.length ? "does_not_qualify" : "qualifies",
  worstDeviationDb: Math.max(p19, primary, secondary ?? 0), band: { startHz: 20, endHz: 120 },
  p19: { deviationDb: p19, hz: 60, level: 1 },
  p20: { primary: { worstDb: primary, worstHz: 70 }, secondary: secondary === null ? null : { worstDb: secondary, worstHz: 100 } },
  p20Limit: { provisionalDb: 6 }, failures, ...(rq === undefined ? {} : { responseQuality: rq }),
});
const option = (quantity, q, search = "recommended") => ({
  quantity, ready: true, evidenceKey: `k${quantity}`, familyLabel: "Wall",
  coordinates: [{ x: 1, y: 0, placement: "front" }], screening: null,
  recommendation: buildRecommendationVerdict({ recommendationStatus: search }, { qualification: q }, "k", true),
});
const set = (...opts) => markAcousticRanking(opts);
const text = (opts) => buildAssessmentSummary(opts, []).join(" ");

// Full-precision values for test 12/12 (P19 = the RSP, P20 = worst seat vs RSP,
// rq = worst Primary seat from the target).
const ONE = qual({ p19: 4.609714326912709, primary: 0.034712581668500775, secondary: 3.2358109207020505, rq: quality(4.594, 4.588) });
const TWO = qual({ p19: 2.028541366717164, primary: 0.029772849540449897, secondary: 4.9079463279841065, rq: quality(2.024, 4.899) });
const FOUR = qual({ p19: 1.836727671874442, primary: 0.03163038577322652, secondary: 4.163007698295786, rq: quality(1.83, 4.455) });
const room1212 = () => set(option(1, ONE), option(2, TWO), option(4, FOUR));
const withoutQuality = (q) => { const { responseQuality, ...rest } = q; return rest; };

test("test 12/12: zero deviation from the RSP does not establish a good Primary response", () => {
  // The old comparison measure is identical in every arrangement...
  for (const q of [ONE, TWO, FOUR]) assert.ok(q.p20.primary.worstDb < 0.05);
  // ...so on consistency alone ADI preferred one subwoofer, whatever the response.
  const legacy = resolveSimplerLayoutPreference(set(option(1, withoutQuality(ONE)), option(2, withoutQuality(TWO)), option(4, withoutQuality(FOUR))));
  assert.equal(legacy.preferredQuantity, 1, "consistency alone cannot see the 2.6 dB response difference");
  // With the Primary seat's own response, the second location earns its place.
  const pref = resolveSimplerLayoutPreference(room1212());
  assert.equal(pref.preferredQuantity, 2);
  assert.deepEqual(pref.earned.map((e) => [e.from, e.to, e.metricId]), [[1, 2, "primaryResponse"]]);
  assert.ok(Math.abs(pref.earned[0].improvementDb - (4.594 - 2.024)) < 1e-9);
});

test("test 12/12: four subwoofers add 0.2 dB over two, which is not a meaningful improvement", () => {
  const pref = resolveSimplerLayoutPreference(room1212());
  assert.deepEqual(pref.notEarned.map((n) => [n.quantity, n.reason]), [[4, "below_threshold"]]);
  assert.ok(Math.abs((2.024 - 1.83) - 0.194) < 1e-9, "Primary seat response: 0.2 dB better with four");
  assert.ok(pref.notEarned[0].improvementDb < MEANINGFUL, "no measure improves by 2 dB");
  // No tier is changed: all three arrangements still qualify.
  assert.deepEqual(room1212().map((o) => o.recommendation.tier), ["recommended", "recommended", "recommended"]);
});

test("the dealer explanation distinguishes response quality from consistency", () => {
  const lines = text(room1212());
  assert.equal(lines, "ADI recommends 2 subwoofers. Two subwoofers give a noticeably closer match to the target bass response at the Primary seating than one subwoofer. Four subwoofers offer no significant acoustic improvement over two subwoofers.");
  assert.doesNotMatch(lines, /dB|±|threshold|consistent/);
  const detail = preferenceDetailLines(resolveSimplerLayoutPreference(room1212())).join(" ");
  assert.match(detail, /The 2-sub arrangement improves primary seat response against the target by 2\.6 dB over the 1-sub arrangement, a meaningful improvement\./);
  assert.match(detail, /response against the target, the worst Primary seat's consistency with the RSP, or the worst Secondary seat's consistency by at least 2 dB/);
  assert.match(detail, /not an RP22 requirement/);
  assert.doesNotMatch(`${lines} ${detail}`, /cost|price|value|invest|budget|cheap|fewer|more subwoofers|output|level/i);
});

test("the 2 dB principle is retained for response quality: 1.9 dB does not earn a place, 2.0 dB does", () => {
  const pair = (gain) => resolveSimplerLayoutPreference(set(
    option(2, qual({ p19: 4, primary: 1, secondary: 2, rq: quality(4) })),
    option(4, qual({ p19: 4, primary: 1, secondary: 2, rq: quality(4 - gain) })),
  ));
  assert.equal(pair(1.9).preferredQuantity, 2);
  assert.equal(pair(2.0).preferredQuantity, 4);
});

test("an RSP-only improvement still never earns a location when no Primary seat shares it", () => {
  const opts = set(
    option(2, qual({ p19: 4.0, primary: 3, secondary: 3, rq: quality(3.0) })),
    option(4, qual({ p19: 1.5, primary: 3, secondary: 3, rq: quality(3.0) })),
  );
  const pref = resolveSimplerLayoutPreference(opts);
  assert.equal(pref.preferredQuantity, 2);
  assert.deepEqual(pref.notEarned.map((n) => n.reason), ["rsp_only"]);
});

test("additional locations may not compromise a Primary measure they do not improve", () => {
  // Response quality improves by 3 dB but Primary consistency worsens by 1.5 dB.
  const consistency = resolveSimplerLayoutPreference(set(
    option(2, qual({ p19: 5, primary: 1.0, secondary: 2, rq: quality(5) })),
    option(4, qual({ p19: 2, primary: 2.5, secondary: 2, rq: quality(2) })),
  ));
  assert.equal(consistency.preferredQuantity, 2);
  assert.deepEqual(consistency.notEarned.map((n) => n.reason), ["primary_deterioration"]);
  assert.ok(consistency.notEarned[0].primaryChangeDb <= -1);
  // Secondary improves by 3 dB but the worst Primary seat's response is 1.2 dB worse.
  const secondary = resolveSimplerLayoutPreference(set(
    option(2, qual({ p19: 2, primary: 1, secondary: 5.5, rq: quality(2.0) })),
    option(4, qual({ p19: 2, primary: 1, secondary: 2.5, rq: quality(3.2) })),
  ));
  assert.equal(secondary.preferredQuantity, 2);
  assert.deepEqual(secondary.notEarned.map((n) => [n.reason, n.metricId]), [["primary_deterioration", "secondary"]]);
  // A change inside the practical band does not block a real improvement.
  const allowed = resolveSimplerLayoutPreference(set(
    option(2, qual({ p19: 2, primary: 1, secondary: 5.5, rq: quality(2.0) })),
    option(4, qual({ p19: 2, primary: 1, secondary: 2.5, rq: quality(2.9) })),
  ));
  assert.equal(allowed.preferredQuantity, 4);
});

test("a simpler arrangement is still never preferred over one in a better qualification state", () => {
  const f = [{ parameter: "P20", group: "primary", valueDb: 6.5, hz: 80 }];
  const opts = set(
    option(1, qual({ p19: 3, primary: 6.5, secondary: 3, rq: quality(5), failures: f }), "not_recommended"),
    option(2, qual({ p19: 3.5, primary: 3.5, secondary: 3.5, rq: quality(3.5) })),
  );
  assert.equal(resolveSimplerLayoutPreference(opts), null);
  assert.deepEqual(opts.map((o) => o.recommendation.tier), ["less_suitable", "recommended"]);
});

test("a saved discovery without response-quality evidence is compared on what it carries, never estimated", () => {
  const legacy = set(option(2, withoutQuality(TWO)), option(4, withoutQuality(FOUR)));
  assert.equal(legacy[0].recommendation.evidence.responseQuality, null);
  assert.equal(resolveSimplerLayoutPreference(legacy).preferredQuantity, 2);
  // Mixed evidence: the measure is only compared when both arrangements carry it.
  const mixed = resolveSimplerLayoutPreference(set(option(2, withoutQuality(TWO)), option(4, FOUR)));
  assert.equal(mixed.preferredQuantity, 2);
});

test("the comparison table shows Primary seat response beside consistency, with no pass/fail limit", () => {
  const model = buildComparisonModel(room1212(), []);
  assert.deepEqual(model.metrics.map((m) => m.id), ["rsp", "primaryResponse", "primary", "secondary"]);
  const response = model.metrics.find((m) => m.id === "primaryResponse");
  assert.deepEqual(response.cells.map((c) => c.valueText), ["±5 dB", "±2 dB", "±2 dB"]);
  assert.deepEqual(response.cells.map((c) => c.status), ["info", "info", "info"]);
  assert.deepEqual(response.cells.map((c) => c.strongest), [false, true, true], "equal whole-dB results are all highlighted");
  assert.deepEqual(model.metrics.find((m) => m.id === "primary").cells.map((c) => c.valueText), ["±0 dB", "±0 dB", "±0 dB"]);
  // Not a qualification criterion: it can never fail a card or change a state.
  assert.equal(response.cells.some((c) => c.status === "fail"), false);
  assert.deepEqual(model.columns.map((c) => c.state), ["qualifies", "qualifies", "qualifies"]);
  // Saved evidence without it shows no row at all.
  const old = buildComparisonModel(set(option(2, withoutQuality(TWO)), option(4, withoutQuality(FOUR))), []);
  assert.equal(old.metrics.some((m) => m.id === "primaryResponse"), false);
});

// ---- the evidence itself ---------------------------------------------------
const GRID = buildFrequencyAxis(15, 200, 32);
const curve = (fn) => GRID.map((frequency) => ({ frequency, spl: fn(frequency) }));
const modal = (f) => 92 + 5 * Math.sin(f / 9) - (f > 100 ? (f - 100) * 0.02 : 0);
const seatsIn = [
  { id: "p1", x: 2.25, y: 3, priority: "primary" },
  { id: "p2", x: 1.6, y: 3, priority: "primary" },
  { id: "s1", x: 2.9, y: 3, priority: "secondary" },
];
const curves = {
  rsp: curve(modal),
  p1: curve(modal), // sits at the RSP
  p2: curve((f) => modal(f) - 7 * Math.exp(-(((f - 63) / 9) ** 2)) + 1),
  s1: curve((f) => modal(f) + 2.5 * Math.sin(f / 14)),
};
const qualify = (overrides = {}) => qualifyStage1Response({
  rspCurve: curves.rsp,
  seatCurves: seatsIn.map((s) => ({ seatKey: s.id, originalSeatId: s.id, responseData: curves[s.id] })),
  seatingPositions: seatsIn, key: "k", ...overrides,
});

test("qualification records each seat's own response against the target, in full precision", () => {
  const q = qualify();
  assert.ok(q.responseQuality, "response-quality evidence is produced");
  const bySeat = new Map(q.responseQuality.seats.map((s) => [s.seatId, s]));
  assert.deepEqual([...bySeat.keys()].sort(), ["p1", "p2", "s1"]);
  assert.equal(bySeat.get("p1").priority, "primary");
  assert.equal(bySeat.get("s1").priority, "secondary");
  // The seat at the RSP is 0 dB from it, yet its response quality is exactly the RSP's P19.
  const p1 = q.seatResults.find((s) => s.seatId === "p1");
  assert.ok(p1.deviationDb < 1e-9, "P20 sees no difference at the RSP");
  assert.equal(bySeat.get("p1").deviationDb, q.p19.deviationDb);
  // The group figures are the worst seat of each group.
  assert.equal(q.responseQuality.primary.worstDb, Math.max(bySeat.get("p1").deviationDb, bySeat.get("p2").deviationDb));
  assert.equal(q.responseQuality.secondary.worstSeatId, "s1");
  assert.ok(q.responseQuality.primary.worstDb > 0 && Number.isFinite(q.responseQuality.primary.worstHz));
});

test("two seats with the same P20 consistency can differ in response quality", () => {
  // A seat that tracks the RSP's own defects is "consistent" but is not on target.
  const flat = curve((f) => 92 + 12 * Math.sin(f / 7));
  const q = qualifyStage1Response({
    rspCurve: flat,
    seatCurves: [{ seatKey: "a", originalSeatId: "a", responseData: flat }],
    seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }], key: "k",
  });
  assert.ok(q.p20.primary.worstDb < 1e-9);
  assert.ok(q.responseQuality.primary.worstDb > 3, "zero deviation from the RSP is not good response quality");
});

test("the response-quality evidence changes no verdict, failure, threshold or P19/P20 value", () => {
  const q = qualify();
  assert.equal(q.version, QUALIFICATION_CRITERIA_VERSION);
  assert.equal(q.version, "adi03-provisional-1", "the criteria version is unchanged, so saved verdicts stay valid");
  const { responseQuality, ...rest } = q;
  const verdictWith = buildRecommendationVerdict({ recommendationStatus: "recommended" }, { qualification: q }, "k", true);
  const verdictWithout = buildRecommendationVerdict({ recommendationStatus: "recommended" }, { qualification: rest }, "k", true);
  assert.equal(verdictWith.status, verdictWithout.status);
  assert.equal(verdictWith.worstDeviationDb, verdictWithout.worstDeviationDb);
  assert.deepEqual(verdictWith.reasons, verdictWithout.reasons);
  assert.deepEqual(verdictWith.evidence.p19, verdictWithout.evidence.p19);
  assert.deepEqual(verdictWith.evidence.p20, verdictWithout.evidence.p20);
  assert.equal(verdictWith.evidence.responseQuality.primary.worstDb, responseQuality.primary.worstDb);
});

test("versioning and the knowledge register record the distinction", () => {
  assert.equal(SIMPLER_LAYOUT_PREFERENCE_VERSION, "adi-simpler-layout-3");
  assert.equal(resolveSimplerLayoutPreference(room1212()).version, "adi-simpler-layout-3");
  const register = JSON.parse(fs.readFileSync("docs/adi/engineering-knowledge-register.json", "utf8"));
  const lesson = register.lessons.find((l) => l.id === "ADI-L008");
  assert.ok(lesson, "ADI-L008 is recorded");
  assert.match(lesson.lesson, /response quality/i);
  assert.match(lesson.lesson, /consistency/i);
  assert.ok(lesson.regression.includes("test/stage1-primary-response-quality.test.mjs"));
  assert.ok(lesson.methodology.includes("M-005"));
  assert.match(fs.readFileSync("docs/adi/methodology-history.md", "utf8"), /## M-005/);
});

test("the preference reads acoustic evidence only", () => {
  const source = fs.readFileSync("src/components/room/bass/bda/stage1SimplerLayoutPreference.js", "utf8")
    .split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  assert.doesNotMatch(source, /efficiency|transferLevel|rspLevel|\bspl\b|price|cost|capab|amplifier/i);
});