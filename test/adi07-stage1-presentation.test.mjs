// ADI-07: Stage 1 presentation refinement (progressive disclosure).
// Presentation only: the comparison table, assessment summary and detailed
// analysis read the evidence each option already carries. No criterion,
// threshold, ranking or recommendation policy is exercised or changed here.
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import Renderer from "react-test-renderer";
import { QUALIFICATION_CRITERIA_VERSION } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { buildRecommendationVerdict, markAcousticRanking } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { buildComparisonModel } from "@/components/room/bass/bda/stage1ComparisonModel";
import { buildAssessmentSummary } from "@/components/room/bass/bda/stage1AssessmentSummary";
import Cards from "@/components/room/bass/bda/Stage1LayoutCards";

const qual = (p19, primary, secondary, failures = []) => ({
  version: QUALIFICATION_CRITERIA_VERSION, key: "k", status: failures.length ? "does_not_qualify" : "qualifies",
  worstDeviationDb: Math.max(p19, primary, secondary ?? 0), band: { startHz: 20, endHz: 120 },
  p19: { deviationDb: p19, hz: 60, level: 1 },
  p20: { primary: { worstDb: primary, worstHz: 70 }, secondary: secondary === null ? null : { worstDb: secondary, worstHz: 100 } },
  p20Limit: { provisionalDb: 6 }, failures,
});

function option(quantity, q, search) {
  const recommendation = buildRecommendationVerdict({ recommendationStatus: search }, { qualification: q }, "k", true);
  return {
    quantity, ready: true, evidenceKey: `k${quantity}`, familyLabel: "Front wall",
    coordinates: [{ x: 1, y: 0, placement: "front" }], screening: null, recommendation,
  };
}
const set = (...opts) => markAcousticRanking(opts);
const fail = (parameter, group, valueDb, hz) => [{ parameter, group, valueDb, hz }];

const allQualify = () => set(
  option(1, qual(5.4, 5.2, 5.1), "recommended"),
  option(2, qual(3.2, 3.1, 4.2), "recommended"),
  option(4, qual(2.1, 2.2, 3.1), "recommended"),
);
const someQualify = () => set(
  option(1, qual(5.4, 5.2, 8.7, fail("P20", "secondary", 8.7, 90)), "not_recommended"),
  option(2, qual(3.2, 3.1, 4.2), "recommended"),
  option(4, qual(2.1, 2.2, 3.1), "recommended"),
);
const noneQualify = () => set(
  option(1, qual(5.4, 5.2, 8.7, fail("P20", "secondary", 8.7, 90)), "not_recommended"),
  option(2, qual(3.2, 7.4, 4.2, fail("P20", "primary", 7.4, 62)), "not_recommended"),
  option(4, qual(2.1, 8.2, 3.1, fail("P20", "primary", 8.2, 60)), "not_recommended"),
);

const metric = (model, id) => model.metrics.find((m) => m.id === id);
const strongest = (m) => m.cells.map((c) => c.strongest);

test("the table shows RSP, Primary, Secondary and qualification; secondary only when secondary seats exist", () => {
  const model = buildComparisonModel(allQualify(), []);
  assert.deepEqual(model.metrics.map((m) => m.id), ["rsp", "primary", "secondary"]);
  const noSecondary = set(
    option(1, qual(5, 5, null), "recommended"), option(2, qual(3, 3, null), "recommended"),
  );
  assert.deepEqual(buildComparisonModel(noSecondary, []).metrics.map((m) => m.id), ["rsp", "primary"]);
});

test("the strongest whole-dB result per metric is highlighted; ties at displayed precision are highlighted equally", () => {
  const model = buildComparisonModel(allQualify(), []);
  assert.deepEqual(strongest(metric(model, "rsp")), [false, false, true]);
  assert.deepEqual(strongest(metric(model, "primary")), [false, false, true]);
  assert.deepEqual(strongest(metric(model, "secondary")), [false, false, true]);
  const tied = set(option(1, qual(3.4, 3.4, 3.4), "recommended"), option(2, qual(3.2, 3.6, 4.4), "recommended"));
  const m = buildComparisonModel(tied, []);
  // 3.4 and 3.2 both display as 3 dB, so both are strongest on RSP.
  assert.deepEqual(strongest(metric(m, "rsp")), [true, true]);
  // 3.4 shows 3 dB, 3.6 shows 4 dB.
  assert.deepEqual(strongest(metric(m, "primary")), [true, false]);
});

