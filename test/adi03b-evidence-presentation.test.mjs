// ADI-03B: recommendation evidence and card presentation.
// Presentation only: asserts the qualification values, graph evidence and
// wording belong to the same pinned finalist. No criterion is changed.
import test from "node:test";
import assert from "node:assert/strict";
import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { computeStage1Fingerprint } from "@/components/room/bass/stage1/stage1Fingerprint";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";
import { QUALIFICATION_CRITERIA_VERSION } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { buildStage1Recommendations } from "@/components/room/bass/bda/stage1RecommendationSelection";
import { buildRecommendationVerdict, markAcousticRanking } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { buildStage1PreviewFromQualification, normalisePreviewsForDisplay } from "@/components/room/bass/bda/stage1ResponseRecovery";
import {
  roundDb, formatDeviationDb, buildEvidenceRows, buildVerdictSummary, buildRankingText, p19LimitWholeDb, UNABLE_TEXT,
} from "@/components/room/bass/bda/stage1QualificationDisplay";

const q = (over = {}) => ({
  version: QUALIFICATION_CRITERIA_VERSION, key: "k", status: "does_not_qualify", worstDeviationDb: 8.4,
  band: { startHz: 20, endHz: 120 }, p19: { deviationDb: 3.2, hz: 60, level: 2 },
  p20: { primary: { worstDb: 4.9, worstHz: 80, worstSeatId: "a" }, secondary: { worstDb: 6.4, worstHz: 120, worstSeatId: "c" } },
  p20Limit: { provisionalDb: 6 },
  failures: [{ parameter: "P20", group: "secondary", valueDb: 6.4, hz: 120 }], ...over,
});
const verdict = (qual, searchStatus) => buildRecommendationVerdict({ recommendationStatus: searchStatus }, { qualification: qual }, "k", true);

test("deviations round to the NEAREST whole dB; unavailable reads Not yet assessed, never a dash", () => {
  assert.equal(roundDb(5.99), 6);
  assert.equal(roundDb(6.4), 6);
  assert.equal(roundDb(6.5), 7);
  assert.equal(roundDb(-3.6), 4);
  assert.equal(formatDeviationDb(8.9), "±9 dB");
  assert.equal(formatDeviationDb(null), UNABLE_TEXT);
  assert.equal(formatDeviationDb(undefined), UNABLE_TEXT);
  assert.ok(!formatDeviationDb(NaN).includes("—"));
});

test("a marginal failure is not disguised by rounding", () => {
  const rows = buildEvidenceRows(verdict(q(), "not_recommended"));
  const secondary = rows.find((r) => r.id === "secondary");
  assert.equal(secondary.valueText, "±6 dB");
  assert.equal(secondary.status, "fail");
  assert.equal(secondary.detail, "Marginally exceeds the provisional limit");
  assert.equal(rows.find((r) => r.id === "primary").status, "pass");
  assert.equal(
    buildVerdictSummary(verdict(q(), "not_recommended"), { engineering: true }),
    "Not met: Secondary seat vs RSP at 120 Hz — Marginally exceeds the provisional limit.",
  );
  assert.equal(
    buildVerdictSummary(verdict(q(), "not_recommended")),
    "Could be improved: Secondary seat vs RSP at 120 Hz — Marginally exceeds the provisional limit.",
  );
});

test("a clear failure names the failed criterion with its value and frequency", () => {
  const failing = q({ p20: { primary: { worstDb: 4, worstHz: 80 }, secondary: { worstDb: 8.7, worstHz: 120 } }, failures: [{ parameter: "P20", group: "secondary", hz: 120 }] });
  const rows = buildEvidenceRows(verdict(failing, "not_recommended"));
  const secondary = rows.find((r) => r.id === "secondary");
  assert.equal(secondary.valueText, "±9 dB");
  assert.equal(secondary.hzText, "at 120 Hz");
  assert.equal(secondary.detail, "");
  assert.equal(secondary.limitText, "Limit ±6 dB");
  assert.equal(buildVerdictSummary(verdict(failing, "not_recommended"), { engineering: true }), "Not met: Secondary seat vs RSP ±9 dB at 120 Hz exceeds ±6 dB.");
  assert.equal(buildVerdictSummary(verdict(failing, "not_recommended")), "Could be improved: Secondary seat vs RSP ±9 dB at 120 Hz exceeds ±6 dB.");
});

test("a qualifying card shows its actual passing values and the same rows as a failing card", () => {
  const ok = verdict(q({ status: "qualifies", failures: [], p20: { primary: { worstDb: 3.9, worstHz: 70 }, secondary: { worstDb: 5.1, worstHz: 100 } } }), "recommended");
  const rows = buildEvidenceRows(ok);
  assert.deepEqual(rows.map((r) => r.id), ["rsp", "primary", "secondary"]);
  assert.ok(rows.every((r) => r.status === "pass"));
  assert.equal(rows[0].limitText, `Limit ±${p19LimitWholeDb()} dB (RP22 P19 Level 1)`);
  assert.equal(buildVerdictSummary(ok, { engineering: true }), "All qualification criteria met.");
  assert.equal(buildVerdictSummary(ok), "Good performance across the assessed seating.");
});

test("missing evidence is Not yet assessed, never a pass", () => {
  const legacy = buildRecommendationVerdict({}, { id: "x" }, "k", true);
  assert.equal(legacy.evidence, null);
  assert.ok(buildEvidenceRows(legacy).every((r) => r.status === "unable" && r.valueText === UNABLE_TEXT));
  assert.equal(legacy.status, "unable");
});

