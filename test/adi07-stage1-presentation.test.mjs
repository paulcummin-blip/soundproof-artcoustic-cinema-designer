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
import { presentationStateOf, PRESENTATION_LABEL } from "@/components/room/bass/bda/stage1PresentationState";
import { buildSecondaryRoomGuidance } from "@/components/room/bass/bda/stage1RoomGuidance";
import { setEngineeringMode } from "@/components/state/engineeringModeStore";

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
// RSP and Primary are met everywhere; only Secondary seating needs optimisation.
const primaryOnly = () => set(
  option(1, qual(3.2, 3.1, 8.7, fail("P20", "secondary", 8.7, 100)), "not_recommended"),
  option(2, qual(2.4, 2.6, 7.1, fail("P20", "secondary", 7.1, 95)), "not_recommended"),
  option(4, qual(2.1, 2.2, 7.9, fail("P20", "secondary", 7.9, 98)), "not_recommended"),
);
const noneQualify = () => set(
  option(1, qual(5.4, 7.0, 8.7, [...fail("P20", "primary", 7.0, 80), ...fail("P20", "secondary", 8.7, 90)]), "not_recommended"),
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
  assert.equal(secondary.note, "", "no repeated outside-range wording: the colour states it");
  assert.equal(secondary.tone, "outside");
  const rp22 = set(option(1, qual(5.7, 3, 3), "recommended"));
  const rsp = metric(buildComparisonModel(rp22, []), "rsp").cells[0];
  assert.equal(rsp.valueText, "±6 dB");
  assert.match(rsp.note, /Meets RP22 Level 1 \(graded ±5 dB\)/);
});

test("all arrangements qualify: one plain recommendation, with the worthwhile benefit explained and no figures", () => {
  const text = buildAssessmentSummary(allQualify(), []).join(" ");
  assert.equal(text, "ADI recommends 2 subwoofers. Two subwoofers give noticeably more consistent bass across the Primary seating than one subwoofer. Four subwoofers offer no significant acoustic improvement over two subwoofers.");
  // The measure-by-measure comparison lives in the table, not in the conclusion.
  assert.doesNotMatch(text, /tightest|widest|±\d|\bdB\b/);
});

test("some qualify: the recommendation is stated once and the specific limitation of the others is explained", () => {
  const text = buildAssessmentSummary(someQualify(), []).join(" ");
  assert.match(text, /^ADI recommends 2 subwoofers\. Four subwoofers offer no significant acoustic improvement in this room\./);
  assert.match(text, /One subwoofer performs well at the RSP and primary seating; secondary seating could be improved\./);
  // The figures live in the table and the detailed analysis, not repeated in the conclusion.
  assert.doesNotMatch(text, /±\d|\bHz\b|exceeds/);
});

const states = (options) => options.map((o) => presentationStateOf(o));

test("four descriptive states are derived from the existing evidence; the verdict is untouched", () => {
  assert.deepEqual(states(someQualify()), ["primary", "recommended", "recommended"]);
  assert.deepEqual(states(noneQualify()), ["optimise", "optimise", "optimise"]);
  const unable = { quantity: 2, ready: true, recommendation: { status: "unable", evidence: null, reasons: ["x"] } };
  assert.equal(presentationStateOf(unable), "unable");
  assert.equal(presentationStateOf({ ...unable, ready: false }), "unable");
  assert.deepEqual(PRESENTATION_LABEL, {
    recommended: "Good performance",
    primary: "Good performance at primary seating",
    optimise: "Could be improved",
    unable: "Not yet assessed",
  });
  // A primary-only arrangement is still Not Recommended in the verdict: formal qualification is unchanged.
  assert.equal(someQualify()[0].recommendation.status, "not_recommended");
  // A Primary or RSP failure is never described as primary-recommended, even beside a Secondary failure.
  const both = option(1, qual(3, 7.2, 8, [...fail("P20", "primary", 7.2, 60), ...fail("P20", "secondary", 8, 90)]), "not_recommended");
  assert.equal(presentationStateOf(both), "optimise");
  const rspFail = option(1, qual(7, 3, 3, fail("P19", "rsp", 7, 60)), "not_recommended");
  assert.equal(presentationStateOf(rspFail), "optimise");
});

