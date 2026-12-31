// ADI Stage 1: practical preference for the simpler layout when acoustic
// performance is practically equivalent (methodology M-004, adi-simpler-layout-2).
//
// First reference case (single room, not a universal rule): four closely grouped
// sources produced a level-normalised response within 0.1 dB of two sources, and
// the recommended four-source arrangement gave no meaningful acoustic benefit
// over the recommended two-source one.
//
// Approved conditions: an RSP-only improvement never earns an additional location;
// a Secondary improvement never justifies a material Primary deterioration;
// individual Primary-seat protection and the RP22 qualification hierarchy are
// unchanged; the dealer sees a simple explanation while the figures and the 2 dB
// threshold stay in the detailed analysis and the Engineering Review evidence.
//
// These fixtures carry no response-quality evidence, so they exercise the consistency
// and RSP rules exactly as before; Primary seat response quality (adi-simpler-layout-3,
// methodology M-005) is covered in test/stage1-primary-response-quality.test.mjs.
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
import { preferenceDetailLines } from "@/components/room/bass/bda/stage1PreferenceExplanation";
import {
  MEANINGFUL_IMPROVEMENT_DB, PRIMARY_DETERIORATION_LIMIT_DB, SIMPLER_LAYOUT_PREFERENCE_VERSION, resolveSimplerLayoutPreference,
} from "@/components/room/bass/bda/stage1SimplerLayoutPreference";
import Stage1AssessmentSummary from "@/components/room/bass/bda/Stage1AssessmentSummary";
import Cards from "@/components/room/bass/bda/Stage1LayoutCards";
import { cleanJson } from "../base44/shared/engineeringReview/reviewEvidenceContract.js";
import { STAGE1_PLACEMENT_ALGORITHM_VERSION, STAGE1_CACHE_VERSION } from "../base44/shared/bassPlacement/stage1/stage1Constants.js";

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
const detail = (opts) => preferenceDetailLines(opts[0].recommendation.simplerLayout).join(" ");
const tiers = (opts) => opts.map((o) => o.recommendation.tier);
const reference = () => set(option(2, qual(2.47, 0.82, 3.58), "recommended"), option(4, qual(2.66, 0.91, 4.34), "recommended"));

test("reference case: the dealer reads one plain sentence, and four sources are not excluded", () => {
  const opts = reference();
  const pref = opts[0].recommendation.simplerLayout;
  assert.equal(pref.preferredQuantity, 2);
  assert.equal(pref.earned.length, 0);
  assert.deepEqual(pref.notEarned.map((n) => [n.quantity, n.reason]), [[4, "below_threshold"]]);
  // Four is NOT excluded: both stay Recommended, nothing is demoted.
  assert.deepEqual(tiers(opts), ["recommended", "recommended"]);
  assert.equal(text(opts), "ADI recommends 2 subwoofers. Four subwoofers offer no significant acoustic improvement in this room.");
});

test("an additional location that earns its place is explained in natural language, without figures", () => {
  const opts = set(option(2, qual(3.0, 3.0, 5.5), "recommended"), option(4, qual(2.9, 0.9, 5.4), "recommended"));
  assert.equal(opts[0].recommendation.simplerLayout.preferredQuantity, 4);
  assert.equal(text(opts), "ADI recommends 4 subwoofers. Four subwoofers give noticeably more consistent bass across the Primary seating than two subwoofers.");
  assert.doesNotMatch(text(opts), /\d\.\d|±|\bdB\b|threshold|simpler|no significant/);
});

test("the figures and the 2 dB decision threshold are kept in the detailed analysis wording", () => {
  assert.match(detail(reference()), /at least 2 dB/);
  assert.match(detail(reference()), /not an RP22 requirement/);
  assert.match(detail(reference()), /The 4-sub arrangement improves no measure by 2 dB or more over the 2-sub arrangement \(largest improvement 0\.0 dB\)\./);
  const earned = set(option(2, qual(3.0, 3.0, 5.5), "recommended"), option(4, qual(2.9, 0.9, 5.4), "recommended"));
  assert.match(detail(earned), /The 4-sub arrangement improves primary seating consistency by 2\.1 dB over the 2-sub arrangement, a meaningful improvement\./);
});

