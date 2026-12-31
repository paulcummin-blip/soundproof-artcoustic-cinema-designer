// Stage 1 Primary-seating null markers (presentation only).
// Run: node --import ./test/_alias-register.mjs --test test/stage1-primary-null-markers.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import Renderer from "react-test-renderer";

import Graph from "@/components/room/bass/bda/Stage1ResponseGraph";
import { buildPrimaryNullMarkers, formatNullMarkerLabel } from "@/components/room/bass/bda/stage1PrimaryNullMarkers";
import { buildStage1PreviewFromQualification, normalisePreviewsForDisplay } from "@/components/room/bass/bda/stage1ResponseRecovery";
import { setEngineeringMode } from "@/components/state/engineeringModeStore";

// 20-120 Hz at 32 points per octave.
const FREQS = Array.from({ length: Math.floor(Math.log2(6) * 32) + 1 }, (_, i) => 20 * 2 ** (i / 32));
// Flat 0 dB with Gaussian dips: { hz, depth, sigma } (sigma in octaves).
const curve = (...dips) => FREQS.map((f) => -dips.reduce((s, d) => s + d.depth * Math.exp(-0.5 * (Math.log2(f / d.hz) / d.sigma) ** 2), 0));
const seat = (seatId, priority, ...dips) => ({ seatId, priority, spl: curve(...dips) });
const BROAD = (hz, depth) => ({ hz, depth, sigma: 0.2 });

function option(seats, failures = []) {
  return {
    ready: true, evidenceKey: "k", qualificationFailures: failures,
    qualificationCurves: { frequencies: FREQS, rsp: curve(), seats },
  };
}
const markersOf = (opt) => buildStage1PreviewFromQualification(opt).nullMarkers;

test("a broad Primary null in every Primary seat is a group marker with its depth", () => {
  const m = markersOf(option([seat("a", "primary", BROAD(48, 20)), seat("b", "primary", BROAD(48, 20))]));
  assert.equal(m.length, 1);
  assert.equal(m[0].scope, "group");
  assert.ok(Math.abs(m[0].hz - 48) < 2);
  assert.ok(m[0].depthDb >= 10);
  assert.match(formatNullMarkerLabel(m[0]), /^48 Hz · −\d+ dB$/);
});

test("severity follows the 15 dB threshold; a moderate null is deep but not severe", () => {
  const deep = markersOf(option([seat("a", "primary", BROAD(60, 15))]));
  const severe = markersOf(option([seat("a", "primary", BROAD(60, 30))]));
  assert.equal(deep.length, 1);
  assert.equal(deep[0].severe, false);
  assert.ok(deep[0].depthDb >= 10 && deep[0].depthDb < 15);
  assert.equal(severe[0].severe, true);
});

test("ordinary variation (shallow broad dip) is not marked", () => {
  assert.equal(markersOf(option([seat("a", "primary", BROAD(48, 6)), seat("b", "primary", BROAD(48, 6))])).length, 0);
});

test("a narrow numerical dip is not marked, however deep", () => {
  const narrow = { hz: 48, depth: 25, sigma: 0.012 };
  assert.equal(markersOf(option([seat("a", "primary", narrow), seat("b", "primary", narrow)])).length, 0);
});

test("minimum bandwidth is 10 Hz: every marker is at least 10 Hz wide, a ~6 Hz null is ignored", () => {
  const m = markersOf(option([seat("a", "primary", BROAD(48, 20)), seat("b", "primary", BROAD(48, 20))]));
  assert.ok(m[0].widthHz >= 10, `width ${m[0].widthHz}`);
  // A deep ~6 Hz wide cancellation at 48 Hz is narrow: ignored even though it is deep.
  const six = { hz: 48, depth: 30, sigma: 0.06 };
  assert.equal(markersOf(option([seat("a", "primary", six), seat("b", "primary", six)])).length, 0);
});

test("the same octave width passes at 100 Hz but a 10 Hz-wide rule is absolute, not octave-relative", () => {
  // ~0.25 octave wide at 100 Hz is >10 Hz (marked); the same octave width at 30 Hz is ~5 Hz (ignored).
  const wideAt100 = { hz: 100, depth: 25, sigma: 0.12 };
  const sameAt30 = { hz: 30, depth: 25, sigma: 0.12 };
  assert.equal(markersOf(option([seat("a", "primary", wideAt100), seat("b", "primary", wideAt100)])).length, 1);
  assert.equal(markersOf(option([seat("a", "primary", sameAt30), seat("b", "primary", sameAt30)])).length, 0);
});

test("a problem in most Primary seats is a widespread (group) problem; a few seats stay individual", () => {
  // Keep two individual 6 dB findings but their average below the boundary.
  const hit = (id) => seat(id, "primary", BROAD(60, 14));
  const clear = (id) => seat(id, "primary");
  const half = markersOf(option([hit("a"), hit("b"), clear("c"), clear("d")]));
  assert.equal(half[0].scope, "group", "2 of 4 Primary seats is widespread");
  const few = markersOf(option([hit("a"), hit("b"), clear("c"), clear("d"), clear("e")]));
  assert.equal(few[0].scope, "seat", "2 of 5 Primary seats is not widespread");
  assert.equal(few[0].seatCount, 2);
  assert.match(formatNullMarkerLabel(few[0]), /· 2 seats$/);
});