test("cards show the four labels and the table says full-area qualification is not met", () => {
  const options = primaryOnly();
  const view = Renderer.create(React.createElement(Cards, {
    status: "complete", options, roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
    seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }, { id: "b", x: 2, y: 4.5, priority: "secondary" }],
    rspPosition: { x: 2.25, y: 3 }, subwooferInstances: [],
  }));
  const json = JSON.stringify(view.toJSON());
  assert.ok(json.includes("Good performance at primary seating"));
  assert.ok(json.includes("Placement-stage assessment"));
  assert.ok(!/could be improved/i.test(json));
  assert.ok(!json.includes('"data-comparison-row":"qualification"'));
  assert.ok(!JSON.stringify(view.toJSON()).includes("Outside design limit"));
  assert.ok(json.includes("Review placement-stage target"));
  assert.ok(!json.includes("Acoustic qualification"), "dealer-facing wording is Acoustic suitability");
  assert.ok(!json.includes("Qualifies"), "no certificate wording");
  assert.ok(!json.includes("data-stage1-challenging-advisory"), "no challenging-room alarm when the primary area performs well");
  view.unmount();
});

test("visual hierarchy: RSP and Primary are emphasised, Secondary supports, every figure and failure is kept", () => {
  const model = buildComparisonModel(primaryOnly(), [{ priority: "secondary" }]);
  assert.deepEqual(model.metrics.map((m) => [m.id, m.emphasis]), [["rsp", "primary"], ["primary", "primary"], ["secondary", "supporting"]]);
  const sec = metric(model, "secondary").cells;
  assert.deepEqual(sec.map((c) => c.valueText), ["±9 dB", "±7 dB", "±8 dB"]);
  assert.deepEqual(sec.map((c) => c.status), ["fail", "fail", "fail"]);
  // Strongest individual results are still highlighted per metric (ties equally), with no overall winner.
  assert.deepEqual(strongest(metric(model, "rsp")), [false, true, true]);
  assert.deepEqual(model.columns.map((c) => c.state), ["primary", "primary", "primary"]);
});

test("one conclusion: the RSP and Primary criteria are met and Secondary seating is the remaining limit", () => {
  const options = primaryOnly();
  const text = buildAssessmentSummary(options, []).join(" ");
  assert.doesNotMatch(text, /No arrangement meets/);
  assert.match(text, /^ADI recommends 1 subwoofer, which performs well at the RSP and primary seating\. Secondary seating could be improved\./);
  // Stated once: no repeated "performs well" / "Full-area" paragraph, and no figures that the table already shows.
  assert.doesNotMatch(text, /Full-area|±\d|\bHz\b|exceeds/);
  assert.doesNotMatch(text, /best|winner|fewer|more subwoofers|cost|price|value/i);
  // Room-specific guidance is kept, drawn from the least-limited Secondary result, for the detailed analysis.
  const guidance = buildSecondaryRoomGuidance(options);
  assert.match(guidance[0], /^In this room the remaining limit is set by a Secondary seat \(±7 dB at 95 Hz\)\./);
  assert.match(guidance.join(" "), /Directions that may help: adjusting the affected seat positions, or treating the room\./);
  assert.deepEqual(buildSecondaryRoomGuidance(someQualify()), [], "no guidance when an arrangement qualifies across the whole area");
  assert.deepEqual(buildSecondaryRoomGuidance(noneQualify()), []);
});

test("a single primary-recommended arrangement is acknowledged in one sentence", () => {
  const text = buildAssessmentSummary(set(option(2, qual(3.2, 3.1, 8.7, fail("P20", "secondary", 8.7, 100)), "not_recommended")), []).join(" ");
  assert.equal(text, "ADI recommends 2 subwoofers, which perform well at the RSP and primary seating. Secondary seating could be improved.");
});

