// Stage 1 recommendation graph: consistent presentation, correct evidence.
//
// Verifies that a card plots the OCCUPIED seating (Primary and Secondary group
// averages, each with its own spread), keeps the RSP out of the card, offers the
// RSP and individual seats only as off-by-default layers of the enlarged
// preview, draws exactly the supplied evidence (no extrapolation), shares one dB
// axis, and that the graph's legend is read from the same style as the drawing.
// No calculation, ranking, qualification or RP22 logic is exercised or changed.
//
// Run: node --import ./test/_alias-register.mjs --test test/stage1-response-graph-presentation.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import Renderer, { act } from "react-test-renderer";

import Graph from "@/components/room/bass/bda/Stage1ResponseGraph";
import Legend from "@/components/room/bass/bda/Stage1GraphLegend";
import { setEngineeringMode } from "@/components/state/engineeringModeStore";
import {
  buildStage1PreviewFromQualification,
  normalisePreviewsForDisplay,
} from "@/components/room/bass/bda/stage1ResponseRecovery";
import {
  STAGE1_CURVE_STYLE,
  STAGE1_SPREAD_STYLE,
  STAGE1_LEGEND_ENTRIES,
  STAGE1_OPTIONAL_LEGEND_ENTRIES,
} from "@/components/room/bass/bda/stage1GraphStyle";

const FREQS = [20, 40, 60, 80, 100, 120];
const seat = (seatId, priority, spl) => ({ seatId, priority, spl });

function option(seats, rsp = [0, 1, 2, 1, 0, -1]) {
  return {
    ready: true,
    evidenceKey: "k",
    qualificationFailures: [{ parameter: "P20", group: "secondary", hz: 100 }],
    qualificationCurves: { frequencies: FREQS, rsp, seats },
  };
}

const FULL = option([
  seat("a", "primary", [10, 12, 14, 12, 10, 8]),
  seat("b", "primary", [12, 14, 12, 10, 12, 10]),
  seat("c", "secondary", [8, 9, 16, 9, 8, 6]),
  seat("d", "secondary", [6, 11, 10, 13, 9, 7]),
]);

function render(opt, props = {}) {
  const { previews, yMin, yMax } = normalisePreviewsForDisplay([buildStage1PreviewFromQualification(opt)]);
  const view = Renderer.create(React.createElement(Graph, { preview: previews[0], yMin, yMax, height: 120, ...props }));
  return { view, preview: previews[0], yMin, yMax };
}

const paths = (view) => view.root.findAllByType("path");
const fills = (view) => paths(view).map((p) => p.props.fill).filter((f) => f && f !== "none");
const strokes = (view) => paths(view).map((p) => p.props.stroke);
const legendButton = (view, label) => view.root.findAllByType("button").find((b) => b.props.children === label || b.props.children[1] === label);

test("a card plots the Primary and Secondary seating: average lines and spread bands", () => {
  const { view } = render(FULL, { showLegend: false });
  assert.deepEqual(fills(view).sort(), [STAGE1_SPREAD_STYLE.primary.color, STAGE1_SPREAD_STYLE.secondary.color].sort());
  assert.ok(strokes(view).includes(STAGE1_CURVE_STYLE.primary.color), "Primary average line");
  assert.ok(strokes(view).includes(STAGE1_CURVE_STYLE.secondary.color), "Secondary average line");
  view.unmount();
});

test("the RSP and individual seats are never drawn on a card", () => {
  const { view } = render(FULL, { showLegend: false });
  assert.equal(view.root.findAll((n) => n.props?.["data-stage1-rsp-curve"]).length, 0);
  assert.equal(view.root.findAll((n) => n.props?.["data-stage1-seat-curve"]).length, 0);
  assert.ok(!strokes(view).includes(STAGE1_CURVE_STYLE.rsp.color));
  view.unmount();
});

test("the enlarged preview offers RSP and each seat as layers that start off", () => {
  const { view } = render(FULL, { showLegend: true, interactiveLegend: true });
  assert.equal(view.root.findAll((n) => n.props?.["data-stage1-rsp-curve"]).length, 0, "RSP starts hidden");
  assert.equal(view.root.findAll((n) => n.props?.["data-stage1-seat-curve"]).length, 0, "seats start hidden");
  assert.ok(!JSON.stringify(view.toJSON()).includes("RSP (reference)"), "a layer that is not drawn has no legend label");
  assert.ok(!JSON.stringify(view.toJSON()).includes("Each seat"), "a layer that is not drawn has no legend label");
  act(() => legendButton(view, "Show RSP").props.onClick());
  assert.equal(view.root.findAll((n) => n.props?.["data-stage1-rsp-curve"]).length, 1);
  assert.ok(JSON.stringify(view.toJSON()).includes("RSP (reference)"), "drawn: now labelled");
  act(() => legendButton(view, "Show each seat").props.onClick());
  assert.equal(view.root.findAll((n) => n.props?.["data-stage1-seat-curve"]).length, 4, "one curve per seat");
  act(() => legendButton(view, "RSP (reference)").props.onClick());
  assert.equal(view.root.findAll((n) => n.props?.["data-stage1-rsp-curve"]).length, 0, "toggles back off");
  view.unmount();
});

