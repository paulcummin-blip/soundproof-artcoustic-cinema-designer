import test from "node:test";
import assert from "node:assert/strict";
import { buildBassPresentation, bassPresentationDomain, resolveBassGraphView } from "../src/components/room/bass/bassGraphPresentation.js";
import { buildRp22GraphMarkers } from "../src/components/room/bass/rp22GraphMarkers.js";
const make = (id, kind, spl) => ({ id, kind, color: "#213428", data: [{frequency: 20, spl}, {frequency: 100, spl: spl-3}] });
const rsp = make("rsp-eq", "post-eq", 107.53);
const target = make("house", "house-curve", 110);
const max = make("maximum", "maximum-spl", 124);
const a = make("seat-r1-c1-eq", "post-eq", 105.9);
const b = make("seat-r2-c1-eq", "post-eq", 108);
const raw = make("seat-r1-c1-raw", "raw", 115);
const authority = { finalSeatVariationData: {
  p19: { worstFrequencyHz: 97 }, p18: { extensionHz: 20 },
  p20: { worstSeatId: "seat-r2-c1", perSeatResults: [
    {seatId:"seat-r1-c1", variationDbRaw:5.9, level:1, worstFrequencyHz:101},
    {seatId:"seat-r2-c1", variationDbRaw:6.6, level:1, worstFrequencyHz:122},
  ] }
}};
const markers = buildRp22GraphMarkers(authority, "seat-r1-c1");
const args = { selectedSeatIds: ["seat-r1-c1"], series: [raw,a,b,target,max], rspSeries:[rsp,target,max], markers };
test("default is the selected calibrated seat and house target; no maximum or raw layers", () => {
  assert.equal(resolveBassGraphView(null), "p19");
  const view = buildBassPresentation(args);
  assert.deepEqual(view.series.map(s=>s.id), [target.id,a.id]);
  assert.equal(view.series[1].data, a.data);
  assert.equal(view.marker,null);
  assert.match(view.description,/reference listening position/);
});
test("before/after is reversible and leaves acoustic data untouched", () => {
  const baseline = JSON.stringify(args);
  const view = buildBassPresentation({...args, compare:true});
  assert.equal(view.series.find(s=>s.id===raw.id).data, raw.data);
  assert.equal(view.series.find(s=>s.id===a.id).data,a.data);
  assert.equal(JSON.stringify(args),baseline);
  assert.equal(buildBassPresentation(args).series.length,2);
});
test("seat consistency uses the RSP and selected seat, with its own floored metric", () => {
  const view=buildBassPresentation({...args,view:"p20"});
  assert.deepEqual(view.series.map(s=>s.id),[rsp.id,a.id]);
  assert.equal(view.marker.frequencyHz,101);
  assert.match(view.summary[0],/±5 dB.*101 Hz/);
  assert.match(view.summary[1],/±6 dB.*122 Hz/);
  assert.ok(!view.summary.join(" ").includes("5.9"));
});
test("all seats compares each calibrated seat with the RSP without substituting project worst", () => {
  const view=buildBassPresentation({...args,view:"p20",selectedSeatIds:["seat-r1-c1","seat-r2-c1"],allSeats:true});
  assert.deepEqual(view.series.map(s=>s.id),[rsp.id,a.id,b.id]);
  assert.equal(view.marker.frequencyHz,122);
});
test("P14 uses capability evidence at RSP, not an integrated horizontal SPL threshold", () => {
  const view=buildBassPresentation({...args,view:"p14",p14:{targetDb:112,availableCapability:118}});
  assert.deepEqual(view.series.map(s=>s.id),[target.id,rsp.id,max.id]);
  assert.equal(view.marker,null);
  assert.match(view.summary[0],/112 dBC.*integrated/);
});
test("P18 uses published extension, not a new curve-derived crossing", () => {
  const view=buildBassPresentation({...args,view:"p18"});
  assert.equal(view.marker.frequencyHz,20);
  assert.equal(view.series.find(s=>s.id===max.id).data,max.data);
});
test("missing selected curve never masquerades as RSP", () => {
  const view=buildBassPresentation({...args,series:[rsp,target]});
  assert.deepEqual(view.series.map(s=>s.id),[target.id]);
  assert.match(view.summary.join(" "),/unavailable/);
});
test("6 dB domain expands outward without clipping; no change in original data", () => {
  assert.deepEqual(bassPresentationDomain([a,b,raw]),[72,138]);
  assert.deepEqual(bassPresentationDomain([make("x","raw",149)]),[72,150]);
  assert.deepEqual(a.data,[{frequency:20,spl:105.9},{frequency:100,spl:102.9}]);
});
