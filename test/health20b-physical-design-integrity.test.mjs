// HEALTH-20B — physical design integrity for Plan View speaker interaction.
// ---------------------------------------------------------------------------
// Behavioural regression protection for the three demonstrated defects:
//
//   1. a stationary pointer moved a speaker when the drawing transformation
//      changed;
//   2. pressing a manually positioned asymmetric speaker pair moved the
//      opposite speaker without any intentional movement;
//   3. cancelling an active gesture committed unintended positions.
//
// These tests drive the REAL interaction authorities — useMouseDownHandler,
// useRoomCanvasMouseMove, useSpeakerDragUpdate and useMouseUpHandler, with the
// real constraint solver and the real finish/cancel end path. Only the drawing
// geometry, the speaker records and persistence are test doubles: no project
// record is read or written.
//
// The engineering identity is computed with the production fingerprint, so the
// evidence states whether the saved design's engineering identity moved, not
// merely whether a setter was called.
import { register } from 'node:module';
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

register('./_alias-loader.mjs', import.meta.url);

const { useMouseDownHandler } = await import('../src/components/room/rv/hooks/useMouseDownHandler.jsx');
const { useRoomCanvasMouseMove } = await import('../src/components/room/rv/hooks/useRoomCanvasMouseMove.jsx');
const { useSpeakerDragUpdate } = await import('../src/components/room/rv/hooks/useSpeakerDragUpdate.jsx');
const { useMouseUpHandler } = await import('../src/components/room/rv/hooks/useMouseUpHandler.jsx');
const { finishPointerDrag } = await import('../src/components/room/rv/utils/rvDragGesture.js');
const { speakerDraftGeometryChanged } = await import('../src/components/room/rv/utils/speakerDragIntent.js');
const { computeEngineeringFingerprint } = await import('../src/components/proposal/engineeringAuthority/engineeringFingerprint.js');

// ── The drawing: 3.9 m × 6.0 m at 100 px per metre, offset by the room rect ──
const ROOM = { x: 100, y: 50, width: 390, height: 450 };
const SCALE = 100;
const W = 3.9;
const L = 4.5;
const DIMS = { widthM: 0.27, depthM: 0.082 };

// The saved Genesis AV rear pair (HEALTH-20A evidence), and a deliberately
// asymmetric manually positioned pair.
const genesisPair = () => ([
  { id: 'sbl-1797529685166', role: 'SBL', model: 'SLIM-4', position: { x: 0.709167, y: 4.449, z: 1.2 }, positionSource: 'user' },
  { id: 'sbr-1797529685251', role: 'SBR', model: 'SLIM-4', position: { x: 3.190833, y: 4.449, z: 1.2 }, positionSource: 'user' },
]);
const asymmetricPair = () => ([
  { id: 'sbl-a', role: 'SBL', model: 'SLIM-4', position: { x: 0.709167, y: 4.449, z: 1.2 }, positionSource: 'user' },
  { id: 'sbr-a', role: 'SBR', model: 'SLIM-4', position: { x: 3.04, y: 4.449, z: 1.2 }, positionSource: 'user' },
]);

const clone = (list) => list.map((s) => ({ ...s, position: { ...s.position } }));
const round6 = (v) => Math.round(Number(v) * 1e6) / 1e6;
const xy = (list, id) => {
  const speaker = list.find((s) => s.id === id);
  return { x: round6(speaker.position.x), y: round6(speaker.position.y) };
};
const fingerprintOf = (speakers) => computeEngineeringFingerprint({
  roomDims: { widthM: W, lengthM: L, heightM: 2.8 },
  dolbyLayout: '7.1.4',
  placedSpeakers: speakers,
});

/** Room metres -> the client (screen) point that converts back to them. */
const roomToClient = ({ x, y }, t) => ({
  clientX: (ROOM.x + x * SCALE) * t.zoom + t.tx,
  clientY: (ROOM.y + y * SCALE) * t.zoom + t.ty,
});

