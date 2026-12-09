// ADI-04: engineering impartiality of the Stage 1 recommendation policy.
// Ranking is acoustic only, on unrounded evidence; subwoofer quantity never
// ranks, labels or tie-breaks; qualification thresholds are unchanged.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { markAcousticRanking, buildRecommendationVerdict, showChallengingRoomAdvisory } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { rankAcousticEvidence } from "@/components/room/bass/bda/stage1AcousticRanking";
import { buildEvidenceRows, buildVerdictSummary, buildRankingText, roundDb } from "@/components/room/bass/bda/stage1QualificationDisplay";
import * as qualification from "@/components/room/bass/stage1/stage1AcousticQualification";

const { QUALIFICATION_CRITERIA_VERSION, PROVISIONAL_P20_LIMIT_DB } = qualification;

const ev = (p19, primary, secondary, failures = []) => ({
  p19: { deviationDb: p19, hz: 60 },
  p20: { primary: primary === null ? null : { worstDb: primary, worstHz: 70 }, secondary: secondary === null ? null : { worstDb: secondary, worstHz: 100 } },
  failures, limit: 6,
});
const opt = (quantity, status, evidence) => ({ quantity, ready: true, recommendation: { status, evidence, reasons: [] } });
const tiers = (os) => os.map((o) => o.recommendation.tier);
const NQ = "not_recommended";

test("the reported example: the four-sub arrangement is Best Available, one-sub is not", () => {
  // Displayed: 1 sub ±3/±3/±14, 2 subs ±2/±2/±13, 4 subs ±2/±2/±12.
  const os = markAcousticRanking([
    opt(1, NQ, ev(3.2, 3.1, 14.2)), opt(2, NQ, ev(2.4, 2.2, 13.1)), opt(4, NQ, ev(2.3, 2.1, 12.4)),
  ]);
  assert.deepEqual(tiers(os), ["less_suitable", "less_suitable", "best_available"]);
  assert.equal(showChallengingRoomAdvisory(os), true);
  assert.match(buildRankingText(os[2].recommendation), /Highest acoustic ranking among the arrangements shown: RSP\/Primary ±2 dB, Secondary ±12 dB\. The acoustic criteria are not met\./);
  assert.equal(buildRankingText(os[0].recommendation), "");
});

test("ranking is invariant to the quantity: the same evidence on swapped quantities swaps the result", () => {
  const a = ev(2, 2, 5);
  const b = ev(4, 4, 5);
  const forward = markAcousticRanking([opt(1, "recommended", a), opt(2, "recommended", b), opt(4, "recommended", b)]);
  const reversed = markAcousticRanking([opt(1, "recommended", b), opt(2, "recommended", b), opt(4, "recommended", a)]);
  // Every qualifying arrangement is Recommended; none is ranked above another.
  assert.deepEqual(tiers(forward), ["recommended", "recommended", "recommended"]);
  assert.deepEqual(tiers(reversed), ["recommended", "recommended", "recommended"]);
});

test("qualifying arrangements are all Recommended whatever their acoustic margin", () => {
  const os = markAcousticRanking([opt(1, "recommended", ev(4.9, 4.9, 5.9)), opt(4, "recommended", ev(4.4, 4.3, 5.8))]);
  assert.deepEqual(tiers(os), ["recommended", "recommended"]);
});

test("a single subwoofer outperforming larger qualifying arrangements is not labelled above them", () => {
  const os = markAcousticRanking([opt(1, "recommended", ev(2, 2, 3)), opt(2, "recommended", ev(4, 4, 5)), opt(4, "recommended", ev(5, 5, 6))]);
  assert.deepEqual(tiers(os), ["recommended", "recommended", "recommended"]);
});

