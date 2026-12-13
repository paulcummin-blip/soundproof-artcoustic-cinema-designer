// The automatic Stage 1/2 recommendation search and the absorption assessment are
// owned by the persistent Room Designer lifecycle, never by the controls panel.
// Run: node --import ./test/_alias-register.mjs --test test/adi-persistent-background-lifecycle.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(p, "utf8");
const count = (source, re) => (source.match(re) || []).length;

const designer = read("src/pages/RoomDesigner.jsx");
const panel = read("src/components/roomdesigner/RoomDesignerControlsPanel.jsx");
const owner = read("src/components/roomdesigner/PersistentBackgroundAnalysis.jsx");
const layout = read("src/components/roomdesigner/ViewModeLayout.jsx");

test("Plan and Technical views mount only one side, which is why the panel cannot own background work", () => {
  assert.match(layout, /viewMode === "plan"[\s\S]*\{leftContent\}/);
  assert.match(layout, /viewMode === "technical"[\s\S]*\{rightContent\}/);
});

test("the controls panel no longer mounts either background runner", () => {
  assert.doesNotMatch(panel, /EvaluatedRecommendationBackgroundRunner/);
  assert.doesNotMatch(panel, /AbsorptionAdviceBackgroundRunner/);
});

test("one persistent owner mounts both runners exactly once", () => {
  assert.equal(count(owner, /<EvaluatedRecommendationBackgroundRunner/g), 1);
  assert.equal(count(owner, /<AbsorptionAdviceBackgroundRunner/g), 1);
  assert.equal(count(designer, /<PersistentBackgroundAnalysis/g), 1);
});

test("the owner sits inside the room-level bass owner and outside the view-mode layout", () => {
  const bass = designer.indexOf("<BassBackgroundAnalysisOwner");
  const bassEnd = designer.indexOf("</BassBackgroundAnalysisOwner>");
  const mounted = designer.indexOf("<PersistentBackgroundAnalysis");
  const viewMode = designer.indexOf("<ViewModeLayout");
  assert.ok(bass > 0 && mounted > bass && mounted < bassEnd, "inside the bass analysis owner");
  assert.ok(mounted < viewMode, "not inside any workspace view");
});

test("the absorption search has a single worker owner; the panel reader starts none", () => {
  const hook = read("src/components/room/bass/absorption/useAbsorptionAdvice.js");
  assert.equal(count(hook, /new Worker\(/g), 1);
  const ownerStart = hook.indexOf("export function useAbsorptionAdviceOwner");
  const readerStart = hook.indexOf("export default function useAbsorptionAdvice");
  assert.ok(hook.indexOf("new Worker(") > ownerStart && hook.indexOf("new Worker(") < readerStart);
  assert.equal(count(read("src/components/room/bass/absorption/AbsorptionAdvice.jsx"), /useAbsorptionAdviceOwner/g), 0);
});

test("the Stage 1 start wait is short only once the room's real physics is published", () => {
  const rec = read("src/components/room/bass/bda/useEvaluatedPlacementRecommendations.js");
  assert.match(rec, /physicsOptions === DEFAULT_BEST_SUB_LAYOUT_PHYSICS \? STAGE1_START_DELAY_MS : SETTLED_START_DELAY_MS/);
  const stage1 = read("src/components/room/bass/stage1/useStage1PlacementOptimiser.js");
  // Saved-result hydration still precedes any scheduling, and the interaction gate is unchanged.
  assert.match(stage1, /if \(!hydrationDone\) return;/);
  assert.match(stage1, /if \(isInteracting\)/);
});