test("the threshold is meaningful, not marginal: 1.9 dB does not earn a place, 2.0 dB does", () => {
  assert.equal(MEANINGFUL_IMPROVEMENT_DB, 2);
  const marginal = resolveSimplerLayoutPreference(set(option(2, qual(4, 4, 4), "recommended"), option(4, qual(4, 2.1, 4), "recommended")));
  assert.equal(marginal.preferredQuantity, 2);
  const meaningful = resolveSimplerLayoutPreference(set(option(2, qual(4, 4, 4), "recommended"), option(4, qual(4, 2.0, 4), "recommended")));
  assert.equal(meaningful.preferredQuantity, 4);
});

test("an RSP-only improvement never justifies an additional location", () => {
  const opts = set(option(2, qual(4.0, 3.0, 3.0), "recommended"), option(4, qual(1.5, 3.0, 3.0), "recommended"));
  const pref = opts[0].recommendation.simplerLayout;
  assert.equal(pref.preferredQuantity, 2, "2.5 dB better at the RSP alone is not enough");
  assert.deepEqual(pref.notEarned.map((n) => [n.quantity, n.reason]), [[4, "rsp_only"]]);
  assert.equal(text(opts), "ADI recommends 2 subwoofers. Four subwoofers offer no significant acoustic improvement in this room.");
  assert.match(detail(opts), /improves reference position response by 2\.5 dB over the 2-sub arrangement, but an RSP-only improvement does not justify an additional location/);
  assert.deepEqual(tiers(opts), ["recommended", "recommended"], "the RSP still counts in the qualification state; the tiers are untouched");
});

test("the RSP can still be part of a real improvement: a Primary improvement earns the place whatever the RSP does", () => {
  const opts = set(option(2, qual(2.0, 4.5, 3.0), "recommended"), option(4, qual(2.6, 2.4, 3.0), "recommended"));
  assert.equal(opts[0].recommendation.simplerLayout.preferredQuantity, 4);
});

test("an improvement to the worst individual Primary seat or to Secondary seating earns a place", () => {
  const primary = resolveSimplerLayoutPreference(set(option(2, qual(2, 4.5, 3), "recommended"), option(4, qual(2, 2.4, 3), "recommended")));
  assert.equal(primary.preferredQuantity, 4);
  assert.equal(primary.earned[0].metric, "primary seating consistency");
  const secondary = resolveSimplerLayoutPreference(set(option(2, qual(2, 2, 5.9), "recommended"), option(4, qual(2, 2, 3.5), "recommended")));
  assert.equal(secondary.preferredQuantity, 4);
  assert.equal(secondary.earned[0].metric, "secondary seating consistency");
  assert.match(text(set(option(2, qual(2, 2, 5.9), "recommended"), option(4, qual(2, 2, 3.5), "recommended"))), /more consistent bass across the Secondary seating than two subwoofers/);
});

test("a Secondary improvement never justifies a material Primary deterioration", () => {
  assert.equal(PRIMARY_DETERIORATION_LIMIT_DB, 1);
  // Secondary is 2.5 dB better, but the worst Primary seat is 1.1 dB worse.
  const blocked = set(option(2, qual(2.0, 2.0, 5.9), "recommended"), option(4, qual(2.0, 3.1, 3.4), "recommended"));
  const pref = blocked[0].recommendation.simplerLayout;
  assert.equal(pref.preferredQuantity, 2);
  assert.deepEqual(pref.notEarned.map((n) => [n.quantity, n.reason]), [[4, "primary_deterioration"]]);
  assert.match(text(blocked), /Four subwoofers would improve bass at the secondary seats, but compromise bass performance at the main seats\./);
  assert.match(detail(blocked), /worsens the worst Primary seat by 1\.1 dB, which is not accepted/);
  // A Primary change inside the practical band does not block a real Secondary improvement.
  const allowed = resolveSimplerLayoutPreference(set(option(2, qual(2.0, 2.0, 5.9), "recommended"), option(4, qual(2.0, 2.9, 3.4), "recommended")));
  assert.equal(allowed.preferredQuantity, 4);
  assert.deepEqual(tiers(blocked), ["recommended", "recommended"], "Primary seating protection and the verdicts are unchanged");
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
  assert.match(text(primaryFails), /^ADI recommends 2 subwoofers\. One subwoofer could be improved in primary seating consistency\.$/);
});

