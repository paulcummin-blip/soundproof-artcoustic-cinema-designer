import { subwooferCabinetHalfExtents } from "@/components/room/rv/utils/subwooferCabinetFootprint";
import React, { useMemo } from "react";
import { Minus, Plus } from "lucide-react";
import { hasPos } from "@/components/room/rv/RenderPrimitives";
import RvMeasureLayer from "@/components/room/rv/render/RvMeasureLayer";
import RvSpeakerLayer from "@/components/room/rv/render/RvSpeakerLayer";
import SvgDefs from "@/components/room/SvgDefs";
import RvZoomGroup from "@/components/room/rv/render/RvZoomGroup";
import { rvZoomTransform } from "@/components/room/rv/utils/rvPointerToRoom";
import { buildLiveSpeakerPositionMap, applyLiveSpeakerPositions } from "@/components/room/rv/utils/liveSpeakerPositions";
import RvRoomBaseLayers from "@/components/room/rv/render/RvRoomBaseLayers";
import RvBaffleAndScreen from "@/components/room/rv/render/RvBaffleAndScreen";
import RvZonesAndOverlays from "@/components/room/rv/render/RvZonesAndOverlays";
import RvDolbyZones from "@/components/room/rv/render/RvDolbyZones";
import useBassSeatingGuide from '@/components/room/bass/seatingGuide/useBassSeatingGuide';
import BassGuideLegend from '@/components/room/rv/render/BassGuideLegend';
import PreliminaryQuantity from '@/components/room/rv/render/PreliminaryQuantity';
import PreliminarySources from '@/components/room/rv/render/PreliminarySources';
import RvModalZonesOverlay from "@/components/room/rv/render/RvModalZonesOverlay";
import RvRoomElementsLayer from "@/components/room/rv/render/RvRoomElementsLayer";
import RvCustomWallLayer from "@/components/room/rv/render/RvCustomWallLayer";
import RvMlpRuler from "@/components/room/rv/render/RvMlpRuler";
import RvRp22AnglesOverlay from "@/components/room/rv/render/RvRp22AnglesOverlay";
import SpeakerPositionsOverlay from "@/components/room/overlays/SpeakerPositionsOverlay";
import RvSeatLayer from "@/components/room/rv/render/RvSeatLayer";
import PlanMessages from "@/components/room/PlanMessages";
import RvSeatHudLayer from "@/components/room/rv/render/RvSeatHudLayer";
import SpeakerInfoTooltip from "@/components/room/speakerInfo/SpeakerInfoTooltip";
import { LiveImpactPreview } from "@/components/room/LiveImpactPreview";
import SeatingDragImpactCard from "@/components/room/SeatingDragImpactCard";
import RvRoomElementDragDims from "@/components/room/rv/render/RvRoomElementDragDims";
import RvMlpDragDims from "@/components/room/rv/render/RvMlpDragDims";
import RvSeatDimensions from "@/components/room/rv/render/RvSeatDimensions";
import RvProjectorDragDims from "@/components/room/rv/render/RvProjectorDragDims";
import RvProjectorThrowWarning from "@/components/room/rv/render/RvProjectorThrowWarning";
import RvSubSymmetryGuide from "@/components/room/rv/render/RvSubSymmetryGuide";
import RvSubOpposingAlignmentGuide from "@/components/room/rv/render/RvSubOpposingAlignmentGuide";
import RvSubCoordinateGuide from "@/components/room/rv/render/RvSubCoordinateGuide";
import { getSubRotationDeg } from "@/components/room/rv/utils/subWallOrientation";