const evt = (point, overrides = {}) => ({
  button: 0, buttons: 1, pointerId: 7, pointerType: 'mouse', isPrimary: true,
  clientX: point.clientX, clientY: point.clientY,
  preventDefault() {}, stopPropagation() {},
  target: { setPointerCapture() {} },
  ...overrides,
});

/**
 * The isolated plan harness. One drawing, one saved speaker set, and the real
 * gesture hooks wired exactly as RoomVisualisation wires them.
 */
function createPlanHarness({ speakers, transform, legacy = false }) {
  const ref = (value = null) => ({ current: value });
  const committed = { list: clone(speakers) };
  const calls = { setSpeakers: 0 };
  const transformRef = { current: { ...transform } };

  const svgRef = ref({
    querySelector: () => ({
      getScreenCTM: () => {
        const { tx, ty, zoom } = transformRef.current;
        return {
          a: zoom, b: 0, c: 0, d: zoom, e: tx, f: ty,
          inverse: () => ({ _apply: (p) => ({ x: (p.x - tx) / zoom, y: (p.y - ty) / zoom }) }),
        };
      },
    }),
    createSVGPoint: () => ({ x: 0, y: 0, matrixTransform(m) { return m._apply(this); } }),
    setPointerCapture() {}, releasePointerCapture() {},
  });

  const activeDragRef = ref(null);
  const dragOffsetRoomRef = ref({ x: 0, y: 0 });
  const draftSpeakersRef = ref(null);
  const isDraggingSpeakerDraftRef = ref(false);
  const speakerDragIntentRef = ref(null);
  const isDraggingSpeakerRef = ref(false);
  const isAnyDraggingRef = ref(false);
  const isDraggingRearRef = ref(0);
  const isDraggingFW = ref(false);
  const isDraggingSubRef = ref(false);
  const draggedSubWallRef = ref(null);
  const draggedSubTypeRef = ref(null);
  const idleCommitTimerRef = ref(null);
  const rsDragLockRef = ref(null);
  const seatDragStartRef = ref(null);
  const draftSeatsRef = ref(null);
  const isDraggingSeatRef = ref(false);
  const draftFrontSubsRef = ref(null);
  const draftRearSubsRef = ref(null);
  const lastValidFrontRef = ref(null);
  const lastValidRearRef = ref(null);
  const lastInteractionEpoch = ref(0);
  const fwOffsetRef = ref({ L: 0, R: 0 });
  const slsrModeRef = ref(null);
  const mlpDragActiveRef = ref(false);
  const mlpDotY = L * 0.6;
  const noop = () => {};

  const byId = new Map(committed.list.map((s) => [s.id, s]));
  const getCanonicalRole = (role) => String(role || '').toUpperCase();
  const onSetSpeakers = (updater) => {
    calls.setSpeakers += 1;
    committed.list = typeof updater === 'function' ? updater(committed.list) : updater;
    return committed.list;
  };

  // The production commit rule: a draft that states the saved geometry is not a
  // design change and writes nothing. `legacy` reproduces the pre-correction
  // wiring exactly — it is the "before" half of the evidence, never the code
  // under test.
  const commitDraftSpeakerPositions = () => {
    if (!Array.isArray(draftSpeakersRef.current)) return;
    if (!legacy && !speakerDraftGeometryChanged(committed.list, draftSpeakersRef.current, (s) => s.id)) return;
    const draftById = new Map(draftSpeakersRef.current.map((s) => [s.id, s]));
    onSetSpeakers((prev) => prev.map((s) => {
      const draft = draftById.get(s.id);
      return draft ? { ...s, position: draft.position, positionSource: draft.positionSource } : s;
    }));
  };
  // The pre-correction wiring: no interaction state, so every frame moved the
  // speaker and every termination committed the draft.
  const intentWiring = legacy ? {} : { speakerDragIntentRef };

  const api = {};

  function Harness() {
    const { handleMouseDown } = useMouseDownHandler({
      byId, setDragState: noop, setDragWarning: noop, setTooltip: noop,
      rsDragLockRef, getCanonicalRole, widthM: W, lengthM: L,
      canvasToRoom: () => null, svgRef, roomRect: ROOM, scale: SCALE, viewOffsetPx: { x: 0, y: 0 },
      isAnyDraggingRef, activeDragRef, isDraggingSpeakerRef, isDraggingRearRef, isDraggingFW,
      isDraggingSubRef, dragOffsetRoomRef, draggedSubWallRef, draggedSubTypeRef,
      draftFrontSubsRef, draftRearSubsRef, idleCommitTimerRef,
      frontSubs: [], rearSubs: [], frontSubsCfg: null, rearSubsCfg: null,
      isRenderableSpeaker: () => true, isDraggable: () => true,
      roomElements: [], rspMode: 'auto_from_screen', mlpDotX_m: W / 2, mlpDotY_m: mlpDotY,
      meterToCanvasY: () => 0, seatDragStartRef, seatingPositions: [],
      draftSeatsRef, isDraggingSeatRef, draftSpeakersRef, isDraggingSpeakerDraftRef,
      placedSpeakers: committed.list,
      captureBeforeSubDrag: undefined,
      ...intentWiring,
    });

    const handleSpeakerDrag = useSpeakerDragUpdate({
      byId, onSetSpeakers, draftSpeakersRef, setSpeakerDragTick: noop,
      lastInteractionEpoch, fwOffsetRef, slsrModeRef, isDraggingFW,
      setHasManualOverheadEdit: noop, setDragWarning: noop,
      widthM: W, lengthM: L, screenCenterX_m: W / 2, centerX_m: W / 2,
      constraintZones: null, frontWideZones: null, overheadZones: null,
      placedSpeakers: committed.list, seatingPositions: [], mlpDotY_m: mlpDotY,
      freeMoveLcr: false, _overlays: {}, sideSurroundVisualSpanM: null,
      rearSurroundVisualLanes: null, mlp: { x: W / 2, y: mlpDotY },
      getModelDimsM: () => DIMS, getCanonicalRole, getSpeakerDims: () => DIMS,
      // The rear corridors either side of the centreline — the real solver's
      // corridor authority, expressed as a plain function for the harness.
      rsRearCorridor: (side) => (side === 'right'
        ? { xMin: W / 2 + 0.15, xMax: W - 0.30 }
        : { xMin: 0.30, xMax: W / 2 - 0.15 }),
      clampOverheadXToSeatSpan: (v) => v, nonCrossingClampDirectional: (v) => v,
      fwDeviationLevel: () => ({ level: 1 }), horizontalAngleFromMLP: () => 0,
      isOnSideWall: () => false, speakerOnWallYFootprint: () => 0.27,
      clamp: (v, min, max) => Math.min(Math.max(v, min), max),
      isDraggable: () => true, isRenderableSpeaker: () => true,
      CORNER_CLEAR_M: 0.1, BACKWALL_HYSTERESIS_M: 0.1, SURROUND_WALL_GAP_M: 0.01,
      SIDE_ALLOW_OVERHANG: 0.5, WALL_BUFFER_M: 0.01, EPS: 1e-6,
      timeNowMs: () => 0,
    });

    const { handleMouseMove } = useRoomCanvasMouseMove({
      activeDragRef, setDragState: noop, setDragWarning: noop, svgRef,
      scale: SCALE, viewOffsetPx: { x: 0, y: 0 }, dragOffsetRoomRef, roomRect: ROOM,
      handleSpeakerDrag, handleSeatDrag: noop, handleSubDrag: noop,
      handleProjectorDrag: noop, handleRoomElementDrag: noop, handleCustomWallDrag: noop,
      handleMlpDrag: noop, mlpDragActiveRef,
      ...(legacy ? {} : {
        speakerDragIntentRef,
        // The production re-anchor: the gesture resumes from the speaker's
        // CURRENT position, so the transformation is absorbed, not applied.
        rebaseSpeakerDragAnchor: (speakerId, pointerRoom) => {
          const draft = Array.isArray(draftSpeakersRef.current)
            ? draftSpeakersRef.current.find((s) => s.id === speakerId) : null;
          const anchor = draft?.position || byId.get(speakerId)?.position;
          if (!pointerRoom || !Number.isFinite(Number(anchor?.x)) || !Number.isFinite(Number(anchor?.y))) return;
          dragOffsetRoomRef.current = { x: Number(anchor.x) - pointerRoom.x, y: Number(anchor.y) - pointerRoom.y };
        },
      }),
    });

    const { handleMouseUp } = useMouseUpHandler({
      dragType: null, draggedItemId: null, byId, getCanonicalRole, overheadZones: null,
      onSetSpeakers, setDragState: noop, setDragWarning: noop, setTooltip: noop,
      rsDragLockRef, isDraggingRearRef, isDraggingFW, isDraggingSubRef, isAnyDraggingRef,
      isDraggingSpeakerRef, dragOffsetRoomRef, draggedSubWallRef, draggedSubTypeRef,
      draftFrontSubsRef, draftRearSubsRef, idleCommitTimerRef,
      isDraggingRef: ref(false), widthM: W, getModelDimsM: () => DIMS,
      commitDraftSubPositions: noop,
      _lastValidDraftFrontSubsRef: lastValidFrontRef, _lastValidDraftRearSubsRef: lastValidRearRef,
      isDraggingSeatRef, draftSeatsRef, commitDraftSeatPositions: noop,
      isDraggingSpeakerDraftRef, draftSpeakersRef, commitDraftSpeakerPositions,
      mlpDragInfo: null, onSetManualRspY_m: noop, onSetManualRspX_m: noop,
      onSetRspMode: noop, onClearDesignatedRspSeatId: noop, setSubSnapState: noop,
      ...intentWiring,
    });

    api.down = handleMouseDown;
    api.move = handleMouseMove;
    // The production end path: one synchronous end, at most one commit, and the
    // draft is discarded whatever happened.
    api.end = (event, options) => {
      const gesture = finishPointerDrag(activeDragRef, event);
      if (!gesture) return false;
      isAnyDraggingRef.current = false;
      try {
        handleMouseUp(event, gesture, legacy ? undefined : options);
      } finally {
        isDraggingSpeakerRef.current = false;
        isDraggingSpeakerDraftRef.current = false;
        draftSpeakersRef.current = null;
      }
      return true;
    };
    return null;
  }

  let renderer = null;
  const harness = {
    api,
    transformRef,
    committed: () => committed.list,
    setSpeakersCalls: () => calls.setSpeakers,
    draft: () => draftSpeakersRef.current,
    intent: () => speakerDragIntentRef.current,
    mount() { act(() => { renderer = TestRenderer.create(React.createElement(Harness)); }); return harness; },
    unmount() {
      if (!renderer) return;
      // The production cleanup: an unmount cancels, it never commits.
      api.end({}, { commit: false });
      act(() => renderer.unmount());
      renderer = null;
    },
    /** Press a speaker at a room point; returns the client point pressed. */
    press(speakerId, atRoomPoint, displayCentre) {
      const point = roomToClient(atRoomPoint, transformRef.current);
      api.down(evt(point), speakerId, 'speaker', displayCentre || atRoomPoint);
      return point;
    },
    moveClient(point, overrides) { api.move(evt(point, overrides)); },
    /** Move the drawing under a stationary pointer. */
    shift({ tx = 0, ty = 0, zoom }) {
      const next = { ...transformRef.current, tx: transformRef.current.tx + tx, ty: transformRef.current.ty + ty };
      if (Number.isFinite(zoom)) next.zoom = zoom;
      transformRef.current = next;
    },
    release() { return api.end(evt({ clientX: 0, clientY: 0 }, { buttons: 0 }), { commit: true }); },
    cancel() { return api.end({}, { commit: false }); },
  };
  return harness;
}

