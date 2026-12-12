// ADI Stage 1: practical preference for the simpler layout when acoustic
// performance is materially equivalent (methodology M-004).
//
// First reference case (single room, not a universal rule): four closely grouped
// sources produced a level-normalised response within 0.1 dB of two sources, and
// the recommended four-source arrangement gave no meaningful acoustic benefit
// over the recommended two-source one.
//
// Run: node --import ./test/_alias-register.mjs --test test/stage1-simpler-layout-preference.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import React from "react";
import Renderer from "react-test-renderer";
import { QUALIFICATION_CRITERIA_VERSION } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { buildRecommendationVerdict, markAcousticRanking } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { buildAssessmentSummary } from "@/components/room/bass/bda/stage1AssessmentSummary";
import { MEANINGFUL_IMPROVEMENT_DB, resolveSimplerLayoutPreference } from "@/components/room/bass/bda/stage1SimplerLayoutPreference";
import Stage1AssessmentSummary from "@/components/room/bass/bda/Stage1AssessmentSummary";

const qual = (p19, primary, secondary, failures = []) => ({
  version: QUALIFICATION_CRITERIA_VERSION, key: "k", status: failures.length ? "does_not_qualify" : "qualifies",
  worstDeviationDb: Math.max(p19, primary, secondary ?? 0), band: { startHz: 20, endHz: 120 },
  p19: { deviationDb: p19, hz: 60, level: 1 },
  p20: { primary: { worstDb: primary, worstHz: 70 }, secondary: secondary === null ? null : { worstDb: secondary, worstHz: 100 } },
  p20Limit: { provisionalDb: 6 }, failures,
});
const option = (quantity, q, search) => ({
  quantity, ready: true, evidenceKey: `k${quantity}`, familyLabel: "Wall",
  coordinates: [{ x: 1, y: 0, placement: "front" }], screening: null,
  recommendation: buildRecommendationVerdict({ recommendationStatus: search }, { qualification: q }, "k", true),
});
const fail = (parameter, group, valueDb, hz) => [{ parameter, group, valueDb, hz }];
const set = (...opts) => markAcousticRanking(opts);
const text = (opts) => buildAssessmentSummary(opts, []).join(" ");
const tiers = (opts) => opts.map((o) => o.recommendation.tier);

test("reference case: the four-source arrangement adds no meaningful benefit, so the simpler two-source layout is preferred", () => {
  // Recorded evidence, 4.4 x 6 x 2.4 m, one row: 2 rear-wall sources vs 4 front and rear.
  const opts = set(option(2, qual(2.47, 0.82, 3.58), "recommended"), option(4, qual(2.66, 0.91, 4.34), "recommended"));
  const pref = opts[0].recommendation.simplerLayout;
  assert.equal(pref.preferredQuantity, 2);
  assert.equal(pref.earned.length, 0);
  assert.deepEqual(pref.notEarned.map((n) => n.quantity), [4]);
  // Four is NOT excluded: both stay Recommended, nothing is demoted.
  assert.deepEqual(tiers(opts), ["recommended", "recommended"]);
  assert.match(text(opts), /The 4-sub arrangement improves no measure by 2 dB or more over the 2-sub arrangement \(largest improvement 0\.0 dB\), so the simpler 2-sub layout is preferred\./);
});

test("an additional location that earns its place is preferred, with the measure and the improvement stated", () => {
  const opts = set(option(2, qual(3.0, 3.0, 5.5), "recommended"), option(4, qual(2.9, 0.9, 5.4), "recommended"));
  const pref = opts[0].recommendation.simplerLayout;
  assert.equal(pref.preferredQuantity, 4);
  assert.match(text(opts), /The 4-sub arrangement improves primary seating consistency by 2\.1 dB over the 2-sub arrangement, a meaningful improvement\./);
  assert.doesNotMatch(text(opts), /simpler/);
});

test("the threshold is meaningful, not marginal: 1.9 dB does not earn a place, 2.0 dB does", () => {
  assert.equal(MEANINGFUL_IMPROVEMENT_DB, 2);
  const marginal = resolveSimplerLayoutPreference(set(option(2, qual(4, 4, 4), "recommended"), option(4, qual(2.1, 4, 4), "recommended")));
  assert.equal(marginal.preferredQuantity, 2);
  const meaningful = resolveSimplerLayoutPreference(set(option(2, qual(4, 4, 4), "recommended"), option(4, qual(2.0, 4, 4), "recommended")));
  assert.equal(meaningful.preferredQuantity, 4);
});

