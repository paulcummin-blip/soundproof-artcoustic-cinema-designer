import { subwooferCabinetHalfExtents } from "@/components/room/rv/utils/subwooferCabinetFootprint";
import React, { useMemo, useRef, useEffect, useCallback, useState } from "react";
import { getSpeakerModelMeta, normaliseModelKey } from "@/components/models/speakers/registry";
import { isRenderableSpeaker } from "@/components/room/rv/RenderPrimitives";
import { computeSpeakerAnnotation, speakerBBox } from "@/components/room/frontElevationAnnotationLayout";
import { resolveEffectiveViewableDimsM } from "@/components/models/screen/resolveEffectiveScreen";
import { resolveScreenFrameGeometry } from "@/components/models/screen/screenFrameGeometry";
import { drawFrontSpeakerArt } from "@/components/room/front/FrontSpeakerArt";
import { isFrontSpeakerEdgeToEdge } from "@/components/room/front/frontSpeakerArtworkSizing";
import FrontScreenLayer from "@/components/room/front/FrontScreenLayer";
import { detectFrontStageMode } from "@/components/roomdesigner/utils/lcrHeightAuthority";
import { subwooferCentreZM } from "@/components/utils/subwooferDrawingHeight";
import {
  isCentreCabinetRole,
  resolveCentreCabinetFootprintM,
} from "@/components/utils/frontStageModeAuthority";
import { resolveSoundbarCabinetLengthMm } from "@/components/models/speakers/soundbarCabinetVariant";
import {
  centreCabinetPartnerRole,
  linkedCentreCabinetPositions,
} from "@/components/utils/dualCentrePairAuthority";
import SpeakerInfoTooltip from "@/components/room/speakerInfo/SpeakerInfoTooltip";
import { useSpeakerInfoTooltip } from "@/components/room/speakerInfo/useSpeakerInfoTooltip";
import { buildSpeakerInfo } from "@/components/room/speakerInfo/speakerInfoModel";
import { scaleSvgBoxToContainer } from "@/components/room/speakerInfo/speakerTooltipPlacement";
import {
  HIGHLIGHT_GREEN,
  beginSpeakerHighlight,
  settleSpeakerHighlight,
  clearLiveSpeakerPosition,
  publishLiveSpeakerPosition,
  useSpeakerHighlight,
} from "@/components/state/speakerSelectionStore";
import { useFrontPointerDrag } from "@/components/room/front/useFrontPointerDrag";

// Roles displayed in front elevation
const FRONT_ROLES = new Set(["FL", "FC", "FR", "L", "C", "R"]);
const canonFront = (role) => {
  const map = { L: "FL", C: "FC", R: "FR", FL: "FL", FC: "FC", FR: "FR" };
  return map[String(role || "").toUpperCase()] || null;
};

// Convert screen config to viewable width/height in metres — uses the single
// effective-screen resolver so manual override dimensions are authoritative.
function screenDimsM(screen) {
  const dims = resolveEffectiveViewableDimsM(screen);
  return { w: dims.widthM, h: dims.heightM };
}

