// Bass Response graph tooltip: the SPL shown is always the value of the plotted
// curve being inspected.
//
// Renders the real tooltip with a chart row, the cursor's pixel position and the
// plot geometry Recharts supplies, and reads the headline SPL it displays.
//
// Run: node --import ./test/_alias-register.mjs --test test/bass-graph-tooltip-render.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import Renderer from "react-test-renderer";

import BassGraphTooltip from "@/components/room/bass/BassGraphTooltip";
import { resolveTooltipCurveAuthority } from "@/components/room/bass/bassTooltipCurveAuthority";

// Plot: 70-140 dB over 400 px starting 30 px down. y = 30 → 140 dB, y = 430 → 70 dB.
const VIEW_BOX = { x: 20, y: 30, width: 600, height: 400 };
const Y_DOMAIN = [70, 140];
const yFor = (db) => 30 + ((140 - db) / 70) * 400;

const SERIES = [
  { id: "seat-a", kind: "real-seat-overlay", label: "R1S1", color: "#16A34A" },
  { id: "seat-b", kind: "real-seat-overlay", label: "R1S2", color: "#2563EB" },
  { id: "seat-c", kind: "real-seat-overlay", label: "R2S1", color: "#B45309" },
  { id: "house", kind: "house-curve", label: "House Target", color: "#1B1A1A" },
];
const ROW = { frequency: 60, "spl_seat-a": 112, "spl_seat-b": 98, "spl_seat-c": 104, spl_house: 106 };

function readout(cursorDb, extra = {}) {
  const view = Renderer.create(React.createElement(BassGraphTooltip, {
    active: true,
    label: 60,
    payload: [{ dataKey: "spl_seat-a", payload: ROW }],
    coordinate: { x: 300, y: yFor(cursorDb) },
    viewBox: VIEW_BOX,
    series: SERIES,
    yDomain: Y_DOMAIN,
    ...extra,
  }));
  const spl = view.root.findByProps({ "data-tooltip-spl": "true" }).children.join("");
  const curve = view.root.findAll((n) => n.props?.["data-tooltip-curve"]).map((n) => n.props["data-tooltip-curve"])[0] || null;
  view.unmount();
  return { spl, curve };
}

test("the SPL is the inspected curve's own value, not the cursor coordinate", () => {
  // Cursor at 100 dB sits between curves; the nearest plotted curve is seat-b (98).
  const { spl, curve } = readout(100);
  assert.equal(curve, "seat-b");
  assert.equal(spl, "98 dBC");
  assert.notEqual(spl, "100 dBC");
});

test("with several seat curves each resolves to the one under the cursor", () => {
  assert.deepEqual(readout(111), { spl: "112 dBC", curve: "seat-a" });
  assert.deepEqual(readout(104.5), { spl: "104 dBC", curve: "seat-c" });
  assert.deepEqual(readout(97), { spl: "98 dBC", curve: "seat-b" });
});

test("the target is never the inspected response, even when it is nearest the cursor", () => {
  const { spl, curve } = readout(106); // exactly on the house target
  assert.notEqual(curve, "house");
  assert.ok(["112 dBC", "104 dBC"].includes(spl), `got ${spl}`);
  const authority = resolveTooltipCurveAuthority({ row: ROW, series: SERIES, cursorSpl: 106 });
  assert.equal(authority.targetSpl, 106, "the target is still reported, separately");
  assert.notEqual(authority.activeCurveKind, "house-curve");
});

test("without a cursor position the highest-priority visible response is used", () => {
  const view = Renderer.create(React.createElement(BassGraphTooltip, {
    active: true, label: 60, payload: [{ dataKey: "spl_seat-b", payload: ROW }], series: SERIES, yDomain: Y_DOMAIN,
  }));
  assert.equal(view.root.findByProps({ "data-tooltip-spl": "true" }).children.join(""), "112 dBC");
  view.unmount();
});

test("the cursor frequency is the chart's, and the readout names the curve it belongs to", () => {
  const view = Renderer.create(React.createElement(BassGraphTooltip, {
    active: true, label: 60.04, payload: [{ dataKey: "spl_seat-a", payload: ROW }],
    coordinate: { x: 300, y: yFor(98) }, viewBox: VIEW_BOX, series: SERIES, yDomain: Y_DOMAIN,
  }));
  const text = JSON.stringify(view.toJSON());
  assert.ok(text.includes("60.0 Hz"));
  assert.ok(text.includes("R1S2 RESPONSE"));
  view.unmount();
});

test("an inactive tooltip renders nothing", () => {
  const view = Renderer.create(React.createElement(BassGraphTooltip, { active: false, payload: [], series: SERIES }));
  assert.equal(view.toJSON(), null);
  view.unmount();
});