test("the legend labels only what is drawn: no crossed-out entries, no footer text", () => {
  const { view } = render(FULL, { showLegend: true, interactiveLegend: true });
  const json = JSON.stringify(view.toJSON());
  assert.ok(!json.includes("line-through"));
  assert.ok(!json.includes("not product-specific SPL"));
  assert.deepEqual(fills(view), [STAGE1_SPREAD_STYLE.secondary.color, STAGE1_SPREAD_STYLE.primary.color]);
  view.unmount();
});

test("a single seat in a group has no seat-to-seat spread to draw", () => {
  const { view } = render(option([
    seat("a", "primary", [10, 12, 14, 12, 10, 8]),
    seat("b", "primary", [12, 14, 12, 10, 12, 10]),
    seat("c", "secondary", [8, 9, 16, 9, 8, 6]),
  ]), { showLegend: false });
  assert.deepEqual(fills(view), [STAGE1_SPREAD_STYLE.primary.color]);
  assert.ok(strokes(view).includes(STAGE1_CURVE_STYLE.secondary.color), "its average still shows");
  view.unmount();
});

test("the graph spans exactly the supplied response: nothing is extrapolated", () => {
  const { view } = render(FULL, { showLegend: false, width: 240 });
  const line = paths(view).find((p) => p.props.stroke === STAGE1_CURVE_STYLE.primary.color).props.d;
  const xs = [...line.matchAll(/[ML]([\d.]+),/g)].map((m) => Number(m[1]));
  assert.equal(xs.length, FREQS.length, "one point per supplied frequency");
  assert.equal(xs[0], 31, "starts at the first supplied frequency (left edge of the plot)");
  assert.equal(xs.at(-1), 234, "ends at the last supplied frequency (right edge of the plot)");
  view.unmount();
});

test("with no seating response the RSP is the only evidence and is drawn", () => {
  const { view } = render(option([]), { showLegend: false });
  const rsp = view.root.findAll((n) => n.props?.["data-stage1-rsp-curve"]);
  assert.equal(rsp.length, 1);
  assert.equal(rsp[0].props.strokeDasharray, undefined, "solid when it stands alone");
  view.unmount();
});

test("every card shares one outward-rounded 6 dB axis including the optional RSP and seat curves", () => {
  const calm = buildStage1PreviewFromQualification(FULL);
  const wildRsp = buildStage1PreviewFromQualification(option(
    [seat("a", "primary", [10, 11, 12, 11, 10, 9]), seat("b", "primary", [11, 12, 11, 10, 11, 10])],
    [0, 40, -40, 40, -40, 0],
  ));
  const { previews, yMin, yMax } = normalisePreviewsForDisplay([calm, wildRsp]);
  assert.equal(previews.length, 2);
  assert.deepEqual([yMin, yMax], [-42, 42], "optional RSP extremes are not clipped");
  const plotted = previews.flatMap((p) => [p.rspCurve, p.primaryAverage, p.secondaryAverage, p.primaryBand.min, p.primaryBand.max, p.secondaryBand?.min, p.secondaryBand?.max, ...(p.seats || []).map(s => s.curve)]
    .flatMap((c) => (c || []).map((pt) => pt.spl)));
  assert.ok(plotted.every((v) => v >= yMin && v <= yMax), "all display layers sit inside the axis");
  const expectedTicks = Array.from({ length: 15 }, (_, i) => -42 + i * 6);
  for (const preview of previews) {
    for (const interactiveLegend of [false, true]) {
      const view = Renderer.create(React.createElement(Graph, { preview, yMin, yMax, height: 120, interactiveLegend }));
      const ticks = () => view.root.findAll(n => n.type === "g" && n.props["data-stage1-db-tick"] !== undefined)
        .map(n => n.props["data-stage1-db-tick"]);
      assert.deepEqual(ticks(), expectedTicks);
      assert.ok(JSON.stringify(view.toJSON()).includes("Relative level (dB)"));
      assert.ok(JSON.stringify(view.toJSON()).includes("0 dB"));
      if (interactiveLegend) {
        act(() => legendButton(view, "Show RSP").props.onClick());
        act(() => legendButton(view, "Show each seat").props.onClick());
        assert.deepEqual(ticks(), expectedTicks, "optional layers never rescale");
      }
      view.unmount();
    }
  }
});

test("curves keep the evidence exactly: group averages are the dB mean of the real seat curves", () => {
  const preview = buildStage1PreviewFromQualification(FULL);
  const mean = (a, b) => FREQS.map((_, i) => (a[i] + b[i]) / 2);
  assert.deepEqual(preview.primaryAverage.map((p) => p.spl), mean([10, 12, 14, 12, 10, 8], [12, 14, 12, 10, 12, 10]));
  assert.deepEqual(preview.secondaryAverage.map((p) => p.spl), mean([8, 9, 16, 9, 8, 6], [6, 11, 10, 13, 9, 7]));
  assert.deepEqual(preview.seats.map((s) => s.curve.map((p) => p.spl)), FULL.qualificationCurves.seats.map((s) => s.spl));
  assert.deepEqual(preview.primaryBand.max.map((p) => p.spl), [12, 14, 14, 12, 12, 10]);
  assert.deepEqual(preview.primaryBand.min.map((p) => p.spl), [10, 12, 12, 10, 10, 8]);
});