test("when only Secondary seating limits, the simpler layout is recommended for the RSP and Primary seating", () => {
  const f = fail("P20", "secondary", 13, 100);
  const opts = set(option(2, qual(2.4, 2.2, 13.1, f), "not_recommended"), option(4, qual(2.3, 2.1, 12.4, f), "not_recommended"));
  assert.deepEqual(tiers(opts), ["less_suitable", "best_available"], "ADI-04 ranking is unchanged");
  assert.equal(opts[0].recommendation.simplerLayout.preferredQuantity, 2);
  assert.equal(text(opts), "ADI recommends 2 subwoofers, which perform well at the RSP and primary seating. Secondary seating could be improved. Four subwoofers offer no significant acoustic improvement in this room.");
});

test("when nothing meets the criteria, the best available result is stated and the preference only when it agrees", () => {
  const f = fail("P20", "primary", 7, 80);
  const agrees = set(option(2, qual(4.0, 7.0, 4.0, f), "not_recommended"), option(4, qual(3.5, 7.2, 3.8, f), "not_recommended"));
  assert.equal(agrees[0].recommendation.simplerLayout.preferredQuantity, 2);
  assert.match(text(agrees), /^No arrangement yet gives good performance across the listening area\. The best available acoustic result is 2 subwoofers, limited by primary seating consistency\./);
  assert.match(text(agrees), /Four subwoofers offer no significant acoustic improvement in this room\./);
  const differs = set(option(2, qual(4.0, 8.0, 4.2, f), "not_recommended"), option(4, qual(3.9, 7.0, 4.1, f), "not_recommended"));
  assert.equal(differs[0].recommendation.simplerLayout.preferredQuantity, 2);
  assert.match(text(differs), /best available acoustic result is 4 subwoofers/);
  assert.doesNotMatch(text(differs), /offer no significant/, "no conflicting line: the figures stay in the detailed analysis");
  assert.match(detail(differs), /improves no measure by 2 dB or more/);
});

test("no preference is stated for a single or an incomplete comparison", () => {
  assert.equal(resolveSimplerLayoutPreference(set(option(2, qual(2, 2, 2), "recommended"))), null);
  const unable = { quantity: 4, ready: true, recommendation: { status: "unable", evidence: null, reasons: ["x"] } };
  assert.equal(resolveSimplerLayoutPreference(set(option(2, qual(2, 2, 2), "recommended"), unable)), null);
  assert.equal(resolveSimplerLayoutPreference([]), null);
  assert.equal(text(set(option(2, qual(2, 2, 2), "recommended"))), "ADI recommends 2 subwoofers.");
});

test("commercial words and quantity-as-such never appear in the explanation or the detail", () => {
  for (const opts of [reference(), set(option(2, qual(4.0, 3.0, 3.0), "recommended"), option(4, qual(1.5, 3.0, 3.0), "recommended"))]) {
    assert.doesNotMatch(`${text(opts)} ${detail(opts)}`, /cost|price|value|invest|budget|cheap|fewer|more subwoofers|output|level/i);
  }
});

// Visible text of a rendered tree, with adjacent text nodes joined as the dealer reads them.
function renderedText(node) {
  if (node == null) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(renderedText).join("");
  return renderedText(node.children);
}

