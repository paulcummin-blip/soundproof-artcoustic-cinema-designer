// Live Room response lifecycle.
//
// The Room response is advisory and room-only. It must depend only on valid
// geometry, never on the authoritative calculation lifecycle, so the designer
// keeps near-immediate feedback while the full assessment runs. Authority is
// untouched: the calculated layers are still shown only for a matching,
// published result.
//
// Run: node --import ./test/_alias-register.mjs --test test/room-preview-lifecycle.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { resolveRoomPreviewState } from "@/components/room/bass/roomPreviewEligibility";

const GEOMETRY = { geometryFingerprint: "geo-1", sourceCount: 2, hasRsp: true };

test("valid geometry with a source and a reference position activates the Room response", () => {
  assert.deepEqual(resolveRoomPreviewState({ ...GEOMETRY, completedContractMatches: false }),
    { roomPreviewActive: true, roomPreviewExclusive: true });
});

test("each missing geometry input switches it off", () => {
  for (const missing of [{ geometryFingerprint: null }, { sourceCount: 0 }, { hasRsp: false }]) {
    const state = resolveRoomPreviewState({ ...GEOMETRY, ...missing });
    assert.deepEqual(state, { roomPreviewActive: false, roomPreviewExclusive: false }, JSON.stringify(missing));
  }
  assert.equal(resolveRoomPreviewState().roomPreviewActive, false);
});

test("a calculation in progress, or a manual request, cannot suspend it", () => {
  const during = resolveRoomPreviewState({
    ...GEOMETRY, completedContractMatches: false, calculationInProgress: true, manualRequestActive: true,
  });
  assert.equal(during.roomPreviewActive, true);
});

test("a matching published result keeps the calculated layers; the room curve stays as a reference", () => {
  assert.deepEqual(resolveRoomPreviewState({ ...GEOMETRY, completedContractMatches: true }),
    { roomPreviewActive: true, roomPreviewExclusive: false });
});

test("without a matching result the graph is room-only: calculated layers are not shown", () => {
  assert.equal(resolveRoomPreviewState({ ...GEOMETRY, completedContractMatches: false }).roomPreviewExclusive, true);
});

test("the owner derives eligibility from geometry alone, not from the calculation lifecycle", () => {
  const source = fs.readFileSync("src/components/room/bass/BassBackgroundAnalysisOwner.jsx", "utf8");
  const call = source.match(/resolveRoomPreviewState\(\{([\s\S]*?)\}\)/)?.[1] || "";
  assert.ok(call, "the owner calls resolveRoomPreviewState");
  assert.doesNotMatch(call, /calculationInProgress|manualAnalysisRequest|placementPreviewActive|publishedContractIsStale/);
  // The lightweight worker is requested whenever the Room response is active.
  assert.match(source, /analysisRequestId:\s*roomPreviewActive \? "room-preview" : null/);
});

test("the assistant's preparing and failure messages follow the Room response, not the stale-only mode", () => {
  const source = fs.readFileSync("src/components/room/bass/BassDesignAssistant.jsx", "utf8");
  const preparing = source.match(/const isPreparingPreview = ([\s\S]*?);/)?.[1] || "";
  const terminal = source.match(/const previewTerminalMessage = ([\s\S]*?)\n\s*: null;/)?.[1] || "";
  assert.ok(preparing && terminal, "both messages are derived in the assistant");
  for (const expression of [preparing, terminal]) {
    // A full assessment in progress must not remove the Room response's own status.
    assert.match(expression, /roomPreviewOnly/);
    assert.match(expression, /roomPreviewResult/);
    assert.doesNotMatch(expression, /isPlacementPreview|placementPreviewResult|isCalculating/);
  }
  // Beside a current calculated result the Room curve is a quiet reference: it never raises a message.
  assert.match(source, /const roomPreviewOnly = shared\?\.roomPreviewExclusive === true;/);
});

test("the graph keeps the Room response through the full assessment: only a matching result changes the layers", () => {
  const source = fs.readFileSync("src/components/room/BassResponse.jsx", "utf8");
  // The room-only series is built from the Room response alone.
  assert.match(source, /const roomPreviewActive = sharedBassResults\?\.roomPreviewActive === true;/);
  assert.match(source, /if \(roomPreviewActive \|\| roomPreviewExclusive\) return placementPreviewGraphSeries \|\| \[\];/);
  // The calculation flag only adds a status label; it never selects or hides the curve.
  const seriesBuild = source.match(/const placementPreviewSeries = useMemo\(\(\) => \{([\s\S]*?)\}, \[/)?.[1] || "";
  assert.doesNotMatch(seriesBuild, /isCalculating|calculationInProgress/);
});