test("qualifying cards are all Recommended and carry no ranking text; Best Available states acoustic ranking, never a quantity preference", () => {
  const ev = (p19, primary, secondary) => ({
    p19: { deviationDb: p19 }, p20: { primary: { worstDb: primary }, secondary: { worstDb: secondary } }, failures: [],
  });
  const opt = (quantity, status, evidence) => ({ quantity, ready: true, recommendation: { status, evidence, reasons: [] } });
  const ranked = markAcousticRanking([
    opt(1, "recommended", ev(5.4, 5.4, 5.4)), opt(2, "recommended", ev(3, 3, 4)), opt(4, "recommended", ev(2, 2, 3)),
  ]);
  assert.deepEqual(ranked.map((o) => o.recommendation.tier), ["recommended", "recommended", "recommended"]);
  assert.equal(buildRankingText(ranked[2].recommendation), "");
  assert.equal(buildRankingText(ranked[0].recommendation), "");
  const none = markAcousticRanking([opt(1, "not_recommended", ev(5.4, 5.4, 9)), opt(4, "not_recommended", ev(2, 2, 8))]);
  const text = buildRankingText(none[1].recommendation);
  assert.match(text, /Highest acoustic ranking among the arrangements shown: RSP\/Primary ±2 dB, Secondary ±8 dB\. The acoustic criteria are not met\./);
  assert.doesNotMatch(text, /fewest|smallest|cost|value|invest/i);
});

test("graph evidence needs the finalist's own qualified curves; none is never substituted", () => {
  assert.equal(buildStage1PreviewFromQualification({ ready: true, evidenceKey: "k" }), null);
  assert.equal(buildStage1PreviewFromQualification({ ready: false, qualificationCurves: { frequencies: [20, 40, 80], rsp: [1, 2, 3], seats: [] } }), null);
  const preview = buildStage1PreviewFromQualification({
    ready: true, evidenceKey: "k", qualificationFailures: [{ parameter: "P20", group: "secondary", hz: 120 }],
    qualificationCurves: { frequencies: [20, 60, 120], rsp: [0, 1, 2], seats: [
      { seatId: "a", priority: "primary", spl: [0, 1, 3] }, { seatId: "c", priority: "secondary", spl: [1, 2, 6] }] },
  });
  assert.deepEqual(preview.markers, [{ hz: 120, parameter: "P20", group: "secondary" }]);
  assert.equal(preview.rspCurve.at(-1).frequency, 120);
  const { previews } = normalisePreviewsForDisplay([preview]);
  assert.equal(previews[0].secondaryBand.max.at(-1).frequency, 120);
});

test("NATURAL: pinned finalist, evidence key, qualification, curves and card all agree (20-120 Hz)", async () => {
  const ctx = {
    roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 }, rspPosition: { x: 2.25, y: 3.6, z: 1.2 },
    seatingPositions: [
      { id: "a", x: 1.6, y: 3.6, z: 1.2, priority: "primary" },
      { id: "b", x: 2.9, y: 3.6, z: 1.2, priority: "primary" },
      { id: "c", x: 2.25, y: 4.8, z: 1.2, priority: "secondary" },
    ], physicsOptions,
  };
  const prepared = prepareStage1Context(ctx);
  const pool = { evaluate: async (c, o) => evaluateCandidate(c, prepared, o) };
  const result = await runStage1SearchForQuantity({ ...ctx, quantity: 2, pool, generationId: null });
  const fingerprint = computeStage1Fingerprint(ctx);
  const [, , ] = [0, 0];
  const options = buildStage1Recommendations({ status: "complete", fingerprint, two_sub_result: result },
    { roomDims: ctx.roomDims, seatingPositions: ctx.seatingPositions });
  const option = options[1];
  assert.ok(option?.ready, "pinned finalist has verified evidence");
  const finalist = [result.recommendationFinalist, ...result.finalists].filter(Boolean).find((f) => f.id === result.recommendationId);
  assert.equal(option.finalistId, finalist.id);
  assert.equal(option.evidenceKey, finalist.qualification.key);
  assert.equal(option.evidenceKey, finalist.responseEvidence.key);
  const c = option.qualificationCurves;
  assert.ok(c, "qualified curves are attached");
  assert.ok(c.frequencies[0] >= 19.99 && c.frequencies[0] <= 21 && c.frequencies.at(-1) >= 119 && c.frequencies.at(-1) <= 120.01);
  assert.deepEqual(c.rsp, finalist.qualification.curves.rsp);
  assert.equal(c.seats.length, ctx.seatingPositions.length);
  assert.ok(c.seats.every((s) => s.spl.length === c.frequencies.length && s.spl.every(Number.isFinite)));
  // The displayed deviations are exactly the qualification's, rounded to the nearest whole dB.
  const rows = buildEvidenceRows(option.recommendation);
  assert.equal(rows[0].valueText, formatDeviationDb(finalist.qualification.p19.deviationDb));
  assert.equal(rows[2].valueText, formatDeviationDb(finalist.qualification.p20.secondary.worstDb));
  // Screening evidence stays the 20-80 Hz preview used for ranking.
  assert.ok(finalist.responseEvidence.frequencies.at(-1) <= 80.01);
});