test("normalising for display is one uniform dB offset: no curve is reshaped", () => {
  const raw = buildStage1PreviewFromQualification(FULL);
  const { previews } = normalisePreviewsForDisplay([raw]);
  const [shaped] = previews;
  const offsets = new Set();
  const compare = (a, b) => a.forEach((p, i) => offsets.add(Math.round((p.spl - b[i].spl) * 1e9) / 1e9));
  compare(raw.rspCurve, shaped.rspCurve);
  compare(raw.primaryAverage, shaped.primaryAverage);
  compare(raw.secondaryAverage, shaped.secondaryAverage);
  raw.seats.forEach((s, i) => compare(s.curve, shaped.seats[i].curve));
  assert.equal(offsets.size, 1, "every point of every curve moves by the same amount");
});

test("a failed criterion is marked at its own frequency in Engineering Mode only", () => {
  const find = (view) => view.root.findAll((n) => n.props?.["data-failure-marker"] === "P20-secondary");
  const standard = render(FULL, { showLegend: false });
  assert.equal(find(standard.view).length, 0, "not shown on the standard graph");
  standard.view.unmount();
  setEngineeringMode(true);
  try {
    const { view } = render(FULL, { showLegend: false });
    assert.equal(find(view).length, 1);
    view.unmount();
  } finally { setEngineeringMode(false); }
});

test("the shared legend and the graph's legend read the same entries", () => {
  const shared = Renderer.create(React.createElement(Legend));
  const sharedText = JSON.stringify(shared.toJSON());
  STAGE1_LEGEND_ENTRIES.forEach((e) => assert.ok(sharedText.includes(e.label), `shared legend lists ${e.label}`));
  assert.ok(!sharedText.includes("RSP (reference)"), "the RSP is not a default layer");
  shared.unmount();

  const { view } = render(FULL, { showLegend: true, interactiveLegend: true });
  assert.deepEqual(view.root.findAllByType("button").map((b) => b.props.children), ["Show each seat", "Show RSP"]);
  const text = JSON.stringify(view.toJSON());
  STAGE1_LEGEND_ENTRIES.forEach((e) => assert.ok(text.includes(e.label), `graph legend lists ${e.label}`));
  view.unmount();

  const card = render(FULL, { showLegend: true });
  assert.equal(card.view.root.findAllByType("button").length, 0, "a static legend has no toggles");
  card.view.unmount();
});

test("no preview shows the honest unavailable state and the retry control", () => {
  let retried = 0;
  const view = Renderer.create(React.createElement(Graph, { repair: { active: false, error: "Response recovery timed out.", retry: () => { retried += 1; } } }));
  assert.ok(JSON.stringify(view.toJSON()).includes("Response recovery timed out."));
  act(() => view.root.findByType("button").props.onClick());
  assert.equal(retried, 1);
  view.unmount();
});

import SchematicSeats from "@/components/room/bass/bda/Stage1SchematicSeats";
import { SEAT_STATE } from "@/components/room/bass/bda/stage1SeatAssessment";
import { SeatMark } from "@/components/room/bass/bda/Stage1SeatMarks";

test("GRAPH-04 seat priority remains visible without pass or fail symbols", () => {
  const seats = [
    { id: "p-good", x: 1, y: 3, priority: "primary" },
    { id: "p-below", x: 2, y: 3, priority: "primary" },
    { id: "s-good", x: 1, y: 4, priority: "secondary" },
    { id: "s-below", x: 2, y: 4, priority: "secondary" },
  ];
  const assessment = new Map(seats.map(s => [s.id, {
    state: s.id.endsWith("good") ? SEAT_STATE.MEETS : SEAT_STATE.BELOW,
    deviationDb: s.id.endsWith("good") ? 2 : 8,
    priority: s.priority,
  }]));
  const view = Renderer.create(React.createElement(SchematicSeats, { seats, assessment }));
  const groups = view.root.findAll(n => n.type === "g" && n.props["data-seat-assessment"]);
  assert.equal(groups.length, 4);
  assert.deepEqual(groups.map(g => g.findByType("ellipse").props.strokeWidth), [1.5, 1.5, 0.9, 0.9]);
  assert.deepEqual(groups.map(g => g.findAllByType("polyline").length), [0, 0, 0, 0]);
  assert.equal(view.root.findAllByType("circle").length, 0);
  assert.equal(view.root.findAllByType("line").length, 0);
  view.unmount();
  const below = Renderer.create(React.createElement(SeatMark, { kind: "below" }));
  assert.equal(below.toJSON(), null, "the old exclamation cannot render for either priority");
  below.unmount();
});