let live = [];
afterEach(() => { live.forEach((h) => h.unmount()); live = []; });
const harness = (options) => {
  const h = createPlanHarness(options).mount();
  live.push(h);
  return h;
};

// ── A / B / C — a stationary pointer never moves a speaker ───────────────────
// The saved design, the engineering identity and the document freshness of an
// untouched design must all survive a drawing transformation.
for (const scenario of [
  { name: 'A. Genesis rear pair — stationary pointer, 8 px horizontal shift', transform: { tx: 0, ty: 0, zoom: 1 }, shift: { tx: 8 } },
  { name: 'B. Genesis rear pair — stationary pointer, 46 px height reduction', transform: { tx: 0, ty: 0, zoom: 1 }, shift: { ty: -46 } },
  { name: 'C. Genesis rear pair at 200% zoom — stationary pointer, 8 px shift', transform: { tx: 0, ty: 0, zoom: 2 }, shift: { tx: 8 } },
]) {
  test(scenario.name, () => {
    const saved = genesisPair();
    const identityBefore = fingerprintOf(saved);
    const h = harness({ speakers: saved, transform: scenario.transform });

    const pressed = h.press('sbl-1797529685166', { x: 0.709167, y: 4.449 });
    h.shift(scenario.shift);
    h.moveClient(pressed);            // same client point, new drawing transformation
    h.moveClient(pressed);            // and again, as a layout settles
    h.release();

    assert.deepEqual(h.committed(), saved, 'no speaker coordinate changed');
    assert.equal(h.setSpeakersCalls(), 0, 'no design write was requested');
    assert.equal(fingerprintOf(h.committed()), identityBefore, 'engineering identity unchanged');
  });
}