test("an improvement to the worst individual Primary seat or to Secondary seating earns a place", () => {
  const primary = resolveSimplerLayoutPreference(set(option(2, qual(2, 4.5, 3), "recommended"), option(4, qual(2, 2.4, 3), "recommended")));
  assert.equal(primary.preferredQuantity, 4);
  assert.equal(primary.earned[0].metric, "primary seating consistency");
  const secondary = resolveSimplerLayoutPreference(set(option(2, qual(2, 2, 5.9), "recommended"), option(4, qual(2, 2, 3.5), "recommended")));
  assert.equal(secondary.preferredQuantity, 4);
  assert.equal(secondary.earned[0].metric, "secondary seating consistency");
});

test("small steps do not add up unnoticed: each arrangement is compared with the current preference", () => {
  const pref = resolveSimplerLayoutPreference(set(
    option(1, qual(5.0, 4.0, 5.0), "recommended"), option(2, qual(4.0, 3.0, 4.0), "recommended"), option(4, qual(3.0, 2.0, 3.0), "recommended"),
  ));
  assert.equal(pref.preferredQuantity, 4, "four is 2 dB better than one, the preference");
  assert.deepEqual(pref.earned.map((e) => [e.from, e.to]), [[1, 4]]);
});

test("a simpler arrangement is never preferred over one in a better state: Primary and RP22 qualification come first", () => {
  const opts = set(
    option(1, qual(3.0, 3.0, 6.5, fail("P20", "secondary", 6.5, 100)), "not_recommended"),
    option(2, qual(3.0, 3.0, 4.0), "recommended"),
    option(4, qual(2.9, 2.9, 3.9), "recommended"),
  );
  assert.equal(opts[0].recommendation.simplerLayout.preferredQuantity, 2);
  const primaryFails = set(
    option(1, qual(2.0, 6.5, 3.0, fail("P20", "primary", 6.5, 80)), "not_recommended"),
    option(2, qual(3.5, 3.5, 3.5), "recommended"),
  );
  assert.equal(primaryFails[0].recommendation.simplerLayout, null, "a failing simpler layout is not compared at all");
  assert.deepEqual(tiers(primaryFails), ["less_suitable", "recommended"]);
});

test("when nothing qualifies, a marginally better result does not displace the simpler layout; the acoustic ranking is untouched", () => {
  const f = fail("P20", "secondary", 13, 100);
  const opts = set(option(2, qual(2.4, 2.2, 13.1, f), "not_recommended"), option(4, qual(2.3, 2.1, 12.4, f), "not_recommended"));
  assert.deepEqual(tiers(opts), ["less_suitable", "best_available"], "ADI-04 ranking is unchanged");
  assert.equal(opts[0].recommendation.simplerLayout.preferredQuantity, 2);
  assert.match(text(opts), /so the simpler 2-sub layout is preferred\./);
});

test("no preference is stated for a single or an incomplete comparison", () => {
  assert.equal(resolveSimplerLayoutPreference(set(option(2, qual(2, 2, 2), "recommended"))), null);
  const unable = { quantity: 4, ready: true, recommendation: { status: "unable", evidence: null, reasons: ["x"] } };
  assert.equal(resolveSimplerLayoutPreference(set(option(2, qual(2, 2, 2), "recommended"), unable)), null);
  assert.equal(resolveSimplerLayoutPreference([]), null);
});

test("commercial words and quantity-as-such never appear in the explanation", () => {
  const opts = set(option(2, qual(2.47, 0.82, 3.58), "recommended"), option(4, qual(2.66, 0.91, 4.34), "recommended"));
  assert.doesNotMatch(text(opts), /cost|price|value|invest|budget|cheap|fewer|more subwoofers|output|level/i);
});

test("the explanation reaches the dealer: the summary component renders why the simpler layout is preferred", () => {
  const opts = set(option(2, qual(2.47, 0.82, 3.58), "recommended"), option(4, qual(2.66, 0.91, 4.34), "recommended"));
  const tree = Renderer.create(React.createElement(Stage1AssessmentSummary, { options: opts, seatingPositions: [] }));
  const body = JSON.stringify(tree.toJSON());
  assert.match(body, /so the simpler 2-sub layout is preferred/);
  assert.match(body, /Both|All 2 arrangements qualify/);
});

test("the preference module reads acoustic evidence only: no output level, product capability or price", () => {
  const source = fs.readFileSync("src/components/room/bass/bda/stage1SimplerLayoutPreference.js", "utf8")
    .split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  assert.doesNotMatch(source, /efficiency|transferLevel|rspLevel|spl|price|cost|capab|amplifier/i);
});