test("acoustically equivalent arrangements share a tier and say so, in either quantity order", () => {
  // All three rows display identically for 2 and 4 subs.
  const os = markAcousticRanking([opt(1, NQ, ev(5, 5, 14)), opt(2, NQ, ev(2.2, 2.1, 12.4)), opt(4, NQ, ev(2.4, 2.3, 12.2))]);
  assert.deepEqual(tiers(os), ["less_suitable", "best_available", "best_available"]);
  assert.match(buildRankingText(os[1].recommendation), /Acoustically equivalent to the 4-sub arrangement at the precision shown\./);
  assert.match(buildRankingText(os[2].recommendation), /Acoustically equivalent to the 2-sub arrangement at the precision shown\./);
  const flipped = markAcousticRanking([opt(1, NQ, ev(5, 5, 14)), opt(2, NQ, ev(2.4, 2.3, 12.2)), opt(4, NQ, ev(2.2, 2.1, 12.4))]);
  assert.deepEqual(tiers(flipped), ["less_suitable", "best_available", "best_available"]);
});

test("equivalence is exact display equality, not a hidden tolerance", () => {
  const ranks = rankAcousticEvidence([
    { quantity: 2, evidence: ev(2.4, 2.4, 12.4) },
    { quantity: 4, evidence: ev(2.4, 2.4, 12.6) }, // Secondary displays 13, not 12
  ]);
  assert.equal(ranks.get(2).rank, 1);
  assert.equal(ranks.get(4).rank, 2);
  assert.deepEqual(ranks.get(2).equivalentQuantities, []);
});

test("unrounded evidence orders arrangements that display the same whole dB", () => {
  const ranks = rankAcousticEvidence([
    { quantity: 1, evidence: ev(2.6, 2.6, 5) },
    { quantity: 2, evidence: ev(2.5, 2.5, 5) },
  ]);
  // Same displayed value (±3) and therefore equivalent, but the unrounded order is still defined.
  assert.equal(ranks.get(1).rank, ranks.get(2).rank);
  assert.deepEqual(ranks.get(1).equivalentQuantities, [2]);
  const strict = qualification.compareBestAvailable(ranks.get(2).score, ranks.get(1).score);
  assert.ok(strict < 0, "2.5 ranks above 2.6 on unrounded evidence");
});

test("qualification outranks any acoustic score: a non-qualifier is never Recommended", () => {
  const os = markAcousticRanking([
    opt(1, NQ, ev(1, 1, 8)), // excellent RSP/Primary, Secondary over the limit
    opt(2, "recommended", ev(3, 3, 5)),
  ]);
  assert.deepEqual(tiers(os), ["less_suitable", "recommended"]);
  assert.equal(showChallengingRoomAdvisory(os), false);
});

test("badges, text and rows agree with the same ranking (no quantity wording anywhere)", () => {
  const os = markAcousticRanking([opt(1, NQ, ev(3, 3, 14)), opt(4, NQ, ev(2, 2, 12))]);
  const top = os[1].recommendation;
  assert.equal(top.tier, "best_available");
  assert.equal(top.acousticRank.rank, 1);
  assert.equal(os[0].recommendation.acousticRank.rank, 2);
  const text = [buildRankingText(top), buildRankingText(os[0].recommendation)].join(" ");
  assert.doesNotMatch(text, /fewest|smallest|cost|value|invest|budget|meaningful|preferred/i);
});

test("a non-qualifying arrangement is never described as meeting the criteria", () => {
  const os = markAcousticRanking([opt(2, NQ, ev(2, 2, 13))]);
  const text = buildRankingText(os[0].recommendation);
  assert.match(text, /criteria are not met/);
  assert.doesNotMatch(text, /meet the criteria/);
});

// --- near-limit presentation and unrounded qualification -------------------