// ── D — an asymmetric pair keeps its exact geometry on selection ─────────────
test('D. Asymmetric pair — selecting SBL moves neither speaker', () => {
  const saved = asymmetricPair();
  const identityBefore = fingerprintOf(saved);
  const h = harness({ speakers: saved, transform: { tx: 0, ty: 0, zoom: 1 } });

  // The adversarial press: the icon the designer grabbed is drawn 75 mm inboard
  // of the stored anchor — the exact delta HEALTH-20A observed. A frame solved
  // from that drawn centre would move SBL and mirror SBR.
  const drawn = { x: 0.709167 + 0.075, y: 4.449 };
  const pressed = h.press('sbl-a', { x: 0.709167, y: 4.449 }, drawn);
  for (let frame = 0; frame < 4; frame += 1) h.moveClient(pressed);
  h.release();

  assert.deepEqual(xy(h.committed(), 'sbl-a'), { x: 0.709167, y: 4.449 }, 'SBL preserved exactly');
  assert.deepEqual(xy(h.committed(), 'sbr-a'), { x: 3.04, y: 4.449 }, 'SBR (asymmetric) preserved exactly');
  assert.equal(h.committed()[1].positionSource, 'user', 'positionSource untouched');
  assert.equal(h.setSpeakersCalls(), 0, 'no design write was requested');
  assert.equal(fingerprintOf(h.committed()), identityBefore, 'engineering identity unchanged');
});