export default function RvPlanCanvas({
  measureMode = false,
  svgRef,
  planBoundsRef,
  rvWrapRef,
  aspect,
  handlePlanPointerDown,
  lastPointerRef,
  onResetView,
  onZoomIn,
  onZoomOut,
  showResetView,
  canvasStyle,
  svgWSafe,
  svgHSafe,
  idsGrid,
  idsClip,
  ids,
  scale,
  svgW,
  svgH,
  handleMouseMove,
  handleMouseUp,
  handleSvgMouseDown,
  roomRect,
  placedSpeakers,
  getCanonicalRole,
  dolbyLayout,
  onPanPointerDown,
  onPanPointerMove,
  onPanPointerUp,
  isPanning,
  zoom,
  panX,
  panY,
  viewOffsetPx,
  widthM,
  lengthM,
  heightM,
  meterToCanvasX,
  meterToCanvasY,
  toPx,
  exportMode,
  speakerPositionsView,
  overlaysForRendering,
  SPEAKER_PLAN_SIDE_GUTTER_PX,
  TOP_GUTTER_PX,
  SPEAKER_PLAN_TOP_GUTTER_PX,
  BOTTOM_GUTTER_PX,
  SPEAKER_PLAN_BOTTOM_GUTTER_PX,
  screen,
  actualScreenFrontY,
  showBaffle,
  showScreen,
  SCREEN_THICKNESS_M,
  screenFrontPlaneM,
  screenPlaneMode,
  keepLcrCentres,
  mlp,
  mlpPoint,
  seatingPositions,
  augmentedZones,
  getModelDimsM,
  WALL_BUFFER_M,

  overheadZones,
  p9Corridors,
  dragging,
  draggedItemId,
  frontWideZones,
  hasRoomRect,
  ZoneComponents,
  getDolbyZoneSpecs,
  arcPathForBand,
  roomElements,
  getSpeakerVisibility,
  appState,
  rolesForLayout,
  showMlpRuler,

  draftFrontSubsRef,
  draftRearSubsRef,
  frontSubs,
  rearSubs,
  frontSubsCfg,
  rearSubsCfg,
  showRoomModesOverlay, modeRange,
  showThrowDistance,
  handleMouseDown,

  rowFrontWallLabelSeatIds,
  rowDistanceLabelSeatIds,
  _overlays,
  hudPinnedSeatId,
  handleSeatMouseEnter,
  handleSeatMouseLeave,
  handleSeatClick,
  // Seat press-and-hold gesture surface (interactive plan only)
  seatGesture,
  selectedSeatId,
  dimensionSeatId,
  // Dimensions mode: the active seat's three measurements (null when inactive).
  seatDimensions,
  clampMlpY,
  MLPMarker,
  overheadIconElements,
  effectiveHoveredSeat,
  visiblePlanSpeakers,
  floorDeg,
  dragWarning,
  tooltip,
  hoveredSpeaker,

  tooltipData,
  hudDynamicStyle,
  onHudHeaderMouseDown,
  onHudClose,
  hudElRef,
  setHudHiddenWhenPinned,
  hudHiddenWhenPinned,
  isHudPinned,
  speakerTooltip,
  hudPosition,  // resolved canvas-pixel position of the HUD card (dragged or seat-relative)
  subDragTick,  // incremented on every sub draft update — forces re-read of draft refs
  subSnapState,  // drag-time symmetry snap guide state (null when inactive)
  lastValidDraftFrontSubs,
  lastValidDraftRearSubs,
  // Seat draft (transient positions during seat drag)
  draftSeatsRef,
  seatDragTick,
  // Speaker draft (transient positions during speaker drag)
  draftSpeakersRef,
  speakerDragTick,
  // Canonical live draft lookup owned by the parent — the single effective
  // speaker position source used by the visual, overlays, angles and HUD.
  liveSpeakerPositions,
  // Speaker layer props
  aimAtMLP,
  aimFrontWidesAtMLP,
  aimSideSurroundsAtMLP,
  aimRearSurroundsAtMLP,
  lcrAngleInfo,
  bedLayerSpeakerMouseDownHandler,
  onSpeakerAimToggle,
  handleIconEnter,
  handleIconMove,
  handleIconLeave,
  handleIconClick,
  dragImpact,
  onAcceptBaseline,
  onDismissCard,
  isPostDrag = false,
  roomElementDragInfo,
  projectorDragInfo,
  customWallSelectedId,
  onSelectCustomWall,
  customWallSnapIndicators,
  projectorThrowWarning,
  mlpDragInfo,
  dragType,
  mlpGrabbed,
  isSeatSnapping = false,
  liveImpactMode = "summary",
}) {
  // Hoisted here (component body) so useMemo follows Rules of Hooks.
  // subDragTick is a dependency so every drag tick forces re-read of the mutated draft refs.
  // Three-tier priority: active draft > held last-valid draft > committed state
  const frontLive = useMemo(() => {
    let subs;
    if (dragging && Array.isArray(draftFrontSubsRef.current)) {
      subs = draftFrontSubsRef.current;
    } else if (lastValidDraftFrontSubs) {
      // Hold the last valid draft position until useSubwooferSync has caught up
      // (cleared by areSubsEffectivelyEqual in RoomVisualisation once frontSubs matches)
      subs = lastValidDraftFrontSubs;
    } else if (Array.isArray(frontSubs) && frontSubs.length > 0) {
      subs = frontSubs;
    } else {
      subs = frontSubs;
    }
    // Enrich with orientation from frontSubsCfg; preserve each sub's own model
    // (CFG model is fallback only — never collapse mixed models).
    return Array.isArray(subs) ? subs.map(sub => ({
      ...sub,
      model: sub.model || frontSubsCfg?.model,
      orientation: frontSubsCfg?.orientation ?? "vertical"
    })) : subs;
  }, [dragging, draftFrontSubsRef, lastValidDraftFrontSubs, frontSubs, frontSubsCfg, subDragTick]);

  const rearLive = useMemo(() => {
    let subs;
    if (dragging && Array.isArray(draftRearSubsRef.current)) {
      subs = draftRearSubsRef.current;
    } else if (lastValidDraftRearSubs) {
      // Hold the last valid draft position until useSubwooferSync has caught up
      subs = lastValidDraftRearSubs;
    } else if (Array.isArray(rearSubs) && rearSubs.length > 0) {
      subs = rearSubs;
    } else {
      subs = rearSubs;
    }
    // Enrich with orientation from rearSubsCfg; preserve each sub's own model
    // (CFG model is fallback only — never collapse mixed models).
    return Array.isArray(subs) ? subs.map(sub => ({
      ...sub,
      model: sub.model || rearSubsCfg?.model,
      orientation: rearSubsCfg?.orientation ?? "vertical"
    })) : subs;
  }, [dragging, draftRearSubsRef, lastValidDraftRearSubs, rearSubs, rearSubsCfg, subDragTick]);

  // Draft-aware seats: read from draftSeatsRef during drag, fall back to committed
  const seatsLive = useMemo(() => {
    if (dragging && Array.isArray(draftSeatsRef?.current)) {
      return draftSeatsRef.current;
    }
    return seatingPositions;
  }, [dragging, draftSeatsRef, seatingPositions, seatDragTick]);

  const guide = useBassSeatingGuide(showRoomModesOverlay && exportMode === 'default',
    appState, seatsLive, modeRange, dragging && dragType === 'sub', seatingPositions, screen);

  // Draft-aware speakers: ONE effective position source for the whole canvas.
  // The parent owns the live draft lookup; when it is not supplied (static /
  // export canvases) fall back to building it here from the draft ref.
  const liveById = liveSpeakerPositions !== undefined
    ? liveSpeakerPositions
    : buildLiveSpeakerPositionMap(draftSpeakersRef?.current, !!dragging);

  // Speakers actually drawn as icons, at their effective (live) positions
  const speakersLive = useMemo(
    () => applyLiveSpeakerPositions(visiblePlanSpeakers, liveById),
    [visiblePlanSpeakers, liveById]
  );

  // Every placed speaker at its effective (live) position — used by the overlays
  // that draw speaker-derived geometry (angle lines, labels, position readouts)
  const placedLive = useMemo(
    () => applyLiveSpeakerPositions(placedSpeakers, liveById),
    [placedSpeakers, liveById]
  );

  // C3.28B — overhead lateral compromise warning (uses canonical lateralMode metadata)
  const kind = dragImpact?.kind;
  const moving = dragImpact?.cardVisible && dragImpact.isActive && !measureMode;
  const previewGeometry = moving && dragImpact.inputs && ['speaker', 'seat', 'mlpMarker'].includes(kind);
  const ImpactCard = previewGeometry ? LiveImpactPreview : SeatingDragImpactCard;
  const movingItem = !moving ? null : kind === 'speaker'
    ? placedLive?.find(s => s.id === (draggedItemId ?? liveById?.keys().next().value))
    : kind === 'seat' ? seatsLive?.find(s => s.id === draggedItemId)
    : kind === 'sub' ? frontLive?.find((s,i) => (s.id || 'front-sub-'+i) === draggedItemId)
      || rearLive?.find((s,i) => (s.id || 'rear-sub-'+i) === draggedItemId)
    : kind === 'mlpMarker' ? mlpDragInfo : null;
  const overheadLateralMode = overheadZones?.lateralMode || null;
  const overheadWarningText =
    overheadLateralMode === "outer-seats-excluded"
      ? "Wide listening area. Outer seats are excluded from the overhead lateral placement guidance."
      : overheadLateralMode === "unavailable"
        ? "No valid RP22 lateral overhead placement zone is available within the current FL/FR span."
        : null;

  return (
    <div
      ref={(el) => {
        planBoundsRef.current = el;
        rvWrapRef.current = el;
      }}
      className="relative w-full h-full overflow-auto bg-gray-50 bass-plan-viewport"
      style={{
        aspectRatio: aspect,
        border: '1px solid #DCDBD6',
        borderRadius: '0px',
        backgroundColor: '#F8F8F7',
        cursor: 'default',
      }}
      onMouseMove={(e) => {
        lastPointerRef.current = { x: e.clientX, y: e.clientY };
      }}
      onTouchMove={(e) => {
        if (e.touches.length === 1) {
          lastPointerRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }
      }}
      // The plan's one dismissal decision is made when an interaction STARTS:
      // a press that belongs to a seat or to the Seat HUD keeps the selection,
      // a press that belongs to neither closes it. No click is read as a
      // click-away, so a release can never dismiss anything.
      onPointerDown={handlePlanPointerDown}
    >
      {/* Toolbar has been moved to the parent component's accordion */}

      {/* CANVAS WRAPPER (no tailwind) */}
      <div style={canvasStyle}>

        {/* ROOT SVG */}
        <svg
          ref={svgRef}
          viewBox={`0 0 ${svgWSafe} ${svgHSafe}`}
          preserveAspectRatio="xMidYMid meet"
          shapeRendering="geometricPrecision"
          style={{
            display: 'block',
            width: '100%',
            height: 'auto',
            background: '#F8F8F7',
            maxWidth: '100%',
            overflow: 'hidden',
            position: 'relative',
            zIndex: 1,
            touchAction: 'none',
          }}
          // Shared window pointer listeners own object movement and termination.
          // Background click-to-place remains separate from object dragging.
          onMouseDown={handleSvgMouseDown}
        >

          {!roomRect || !Number.isFinite(scale) ? (
            <text x="50%" y="50%" textAnchor="middle" fill="#777" fontSize="12">
              Loading plan…
            </text>
          ) : (
            <>
          {/* TEMP DEBUG: Surround Hydration State */}
          {globalThis.__B44_DEBUG_UI === true && (() => {
            const targets = ["SBL", "SBR", "LW", "RW"];
            const status = targets.map(role => {
              const spk = (placedSpeakers || []).find(s => getCanonicalRole(s?.role) === role);
              const exists = !!spk;
              const posValid = spk?.position && Number.isFinite(spk.position.x) && Number.isFinite(spk.position.y);
              const rawRole = spk?.role || "—";
              return `${role}: ${exists ? "yes" : "no"} pos:${posValid ? "yes" : "no"}${rawRole !== role ? ` (${rawRole})` : ""}`;
            }).join(" | ");
            
            return (
              <text
                x="12"
                y="36"
                fontSize="11"
                fill="#0066CC"
                fontFamily="monospace"
                style={{ pointerEvents: "none" }}
              >
                {dolbyLayout} → {status}
              </text>
            );
          })()}

          <SvgDefs ids={ids} scale={scale} svgW={svgW} svgH={svgH} />

          {/* ZOOM GROUP — CLIPPED TO VIEWPORT, WITH ZOOM-TO-CURSOR */}
          <RvZoomGroup
            idsClip={idsClip}
            panX={panX}
            panY={panY}
            viewOffsetPx={viewOffsetPx}
            zoom={zoom}
            roomRect={roomRect}
            isPanning={isPanning}
            onPanPointerDown={onPanPointerDown}
            onPanPointerMove={onPanPointerMove}
            onPanPointerUp={onPanPointerUp}
          >
            <RvRoomBaseLayers
              roomRect={roomRect}
              widthM={widthM}
              lengthM={lengthM}
              heightM={heightM}
              scale={scale}
              meterToCanvasX={meterToCanvasX}
              meterToCanvasY={meterToCanvasY}
              toPx={toPx}
              exportMode={exportMode}
              speakerPositionsView={speakerPositionsView}
              overlaysForRendering={overlaysForRendering}
              SPEAKER_PLAN_SIDE_GUTTER_PX={SPEAKER_PLAN_SIDE_GUTTER_PX}
              TOP_GUTTER_PX={TOP_GUTTER_PX}
              SPEAKER_PLAN_TOP_GUTTER_PX={SPEAKER_PLAN_TOP_GUTTER_PX}
              BOTTOM_GUTTER_PX={BOTTOM_GUTTER_PX}
              SPEAKER_PLAN_BOTTOM_GUTTER_PX={SPEAKER_PLAN_BOTTOM_GUTTER_PX}
              BaffleAndScreen={<RvBaffleAndScreen screen={screen} roomRect={roomRect} scale={scale} actualScreenFrontY={actualScreenFrontY} showBaffle={showBaffle} showScreen={showScreen} widthM={widthM} SCREEN_THICKNESS_M={SCREEN_THICKNESS_M} meterToCanvasX={meterToCanvasX} exportMode={exportMode} screenFrontPlaneM={screenFrontPlaneM} screenPlaneMode={screenPlaneMode} />}
              mlp={mlp}
              mlpPoint={mlpPoint}
              seatingPositions={seatingPositions}
              showThrowDistance={showThrowDistance}
              roomElements={roomElements}
              screenFrontPlaneM={screenFrontPlaneM}
            />

            {guide?.field && <g opacity={guide.stale ? 0.45 : 1}><RvModalZonesOverlay field={guide.field} toPx={toPx} /></g>}

             <RvZonesAndOverlays
              exportMode={exportMode}
              overlaysForRendering={overlaysForRendering}
              augmentedZones={augmentedZones}
              toPx={toPx}
              placedSpeakers={placedSpeakers}
              mlp={mlp}
              widthM={widthM}
              lengthM={lengthM}
              heightM={heightM}
              getModelDimsM={getModelDimsM}
              roomRect={roomRect}
              WALL_BUFFER_M={WALL_BUFFER_M}
              dolbyLayout={dolbyLayout}
              overheadZones={overheadZones}
              p9Corridors={p9Corridors}
              getCanonicalRole={getCanonicalRole}
              scale={scale}
              frontWideZones={frontWideZones}
              meterToCanvasX={meterToCanvasX}
              meterToCanvasY={meterToCanvasY}
              seatingPositions={seatingPositions}
              />

            {/* Layer 5: Other Informational Zone Overlays */}
            {/* SIDE_SURROUND / REAR_SURROUND now rendered canonically via RvSurroundZones in RvZonesAndOverlays */}
            {exportMode !== 'clean' && !!overlaysForRendering?.LCR && ZoneComponents.LCR}
            {exportMode !== 'clean' && overlaysForRendering?.enableDolbyZones && <RvDolbyZones hasRoomRect={hasRoomRect} overlaysForRendering={overlaysForRendering} mlp={mlp} toPx={toPx} widthM={widthM} lengthM={lengthM} dolbyLayout={dolbyLayout} getDolbyZoneSpecs={getDolbyZoneSpecs} arcPathForBand={arcPathForBand} />}

            {/* Layer 6: Static Room Elements (furniture, etc.) */}
            <RvRoomElementsLayer hasRoomRect={hasRoomRect} roomElements={roomElements} widthM={widthM} lengthM={lengthM} heightM={heightM} scale={scale} meterToCanvasX={meterToCanvasX} meterToCanvasY={meterToCanvasY} placedSpeakers={placedSpeakers} getModelDimsM={getModelDimsM} getSpeakerVisibility={getSpeakerVisibility} getCanonicalRole={getCanonicalRole} appState={appState} rolesForLayout={rolesForLayout} handleMouseDown={handleMouseDown} />

            {/* Layer 6b: Custom Walls — visual architectural overlays only */}
            <RvCustomWallLayer
              hasRoomRect={hasRoomRect}
              roomElements={roomElements}
              widthM={widthM}
              lengthM={lengthM}
              scale={scale}
              toPx={toPx}
              meterToCanvasX={meterToCanvasX}
              meterToCanvasY={meterToCanvasY}
              placedSpeakers={placedSpeakers}
              getModelDimsM={getModelDimsM}
              getCanonicalRole={getCanonicalRole}
              handleMouseDown={handleMouseDown}
              selectedWallId={customWallSelectedId}
              onSelectWall={onSelectCustomWall}
              snapIndicators={customWallSnapIndicators}
            />

            {/* Room Element drag dimension lines moved outside RvZoomGroup — see below */}

            {/* Layer 7.5: MLP Position Ruler (when enabled) */}
            <RvMlpRuler
              exportMode={exportMode}
              showMlpRuler={showMlpRuler}
              mlp={mlp}
              toPx={toPx}
              roomRect={roomRect}
              screenFrontPlaneM={screenFrontPlaneM}
              scale={scale}
              widthM={widthM}
              lengthM={lengthM}
            />

            {/* Layer 8: Subwoofers (Front & Rear) - Unified render path */}
            {(() => {
              const isExportDims = exportMode === "dimensions";

              const getPinnedY = (wall, model) => {
                const EPS = 0.01;
                const lengthM_safe = Number(lengthM) || 6.0;
                let d = 0.30;
                try {
                  const dims = getModelDimsM?.(model) || {};
                  const dd = Number(dims?.depthM);
                  if (Number.isFinite(dd) && dd > 0) d = dd;
                } catch (_) { /* optional dimensions lookup */ }
                const halfD = d / 2;
                if (wall === "front") return halfD + EPS;
                if (wall === "rear") return Math.max(halfD + EPS, lengthM_safe - halfD - EPS);
                return halfD + EPS;
              };

              const buildFallbackLine = (qty, model, wall) => {
                const W = Number(widthM) || 4.5;
                const qtyN = Math.max(0, Math.min(8, Number(qty) || 0));
                if (!model || qtyN <= 0) return [];
                const y = getPinnedY(wall, model);

                const margin = W * 0.15;
                const span = Math.max(0.01, W - margin * 2);

                return Array.from({ length: qtyN }, (_, i) => ({
                  id: `export-sub-${wall}-${i + 1}`,
                  model,
                  position: {
                    x: qtyN === 1 ? W * 0.5 : margin + span * (i / (qtyN - 1)),
                    y,
                    z: 0
                  }
                }));
              };

              const frontFallbackLine = isExportDims && (!Array.isArray(frontLive) || frontLive.length === 0)
                ? buildFallbackLine(frontSubsCfg?.count, frontSubsCfg?.model, "front")
                : frontLive;

              const rearFallbackLine = isExportDims && (!Array.isArray(rearLive) || rearLive.length === 0)
                ? buildFallbackLine(rearSubsCfg?.count, rearSubsCfg?.model, "rear")
                : rearLive;

              const renderSubGroup = (subArray, layerName) => {
                if (!Array.isArray(subArray) || subArray.length === 0) return null;
                const groupPrefix = layerName.replace("-subwoofers", "");
                return (
                  <g data-layer={layerName}>
                    {subArray.map((sub, i) => {
                       if (!hasPos(sub)) return null;
                       const { widthM: subWm, depthM: subDm } = getModelDimsM(sub.model, sub.orientation ?? "vertical");
                      const subId = sub.id || `${groupPrefix}-sub-${i}`;
                      const [cx, cy] = toPx(sub.position.x, sub.position.y);
                      const w = subWm * scale;
                      const d = subDm * scale;
                      // Stage 2B.5 — wall-aware cabinet orientation (0° front/rear, 90° side walls).
                      // Physical placement only; does not affect acoustic source or bass simulation.
                      const rot = getSubRotationDeg(sub, subWm, subDm, widthM, lengthM);
                      const { halfX, halfY } = subwooferCabinetHalfExtents(subWm, subDm, rot);
                      const hitW = halfX * 2 * scale;
                      const hitH = halfY * 2 * scale;

                      const handlePointerDown = (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleMouseDown(e, subId, "sub");
                      };

                      const isSelected = appState?.selectedSubId != null && subId === appState.selectedSubId;
                      return (
                        <g
                          key={subId}
                          style={{
                            cursor: dragging && draggedItemId === subId ? "grabbing" : "grab",
                            pointerEvents: "all"
                          }}
                          onPointerDown={handlePointerDown}
                        >
                          <rect
                            x={cx - hitW / 2}
                            y={cy - hitH / 2}
                            width={hitW}
                            height={hitH}
                            fill="transparent"
                            pointerEvents="all"
                          />
                          <g transform={rot ? `rotate(${rot} ${cx} ${cy})` : undefined} pointerEvents="none">
                            <rect
                              x={cx - w / 2}
                              y={cy - d / 2}
                              width={w}
                              height={d}
                              rx={0}
                              ry={0}
                              fill="#1a1a1a"
                              stroke="none"
                              strokeWidth={0}
                              opacity={0.8}
                              pointerEvents="none"
                            />
                            {isSelected && (
                              <rect
                                x={cx - w / 2 - 4}
                                y={cy - d / 2 - 4}
                                width={w + 8}
                                height={d + 8}
                                rx={2}
                                ry={2}
                                fill="none"
                                stroke="#213428"
                                strokeWidth={2}
                                pointerEvents="none"
                              />
                            )}
                          </g>
                        </g>
                      );
                    })}
                  </g>
                );
              };

              return (
                <>
                  {renderSubGroup(frontFallbackLine, "front-subwoofers")}
                  {renderSubGroup(rearFallbackLine, "rear-subwoofers")}
                </>
              );
            })()}

            {/* Stage 2B.4: drag-time subwoofer symmetry snap guide */}
            <RvSubSymmetryGuide
              subSnapState={subSnapState}
              draggedItemId={draggedItemId}
              frontLive={frontLive}
              rearLive={rearLive}
              toPx={toPx}
              widthM={widthM}
              lengthM={lengthM}
            />

            {/* Stage 2B.6: drag-time subwoofer magnetic coordinate snap guide */}
            <RvSubCoordinateGuide
              subSnapState={subSnapState}
              draggedItemId={draggedItemId}
              frontLive={frontLive}
              rearLive={rearLive}
              toPx={toPx}
              widthM={widthM}
              lengthM={lengthM}
            />

            {/* Stage 2B.7: drag-time subwoofer opposing-wall alignment guide */}
            <RvSubOpposingAlignmentGuide
              subSnapState={subSnapState}
              draggedItemId={draggedItemId}
              frontLive={frontLive}
              rearLive={rearLive}
              toPx={toPx}
            />

            {/* Layer 9: Draggable Seating Positions */}
            <RvSeatLayer seatingPositions={seatsLive} toPx={toPx} scale={scale} exportMode={exportMode} speakerPositionsView={speakerPositionsView} rowFrontWallLabelSeatIds={rowFrontWallLabelSeatIds} rowDistanceLabelSeatIds={rowDistanceLabelSeatIds} _overlays={_overlays} hudPinnedSeatId={hudPinnedSeatId} handleMouseDown={handleMouseDown} handleSeatClick={handleSeatClick} seatGesture={seatGesture} selectedSeatId={selectedSeatId} dimensionSeatId={dimensionSeatId} clampMlpY={clampMlpY} MLPMarker={MLPMarker} />

            {/* Seat snap-to-zero indicator */}
            {isSeatSnapping && mlpPoint && (() => {
              const [sx, sy] = toPx(mlpPoint.x, mlpPoint.y);
              return (
                <g data-testid="rsp-snap-label" style={{ pointerEvents: 'none' }}>
                  <rect
                    x={sx - 44}
                    y={sy - 28}
                    width={88}
                    height={18}
                    rx={4}
                    fill="#4A230F"
                    opacity={0.85}
                  />
                  <text
                    x={sx}
                    y={sy - 15}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={600}
                    fill="#ffffff"
                  >
                    RSP aligned
                  </text>
                </g>
              );
            })()}

            {/* NEW: Render overhead icons */}
            {overheadIconElements}

            {/* Layer 10: Draggable Speakers */}
            <RvSpeakerLayer
              speakers={speakersLive}
              toPx={toPx}
              scale={scale}
              mlp={mlp}
              aimAtMLP={aimAtMLP}
              aimFrontWidesAtMLP={aimFrontWidesAtMLP}
              aimSideSurroundsAtMLP={aimSideSurroundsAtMLP}
              aimRearSurroundsAtMLP={aimRearSurroundsAtMLP}
              widthM={widthM}
              lengthM={lengthM}
              lcrAngleInfo={lcrAngleInfo}
              keepLcrCentres={keepLcrCentres}
              getCanonicalRole={getCanonicalRole}
              bedLayerSpeakerMouseDownHandler={bedLayerSpeakerMouseDownHandler}
              onSpeakerAimToggle={onSpeakerAimToggle}
              handleIconEnter={handleIconEnter}
              handleIconMove={handleIconMove}
              handleIconLeave={handleIconLeave}
              handleIconClick={handleIconClick}
            />


            {guide?.sources && <g opacity={guide.stale ? 0.45 : 1}><PreliminarySources sources={guide.sources} toPx={toPx} scale={scale} zoom={zoom} /></g>}

            {/* RP22 Surround Angles Overlay */}
            {/* RP22 Surround Angles Overlay — fed the live effective positions so the
                angle lines and angle labels (P5) track the dragged speaker */}
            {exportMode !== 'clean' && <RvRp22AnglesOverlay hasRoomRect={hasRoomRect} scale={scale} effectiveHoveredSeat={effectiveHoveredSeat} visiblePlanSpeakers={speakersLive} getCanonicalRole={getCanonicalRole} toPx={toPx} floorDeg={floorDeg} />}

            {/* Speaker Positions Overlay — live effective positions */}
            {exportMode !== 'clean' && (
              <SpeakerPositionsOverlay
                speakers={placedLive}
                seatingPositions={seatingPositions}
                dimensions={{ width: widthM, length: lengthM }}
                view={speakerPositionsView}
                meterToCanvasX={meterToCanvasX}
                meterToCanvasY={meterToCanvasY}
                roomRect={roomRect}
                getSpeakerVisibility={getSpeakerVisibility}
                getCanonicalRole={getCanonicalRole}
                exportMode={exportMode}
              />
            )}

            {exportMode !== 'clean' && (
              <PlanMessages
                dragWarning={dragWarning}
                tooltip={tooltip}
                hoveredSpeaker={hoveredSpeaker}
                svgW={svgW}
              />
            )}

            </RvZoomGroup>

            {/* Drag guide layers — kept OUTSIDE the clipped zoom group so its
                clipPath cannot trim annotation text near wall edges, but wrapped
                in a group carrying the EXACT same pan/view-offset/zoom transform,
                so every guide stays attached to the geometry it annotates. */}
            <g data-rv-guide-layer="true" transform={rvZoomTransform({ panX, panY, viewOffsetPx, zoom })}>
            {/* Room Element drag dimensions */}
            {dragType === 'roomElement' && roomElementDragInfo?.visible && (
              <RvRoomElementDragDims
                dragInfo={roomElementDragInfo}
                widthM={widthM}
                lengthM={lengthM}
                scale={scale}
                meterToCanvasX={meterToCanvasX}
                meterToCanvasY={meterToCanvasY}
                svgW={svgWSafe}
                svgH={svgHSafe}
              />
            )}

            {/* Projector drag dimensions — all four wall distances */}
            {dragType === 'projector' && projectorDragInfo?.visible && (
              <RvProjectorDragDims
                dragInfo={projectorDragInfo}
                scale={scale}
                meterToCanvasX={meterToCanvasX}
                meterToCanvasY={meterToCanvasY}
                svgW={svgWSafe}
                svgH={svgHSafe}
              />
            )}

            {/* Generic throw-ratio caution near the projector — shown live during a
                projector drag and for 10 s after release, then faded away. Rendered
                outside RvZoomGroup so the clipPath cannot clip the pill. */}
            <RvProjectorThrowWarning
              warning={projectorThrowWarning}
              meterToCanvasX={meterToCanvasX}
              meterToCanvasY={meterToCanvasY}
              svgW={svgWSafe}
              svgH={svgHSafe}
            />

            {/* Seat dimensions mode — the active seat's three measurements (nearest
                side wall, rear wall, screen plane), held on screen while no drag is
                in progress. Only one seat's dimensions are ever shown. */}
            {dragType !== 'seat' && seatDimensions?.visible && (
              <RvSeatDimensions
                dimensions={seatDimensions}
                meterToCanvasX={meterToCanvasX}
                meterToCanvasY={meterToCanvasY}
                svgW={svgWSafe}
                svgH={svgHSafe}
              />
            )}

            {/* A seating-block drag draws no measurement overlay. The drag guide
                that used to appear here is what made dragging look like an
                activation of Dimensions, in every mode. Dimensions belong to a
                completed click in Dimensions mode only, so nothing at all is
                drawn while the block is being moved. */}

            {/* RSP / MLP drag dimensions — visible while GRABBED (free-move) */}
            {mlpGrabbed && mlpDragInfo?.visible && (
              <RvMlpDragDims
                dragInfo={mlpDragInfo}
                scale={scale}
                meterToCanvasX={meterToCanvasX}
                meterToCanvasY={meterToCanvasY}
                svgW={svgWSafe}
                svgH={svgHSafe}
              />
            )}
            </g>
            </>
          )}
          {measureMode && roomRect && Number.isFinite(scale) && (
            <RvMeasureLayer
              svgRef={svgRef} roomRect={roomRect} scale={scale}
              viewOffsetPx={viewOffsetPx} zoom={zoom} panX={panX} panY={panY}
              svgW={svgWSafe} svgH={svgHSafe}
              widthM={widthM} lengthM={lengthM}
              speakers={visiblePlanSpeakers}
              seats={seatingPositions}
              roomElements={roomElements}
            />
          )}
        </svg>

        {/* SEAT HOVER HUD - updated with drag and hide/show */}
        <RvSeatHudLayer
          exportMode={exportMode}
          tooltipData={measureMode ? null : tooltipData}
          effectiveHoveredSeat={effectiveHoveredSeat}
          hudPosition={hudPosition}
          hudDynamicStyle={hudDynamicStyle}
          onHudHeaderMouseDown={onHudHeaderMouseDown}
          onHudClose={onHudClose}
          hudElRef={hudElRef}
          setHudHiddenWhenPinned={setHudHiddenWhenPinned}
          hudHiddenWhenPinned={hudHiddenWhenPinned}
          isHudPinned={isHudPinned}
        />

        {/* SPEAKER INFORMATION CARD — anchored to the icon, clamped inside the canvas */}
        <SpeakerInfoTooltip
          visible={!measureMode && speakerTooltip?.visible}
          title={speakerTooltip?.title}
          lines={speakerTooltip?.lines}
          anchor={speakerTooltip?.anchor}
          bounds={speakerTooltip?.bounds}
          exclusions={speakerTooltip?.exclusions}
        />

        {/* UNIVERSAL DRAG RP22/RP23 IMPACT CARD */}
        {!measureMode && dragImpact?.cardVisible && (
          <ImpactCard
            key={kind || 'settled'}
            draft={previewGeometry ? { inputs: dragImpact.inputs, app: appState, speakers: placedLive,
              seats: seatsLive, kind, marker: mlpDragInfo,
              tick: kind === 'speaker' ? liveById : kind === 'seat' ? seatDragTick : mlpDragInfo } : undefined}
            motion={moving ? { kind, item: movingItem, projector: projectorDragInfo, element: roomElementDragInfo,
              bass: dragImpact.bass, updating: dragImpact.bassUpdating } : null}
            baseline={dragImpact.baseline}
            live={dragImpact.live}
            seatingPositions={seatingPositions}
            baselineP20Results={dragImpact.baselineP20Results}
            currentP20Results={dragImpact.currentP20Results}
            mode={liveImpactMode}
            isPostDrag={isPostDrag}
            isActive={!!dragImpact.isActive}
            onAccept={onAcceptBaseline}
            onDismiss={onDismissCard}
          />
        )}

      </div>

      {/* C3.28B — overhead lateral compromise warning */}
      {overheadWarningText && (
        <div
          data-testid="overhead-lateral-warning"
          onClick={(event) => event.stopPropagation()}
          style={{
            margin: "12px",
            padding: "10px 14px",
            border: "1px solid #92400e",
            background: "#fffbeb",
            color: "#451a03",
            borderRadius: "6px",
            fontSize: "13px",
            lineHeight: 1.5,
          }}
        >
          {overheadWarningText}
        </div>
      )}

      {exportMode === 'default' && (
        <div role="group" aria-label="Plan zoom controls"
          onPointerDown={e => e.stopPropagation()}
          className="absolute right-2 top-2 z-20 inline-flex items-center rounded border border-border bg-card text-xs font-semibold text-[color:var(--brand-green)]">
          <button type="button" aria-label="Zoom out plan" title="Zoom out" onClick={onZoomOut}
            disabled={zoom <= 0.6}
            className="inline-flex items-center justify-center rounded px-2.5 py-1.5 leading-4 hover:bg-muted disabled:opacity-50 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11">
            <Minus size={14} aria-hidden="true" />
          </button>
          <output aria-label="Plan zoom" className="min-w-8 text-center tabular-nums">{Math.round(zoom * 100)}%</output>
          <button type="button" aria-label="Zoom in plan" title="Zoom in" onClick={onZoomIn}
            disabled={zoom >= 4}
            className="inline-flex items-center justify-center rounded px-2.5 py-1.5 leading-4 hover:bg-muted disabled:opacity-50 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11">
            <Plus size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {guide?.selector && <PreliminaryQuantity quantity={guide.selector.quantity} onChange={guide.selector.onChange} />}
      {guide && <BassGuideLegend loading={guide.loading} refining={guide.refining} unavailable={guide.unavailable} height={guide.height} multipleHeights={guide.multipleHeights} />}

      {/* Reset view — only when zoomed/panned away from the fitted default */}
      {showResetView && (
        <button
          type="button"
          data-testid="plan-reset-view"
          onClick={(e) => { e.stopPropagation(); onResetView?.(); }}
          style={{
            position: 'absolute',
            bottom: 8,
            right: 8,
            zIndex: 20,
            padding: '4px 10px',
            fontSize: 11,
            fontWeight: 500,
            background: '#FFFFFF',
            color: '#213428',
            border: '1px solid #DCDBD6',
            borderRadius: 4,
            cursor: 'pointer',
            boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
            fontFamily: 'Didact Gothic, sans-serif',
          }}
        >
          Reset view
        </button>
      )}
    </div>
  );
}