const qual = (over) => ({
  version: QUALIFICATION_CRITERIA_VERSION, key: "k", status: "does_not_qualify", worstDeviationDb: 6.4,
  band: { startHz: 20, endHz: 120 }, p19: { deviationDb: 2, hz: 60, level: 4 },
  p20: { primary: { worstDb: 2, worstHz: 80 }, secondary: { worstDb: 6.4, worstHz: 120 } },
  p20Limit: { provisionalDb: PROVISIONAL_P20_LIMIT_DB },
  failures: [{ parameter: "P20", group: "secondary", valueDb: 6.4, hz: 120 }], ...over,
});
const verdict = (q, status) => buildRecommendationVerdict({ recommendationStatus: status }, { qualification: q }, "k", true);
const secondaryRow = (q, status) => buildEvidenceRows(verdict(q, status)).find((r) => r.id === "secondary");

test("just above the provisional limit shows the limit value but is marked as exceeding it", () => {
  const row = secondaryRow(qual(), NQ);
  assert.equal(row.valueText, "±6 dB");
  assert.equal(row.status, "fail");
  assert.equal(row.detail, "Marginally exceeds the provisional limit");
  assert.match(buildVerdictSummary(verdict(qual(), NQ)), /Marginally exceeds the provisional limit/);
});

test("just below the limit passes and just above fails; rounding never decides qualification", () => {
  const below = qual({ status: "qualifies", failures: [], p20: { primary: { worstDb: 2 }, secondary: { worstDb: 5.6, worstHz: 100 } } });
  const r = secondaryRow(below, "recommended");
  assert.equal(r.valueText, "±6 dB");
  assert.equal(r.status, "pass");
  assert.equal(r.detail, "");
  assert.equal(secondaryRow(qual({ p20: { primary: { worstDb: 2 }, secondary: { worstDb: 6.6, worstHz: 120 } } }), NQ).valueText, "±7 dB");
  assert.equal(roundDb(6), 6);
});

test("RP22 P19 is graded on rounded-down dB: a pass that displays above the limit says why", () => {
  const rows = buildEvidenceRows(verdict(qual({ status: "qualifies", failures: [], p19: { deviationDb: 5.7, hz: 60, level: 1 },
    p20: { primary: { worstDb: 2 }, secondary: { worstDb: 2 } } }), "recommended"));
  const rsp = rows.find((r) => r.id === "rsp");
  assert.equal(rsp.valueText, "±6 dB");
  assert.equal(rsp.status, "pass");
  assert.match(rsp.detail, /Meets RP22 P19 Level 1: RP22 grades this as ±5 dB \(rounded down\)/);
  const failing = buildEvidenceRows(verdict(qual({ p19: { deviationDb: 6.1, hz: 60, level: 0 }, failures: [{ parameter: "P19", group: "rsp", valueDb: 6.1, hz: 60 }],
    p20: { primary: { worstDb: 2 }, secondary: { worstDb: 2 } } }), NQ)).find((r) => r.id === "rsp");
  assert.equal(failing.status, "fail");
  assert.equal(failing.detail, "");
});

test("RP22 P19 and the Artcoustic provisional seat criterion stay distinct on the card", () => {
  const rows = buildEvidenceRows(verdict(qual(), NQ));
  assert.match(rows.find((r) => r.id === "rsp").limitText, /RP22 P19 Level 1/);
  assert.doesNotMatch(rows.find((r) => r.id === "secondary").limitText, /RP22/);
});

test("the quantity thresholds and quantity selectors no longer exist", () => {
  for (const name of ["PROVISIONAL_MEANINGFUL_BENEFIT_DB", "PROVISIONAL_SECONDARY_BENEFIT_DB", "selectPreferredQuantity", "selectBestAvailableQuantity"]) {
    assert.equal(name in qualification, false, name);
  }
  for (const f of [
    "src/components/room/bass/stage1/stage1AcousticQualification.js",
    "src/components/room/bass/bda/stage1RecommendationVerdict.js",
    "src/components/room/bass/bda/stage1AcousticRanking.js",
  ]) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /\bquantity\s*[<>]=?\s*\d|\.quantity\s*-\s*[a-z]\.quantity|smallest quantity/i, f);
  }
  assert.equal(PROVISIONAL_P20_LIMIT_DB, 6, "qualification threshold unchanged");
});