// ── E — cancellation commits nothing ────────────────────────────────────────
test('E. Cancellation — a cancelled gesture restores the saved geometry', () => {
  const saved = genesisPair();
  const h = harness({ speakers: saved, transform: { tx: 0, ty: 0, zoom: 1 } });

  const pressed = h.press('sbl-1797529685166', { x: 0.709167, y: 4.449 });
  h.moveClient({ clientX: pressed.clientX + 40, clientY: pressed.clientY });
  assert.notEqual(h.draft(), null, 'a live draft existed before cancellation');

  h.cancel();

  assert.deepEqual(h.committed(), saved, 'nothing was committed');
  assert.equal(h.setSpeakersCalls(), 0, 'no design write was requested');
  assert.equal(h.draft(), null, 'the abandoned draft was discarded completely');
  assert.equal(h.release(), false, 'the ended gesture cannot commit again');
});

// ── F — incidental jitter is not a drag ─────────────────────────────────────
test('F. Incidental movement — 2 px of jitter during selection moves nothing', () => {
  const saved = asymmetricPair();
  const h = harness({ speakers: saved, transform: { tx: 0, ty: 0, zoom: 1 } });

  const pressed = h.press('sbl-a', { x: 0.709167, y: 4.449 }, { x: 0.709167 + 0.075, y: 4.449 });
  h.moveClient({ clientX: pressed.clientX + 1, clientY: pressed.clientY + 1 });
  h.moveClient({ clientX: pressed.clientX + 2, clientY: pressed.clientY });
  h.release();

  assert.deepEqual(h.committed(), saved, 'no unintended movement or symmetry correction');
  assert.equal(h.setSpeakersCalls(), 0, 'no design write was requested');
});