test("room-specific guidance appears once, inside the detailed analysis (Engineering Mode), not beside the table", () => {
  const options = primaryOnly();
  setEngineeringMode(true);
  const view = Renderer.create(React.createElement(Cards, {
    status: "complete", options, roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
    seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }, { id: "b", x: 2, y: 4.5, priority: "secondary" }],
    rspPosition: { x: 2.25, y: 3 }, subwooferInstances: [],
  }));
  const notes = view.root.findAll((n) => n.props?.["data-stage1-room-guidance"]);
  assert.equal(notes.length, 1, "one room-specific note");
  const details = view.root.findAll((n) => n.type === "details")[0];
  assert.equal(details.findAll((n) => n.props?.["data-stage1-room-guidance"]).length, 1, "and it is inside the detailed analysis");
  assert.equal(view.root.findAll((n) => n.props?.["data-stage1-secondary-guidance"]).length, 0, "no second guidance paragraph");
  view.unmount();
  setEngineeringMode(false);
});

test("the idle header states no instruction; only a state that needs saying is stated", () => {
  const render = (status) => {
    const view = Renderer.create(React.createElement(Cards, {
      status, stage1CandidateCount: 261, options: primaryOnly(), roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
      seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }], rspPosition: { x: 2.25, y: 3 }, subwooferInstances: [],
    }));
    const json = JSON.stringify(view.toJSON());
    view.unmount();
    return json;
  };
  const ready = render("complete");
  assert.ok(ready.includes("Choose Subwoofer Layout"));
  assert.ok(ready.includes('"ADI has evaluated ","261"," potential subwoofer ","arrangements"," for your room."'));
  assert.ok(!ready.includes("Model-independent placement recommendations"), "no standing instruction paragraph");
  assert.ok(render("discovering").includes("ADI is evaluating subwoofer arrangements."));
  assert.ok(!render("discovering").includes("Discovering model-independent layouts"));
  assert.ok(!ready.includes("ADI has identified the recommended subwoofer locations"), "no recommended arrangement: not claimed");
  assert.ok(render("waiting").includes("Enter room dimensions and seating"));
});

test("none qualify: best available stated without implying success; one short advisory still shown", () => {
  const options = noneQualify();
  const text = buildAssessmentSummary(options, []).join(" ");
  assert.match(text, /^No arrangement yet gives good performance across the listening area\./);
  assert.match(text, /best available acoustic result is 1 subwoofer/);
  assert.match(text, /limited by primary seating consistency and secondary seating consistency\./);
  assert.doesNotMatch(text, /±\d|\bHz\b|exceeds/, "figures stay in the table and the detailed analysis");
  setEngineeringMode(true);
  const view = Renderer.create(React.createElement(Cards, {
    status: "complete", options, roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
    seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }], rspPosition: { x: 2.25, y: 3 }, subwooferInstances: [],
  }));
  const html = JSON.stringify(view.toJSON());
  assert.ok(html.includes("data-stage1-challenging-advisory"), "existing constructive guidance retained");
  assert.ok(!/could be improved/i.test(html));
  assert.ok(html.includes("Placement target not met"));
  assert.ok(!html.includes("Outside design limit"));
  const advisory = view.root.findAll((n) => n.props?.["data-stage1-challenging-advisory"]);
  assert.equal(advisory.length, 1, "a single advisory paragraph");
  // The room-specific limit and the WaveForming dependency moved into the detailed analysis.
  const details = view.root.findAll((n) => n.type === "details")[0];
  assert.equal(details.findAll((n) => n.props?.["data-stage1-room-notes"]).length, 1);
  view.unmount();
  setEngineeringMode(false);
});