test("no overall winner, ranking number or quantity preference is introduced", () => {
  const model = buildComparisonModel(allQualify(), []);
  assert.deepEqual(model.columns.map((c) => c.state), ["qualifies", "qualifies", "qualifies"]);
  for (const text of buildAssessmentSummary(allQualify(), [])) {
    assert.doesNotMatch(text, /best|winner|rank|cost|price|value|invest|fewer|more subwoofers/i);
  }
});

test("a near-limit failure keeps its explicit warning; an RP22 rounding difference is explained beside the figure", () => {
  const near = set(option(1, qual(3, 3, 6.4, fail("P20", "secondary", 6.4, 120)), "not_recommended"));
  const secondary = metric(buildComparisonModel(near, []), "secondary").cells[0];
  assert.equal(secondary.valueText, "±6 dB");
  assert.equal(secondary.status, "fail");
  assert.equal(secondary.note, "Marginally exceeds limit");
  const rp22 = set(option(1, qual(5.7, 3, 3), "recommended"));
  const rsp = metric(buildComparisonModel(rp22, []), "rsp").cells[0];
  assert.equal(rsp.valueText, "±6 dB");
  assert.match(rsp.note, /Meets RP22 Level 1 \(graded ±5 dB\)/);
});

test("all arrangements qualify: all suitable, meaningful acoustic differences identified", () => {
  const text = buildAssessmentSummary(allQualify(), []).join(" ");
  assert.match(text, /^All 3 arrangements qualify and are suitable for this room\./);
  assert.match(text, /Reference position response is tightest with the 4-sub arrangement \(±2 dB\) and widest with the 1-sub arrangement \(±5 dB\)/);
});

test("some qualify: the specific limitation of the others is explained", () => {
  const text = buildAssessmentSummary(someQualify(), []).join(" ");
  assert.match(text, /^The 2-sub and 4-sub arrangements qualify\./);
  assert.match(text, /The 1-sub arrangement does not yet qualify: secondary seating consistency ±9 dB at 100 Hz exceeds ±6 dB\./);
});

test("none qualify: best available stated without implying success; constructive advisory still shown", () => {
  const options = noneQualify();
  const text = buildAssessmentSummary(options, []).join(" ");
  assert.match(text, /^No arrangement meets the acoustic criteria\./);
  assert.match(text, /best available acoustic result is the 1-sub arrangement/);
  const view = Renderer.create(React.createElement(Cards, {
    status: "complete", options, roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
    seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }], rspPosition: { x: 2.25, y: 3 }, subwooferInstances: [],
  }));
  const html = JSON.stringify(view.toJSON());
  assert.ok(html.includes("data-stage1-challenging-advisory"), "existing constructive guidance retained");
  assert.ok(html.includes("Further optimisation required"));
  view.unmount();
});

test("detailed analysis is a collapsed-by-default section that keeps every existing evidence block", () => {
  const options = someQualify().map((o) => ({ ...o, screening: { primarySeatCount: 2, deepestRspDepression: { depthDb: 9.4, centreHz: 40 }, worstPrimarySpatialVariation: 3.2 } }));
  const view = Renderer.create(React.createElement(Cards, {
    status: "complete", options, roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
    seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }, { id: "b", x: 2, y: 4.5, priority: "secondary" }],
    rspPosition: { x: 2.25, y: 3 }, subwooferInstances: [],
  }));
  const details = view.root.findAll((n) => n.type === "details");
  assert.equal(details.length, 1);
  assert.equal(details[0].props.open, undefined, "collapsed by default");
  const json = JSON.stringify(details[0].children.map(String)) + JSON.stringify(view.toJSON());
  for (const marker of ["data-stage1-qualification-rows", "data-stage1-screening-context", "data-stage1-graph-legend", "data-stage1-criteria", "Deepest RSP depression", "Primary seat-to-seat variation"]) {
    assert.ok(json.includes(marker), `${marker} retained in the detailed analysis`);
  }
  // Qualification rows now live only inside the one shared detailed analysis.
  const inDetails = details[0].findAll((n) => n.props?.["data-stage1-qualification-rows"]).length;
  const everywhere = view.root.findAll((n) => n.props?.["data-stage1-qualification-rows"]).length;
  assert.equal(inDetails, 3);
  assert.equal(everywhere, 3);
  view.unmount();
});