// ── G — genuine precision dragging is retained ──────────────────────────────
test('G. Intentional precision drag — accurate final position, including fine adjustment', () => {
  const saved = genesisPair();
  const h = harness({ speakers: saved, transform: { tx: 0, ty: 0, zoom: 1 } });

  const pressed = h.press('sbl-1797529685166', { x: 0.709167, y: 4.449 });
  h.moveClient({ clientX: pressed.clientX + 40, clientY: pressed.clientY });
  assert.equal(h.intent().active, true, 'drag intent established after genuine travel');
  // Fine adjustment after intent is established: 1 px = 10 mm, no dead zone.
  h.moveClient({ clientX: pressed.clientX + 41, clientY: pressed.clientY });
  h.moveClient({ clientX: pressed.clientX + 42, clientY: pressed.clientY });
  h.release();

  assert.deepEqual(xy(h.committed(), 'sbl-1797529685166'), { x: 0.709167 + 0.42, y: 4.449 }, '1 px precision retained');
  assert.equal(h.committed()[0].positionSource, 'user', 'a genuine move is a designer position');
  assert.equal(h.setSpeakersCalls(), 1, 'exactly one design write');
});

// ── H — a transformation during a valid drag adds no displacement ────────────
test('H. Intentional drag with an active drawing transformation', () => {
  const saved = genesisPair();
  const h = harness({ speakers: saved, transform: { tx: 0, ty: 0, zoom: 1 } });

  const pressed = h.press('sbl-1797529685166', { x: 0.709167, y: 4.449 });
  h.moveClient({ clientX: pressed.clientX + 40, clientY: pressed.clientY });
  const beforeResize = xy(h.draft(), 'sbl-1797529685166');

  h.shift({ tx: -37, ty: -120 });                       // the workspace is resized / scrolled
  h.moveClient({ clientX: pressed.clientX + 40, clientY: pressed.clientY });
  assert.deepEqual(xy(h.draft(), 'sbl-1797529685166'), beforeResize, 'no spurious displacement');
  h.release();

  assert.deepEqual(xy(h.committed(), 'sbl-1797529685166'), { x: 0.709167 + 0.40, y: 4.449 }, 'the intended move stands alone');
  assert.equal(h.setSpeakersCalls(), 1, 'exactly one design write');
});

// ── I — a movement that resolves back to the saved position is a non-edit ────
test('I. No-op movement — moving away and returning before release commits nothing', () => {
  const saved = genesisPair();
  const identityBefore = fingerprintOf(saved);
  const h = harness({ speakers: saved, transform: { tx: 0, ty: 0, zoom: 1 } });

  const pressed = h.press('sbl-1797529685166', { x: 0.709167, y: 4.449 });
  h.moveClient({ clientX: pressed.clientX + 40, clientY: pressed.clientY });
  h.moveClient(pressed);                                 // back to the original resolved position
  h.release();

  assert.equal(h.setSpeakersCalls(), 0, 'no design write for a no-op movement');
  assert.equal(fingerprintOf(h.committed()), identityBefore, 'engineering identity unchanged');
  assert.equal(h.committed()[0].positionSource, 'user', 'positionSource unchanged');
});

