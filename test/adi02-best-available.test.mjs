// ADI-02 / ADI-04: acoustic ranking tiers. Pure ranking/presentation logic over
// existing qualification evidence; no threshold or physics is touched, and
// subwoofer quantity never influences a tier.
import test from "node:test";
import assert from "node:assert/strict";
import { markAcousticRanking, showChallengingRoomAdvisory } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { selectQualifiedCandidate, QUALIFICATION_CRITERIA_VERSION } from "@/components/room/bass/stage1/stage1AcousticQualification";

const ev = (p19, primary, secondary) => ({
  p19: { deviationDb: p19 },
  p20: { primary: primary === null ? null : { worstDb: primary }, secondary: secondary === null ? null : { worstDb: secondary } },
  failures: [],
});
const opt = (quantity, status, worst, evidence) => ({
  quantity, ready: true,
  recommendation: { status, worstDeviationDb: worst, evidence, reasons: [] },
});
const tiers = (os) => os.map((o) => o.recommendation.tier);

test("none qualify: the best acoustic arrangement is Best Available whatever its quantity", () => {
  const os = markAcousticRanking([
    opt(1, "not_recommended", 11, ev(9, 11, 12)),
    opt(2, "not_recommended", 10, ev(8, 10, 9)),
    opt(4, "not_recommended", 10, ev(8, 10, 8)),
  ]);
  assert.deepEqual(tiers(os), ["less_suitable", "less_suitable", "best_available"]);
  assert.equal(showChallengingRoomAdvisory(os), true);
});

test("none qualify, one sub best: Best Available follows the evidence, not the quantity", () => {
  const os = markAcousticRanking([
    opt(1, "not_recommended", 9, ev(8, 9, 9)),
    opt(2, "not_recommended", 12, ev(12, 12, 13)),
    opt(4, "not_recommended", 14, ev(14, 14, 15)),
  ]);
  assert.deepEqual(tiers(os), ["best_available", "less_suitable", "less_suitable"]);
});

test("Primary outranks Secondary: a better Secondary does not beat a clearly worse Primary", () => {
  const os = markAcousticRanking([
    opt(2, "not_recommended", 7, ev(6, 7, 14)),
    opt(4, "not_recommended", 12, ev(6, 12, 3)),
  ]);
  assert.equal(os[0].recommendation.tier, "best_available");
});

test("qualifying: the best-ranked qualifying arrangement is Best Performing, the rest Recommended", () => {
  const os = markAcousticRanking([
    opt(1, "recommended", 4, ev(3, 4, 4)),
    opt(2, "recommended", 3.5, ev(3, 3.5, 3)),
    opt(4, "not_recommended", 9, ev(9, 9, 9)),
  ]);
  assert.deepEqual(tiers(os), ["recommended", "best_performing", "less_suitable"]);
  assert.equal(showChallengingRoomAdvisory(os), false);
});

test("a single subwoofer genuinely outperforming larger arrangements is Best Performing", () => {
  const os = markAcousticRanking([
    opt(1, "recommended", 2.2, ev(2.2, 2.1, 3)),
    opt(2, "recommended", 4.1, ev(4.1, 3.8, 5)),
    opt(4, "recommended", 5.2, ev(5.2, 5.1, 5.5)),
  ]);
  assert.deepEqual(tiers(os), ["best_performing", "recommended", "recommended"]);
});

test("a modest but genuine improvement from a larger arrangement is ranked first", () => {
  const os = markAcousticRanking([
    opt(1, "recommended", 4.9, ev(4.9, 4.9, 5.9)),
    opt(2, "recommended", 4.4, ev(4.4, 4.2, 5.8)),
    opt(4, "recommended", 3.4, ev(3.4, 3.3, 5.7)),
  ]);
  // Displayed ±5, ±4, ±3: a one-dB acoustic gain is enough, with no threshold.
  assert.deepEqual(tiers(os), ["recommended", "recommended", "best_performing"]);
});

test("unable evidence is never a result and never best available", () => {
  const os = markAcousticRanking([
    { quantity: 1, ready: false, recommendation: { status: "unable", worstDeviationDb: null, evidence: null, reasons: [] } },
    opt(2, "not_recommended", 9, ev(9, 9, 9)),
  ]);
  assert.equal(os[0].recommendation.tier, "unable");
  assert.equal(os[1].recommendation.tier, "best_available");
  const allUnable = markAcousticRanking([
    { quantity: 1, ready: false, recommendation: { status: "unable", worstDeviationDb: null, evidence: null, reasons: [] } },
  ]);
  assert.equal(showChallengingRoomAdvisory(allUnable), false);
});

test("primary-only seating (no secondary group) ranks on primary", () => {
  const os = markAcousticRanking([
    opt(2, "not_recommended", 9, ev(5, 9, null)),
    opt(4, "not_recommended", 8, ev(5, 8, null)),
  ]);
  assert.equal(os[1].recommendation.tier, "best_available");
});

test("candidate level: least-deviating assessed candidate, not screening rank or failure count", () => {
  const key = (c) => c.id;
  const cand = (id, p19, primary, secondary, nFail) => ({
    id,
    qualification: {
      version: QUALIFICATION_CRITERIA_VERSION, key: id, status: "does_not_qualify",
      p19: { deviationDb: p19 }, p20: { primary: { worstDb: primary }, secondary: { worstDb: secondary } },
      failures: new Array(nFail).fill({}),
    },
  });
  const r = selectQualifiedCandidate([cand("a", 12, 12, 12, 3), cand("b", 7, 7, 15, 3), cand("c", 8, 8, 8, 1)], key);
  assert.equal(r.status, "not_recommended");
  assert.equal(r.bestAvailable.id, "b");
  // Unrounded: 7.9 beats 7.1 only when it is lower. No whole-dB banding.
  const u = selectQualifiedCandidate([cand("hi", 7.9, 7.9, 5, 1), cand("lo", 7.1, 7.1, 5, 1)], key);
  assert.equal(u.bestAvailable.id, "lo");
  const sec = selectQualifiedCandidate([cand("hi", 7.4, 7.4, 9.9, 1), cand("lo", 7.4, 7.4, 9.1, 1)], key);
  assert.equal(sec.bestAvailable.id, "lo");
});

test("candidate level: an unassessed candidate keeps the quantity Unable, no best available", () => {
  const r = selectQualifiedCandidate([{ id: "a", qualification: null }], (c) => c.id);
  assert.equal(r.status, "unable");
  assert.equal(r.bestAvailable, null);
});