test("detailed analysis is a collapsed-by-default section that keeps every existing evidence block", () => {
  const options = someQualify().map((o) => ({ ...o, screening: { primarySeatCount: 2, deepestRspDepression: { depthDb: 9.4, centreHz: 40 }, worstPrimarySpatialVariation: 3.2 } }));
  const view = Renderer.create(React.createElement(Cards, {
    status: "complete", options, roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
    seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }, { id: "b", x: 2, y: 4.5, priority: "secondary" }],
    rspPosition: { x: 2.25, y: 3 }, subwooferInstances: [],
  }));
  const details = view.root.findAll((n) => n.type === "details");
  assert.equal(details.filter((d) => d.props["data-stage1-detailed-analysis"]).length, 1, "one detailed analysis");
  assert.ok(details.every((d) => d.props.open === undefined), "the analysis and its on-demand sections are collapsed by default");
  const json = JSON.stringify(details[0].children.map(String)) + JSON.stringify(view.toJSON());
  for (const marker of ["data-stage1-suitability", "data-stage1-screening-context", "Deepest RSP depression", "Primary seat-to-seat variation", "data-stage1-methodology"]) {
    assert.ok(json.includes(marker), `${marker} retained in the detailed analysis`);
  }
  // The exact qualification rows are Engineering Mode evidence inside the one shared detailed analysis.
  assert.equal(view.root.findAll((n) => n.props?.["data-stage1-qualification-rows"]).length, 0, "hidden outside Engineering Mode");
  view.unmount();

  setEngineeringMode(true);
  const engineering = Renderer.create(React.createElement(Cards, {
    status: "complete", options, roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
    seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }, { id: "b", x: 2, y: 4.5, priority: "secondary" }],
    rspPosition: { x: 2.25, y: 3 }, subwooferInstances: [],
  }));
  const inDetails = engineering.root.findAll((n) => n.type === "details")[0].findAll((n) => n.props?.["data-stage1-qualification-rows"]).length;
  assert.equal(inDetails, 3, "exact qualification rows retained in Engineering Mode");
  assert.ok(JSON.stringify(engineering.toJSON()).includes("Not met:"), "exact qualification statement retained in Engineering Mode");
  for (const marker of ["data-stage1-graph-legend", "data-stage1-criteria"]) {
    assert.ok(JSON.stringify(engineering.toJSON()).includes(marker), `${marker} retained in Engineering Mode`);
  }
  engineering.unmount();
  setEngineeringMode(false);
});

// ---- Final presentation checkpoint: absolute colour, no "outside the target range", concise advice ----
import { toneForFigure, TONE_TEXT } from "@/components/room/bass/bda/stage1ToneStyle";
import { conciseAssessmentLines } from "@/components/room/bass/bda/stage1AssessmentSummary";

const cardsFor = (options) => Renderer.create(React.createElement(Cards, {
  status: "complete", options, roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
  seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }], rspPosition: { x: 2.25, y: 3 }, subwooferInstances: [],
}));

test("colour follows absolute performance, never comparative ranking", () => {
  assert.equal(toneForFigure("pass", "rsp", 2.1), "excellent");
  assert.equal(toneForFigure("pass", "rsp", 6.4), "acceptable");
  assert.equal(toneForFigure("fail", "rsp", 9.9), "outside");
  assert.equal(toneForFigure("pass", "primary", 7.0), "acceptable");
  assert.equal(TONE_TEXT.excellent, "text-[#3F6B52]");
  assert.equal(TONE_TEXT.acceptable, "text-[#1B1A1A]");
  assert.equal(TONE_TEXT.outside, "text-[#9C4A42]");
});

test("no 'outside the target range' wording and no amber on the comparison surfaces", () => {
  const view = cardsFor(noneQualify());
  const json = JSON.stringify(view.toJSON());
  assert.doesNotMatch(json, /outside the target range/i);
  assert.doesNotMatch(json, /amber/i);
  view.unmount();
});

test("design advice is one or two concise sentences; the advanced optimisation advisory stays only where justified", () => {
  const lines = buildAssessmentSummary(noneQualify(), []);
  assert.ok(conciseAssessmentLines(lines, false).length <= 2);
  assert.equal(conciseAssessmentLines(lines, true).length, 1, "the advisory carries the second sentence");
  const none = cardsFor(noneQualify());
  assert.equal(none.root.findAll((n) => n.props?.["data-stage1-challenging-advisory"]).length, 1);
  none.unmount();
  const some = cardsFor(someQualify());
  assert.equal(some.root.findAll((n) => n.props?.["data-stage1-challenging-advisory"]).length, 0, "no advisory when an arrangement qualifies");
  some.unmount();
});