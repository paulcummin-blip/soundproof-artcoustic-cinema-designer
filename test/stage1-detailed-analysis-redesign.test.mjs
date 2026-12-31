// Detailed acoustic analysis redesign and dealer-facing Stage 1 wording.
// Presentation only: asserts that the redesigned analysis reads the recorded
// evidence, keeps Primary seat response quality distinct from seating
// consistency, and leaves every qualification tier and criterion untouched.
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import Renderer from "react-test-renderer";
import { QUALIFICATION_CRITERIA_VERSION } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { buildRecommendationVerdict, markAcousticRanking } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { resolveSimplerLayoutPreference } from "@/components/room/bass/bda/stage1SimplerLayoutPreference";
import {
  buildSuitabilityModel, buildScreeningModel, buildImprovementModel,
} from "@/components/room/bass/bda/stage1DetailedAnalysisModel";
import { presentationDetailOfRecommendation, PRESENTATION_LABEL } from "@/components/room/bass/bda/stage1PresentationState";
import Cards from "@/components/room/bass/bda/Stage1LayoutCards";

const quality = (primary) => ({ basis: "seat-vs-target", primary: { count: 1, worstDb: primary, worstHz: 66.9, worstSeatId: "p1" }, secondary: null });
const qual = ({ p19, primary, secondary, rq, failures = [] }) => ({
  version: QUALIFICATION_CRITERIA_VERSION, key: "k", status: failures.length ? "does_not_qualify" : "qualifies",
  worstDeviationDb: Math.max(p19, primary, secondary ?? 0), band: { startHz: 20, endHz: 120 },
  p19: { deviationDb: p19, hz: 60, level: 1 },
  p20: { primary: { worstDb: primary, worstHz: 70 }, secondary: secondary === null ? null : { worstDb: secondary, worstHz: 100 } },
  p20Limit: { provisionalDb: 6 }, failures, ...(rq === undefined ? {} : { responseQuality: rq }),
});
const option = (quantity, q, search = "recommended", screening = null) => ({
  quantity, ready: true, evidenceKey: `k${quantity}`, familyLabel: "Wall",
  coordinates: [{ x: 1, y: 0, placement: "front" }], screening,
  recommendation: buildRecommendationVerdict({ recommendationStatus: search }, { qualification: q }, "k", true),
});
const set = (...opts) => markAcousticRanking(opts);
const fail = (parameter, group, valueDb, hz) => [{ parameter, group, valueDb, hz }];

const ONE = qual({ p19: 4.6, primary: 0.03, secondary: 3.2, rq: quality(4.594) });
const TWO = qual({ p19: 2.0, primary: 0.03, secondary: 4.9, rq: quality(2.024) });
const room = () => set(option(1, ONE), option(2, TWO));

test("Primary seat response is its own measure, kept apart from seating consistency", () => {
  const model = buildSuitabilityModel(room(), []);
  const byId = Object.fromEntries(model.measures.map((m) => [m.id, m]));
  assert.equal(byId.primaryResponse.group, "target");
  assert.equal(byId.rsp.group, "target");
  assert.equal(byId.primary.group, "consistency");
  assert.equal(byId.secondary.group, "consistency");
  assert.deepEqual(byId.primaryResponse.cells.map((c) => c.valueText), ["±5 dB", "±2 dB"]);
  assert.deepEqual(byId.primary.cells.map((c) => c.valueText), ["±0 dB", "±0 dB"]);
  assert.equal(byId.primaryResponse.limit, null, "response quality has no pass/fail limit");
  assert.equal(byId.primaryResponse.cells[0].hz, "at 67 Hz");
});

test("the response-quality row is omitted when the saved evidence does not carry it", () => {
  const legacy = set(option(1, qual({ p19: 4.6, primary: 0.03, secondary: 3.2 })), option(2, qual({ p19: 2, primary: 0.03, secondary: 4 })));
  assert.ok(!buildSuitabilityModel(legacy, []).measures.some((m) => m.id === "primaryResponse"));
});

test("dealer-facing states read as design advice; qualification tiers are unchanged", () => {
  const opts = set(
    option(1, qual({ p19: 3, primary: 3, secondary: 8.7, failures: fail("P20", "secondary", 8.7, 90) }), "not_recommended"),
    option(2, qual({ p19: 3, primary: 7.2, secondary: 8, failures: [...fail("P20", "primary", 7.2, 60), ...fail("P20", "secondary", 8, 90)] }), "not_recommended"),
    option(4, qual({ p19: 2, primary: 2, secondary: 3 })),
  );
  const model = buildSuitabilityModel(opts, []);
  assert.deepEqual(model.columns.map((c) => c.label), [PRESENTATION_LABEL.primary, "Placement target not met", PRESENTATION_LABEL.recommended]);
  assert.equal(model.columns[0].detail, "Secondary seating outside the provisional limit");
  assert.equal(model.columns[1].detail, "Primary seating and secondary seating could be improved");
  assert.equal(presentationDetailOfRecommendation(opts[2].recommendation), "");
  assert.deepEqual(opts.map((o) => o.recommendation.status), ["not_recommended", "not_recommended", "recommended"]);
  const text = JSON.stringify(model);
  assert.ok(!/Qualifies|Unable to assess|Further optimisation/.test(text));
});

test("the improvement comparison shows the recorded dB against the 2 dB reference", () => {
  const options = room();
  assert.equal(options[0].recommendation.simplerLayout.earned[0].metricId, resolveSimplerLayoutPreference(options).earned[0].metricId);
  const model = buildImprovementModel(options);
  assert.equal(model.thresholdDb, 2);
  assert.equal(model.items[0].outcome, "meaningful");
  assert.ok(Math.abs(model.items[0].improvementDb - (4.594 - 2.024)) < 1e-9);
  assert.equal(buildImprovementModel([option(1, ONE)]), null, "nothing to show without a recorded preference");
});

test("screening values come straight from the recorded evidence, lower is stronger", () => {
  const options = [
    option(1, ONE, "recommended", { primarySeatCount: 2, deepestRspDepression: { depthDb: 9.4, centreHz: 40 }, primarySeatsWithSevereBroadNulls: 1, worstPrimarySpatialVariation: 3.2 }),
    option(2, TWO, "recommended", { primarySeatCount: 2, deepestRspDepression: { depthDb: 4.1, centreHz: 52 }, primarySeatsWithSevereBroadNulls: 0, worstPrimarySpatialVariation: 3.2 }),
  ];
  const model = buildScreeningModel(options);
  const rsp = model.measures.find((m) => m.id === "rspdep");
  assert.deepEqual(rsp.cells.map((c) => c.strongest), [false, true]);
  assert.equal(rsp.cells[0].hz, "at 40 Hz");
  assert.deepEqual(model.severe.map((s) => s.count), [1, 0]);
});

test("the rendered analysis uses the suitability language and keeps methodology on demand", () => {
  const view = Renderer.create(React.createElement(Cards, {
    status: "complete", options: room(), roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
    seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }], rspPosition: { x: 2.25, y: 3 }, subwooferInstances: [],
  }));
  const json = JSON.stringify(view.toJSON());
  for (const text of ["Placement-stage assessment", "Good performance", "Primary seat response", "Response against the target", "Consistency with the RSP", "Acoustic observations", "Methodology and thresholds", "data-stage1-methodology-summary"]) {
    assert.ok(json.includes(text), `${text} present`);
  }
  for (const text of ["Acoustic qualification", "Qualifies", "Unable to assess"]) assert.ok(!json.includes(text), `${text} absent`);
  view.unmount();
});