export default function FrontElevation({ dimensions, screen, placedSpeakers = [], frontSubs = [], frontSubsCfg, roomElements = [], onLcrSpeakerMoved, onFrontSubMoved, onScreenHeightFromFloorChange = null, isDraggingRef }) {
  const roomW = Number(dimensions?.widthM ?? dimensions?.width) || 4.5;
  const roomH = Number(dimensions?.heightM ?? dimensions?.height) || 2.8;

  // Internal coordinate system — fixed virtual canvas
  const SVG_W = 640;
  const PADDING = 36;
  const LABEL_TOP = 56; // increased top padding — title breathing room + label rows
  const LABEL_LEFT = 36;
  const drawW = SVG_W - PADDING * 2 - LABEL_LEFT;
  const drawH = Math.round(drawW * (roomH / roomW));
  const SVG_H = drawH + PADDING * 2 + LABEL_TOP;

  const offsetX = PADDING + LABEL_LEFT;
  const offsetY = PADDING + LABEL_TOP;

  // room-metres → SVG px
  const rx = (m) => offsetX + (m / roomW) * drawW;
  const ry = (m) => offsetY + drawH - (m / roomH) * drawH; // y=0 is floor

  // ── Front Elevation drag machinery ──────────────────────────────────────
  const svgRef = useRef(null);
  const geomRef = useRef({});
  geomRef.current = { offsetX, offsetY, drawW, drawH, roomW, roomH };
  const onMovedRef = useRef(onLcrSpeakerMoved);
  useEffect(() => { onMovedRef.current = onLcrSpeakerMoved; }, [onLcrSpeakerMoved]);
  const onSubMovedRef = useRef(onFrontSubMoved);
  useEffect(() => { onSubMovedRef.current = onFrontSubMoved; }, [onFrontSubMoved]);

  // Speaker information tooltip — hover or tap a speaker to read the stored
  // height, cabinet size and orientation. The card is inert (pointer-events:
  // none), so it can never interfere with dragging.
  const wrapRef = useRef(null);
  const drawingRef = useRef(null);
  const speakerInfo = useSpeakerInfoTooltip({ containerRef: wrapRef, boundsRef: drawingRef });

  // Alignment guide state
  const [alignGuide, setAlignGuide] = useState(null); // { draggingRole, liveZ } | null
  const setAlignGuideRef = useRef(setAlignGuide);

  // Magnetic snap state
  const [activeSnap, setActiveSnap] = useState(null); // { axis: 'x'|'z', value: number } | null
  const setActiveSnapRef = useRef(setActiveSnap);

  // TV vertical-centre guide state — only for FL/FR drag in TV mode
  const [tvGuide, setTvGuide] = useState(null); // null | { snapped: boolean }
  const setTvGuideRef = useRef(setTvGuide);
  const tvCentreRef = useRef(null); // current TV viewable vertical centre in metres
  // Local live drag state for sub dragging — avoids calling onFrontSubMoved on every mousemove
  const [liveDragSubs, setLiveDragSubs] = useState(null); // { [index]: {x, z} } | null
  const liveDragSubsRef = useRef(null); // readable in mouseup without stale closure
  // Local live drag state for LCR dragging — avoids calling onLcrSpeakerMoved on every mousemove.
  // Preview-only during drag; one authoritative commit on release.
  const [liveDragLcr, setLiveDragLcr] = useState(null); // { FL: {x,z}, FC: {x,z}, FR: {x,z} } | null
  const liveDragLcrRef = useRef(null); // readable in mouseup without stale closure
  // Live refs so mousemove handler can read current speaker positions without stale closure
  const lcrSpeakersRef = useRef([]);
  const subItemsRef = useRef([]);
  const frontStageModeRef = useRef('standard');

  // The movement cue, shared with the LCR height control and with the surround
  // views: a speaker that is moving right now wears its green label. The drawing
  // reads this one authority, so it can never disagree with the panel.
  const speakerHighlight = useSpeakerHighlight();
  const litRoles = useMemo(
    () => new Set(speakerHighlight.lit ? speakerHighlight.roles : []),
    [speakerHighlight.lit, speakerHighlight.roles],
  );

  const clientToRoom = useCallback((clientX, clientY) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    const svgP = pt.matrixTransform(svg.getScreenCTM().inverse());
    const { offsetX: ox, offsetY: oy, drawW: dW, drawH: dH, roomW: rW, roomH: rH } = geomRef.current;
    return { mX: (svgP.x - ox) * rW / dW, mZ: (oy + dH - svgP.y) * rH / dH };
  }, []);

  // ── Pointer Events drag lifecycle (LCR speakers + front subwoofers) ──────
  // One Pointer Events lifecycle serves every front-stage draggable object.
  // The hook owns pointer capture, the tap/drag threshold, multi-touch safety
  // and cancellation; the callbacks below reuse the exact same authoritative
  // transforms, limits, snapping and pairing the mouse path used. Mouse, touch
  // and Apple Pencil all flow through this one path. No geometry is committed on
  // pointer-down; a tap releases without committing.
  const handleDragMove = (drag, e) => {
    const curr = clientToRoom(e.clientX, e.clientY);
    if (!curr) return;
    const dX = curr.mX - (drag.startRoomX ?? curr.mX);
    const dZ = curr.mZ - (drag.startRoomZ ?? curr.mZ);
    const { drawW: dW, drawH: dH, roomW: rW, roomH: rH } = geomRef.current;
    const dXpx = Math.abs(dX / rW * dW);
    const dZpx = Math.abs(dZ / rH * dH);
    const THRESHOLD_PX = 4;
    if (!drag.axisLocked) {
      if (Math.max(dXpx, dZpx) < THRESHOLD_PX) return;
      drag.axisLocked = drag.role === 'FC' ? 'z' : (dXpx >= dZpx ? 'x' : 'z');
    }
    const rawX = Math.max(0, Math.min(rW, drag.speakerMX + (drag.axisLocked === 'x' ? dX : 0)));
    const rawZ = Math.max(0, Math.min(rH, drag.speakerMZ + (drag.axisLocked === 'z' ? dZ : 0)));
    // Magnetic snap (50 mm threshold, room-space metres)
    const SNAP_M = 0.05;
    const isDragSub = drag.type === 'sub';
    const isDraggedItem = (s) => isDragSub
      ? (typeof s.index === 'number' && s.index === drag.subIndex)
      : (s.role || s.label) === drag.role;
    // A dual-centre cabinet is never a snap target for its own partner: the
    // pair is linked, so the partner's position is derived from this drag.
    const pairPartnerRole = centreCabinetPartnerRole(drag.role);
    const allOtherSpks = [...lcrSpeakersRef.current, ...subItemsRef.current]
      .filter(s => !isDraggedItem(s) && !(pairPartnerRole && (s.role || s.label) === pairPartnerRole));
    let snappedX = rawX, snappedZ = rawZ, snapResult = null;
    if (drag.axisLocked === 'x') {
      const xTargets = [
        { value: rW / 2, type: 'centre' },
        ...allOtherSpks.map(s => ({ value: s.x, type: 'speaker' })),
      ];
      let best = null, bestD = SNAP_M;
      xTargets.forEach(t => { const d = Math.abs(rawX - t.value); if (d < bestD) { bestD = d; best = t; } });
      if (best) { snappedX = best.value; snapResult = { axis: 'x', value: best.value }; }
    }
    if (drag.axisLocked === 'z') {
      const isLRPair = !isDragSub && (drag.role === 'FL' || drag.role === 'FR');
      const zTargets = allOtherSpks
        .filter(s => !(isLRPair && (s.role === 'FL' || s.role === 'FR')))
        .map(s => ({ value: s.z, type: 'speaker' }));
      // Inject TV vertical centre as a snap target for FL/FR in TV mode
      const tvCentre = tvCentreRef.current;
      if (isLRPair && tvCentre !== null) {
        zTargets.push({ value: tvCentre, type: 'tv_centre' });
      }
      let best = null, bestD = SNAP_M;
      zTargets.forEach(t => { const d = Math.abs(rawZ - t.value); if (d < bestD) { bestD = d; best = t; } });
      if (best) { snappedZ = best.value; snapResult = { axis: 'z', value: best.value }; }
    }
    setActiveSnapRef.current?.(snapResult);
    if (isDragSub) {
      // Build local live map — do NOT call onFrontSubMoved here
      const { roomW: rW } = geomRef.current;
      const totalFrontSubs = subItemsRef.current.length;
      const liveMap = { [drag.subIndex]: { x: snappedX, z: snappedZ } };
      if (totalFrontSubs === 2 && drag.axisLocked === 'x') {
        const otherIdx = 1 - drag.subIndex;
        const otherCurrent = subItemsRef.current[otherIdx];
        liveMap[otherIdx] = { x: rW - snappedX, z: liveDragSubsRef.current?.[otherIdx]?.z ?? otherCurrent?.z ?? snappedZ };
      } else if (totalFrontSubs === 2 && drag.axisLocked === 'z') {
        const otherIdx = 1 - drag.subIndex;
        const otherCurrent = subItemsRef.current[otherIdx];
        liveMap[otherIdx] = { x: liveDragSubsRef.current?.[otherIdx]?.x ?? otherCurrent?.x ?? snappedX, z: snappedZ };
      }
      liveDragSubsRef.current = liveMap;
      setLiveDragSubs({ ...liveMap });
    } else {
      // LCR local preview — do NOT call onLcrSpeakerMoved here.
      // Pairing logic mirrors handleLcrSpeakerMoved's setSpeakers logic.
      const liveMap = { ...(liveDragLcrRef.current || {}) };
      liveMap[drag.role] = { x: snappedX, z: snappedZ };
      // Linked pair: the partner cabinet mirrors this drag instantly — x
      // reflected about the room centreline, height shared — so the two
      // cabinets move as one on every axis, live, before any commit.
      if (pairPartnerRole) {
        const partnerSpk = lcrSpeakersRef.current.find(s => s.role === pairPartnerRole);
        const linked = linkedCentreCabinetPositions({
          roomWidthM: rW,
          draggedRole: drag.role,
          draggedPosition: { x: snappedX, z: snappedZ },
          partnerPosition: { x: partnerSpk?.x, z: partnerSpk?.z },
        });
        if (linked) {
          liveMap[pairPartnerRole] = { x: linked.partner.x, z: linked.partner.z };
        }
      }
      if (drag.axisLocked === 'x' && drag.role === 'FL') {
        const frSpk = lcrSpeakersRef.current.find(s => s.role === 'FR');
        liveMap['FR'] = { x: rW - snappedX, z: liveMap['FR']?.z ?? frSpk?.z ?? snappedZ };
      }
      if (drag.axisLocked === 'x' && drag.role === 'FR') {
        const flSpk = lcrSpeakersRef.current.find(s => s.role === 'FL');
        liveMap['FL'] = { x: rW - snappedX, z: liveMap['FL']?.z ?? flSpk?.z ?? snappedZ };
      }
      if (drag.axisLocked === 'z') {
        const flSpk = lcrSpeakersRef.current.find(s => s.role === 'FL');
        const fcSpk = lcrSpeakersRef.current.find(s => s.role === 'FC');
        const frSpk = lcrSpeakersRef.current.find(s => s.role === 'FR');
        const allSameModel = flSpk && fcSpk && frSpk && flSpk.modelKey === fcSpk.modelKey && fcSpk.modelKey === frSpk.modelKey;
        const isCenterOnly = frontStageModeRef.current === 'center_only';
        if (allSameModel) {
          liveMap['FL'] = { x: liveMap['FL']?.x ?? flSpk?.x ?? snappedX, z: snappedZ };
          liveMap['FC'] = { x: liveMap['FC']?.x ?? fcSpk?.x ?? snappedX, z: snappedZ };
          liveMap['FR'] = { x: liveMap['FR']?.x ?? frSpk?.x ?? snappedX, z: snappedZ };
        } else if (!isCenterOnly && (drag.role === 'FL' || drag.role === 'FR')) {
          // Only sync FL↔FR in standard/integrated mode.
          // In center_only mode FL/FR are independent — the commit does not
          // sync them, so the preview must not either.
          const otherRole = drag.role === 'FL' ? 'FR' : 'FL';
          const otherSpk = lcrSpeakersRef.current.find(s => s.role === otherRole);
          liveMap[otherRole] = { x: liveMap[otherRole]?.x ?? otherSpk?.x ?? snappedX, z: snappedZ };
        }
      }
      liveDragLcrRef.current = liveMap;
      setLiveDragLcr({ ...liveMap });
      // The movement itself, published live: the height control shows the
      // number being dragged to, and every speaker that is actually moving is
      // identified — the shared height relationship included.
      publishLiveSpeakerPosition({ role: drag.role, z: snappedZ });
      beginSpeakerHighlight(Object.keys(liveMap));
      if (drag.axisLocked === 'z') {
        setAlignGuideRef.current?.({ draggingRole: drag.role, liveZ: snappedZ });
        // Update TV centre snap state for FL/FR
        const tvCentre = tvCentreRef.current;
        if ((drag.role === 'FL' || drag.role === 'FR') && tvCentre !== null) {
          setTvGuideRef.current?.({ snapped: Math.abs(snappedZ - tvCentre) < 0.005 });
        }
      }
    }
  };

  // Single commit on a clean pointer release. The hook already verified the
  // pointer moved past the tap/drag threshold before calling this.
  const handleDragCommit = (drag) => {
    if (drag.type === 'sub') {
      // Commit final sub position(s) once by exact stable id. If the paired
      // front sub visually moved, patch both exact ids in one commit.
      const liveMap = liveDragSubsRef.current;
      if (liveMap && drag.axisLocked) {
        const movedBySubId = {};
        subItemsRef.current.forEach((sub, i) => {
          const live = liveMap[i];
          if (live && sub?.id) {
            movedBySubId[sub.id] = { x: live.x, z: live.z };
          }
        });
        if (Object.keys(movedBySubId).length > 0) {
          onSubMovedRef.current?.({ movedBySubId, axis: drag.axisLocked });
        }
      }
      liveDragSubsRef.current = null;
      setLiveDragSubs(null);
    } else {
      // LCR commit: one authoritative call on release (not on every move).
      const liveMap = liveDragLcrRef.current;
      if (liveMap && drag.axisLocked) {
        const live = liveMap[drag.role];
        if (live) {
          onMovedRef.current?.({ role: drag.role, newX: live.x, newZ: live.z, axis: drag.axisLocked });
        }
      }
      // The number the control has been showing becomes the project's own, and
      // only then is the live number withdrawn — in that order, so the control
      // never flashes back to the old height for a frame. The light then holds
      // for its five seconds and returns on its own.
      clearLiveSpeakerPosition();
      settleSpeakerHighlight();
      liveDragLcrRef.current = null;
      setLiveDragLcr(null);
    }
    setAlignGuideRef.current?.(null);
    setActiveSnapRef.current?.(null);
    setTvGuideRef.current?.(null);
  };

  // Cancellation (pointercancel, lostpointercapture, unmount, a second
  // pointer). No commit: drop the live preview so the drawing falls back to the
  // last committed geometry, and withdraw the live height number and highlight.
  const handleDragCancel = (drag) => {
    if (drag.type === 'sub') {
      liveDragSubsRef.current = null;
      setLiveDragSubs(null);
    } else {
      clearLiveSpeakerPosition();
      settleSpeakerHighlight();
      liveDragLcrRef.current = null;
      setLiveDragLcr(null);
    }
    setAlignGuideRef.current?.(null);
    setActiveSnapRef.current?.(null);
    setTvGuideRef.current?.(null);
  };

  const lcrSubDrag = useFrontPointerDrag({
    isDraggingRef,
    onStart: (drag) => {
      // Record the start room coords once (the SVG CTM is stable for the drag).
      const start = clientToRoom(drag.startClientX, drag.startClientY);
      if (start) { drag.startRoomX = start.mX; drag.startRoomZ = start.mZ; }
      if (drag.type === 'sub') return;
      // Movement begins: the speaker is identified in the drawing and the
      // height control that governs it lights — the same gesture as the
      // surround view.
      beginSpeakerHighlight([drag.role]);
      // Show TV centre guide when dragging FL/FR in TV mode
      if ((drag.role === 'FL' || drag.role === 'FR') && tvCentreRef.current !== null) {
        setTvGuideRef.current?.({ snapped: false });
      }
    },
    onMove: (drag, e) => handleDragMove(drag, e),
    onCommit: (drag) => handleDragCommit(drag),
    onCancel: (drag) => handleDragCancel(drag),
  });
  // ────────────────────────────────────────────────────────────────────────

  // Screen
  const screenData = useMemo(() => screenDimsM(screen), [screen]);
  // Screen vertical drag preview. During a drag the drawing follows this local
  // value so the screen moves smoothly; outside a drag it always follows the
  // stored screen field, the same one the numeric input writes. Only the height
  // from floor is ever changed here: width, viewable height, aspect ratio and
  // TV diagonal are untouched.
  const screenIsDraggingRef = useRef(false);
  const [liveScreenFloorM, setLiveScreenFloorM] = useState(() => Number(screen?.heightFromFloorM) || 0.5);
  useEffect(() => {
    if (!screenIsDraggingRef.current) {
      setLiveScreenFloorM(Number(screen?.heightFromFloorM) || 0.5);
    }
  }, [screen?.heightFromFloorM]);
  const screenFloorM = liveScreenFloorM;
  const screenCenterX = roomW / 2;
  // Border/frame: the ONE canonical screen-frame authority. Front Elevation
  // treats the stored height from floor as the bottom of the VIEWABLE image
  // (the same meaning the resolver now holds), so passing the live drag floor
  // keeps the drawing identical to the stored value while removing the
  // duplicate border/overall calculation.
  const screenFrame = useMemo(
    () => resolveScreenFrameGeometry({ ...screen, heightFromFloorM: screenFloorM }),
    [screen, screenFloorM],
  );
  const borderM = screenFrame.borderM;
  const overallW = screenFrame.overallWidthM;
  const overallH = screenFrame.overallHeightM;

  // TV vertical centre — only when displaying a TV (not a projector screen)
  const isTV = !!(screen?.tvPresetKey || Number(screen?.tvWidthMm) > 0);
  const tvVerticalCentreM = isTV ? (screenFloorM + borderM + screenData.h / 2) : null;

  // ── Screen vertical drag (Front Elevation) ──────────────────────────────
  // Vertical only, and only the height from floor: this is the same field the
  // "Screen Height from Floor" numeric input writes. The drag previews locally
  // and commits once on release, so no recalculation runs on a drag frame.
  // Uses the same Pointer Events lifecycle as the speakers: capture, tap/drag
  // threshold, multi-touch safety and cancellation all live in the hook.
  const [screenDragging, setScreenDragging] = useState(false);

  // The drawn frame stays wholly inside the room: the border above the viewable
  // area cannot pass the ceiling, and the border below it cannot pass the floor.
  const screenFloorBounds = useCallback(() => {
    const minFloor = borderM;
    const maxFloor = Math.max(minFloor, roomH - screenData.h - borderM);
    return { minFloor, maxFloor };
  }, [borderM, roomH, screenData.h]);

  const readScreenFloorM = useCallback((clientY, drag) => {
    const svgEl = svgRef.current;
    if (!svgEl) return drag.startFloorM;
    const svgRect = svgEl.getBoundingClientRect();
    const svgScale = svgRect.height / SVG_H;
    const deltaM = -((clientY - drag.startClientY) / svgScale / drawH) * roomH;
    return Math.max(drag.minFloor, Math.min(drag.maxFloor, drag.startFloorM + deltaM));
  }, [SVG_H, drawH, roomH]);

  const screenDrag = useFrontPointerDrag({
    isDraggingRef,
    onStart: (drag) => {
      screenIsDraggingRef.current = true;
      setScreenDragging(true);
    },
    onMove: (drag, e) => {
      const fm = readScreenFloorM(e.clientY, drag);
      drag.lastFloorM = fm;
      setLiveScreenFloorM(fm);
    },
    onCommit: (drag) => {
      screenIsDraggingRef.current = false;
      setScreenDragging(false);
      if (drag.lastFloorM != null) {
        setLiveScreenFloorM(drag.lastFloorM);
        // One commit, at the numeric input's own 1 cm step. The existing
        // recalculation and autosave flow then runs exactly as it does for a
        // typed value.
        onScreenHeightFromFloorChange(Math.round(drag.lastFloorM * 100) / 100);
      }
    },
    onCancel: (drag) => {
      screenIsDraggingRef.current = false;
      setScreenDragging(false);
      // Restore the last committed floor so the drawing snaps back to the
      // stored value — no unintended commit.
      setLiveScreenFloorM(Number(screen?.heightFromFloorM) || 0.5);
    },
  });

  // Bind the screen drag target at call time so the start floor and bounds are
  // captured fresh from the current design state.
  const handleScreenPointerDown = useCallback((e) => {
    if (!onScreenHeightFromFloorChange) return;
    const { minFloor, maxFloor } = screenFloorBounds();
    screenDrag.bindPointerDown({ type: 'screen', startFloorM: liveScreenFloorM, minFloor, maxFloor })(e);
  }, [onScreenHeightFromFloorChange, screenFloorBounds, liveScreenFloorM, screenDrag]);

  // LCR speakers — always returns a plain array
  // Pass the TV preset key as `orientation` so tv_linked models (e.g. C4-1) resolve
  // the correct width from their tvWidthMap instead of falling back to undefined/0.
  const tvPresetKey = screen?.tvPresetKey || null;
  const lcrSpeakers = useMemo(() => {
    if (!Array.isArray(placedSpeakers)) return [];
    return placedSpeakers
      // Only installed speakers are drawn: a role with no assigned model is not
      // in the design yet, whatever the selected format requires of it.
      .filter(s => (canonFront(s?.role) || isCentreCabinetRole(s?.role)) && isRenderableSpeaker(s))
      .map(s => {
        const cabinet = isCentreCabinetRole(s?.role);
        // A dual-centre cabinet is drawn from its INSTALLED footprint: mounted
        // vertically it is the same cabinet rotated a quarter turn, so its drawn
        // width and height swap while its acoustic centre stays the centre.
        const footprint = cabinet
          ? resolveCentreCabinetFootprintM(s?.model, s?.orientation, tvPresetKey, { cabinetLengthMm: s?.cabinetLengthMm })
          : null;
        // A TV-linked soundbar is drawn at its INSTALLED cabinet length: the
        // catalogue variant closest to the screen's physical width, or the
        // designer's own recorded choice. The shared variant authority owns that
        // decision, so Plan View and the reports resolve the same cabinet.
        const meta = cabinet
          ? getSpeakerModelMeta(s?.model, tvPresetKey)
          : getSpeakerModelMeta(s?.model, tvPresetKey, {
            cabinetLengthMm: resolveSoundbarCabinetLengthMm({
              modelKey: s?.model,
              screen,
              explicitMm: s?.cabinetLengthMm,
            }),
          });
        const wM = footprint ? footprint.widthM : ((meta && !meta.notFound && meta.widthM) ? meta.widthM : 0.20);
        const hM = footprint ? footprint.heightM : ((meta && !meta.notFound && meta.heightM) ? meta.heightM : 0.20);
        const baseX = Number.isFinite(s?.position?.x) ? s.position.x : roomW / 2;
        const baseZ = Number.isFinite(s?.position?.z) ? s.position.z : 1.2;
        const role = cabinet ? String(s.role || '').toUpperCase() : canonFront(s.role);
        const liveOverride = liveDragLcr?.[role];
        const x = liveOverride ? liveOverride.x : baseX;
        const z = liveOverride ? liveOverride.z : baseZ;
        const modelKey = normaliseModelKey(s?.model);
        return {
          role,
          x,
          z,
          wM,
          hM,
          label: role,
          modelKey,
          // Raw stored model + installed orientation, read only by the hover
          // information card; drawing and dragging keep using modelKey.
          model: s?.model ?? modelKey,
          orientation: footprint ? footprint.orientation : null,
          isCabinet: cabinet,
          // Which C4-1 cabinet length is installed: the drawings pick the
          // artwork for that variant and for nothing else.
          cabinetLengthMm: footprint?.cabinetLengthMm ?? meta?.cabinetLengthMm ?? null,
          vertical: !!footprint && footprint.orientation === 'vertical',
        };
      });
  }, [placedSpeakers, roomW, tvPresetKey, liveDragLcr, screen]);

  // Front subs — always returns a plain array
  const subItems = useMemo(() => {
    const safeSubs = Array.isArray(frontSubs) ? frontSubs.filter((s) => s?.enabled !== false) : [];
    return safeSubs.map((s, i) => {
      const orientation = s?.orientation || frontSubsCfg?.orientation;
      const meta = getSpeakerModelMeta(s?.model, orientation);
      const cabinetWidthM = (meta && !meta.notFound && meta.widthM) ? meta.widthM : 0.35;
      const depthM = (meta && !meta.notFound && meta.depthM) ? meta.depthM : 0.35;
      const wM = subwooferCabinetHalfExtents(cabinetWidthM, depthM, s.rotationDeg).halfX * 2;
      const hM = (meta && !meta.notFound && meta.heightM) ? meta.heightM : 0.35;
      const baseX = Number.isFinite(s?.position?.x) ? s.position.x : roomW / 2;
      // The installed height is the stored authority: the cabinet's own bottom
      // height plus half its cabinet. A subwoofer installed behind the screen is
      // therefore drawn behind the screen at its own height, and one on the floor
      // stays on the floor. Nothing is ever elevated or lowered by default — with
      // no stored height the cabinet simply rests on the floor.
      const baseZ = Number.isFinite(s?.position?.z) ? s.position.z : subwooferCentreZM(s, hM, frontSubsCfg);
      const liveOverride = liveDragSubs?.[i];
      const x = liveOverride ? liveOverride.x : baseX;
      const z = liveOverride ? liveOverride.z : baseZ;
      return { x, z, wM, hM, label: "SUB", index: i, id: s?.id, model: s?.model ?? null, orientation: orientation ?? null };
    });
  }, [frontSubs, roomW, liveDragSubs, frontSubsCfg]);
  // Front stage mode — drives whether FL/FR z-drag syncs the paired speaker.
  // Must match the commit logic in useElevationDragHandlers.
  const frontStageMode = useMemo(() => detectFrontStageMode(placedSpeakers), [placedSpeakers]);

  // Keep snap refs current on every render
  lcrSpeakersRef.current = lcrSpeakers;
  subItemsRef.current = subItems;
  tvCentreRef.current = tvVerticalCentreM;
  frontStageModeRef.current = frontStageMode;

  // Clash detection — recalculates live (also during drag via lcrSpeakers/subItems reactivity)
  const clashes = useMemo(() => {
    const T = 0.05; // 50 mm threshold
    const items = [
      ...lcrSpeakers.map(s => ({
        label: s.label || s.role,
        xMin: s.x - s.wM / 2, xMax: s.x + s.wM / 2,
        zMin: s.z - s.hM / 2, zMax: s.z + s.hM / 2,
      })),
      ...subItems.map(s => ({
        label: s.label || 'SUB',
        xMin: s.x - s.wM / 2, xMax: s.x + s.wM / 2,
        zMin: s.z - s.hM / 2, zMax: s.z + s.hM / 2,
      })),
    ].filter(it => it.xMin != null && it.zMin != null);
    const pairs = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        const gapX = Math.max(0, Math.max(a.xMin, b.xMin) - Math.min(a.xMax, b.xMax));
        const gapZ = Math.max(0, Math.max(a.zMin, b.zMin) - Math.min(a.zMax, b.zMax));
        if (gapX === 0 && gapZ === 0) pairs.push(`${a.label} and ${b.label}`);
      }
    }
    return pairs;
  }, [lcrSpeakers, subItems]);

  // Screen bounding box in SVG px — for annotation collision detection
  const screenBoxSvg = useMemo(() => {
    const oW = (overallW / roomW) * drawW;
    const oH = (overallH / roomH) * drawH;
    const ox = rx(screenCenterX) - oW / 2;
    const oy = ry(screenFloorM + screenData.h + borderM);
    return { left: ox, top: oy, right: ox + oW, bottom: oy + oH };
  }, [overallW, overallH, roomW, roomH, drawW, drawH, screenCenterX, screenFloorM, screenData, borderM]);

  // All speaker/sub bounding boxes — for annotation collision detection
  const allSpeakerBoxes = useMemo(() => {
    const lcr = lcrSpeakers.map((spk, i) => {
      // The annotation collision box must match the drawn box, so it reads the
      // SAME edge-to-edge authority the drawing reads: a normalised/edge-to-edge
      // face icon is drawn at the cabinet's true height, while a padded legacy
      // icon keeps the long-standing vertical inflation.
      const hMult = isFrontSpeakerEdgeToEdge(spk.modelKey, spk.cabinetLengthMm) ? 1.0 : 1.20;
      const cx = rx(spk.x);
      const cy = ry(spk.z);
      const sw = Math.max(12, (spk.wM / roomW) * drawW);
      const sh = Math.max(12, (spk.hM / roomH) * drawH * hMult);
      return { id: `lcr-${i}`, box: speakerBBox(cx, cy, sw, sh) };
    });
    const subs = subItems.map((sub, i) => {
      const cx = rx(sub.x);
      const cy = ry(sub.z);
      const sw = Math.max(12, (sub.wM / roomW) * drawW);
      const sh = Math.max(12, (sub.hM / roomH) * drawH);
      return { id: `sub-${i}`, box: speakerBBox(cx, cy, sw, sh) };
    });
    return [...lcr, ...subs];
  }, [lcrSpeakers, subItems, roomW, roomH, drawW, drawH]);

  const roomBounds = { left: offsetX, right: offsetX + drawW, top: offsetY, bottom: offsetY + drawH };

  // Neighbouring speakers and the screen, mapped into container pixels, so the
  // information card can prefer empty space and avoid sitting over a neighbour.
  const speakerInfoExclusions = useCallback((exceptId) => {
    const svgEl = svgRef.current;
    const containerEl = wrapRef.current;
    if (!svgEl || !containerEl) return [];
    const svgRect = svgEl.getBoundingClientRect();
    const containerRect = containerEl.getBoundingClientRect();
    const boxes = (allSpeakerBoxes || [])
      .filter((b) => b.id !== exceptId)
      .map((b) => scaleSvgBoxToContainer(b.box, svgRect, containerRect, SVG_W))
      .filter(Boolean);
    const screenBox = scaleSvgBoxToContainer(screenBoxSvg, svgRect, containerRect, SVG_W);
    if (screenBox) boxes.push(screenBox);
    return boxes;
  }, [allSpeakerBoxes, screenBoxSvg]);

  // Projector element from roomElements
  const projectorEl = useMemo(() => {
    if (!Array.isArray(roomElements)) return null;
    return roomElements.find(el => el?.type === 'projector') || null;
  }, [roomElements]);

  // Riser element from roomElements
  const riserEl = useMemo(() => {
    if (!Array.isArray(roomElements)) return null;
    return roomElements.find(el => el?.type === 'riser') || null;
  }, [roomElements]);

  // Engineering drawing palette — premium technical style
  const ROOM_FILL = "#F4F3F0";
  const ROOM_STROKE = "#B0AEA8";  // lighter grey, less dominant
  const SCREEN_FILL = "#2C2C2C";
  const SCREEN_STROKE = "#1a1a1a";
  // The acoustically transparent screen surface: a barely-there translucent wash
  // (5–8 %), so every loudspeaker and subwoofer behind the screen reads clearly
  // through it. The dark frame identifies the screen; the surface only hints at
  // it, and never conceals the equipment. A TV keeps its opaque picture surface
  // and never uses this fill. Drawing only — no screen setting, transmission loss
  // or calculation is affected.
  const AT_SCREEN_SURFACE_FILL = "rgba(214,217,214,0.06)";
  const SPEAKER_FILL = "#213428";
  const SPEAKER_STROKE = "#152420";
  const SUB_FILL = "#4A3B30";      // darker than before for contrast
  const SUB_STROKE = "#2E241D";
  const FLOOR_COLOR = "#8C8880";   // construction floor line
  const LABEL_COLOR = "#4A4540";
  const DIM_COLOR = "#9B9890";
  const PROJ_FILL = "#3E4349";
  const RISER_FILL = "rgba(180,170,160,0.18)";
  const RISER_STROKE = "#9B9890";

  /**
   * drawSpeakerFront — one loudspeaker in the XZ front-elevation plane. It is
   * the single rendering path for the LCR speakers and the front subwoofers; the
   * renderer itself lives in its own module (front/FrontSpeakerArt) so this
   * drawing file stays a manageable size, and every value it needs is handed to
   * it here.
   */
  const drawSpeakerFront = (opts) => drawFrontSpeakerArt(opts, {
    rx,
    ry,
    roomW,
    drawW,
    screenCenterX,
    overallW,
    screen,
    labelColor: LABEL_COLOR,
  });

  return (
    <div ref={wrapRef} style={{ position: "relative", width: "100%", padding: 16, background: "#F8F8F7", boxSizing: "border-box" }}>
      {/* Responsive wrapper: aspect-ratio drives height from available width */}
      <div ref={drawingRef} style={{ width: "100%", aspectRatio: `${SVG_W} / ${SVG_H}` }}>
      <svg
        ref={svgRef}
        width="100%"
        height="100%"
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        preserveAspectRatio="xMidYMid meet"
      >
        {/* Title */}
        <text x={offsetX + drawW / 2} y={14} textAnchor="middle" fontSize={10} fontWeight={600} fill={LABEL_COLOR} letterSpacing="0.06em">
          FRONT ELEVATION
        </text>

        {/* Room rectangle — lighter stroke, thinner */}
        <rect
          x={offsetX}
          y={offsetY}
          width={drawW}
          height={drawH}
          fill={ROOM_FILL}
          stroke={ROOM_STROKE}
          strokeWidth={0.8}
        />

        {/* Floor construction line */}
        <line
          x1={offsetX - 6}
          y1={offsetY + drawH}
          x2={offsetX + drawW + 6}
          y2={offsetY + drawH}
          stroke={FLOOR_COLOR}
          strokeWidth={2}
          strokeLinecap="square"
        />
        {/* Floor hatch marks (engineering convention) */}
        {Array.from({ length: Math.floor(drawW / 14) + 1 }, (_, i) => (
          <line
            key={`hatch-${i}`}
            x1={offsetX + i * 14}
            y1={offsetY + drawH}
            x2={offsetX + i * 14 - 6}
            y2={offsetY + drawH + 7}
            stroke={FLOOR_COLOR}
            strokeWidth={0.7}
            opacity={0.55}
          />
        ))}

        {/* Dimension: room width */}
        <line x1={offsetX} y1={offsetY - 10} x2={offsetX + drawW} y2={offsetY - 10} stroke={DIM_COLOR} strokeWidth={0.8} />
        <line x1={offsetX} y1={offsetY - 14} x2={offsetX} y2={offsetY - 6} stroke={DIM_COLOR} strokeWidth={0.8} />
        <line x1={offsetX + drawW} y1={offsetY - 14} x2={offsetX + drawW} y2={offsetY - 6} stroke={DIM_COLOR} strokeWidth={0.8} />
        <text x={offsetX + drawW / 2} y={offsetY - 13} textAnchor="middle" fontSize={9} fill={DIM_COLOR}>
          {roomW.toFixed(2)}m
        </text>

        {/* Dimension: room height (rotated left side) */}
        <line x1={offsetX - 10} y1={offsetY} x2={offsetX - 10} y2={offsetY + drawH} stroke={DIM_COLOR} strokeWidth={0.8} />
        <line x1={offsetX - 14} y1={offsetY} x2={offsetX - 6} y2={offsetY} stroke={DIM_COLOR} strokeWidth={0.8} />
        <line x1={offsetX - 14} y1={offsetY + drawH} x2={offsetX - 6} y2={offsetY + drawH} stroke={DIM_COLOR} strokeWidth={0.8} />
        <text
          x={offsetX - 18}
          y={offsetY + drawH / 2}
          textAnchor="middle"
          fontSize={9}
          fill={DIM_COLOR}
          transform={`rotate(-90, ${offsetX - 18}, ${offsetY + drawH / 2})`}
        >
          {roomH.toFixed(2)}m
        </text>



        {/* ── drawSpeakerFront ─────────────────────────────────────────────────
           Internal helper: renders a single speaker in the XZ (front elevation)
           plane. rect for rectangular models, circle for round models.
           Designed to be the single rendering path for all front-stage speakers,
           ready to accept product SVG art in future without changing call sites.
           ──────────────────────────────────────────────────────────────────── */}

        {/* Riser outline if element exists */}
        {riserEl && (() => {
          const rW_m = Number(riserEl.length_m) || Number(riserEl.width) || roomW * 0.6;
          const rH_m = Number(riserEl.height_m) || 0.20;
          const rX_m = Number(riserEl.pos_m) || (roomW / 2 - rW_m / 2);
          const rPx_w = (rW_m / roomW) * drawW;
          const rPx_h = (rH_m / roomH) * drawH;
          return (
            <g opacity={0.9}>
              <rect
                x={rx(rX_m)}
                y={ry(rH_m)}
                width={rPx_w}
                height={rPx_h}
                fill={RISER_FILL}
                stroke={RISER_STROKE}
                strokeWidth={0.8}
                strokeDasharray="3 2"
              />
              <text x={rx(rX_m + rW_m / 2)} y={ry(rH_m) - 3} textAnchor="middle" fontSize={7} fill={DIM_COLOR} letterSpacing="0.05em">
                RISER
              </text>
            </g>
          );
        })()}

        {/* TV vertical centre guide — appears only during FL/FR drag in TV mode */}
        {tvGuide !== null && tvVerticalCentreM !== null && (() => {
          const guideY = ry(tvVerticalCentreM);
          const isSnapped = tvGuide.snapped;
          const guideColor = isSnapped ? '#10B981' : '#9B9890';
          return (
            <g key="tv-centre-guide" style={{ pointerEvents: 'none' }}>
              <line
                x1={offsetX} y1={guideY} x2={offsetX + drawW} y2={guideY}
                stroke={guideColor}
                strokeWidth={isSnapped ? 1.5 : 0.9}
                strokeDasharray={isSnapped ? '6 3' : '4 3'}
                opacity={0.9}
              />
              {isSnapped && (
                <g>
                  <rect x={offsetX + drawW / 2 - 56} y={guideY - 9} width={112} height={14} fill={guideColor} rx={2} />
                  <text x={offsetX + drawW / 2} y={guideY + 1} textAnchor="middle" fontSize={8} fill="white" fontWeight={700} letterSpacing="0.06em">
                    Aligned to TV Centre
                  </text>
                </g>
              )}
            </g>
          );
        })()}

        {/* LCR Speakers — via drawSpeakerFront helper */}
        {(Array.isArray(lcrSpeakers) ? lcrSpeakers : []).map((spk, idx) => {
          // The cabinet box height follows the SAME edge-to-edge authority the
          // face icon's own crop uses (frontSpeakerArtworkSizing). A normalised
          // (page-cropped) artwork — every Q/Evolve/C model — or a vector face
          // icon fills its box edge-to-edge at the cabinet's true physical
          // height, so the box is the true 270 × 370 mm footprint and the crop
          // fills it with no letterbox. Only a padded legacy icon keeps the
          // long-standing vertical inflation, and there are none in the current
          // catalogue. This replaces a stale c4-1/c-1 string check that left every
          // other cropped icon drawn inside an over-tall box, letterboxed with a
          // band of white backing above and below the cabinet.
          const isEdgeToEdgeSpk = isFrontSpeakerEdgeToEdge(spk.modelKey, spk.cabinetLengthMm);
          const hMultiplier = isEdgeToEdgeSpk ? 1.0 : 1.20;
          const spkCx = rx(spk.x);
          const spkCy = ry(spk.z);
          const spkSw = Math.max(12, (spk.wM / roomW) * drawW);
          const spkSh = Math.max(12, (spk.hM / roomH) * drawH * hMultiplier);
          const heightCm = Number.isFinite(spk.z) ? Math.round(spk.z * 100) : null;
          const wCm = Number.isFinite(spk.wM) ? Math.round(spk.wM * 100) : null;
          const hCm = Number.isFinite(spk.hM) ? Math.round(spk.hM * 100) : null;
          const heightLabel = heightCm !== null ? `H${heightCm}cm` : '';
          const sizeLabel = (wCm !== null && hCm !== null) ? `${wCm}×${hCm}cm` : '';
          const otherBoxes = allSpeakerBoxes.filter(b => b.id !== `lcr-${idx}`).map(b => b.box);
          const annotation = computeSpeakerAnnotation({
            speaker: { cx: spkCx, cy: spkCy, sw: spkSw, sh: spkSh, role: spk.role, label: spk.label },
            screen: screenBoxSvg,
            roomBounds,
            otherSpeakers: otherBoxes,
            heightLabel,
            sizeLabel,
          });
          return (
            <g
              key={spk.role}
              {...speakerInfo.bind(() => ({
                ...buildSpeakerInfo({
                  role: spk.role,
                  model: spk.model,
                  acousticCentreZ_m: spk.z,
                  cabinetWidth_m: spk.wM,
                  cabinetHeight_m: spk.hM,
                  orientation: spk.orientation,
                }),
                exclusions: speakerInfoExclusions(`lcr-${idx}`),
              }))}
            >
              {drawSpeakerFront({
                key: spk.role + '-body',
                cx: spkCx,
                cy: spkCy,
                sw: spkSw,
                sh: spkSh,
                isRound: spk.round === true,
                fill: SPEAKER_FILL,
                stroke: SPEAKER_STROKE,
                label: spk.label,
                zM: spk.z,
                modelKey: spk.modelKey ?? "",
                tvPresetKey: tvPresetKey,
                // A vertically mounted centre cabinet draws its face rotated.
                vertical: spk.vertical === true,
                // The installed cabinet variant decides which artwork is drawn.
                cabinetLengthMm: spk.cabinetLengthMm ?? null,
                // Moving right now: the label is the identification, green.
                labelHighlighted: litRoles.has(spk.role),
                labelY: annotation.label.y,
                // FL/FC/FR keep their existing drag behaviour; a dual-centre
                // cabinet is draggable by its own role (FCL / FCR), so its
                // automatic position can always be adjusted by hand.
                onPointerDown: (onLcrSpeakerMoved && (canonFront(spk.role) || isCentreCabinetRole(spk.role)))
                  ? lcrSubDrag.bindPointerDown({ role: spk.role, speakerMX: spk.x, speakerMZ: spk.z, axisLocked: null })
                  : undefined,
                pointerHandlers: lcrSubDrag.elementHandlers,
              })}
              {/* Height and cabinet dimensions are no longer drawn permanently:
                  they are read on hover or tap in the speaker information card. */}
            </g>
          );
        })}

        {/* Front subwoofers — via drawSpeakerFront helper */}
        {(Array.isArray(subItems) ? subItems : []).map((sub, i) => {
          const subCx = rx(sub.x);
          const subCy = ry(sub.z);
          const subSw = Math.max(12, (sub.wM / roomW) * drawW);
          const subSh = Math.max(12, (sub.hM / roomH) * drawH);
          const subHCm = Number.isFinite(sub.z) ? Math.round(sub.z * 100) : null;
          const subWCm = Number.isFinite(sub.wM) ? Math.round(sub.wM * 100) : null;
          const subDimCm = Number.isFinite(sub.hM) ? Math.round(sub.hM * 100) : null;
          const heightLabel = subHCm !== null ? `H${subHCm}cm` : '';
          const sizeLabel = (subWCm !== null && subDimCm !== null) ? `${subWCm}×${subDimCm}cm` : '';
          const otherBoxes = allSpeakerBoxes.filter(b => b.id !== `sub-${i}`).map(b => b.box);
          const annotation = computeSpeakerAnnotation({
            speaker: { cx: subCx, cy: subCy, sw: subSw, sh: subSh, role: 'SUB', label: sub.label },
            screen: screenBoxSvg,
            roomBounds,
            otherSpeakers: otherBoxes,
            heightLabel,
            sizeLabel,
          });
          return (
            <g
              key={`sub-${i}`}
              {...speakerInfo.bind(() => ({
                ...buildSpeakerInfo({
                  role: sub.label,
                  model: sub.model,
                  acousticCentreZ_m: sub.z,
                  cabinetWidth_m: sub.wM,
                  cabinetHeight_m: sub.hM,
                  orientation: sub.orientation,
                }),
                exclusions: speakerInfoExclusions(`sub-${i}`),
              }))}
            >
              {drawSpeakerFront({
                key: `sub-${i}-body`,
                cx: subCx,
                cy: subCy,
                sw: subSw,
                sh: subSh,
                isRound: false,
                fill: "#fff",
                stroke: "#4A4540",
                label: sub.label,
                zM: sub.z,
                labelInsideBox: true,
                onPointerDown: onFrontSubMoved ? lcrSubDrag.bindPointerDown({ type: 'sub', subIndex: i, subId: sub.id, speakerMX: sub.x, speakerMZ: sub.z, axisLocked: null }) : undefined,
                pointerHandlers: lcrSubDrag.elementHandlers,
              })}
              {/* Dimensions are read on hover or tap instead of being drawn. */}
            </g>
          );
        })}

        {/* Screen, drawn in two layers.
            MIDDLE LAYER: the viewable surface, drawn after the loudspeaker and
            subwoofer layers so it sits in front of them. An acoustically
            transparent screen is a light translucent tint, so the cabinets
            behind it remain visible (and hoverable). A TV is opaque: its picture
            surface is solid, so nothing is drawn through it.
            FRONT LAYER: the frame / border, drawn last as an opaque band, so the
            frame sits in front of every cabinet and no speaker or subwoofer
            graphic can break through the screen perimeter. */}
        <FrontScreenLayer
          overallW={overallW}
          overallH={overallH}
          screenData={screenData}
          borderM={borderM}
          screenCenterX={screenCenterX}
          screenFloorM={screenFloorM}
          roomW={roomW}
          roomH={roomH}
          drawW={drawW}
          drawH={drawH}
          offsetX={offsetX}
          offsetY={offsetY}
          rx={rx}
          ry={ry}
          isTV={isTV}
          surfaceFill={AT_SCREEN_SURFACE_FILL}
          frameColor={SCREEN_STROKE}
          dragging={screenDragging}
          dragEnabled={!!onScreenHeightFromFloorChange}
          onPointerDown={handleScreenPointerDown}
          pointerHandlers={screenDrag.elementHandlers}
        />

        {/* Projector element if present */}
        {projectorEl && (() => {
          const pX_m = Number.isFinite(Number(projectorEl.x_lens_m)) ? Number(projectorEl.x_lens_m) : (roomW / 2);
          const pZ_m = Number.isFinite(Number(projectorEl.z_lens_m)) ? Number(projectorEl.z_lens_m) : (roomH - 0.3);
          const pW_m = Number(projectorEl.body_width_m) || 0.35;
          const pD_m = Number(projectorEl.body_depth_m) || 0.25;
          const pW_px = Math.max(16, (pW_m / roomW) * drawW);
          const pD_px = Math.max(10, (pD_m / roomH) * drawH);
          const pX_px = rx(pX_m) - pW_px / 2;
          const pY_px = ry(pZ_m) - pD_px / 2;
          return (
            <g opacity={0.88}>
              <rect x={pX_px} y={pY_px} width={pW_px} height={pD_px} fill={PROJ_FILL} stroke="#222" strokeWidth={1} rx={2} />
              {/* Lens circle */}
              <circle cx={rx(pX_m)} cy={ry(pZ_m)} r={Math.max(3, pD_px * 0.28)} fill="#888" stroke="#555" strokeWidth={0.8} />
              <text x={rx(pX_m)} y={pY_px - 4} textAnchor="middle" fontSize={8} fill={DIM_COLOR} letterSpacing="0.05em">
                PROJ
              </text>
            </g>
          );
        })()}

        {/* Vertical alignment guide — visible only during vertical LCR drag, within 5 cm */}
        {alignGuide && (() => {
          const fc = lcrSpeakers.find(s => s.role === 'FC');
          const fl = lcrSpeakers.find(s => s.role === 'FL');
          if (!fc || !fl) return null;
          const isDraggingFC = alignGuide.draggingRole === 'FC';
          const fcZ = isDraggingFC ? alignGuide.liveZ : fc.z;
          const lrZ = (!isDraggingFC) ? alignGuide.liveZ : fl.z;
          const diffM = fcZ - lrZ; // positive = FC is higher than L/R
          if (Math.abs(diffM) > 0.05) return null; // outside 5 cm threshold — hide guide
          const diffCm = Math.round(diffM * 100);
          const isAligned = diffCm === 0;
          const fcY = ry(fcZ);
          const lrY = ry(lrZ);
          const x1 = offsetX + 8;
          const x2 = offsetX + drawW - 8;
          const midX = offsetX + drawW / 2;
          const labelY = (fcY + lrY) / 2;
          const guideColor = isAligned ? '#F59E0B' : '#6B7280';
          const label = isAligned ? 'Aligned' : diffCm > 0 ? `FC ${Math.abs(diffCm)} cm above` : `FC ${Math.abs(diffCm)} cm below`;
          return (
            <g key="align-guide" opacity={0.88}>
              {/* Guide line at L/R height */}
              <line x1={x1} y1={lrY} x2={x2} y2={lrY}
                stroke={guideColor} strokeWidth={isAligned ? 1.5 : 0.9}
                strokeDasharray={isAligned ? '5 2' : '4 3'} />
              {/* Guide line at FC height (only when not aligned) */}
              {!isAligned && (
                <line x1={x1} y1={fcY} x2={x2} y2={fcY}
                  stroke={guideColor} strokeWidth={0.9} strokeDasharray="4 3" />
              )}
              {/* Vertical callout between the two lines */}
              {!isAligned && (
                <line x1={midX} y1={Math.min(fcY, lrY)} x2={midX} y2={Math.max(fcY, lrY)}
                  stroke={guideColor} strokeWidth={0.8} />
              )}
              {/* Label background + text */}
              <rect x={midX - 32} y={labelY - 8} width={64} height={13} fill="white" opacity={0.9} rx={2} />
              <text x={midX} y={labelY + 2} textAnchor="middle" fontSize={8}
                fill={guideColor} fontWeight={isAligned ? 700 : 500}>{label}</text>
            </g>
          );
        })()}

        {/* Magnetic snap guide — visible only during active snap */}
        {activeSnap && (() => {
          const SNAP_COLOR = '#10B981';
          const drag = lcrSubDrag.dragRef.current;
          const dragRole = drag?.role;
          const isDragSub = drag?.type === 'sub';
          const draggedSpk = lcrSpeakers.find(s => s.role === dragRole);
          const draggedSub = isDragSub ? (subItems[drag?.subIndex] ?? null) : null;
          const sx = draggedSpk ? rx(draggedSpk.x) : (draggedSub ? rx(draggedSub.x) : offsetX + drawW / 2);
          const sz = draggedSpk ? ry(draggedSpk.z) : (draggedSub ? ry(draggedSub.z) : offsetY + drawH / 2);
          // AFF: bottom of the dragged cabinet at the snapped position
          const draggedItem = draggedSpk ?? draggedSub;
          const snapZCentre = activeSnap.axis === 'z' ? activeSnap.value : (draggedItem?.z ?? 0);
          const affText = `${snapZCentre.toFixed(2)}m AFF`;
          return (
            <g key="snap-guide" opacity={0.85}>
              {activeSnap.axis === 'x' && (
                <line x1={rx(activeSnap.value)} y1={offsetY} x2={rx(activeSnap.value)} y2={offsetY + drawH}
                  stroke={SNAP_COLOR} strokeWidth={1.2} strokeDasharray="6 3" />
              )}
              {activeSnap.axis === 'z' && (
                <line x1={offsetX} y1={ry(activeSnap.value)} x2={offsetX + drawW} y2={ry(activeSnap.value)}
                  stroke={SNAP_COLOR} strokeWidth={1.2} strokeDasharray="6 3" />
              )}
              <rect x={sx + 7} y={sz - 8} width={44} height={23} fill={SNAP_COLOR} rx={2} />
              <text x={sx + 29} y={sz + 2} textAnchor="middle" fontSize={7} fill="white" fontWeight={700} letterSpacing="0.06em">SNAP</text>
              <text x={sx + 29} y={sz + 13} textAnchor="middle" fontSize={6.5} fill="white" fontWeight={600}>{affText}</text>
            </g>
          );
        })()}

        {/* Centre height AFF badge — visible during any vertical drag (non-snap) */}
        {alignGuide && (() => {
          const spk = lcrSpeakers.find(s => s.role === alignGuide.draggingRole);
          if (!spk) return null;
          const affZ = alignGuide.liveZ;
          const px = rx(spk.x);
          const pz = ry(affZ);
          return (
            <g key="aff-badge" opacity={0.92}>
              <rect x={px - 26} y={pz - 19} width={52} height={14} fill="#213428" rx={2} />
              <text x={px} y={pz - 8} textAnchor="middle" fontSize={7.5} fill="white" fontWeight={700} letterSpacing="0.04em">
                {affZ.toFixed(2)}m AFF
              </text>
            </g>
          );
        })()}

        {/* Clash warning — amber popup when objects are within 50 mm */}
        {clashes.length > 0 && (() => {
          const warnW = 162;
          const warnH = 28 + clashes.length * 13;
          const wx = offsetX + drawW - warnW - 6;
          const wy = offsetY + 6;
          return (
            <g key="clash-warning" style={{ pointerEvents: 'none' }}>
              <rect x={wx} y={wy} width={warnW} height={warnH} rx={4}
                fill="#FFFBEB" stroke="#F59E0B" strokeWidth={1.2} />
              <text x={wx + warnW / 2} y={wy + 13} textAnchor="middle" fontSize={8} fill="#92400E" fontWeight={700}>
                ⚠ Speaker/subwoofer clash detected
              </text>
              {clashes.map((pair, ci) => (
                <text key={ci} x={wx + warnW / 2} y={wy + 24 + ci * 13} textAnchor="middle" fontSize={7} fill="#78350F">
                  {pair}
                </text>
              ))}
            </g>
          );
        })()}

        {/* Empty state hint */}
        {lcrSpeakers.length === 0 && frontSubs.length === 0 && (
          <text x={offsetX + drawW / 2} y={offsetY + drawH / 2} textAnchor="middle" fontSize={11} fill={DIM_COLOR}>
            Add speakers in the Controls panel
          </text>
        )}
      </svg>
      </div>

      {/* Speaker information card — anchored to the hovered or tapped speaker,
          outside the SVG so the drawing can never clip it. */}
      <SpeakerInfoTooltip
        visible={speakerInfo.visible}
        title={speakerInfo.info?.title}
        lines={speakerInfo.info?.lines}
        anchor={speakerInfo.anchor}
        bounds={speakerInfo.bounds}
        exclusions={speakerInfo.info?.exclusions}
      />
    </div>
  );
}