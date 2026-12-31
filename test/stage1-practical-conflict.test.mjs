// Practical judgement (adi-practical-3): a material difference is a meaningful difference, not a veto.
// A practical concern holds a measured improvement back only when it is defensibly more significant
// than every benefit it competes with; practical findings also reach the ADI advice across states.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOMS } from "./fixtures/primaryLedBenchmark.mjs";
import { assessPracticalEvidence } from "../src/components/room/bass/bda/stage1PracticalEvidence.js";
import { moreSignificant, standing, weighConflict } from "../src/components/room/bass/bda/stage1PracticalJudgement.js";
import { buildRecommendationVerdict, markAcousticRanking } from "../src/components/room/bass/bda/stage1RecommendationVerdict.js";
import { buildAssessmentSummary, conciseAssessmentLines } from "../src/components/room/bass/bda/stage1AssessmentSummary.js";
import { preferenceDetailLines } from "../src/components/room/bass/bda/stage1PreferenceExplanation.js";
import { options1312 } from "../experiments/stage1-practical/advice1312.mjs";

const roomOptions = (index) => {
  const rec = JSON.parse(fs.readFileSync(path.resolve("experiments/stage1-practical/results", `room-${index}.json`), "utf8"));
  const options = Object.entries(rec.quantities).map(([q, v]) => {
    const f = v.finalist;
    const key = f.qualification.key;
    return {
      quantity: Number(q), ready: true, evidenceKey: key,
      practical: assessPracticalEvidence({ curves: f.qualification.curves, roomDims: ROOMS[index].roomDims }),
      recommendation: buildRecommendationVerdict({ recommendationStatus: v.recommendationStatus, qualificationSummary: v.qualificationSummary }, f, key, true),
    };
  });
  return markAcousticRanking(options);
};

test("significance is a partial order on priority, region, magnitude and bandwidth: no weights", () => {
  const primaryFoundation = standing("primary", "foundation", 9.2, 0.38);
  const sharedFoundation = standing("shared", "foundation", 2.2, 0.25);
  const primaryUpper = standing("primary", "upperBass", 3.7, 0.43);
  assert.ok(moreSignificant(primaryFoundation, sharedFoundation));
  assert.ok(!moreSignificant(sharedFoundation, primaryFoundation));
  // An upper-bass concern is never more significant than a foundation benefit (region), and a
  // narrower benefit does not outweigh a broader concern (bandwidth): neither is defensible.
  assert.ok(!moreSignificant(primaryUpper, primaryFoundation));
  assert.ok(!moreSignificant(primaryFoundation, primaryUpper));
  assert.ok(moreSignificant(standing("primary", "foundation", 5), standing("secondary", "foundation", 2)));
  assert.ok(!moreSignificant(standing("shared", "foundation", 8), standing("primary", "foundation", 2)));
});

test("a concern vetoes only when defensibly more significant than every benefit", () => {
  const concern = { side: "primarySeatFoundation", deltaDb: 5, hz: 40, standing: standing("primary", "foundation", 5, 0.4) };
  const small = { id: "consistency", standing: standing("shared", "foundation", 2.5) };
  assert.ok(weighConflict([concern], [small]).veto, "a larger Primary-seat foundation concern holds a small benefit back");
  const large = { id: "primary", standing: standing("primary", "foundation", 9) };
  const r = weighConflict([concern], [small, large]);
  assert.equal(r.veto, null);
  assert.equal(r.concerns[0].resolution, "outweighed");
  const peer = { id: "x", standing: standing("primary", "upperBass", 9) };
  const u = weighConflict([concern], [small, peer]);
  assert.equal(u.veto, null, "conflict without a defensible preference vetoes nothing");
  assert.equal(u.concerns[0].resolution, "unresolved");
});

test("Room C: the 2.2 dB shared depression at 46 Hz no longer overrides a larger Primary-seat improvement", () => {
  const options = roomOptions(4);
  const pref = options[0].recommendation.simplerLayout;
  assert.equal(pref.preferredQuantity, 2);
  const earned = pref.earned.find((e) => e.to === 2);
  assert.ok(earned, "the 2-sub earns its place over the 1-sub as it did before the practical judgement");
  const shared = earned.conflicts.find((c) => c.side === "foundation");
  assert.ok(shared && shared.deltaDb >= 2 && shared.deltaDb < 2.5 && Math.round(shared.hz) === 46);
  assert.equal(shared.resolution, "outweighed");
  assert.ok(earned.concern?.hz, "the remaining concern is stated, not dismissed");
  assert.ok(!pref.notEarned.some((n) => n.reason === "practical_weaker"));
  assert.ok(preferenceDetailLines(pref).some((l) => l.startsWith("Practical weighing:")));
  // tiers and verdicts are untouched
  assert.deepEqual(options.map((o) => `${o.quantity}:${o.recommendation.status}/${o.recommendation.tier}`),
    ["1:not_recommended/less_suitable", "2:not_recommended/best_available", "4:not_recommended/less_suitable"]);
});

test("test 13/12: the ADI advice recognises the four-sub seating consistency advantage and its upper-bass limitation", () => {
  const options = markAcousticRanking(options1312());
  assert.deepEqual(options.map((o) => `${o.quantity}:${o.recommendation.tier}`), ["2:best_available", "4:less_suitable"]);
  assert.equal(options[0].recommendation.simplerLayout, null, "no preference between different states is invented");
  const note = options[0].recommendation.practicalNotes.find((n) => n.quantity === 4);
  assert.equal(note.benefit.id, "consistency");
  assert.equal(note.concern.region, "upperBass");
  assert.ok(note.concern.hz >= 105 && note.concern.hz <= 116);
  const lines = conciseAssessmentLines(buildAssessmentSummary(options, []));
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^ADI recommends 2 subwoofers/);
  assert.match(lines[1], /Four subwoofers give materially more consistent low-frequency bass from seat to seat, but a deeper upper-bass cancellation near 1\d\d Hz remains across the seating/);
  assert.doesNotMatch(lines[1], /could be improved/, "the criteria the table already names are not repeated");
  assert.match(lines[0], /; secondary seating could be improved\.$/);
  assert.doesNotMatch(lines.join(" "), /RP22 (requirement|criterion)|price|cost/i);
});

test("a state, tier, qualification result or grade is identical with and without practical evidence", () => {
  const withP = markAcousticRanking(options1312());
  const without = markAcousticRanking(options1312().map((o) => ({ ...o, practical: null })));
  const key = (opts) => opts.map((o) => JSON.stringify([o.quantity, o.recommendation.status, o.recommendation.tier, o.recommendation.evidence, o.recommendation.acousticRank]));
  assert.deepEqual(key(withP), key(without));
});