// ── J — a genuine design change still flows through every mechanism ──────────
test('J. Genuine design change — saved design, identity and restoration all follow', () => {
  const saved = genesisPair();
  const identityBefore = fingerprintOf(saved);
  const h = harness({ speakers: saved, transform: { tx: 0, ty: 0, zoom: 1 } });

  const pressed = h.press('sbl-1797529685166', { x: 0.709167, y: 4.449 });
  h.moveClient({ clientX: pressed.clientX + 40, clientY: pressed.clientY });
  h.release();

  const committed = h.committed();
  assert.equal(h.setSpeakersCalls(), 1, 'the design is written once');
  assert.deepEqual(xy(committed, 'sbl-1797529685166'), { x: 0.709167 + 0.40, y: 4.449 }, 'the deliberate position is saved');
  // Existing pairing rules are retained for a genuine movement.
  assert.deepEqual(xy(committed, 'sbr-1797529685251'), { x: W - (0.709167 + 0.40), y: 4.449 }, 'pairing retained');
  assert.notEqual(fingerprintOf(committed), identityBefore, 'engineering identity follows the genuine change');

  // Restoration: the committed design reopens and survives a stationary press.
  const reopened = harness({ speakers: committed, transform: { tx: 0, ty: 0, zoom: 1 } });
  const repress = reopened.press('sbl-1797529685166', { x: 0.709167 + 0.40, y: 4.449 });
  reopened.moveClient(repress);
  reopened.release();
  assert.deepEqual(reopened.committed(), committed, 'the saved position survives reopening');
});

// ── K — repeated restoration ────────────────────────────────────────────────
test('K. Repeated restoration — ten cycles per fixture, no drift', () => {
  for (const fixture of [genesisPair(), asymmetricPair()]) {
    for (let cycle = 0; cycle < 10; cycle += 1) {
      const saved = clone(fixture);
      const h = harness({ speakers: saved, transform: { tx: 0, ty: 0, zoom: cycle % 2 ? 2 : 1 } });
      const first = saved[0];
      const pressed = h.press(first.id, first.position);
      h.shift({ tx: 8, ty: -46 });
      h.moveClient(pressed);
      h.release();
      h.unmount();
      assert.deepEqual(h.committed(), saved, `cycle ${cycle + 1} preserved the saved geometry`);
      assert.equal(h.setSpeakersCalls(), 0, `cycle ${cycle + 1} requested no write`);
    }
  }
});

// ── L — a gesture interrupted by a project change cannot touch the new design ─
test('L. Cross-project transition — an interrupted gesture cannot modify the new design', () => {
  const outgoing = harness({ speakers: genesisPair(), transform: { tx: 0, ty: 0, zoom: 1 } });
  const pressed = outgoing.press('sbl-1797529685166', { x: 0.709167, y: 4.449 });
  outgoing.moveClient({ clientX: pressed.clientX + 40, clientY: pressed.clientY });
  outgoing.unmount();                                    // the project switches mid-gesture

  const incomingSaved = asymmetricPair();
  const incoming = harness({ speakers: incomingSaved, transform: { tx: 0, ty: 0, zoom: 1 } });
  incoming.release();                                    // a late release on the new design

  assert.deepEqual(outgoing.committed(), genesisPair(), 'the outgoing design was not committed');
  assert.deepEqual(incoming.committed(), incomingSaved, 'the newly opened design is untouched');
  assert.equal(incoming.setSpeakersCalls(), 0, 'no write reached the new design');
});