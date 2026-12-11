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