test("the dealer sees the plain sentence; the detailed analysis carries the figures and the threshold", () => {
  const opts = reference();
  const tree = Renderer.create(React.createElement(Stage1AssessmentSummary, { options: opts, seatingPositions: [] }));
  const body = JSON.stringify(tree.toJSON());
  assert.match(body, /ADI recommends 2 subwoofers/);
  assert.match(body, /Four subwoofers offer no significant acoustic improvement in this room\./);
  assert.doesNotMatch(body, /dB/, "no figures in the dealer-facing summary");
  const view = Renderer.create(React.createElement(Cards, {
    status: "complete", options: opts, roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
    seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }], rspPosition: { x: 2.25, y: 3 }, subwooferInstances: [],
  }));
  const details = view.root.findAll((n) => n.type === "details")[0];
  const block = details.findAll((n) => n.props?.["data-stage1-preference-detail"]);
  assert.equal(block.length, 1, "the decision is documented once, inside the detailed analysis");
  // The dealer-facing methodology summary states the threshold in one plain sentence. React renders the
  // interpolated figure as its own text node, so the rendered text is joined before it is read.
  assert.match(renderedText(view.toJSON()), /prefers the simpler layout unless an additional location improves seat response by at least 2 dB\./);
  view.unmount();
});

test("Engineering Review keeps the decision: the preference record, its measures and its threshold survive the evidence whitelist", () => {
  const pref = reference()[0].recommendation.simplerLayout;
  const kept = cleanJson({ simplerLayout: pref }, { nodes: 0 }).simplerLayout;
  assert.deepEqual(kept, pref);
  assert.equal(kept.version, "adi-simpler-layout-6");
  assert.equal(kept.thresholdDb, 2);
  assert.equal(kept.notEarned[0].reason, "below_threshold");
});

test("versioning: the preference remains adi-simpler-layout-6; automatic placement has its own revised identity", () => {
  assert.equal(SIMPLER_LAYOUT_PREFERENCE_VERSION, "adi-simpler-layout-6");
  assert.equal(reference()[0].recommendation.simplerLayout.version, "adi-simpler-layout-6");
  // The preference is derived at presentation from stored qualification evidence and is never persisted in
  // the Stage 1 cache. UAT-06A changes the automatic search identity, not the preference.
  assert.equal(STAGE1_PLACEMENT_ALGORITHM_VERSION, "stage1-placement-v13-lateral-recommendations");
  assert.equal(STAGE1_CACHE_VERSION, 3);
});

test("the preference module reads acoustic evidence only: no output level, product capability or price", () => {
  for (const file of ["stage1SimplerLayoutPreference.js", "stage1PreferenceExplanation.js", "stage1AssessmentSummary.js"]) {
    const source = fs.readFileSync(`src/components/room/bass/bda/${file}`, "utf8")
      .split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    assert.doesNotMatch(source, /efficiency|transferLevel|rspLevel|\bspl\b|price|cost|capab|amplifier/i, file);
  }
});
test("legacy consistency-only evidence cannot endorse a layout without full UAT-11 assessment", () => {
  const cases = [
    [set(option(2, qual(2.47, 0.82, 3.58), "recommended"), option(4, qual(2.47, 0.82, 3.58), "recommended")), [2, 4]],
    [set(option(2, qual(3, 3, 5.5), "recommended"), option(4, qual(2.9, 0.9, 5.4), "recommended")), [4]],
    [set(option(1, qual(2, 2, 2), "recommended")), null],
    [set(option(2, qual(8, 8, 8, fail("P19", "rsp", 8, 60)), "recommended")), null],
  ];
  for (const [options, preferred] of cases) {
    const view = Renderer.create(React.createElement(Cards, {
      status: "complete", options, roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
      seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }],
      rspPosition: { x: 2.25, y: 3 }, subwooferInstances: [],
    }));
    const marked = () => view.root.findAll(n => n.type === "div" && n.props["data-stage1-acoustic-distinction"] === "Recommended placement");
    assert.deepEqual(marked().map(n => n.props["data-stage1-card-quantity"]), []);
    assert.match(JSON.stringify(view.toJSON()), /Complete the placement assessment/);
    const other = view.root.findAll(n => n.type === "div" && n.props["data-stage1-card-quantity"] != null).find(n => !preferred?.includes(n.props["data-stage1-card-quantity"]));
    if (other) {
      const select = other.findAll(n => n.type === "button" && n.children.includes("Select layout"))[0];
      if (select && !select.props.disabled) Renderer.act(() => select.props.onClick());
      assert.deepEqual(marked().map(n => n.props["data-stage1-card-quantity"]), []);
    }
    view.unmount();
  }
});