test("the stored response curves are not altered by marker detection", () => {
  const opt = option([seat("a", "primary", BROAD(48, 20)), seat("b", "primary", BROAD(48, 20))]);
  const before = JSON.stringify(opt.qualificationCurves);
  markersOf(opt);
  assert.equal(JSON.stringify(opt.qualificationCurves), before);
});

test("a null in one Primary seat only is marked as an individual-seat null", () => {
  const m = markersOf(option([seat("a", "primary", BROAD(60, 22)), seat("b", "primary"), seat("c", "primary")]));
  assert.equal(m.length, 1);
  assert.equal(m[0].scope, "seat");
  assert.equal(m[0].seatCount, 1);
  assert.match(formatNullMarkerLabel(m[0]), /· 1 seat$/);
});

test("overlapping cancellations merge into one marker", () => {
  // Two seats cancel at nearby frequencies inside one region, plus the average.
  const m = markersOf(option([seat("a", "primary", BROAD(50, 24)), seat("b", "primary", BROAD(53, 24))]));
  assert.equal(m.length, 1, "one merged marker, not one per seat");
  assert.ok(m[0].seatCount >= 1);
});

test("separate cancellations stay separate and are ordered by frequency", () => {
  const m = markersOf(option([seat("a", "primary", BROAD(35, 22), BROAD(90, 22)), seat("b", "primary", BROAD(35, 22), BROAD(90, 22))]));
  assert.equal(m.length, 2);
  assert.ok(m[0].hz < m[1].hz);
});

test("the whole displayed range is assessed, including above 80 Hz", () => {
  const m = markersOf(option([seat("a", "primary", BROAD(100, 22)), seat("b", "primary", BROAD(100, 22))]));
  assert.equal(m.length, 1);
  assert.ok(m[0].hz > 90);
});

test("a Secondary-only null is never marked", () => {
  const m = markersOf(option([
    seat("a", "primary"), seat("b", "primary"),
    seat("c", "secondary", BROAD(48, 25)), seat("d", "secondary", BROAD(48, 25)),
  ], [{ parameter: "P20", group: "secondary", hz: 48 }]));
  assert.deepEqual(m, []);
});

test("buildPrimaryNullMarkers is safe with no evidence", () => {
  assert.deepEqual(buildPrimaryNullMarkers(null), []);
  assert.deepEqual(buildPrimaryNullMarkers({ primaryAverage: [], seats: [] }), []);
});

test("markers survive display normalisation unchanged (depth is offset-invariant)", () => {
  const raw = buildStage1PreviewFromQualification(option([seat("a", "primary", BROAD(48, 20)), seat("b", "primary", BROAD(48, 20))]));
  const { previews } = normalisePreviewsForDisplay([raw]);
  assert.deepEqual(previews[0].nullMarkers, raw.nullMarkers);
});

function render(opt) {
  const { previews, yMin, yMax } = normalisePreviewsForDisplay([buildStage1PreviewFromQualification(opt)]);
  return Renderer.create(React.createElement(Graph, { preview: previews[0], yMin, yMax, height: 120, showLegend: false }));
}
const find = (view, attr) => view.root.findAll((n) => n.props?.[attr] !== undefined && typeof n.type === "string");

test("standard graph: null markers shown, qualification-failure markers hidden", () => {
  setEngineeringMode(false);
  const view = render(option(
    [seat("a", "primary", BROAD(48, 20)), seat("b", "primary", BROAD(48, 20))],
    [{ parameter: "P20", group: "secondary", hz: 100 }],
  ));
  assert.equal(find(view, "data-null-marker").length, 1);
  assert.equal(find(view, "data-failure-marker").length, 0);
  assert.match(JSON.stringify(view.toJSON()), /48 Hz · −\d+ dB/);
  view.unmount();
});

test("standard graph: a Secondary-only failure draws no warning marker", () => {
  setEngineeringMode(false);
  const view = render(option([seat("a", "primary"), seat("b", "primary"), seat("c", "secondary", BROAD(48, 25))],
    [{ parameter: "P20", group: "secondary", hz: 48 }]));
  assert.equal(find(view, "data-null-marker").length, 0);
  assert.equal(find(view, "data-failure-marker").length, 0);
  view.unmount();
});

test("individual-seat nulls are drawn differently from group nulls", () => {
  setEngineeringMode(false);
  const view = render(option([seat("a", "primary", BROAD(60, 22)), seat("b", "primary"), seat("c", "primary")]));
  assert.equal(find(view, "data-null-marker")[0].props["data-null-marker"], "seat");
  assert.match(JSON.stringify(view.toJSON()), /1 seat/);
  view.unmount();
});

test("Engineering Mode keeps the original qualification failure evidence", () => {
  setEngineeringMode(true);
  try {
    const view = render(option([seat("a", "primary"), seat("b", "primary")], [{ parameter: "P20", group: "secondary", hz: 100 }]));
    assert.equal(find(view, "data-failure-marker").length, 1);
    assert.equal(find(view, "data-failure-marker")[0].props["data-failure-marker"], "P20-secondary");
    view.unmount();
  } finally { setEngineeringMode(false); }
});