"use client";

import React, { useMemo, useCallback, useState, useRef, useImperativeHandle, useEffect, useLayoutEffect, useSyncExternalStore, forwardRef } from "react";

import SeatHud from "@/components/room/SeatHud";
import { computeAutomaticHudPosition, HUD_PINNED_INITIAL_OFFSET_PX } from "@/components/room/hud/hudPositionAuthority";
import { getSeatInfoMode, subscribeSeatInfoMode } from "@/components/state/seatInfoModeStore";
import RP22GradingPill from "@/components/ui/RP22GradingPill";
import { getSpeakerModelMeta, normaliseModelKey as registryNormaliseModelKey } from "@/components/models/speakers/registry";
import { rp23HorizontalAngleForSeat, verticalViewingAngleDeg } from "@/components/utils/seatHover";
import { isDraggable, clampSideSurroundDrag, clampRearSurroundDrag } from "@/components/utils/speakerUtils";
import { calibratedSplAtSeat, normalizeToRsp, p4DeltaAndLevel, euclideanDistance } from "@/components/utils/splMath";
import { rolesForLayout, getCanonicalRole } from "@/components/utils/surroundRoleMap";
import { calculateLcrConstraints } from "../room/constraints/lcrConstraints";
import { SCREEN_BUFFER_M, WALL_BUFFER_M } from "./constants/screenDepth";
import { resolveSurroundModel } from "@/components/utils/speakerModelResolver";
import RvRp22AnglesOverlay from "@/components/room/rv/render/RvRp22AnglesOverlay";
import { useAppState } from "@/components/AppStateProvider";
import { timeNowMs } from "@/components/utils/timeNow";
import { resolveDesignatedRspSeat, resolveRowDerivedRspYByMode } from "@/components/room/rsp/rspInputResolver";
import { resolveRspScreenFrontPlaneM, resolveRspScreenWidthM } from "@/components/room/rsp/screenGeometryResolver";
import { calculateViewingAngle, rp23LevelForAngleDeg } from "@/components/utils/viewingAngleUtils";
import CanvasMessages from "@/components/room/CanvasMessages";
import RvRoomElementsLayer from "@/components/room/rv/render/RvRoomElementsLayer";
import { clampOverheadToZone, clampSymmetricOverheadPair, clampOverheadPairPosition } from "@/components/utils/overheadDragClamping";
import RvDolbyZones from "@/components/room/rv/render/RvDolbyZones";
import RvBaffleAndScreen from "@/components/room/rv/render/RvBaffleAndScreen";
import RvPlanCanvas from "@/components/room/rv/render/RvPlanCanvas";
import { useSubwooferDraftResetSignal } from "@/components/room/bass/bda/subwooferDraftResetStore";
import { useOverheadAutoPlacement } from "@/components/hooks/useOverheadAutoPlacement";
import { useEnsureOverheadPairs } from "@/components/hooks/useEnsureOverheadPairs";
import { useOverheadSkylightNoGo } from "@/components/hooks/useOverheadSkylightNoGo";
import PlanMessages from "@/components/room/PlanMessages";
import SvgDefs from "@/components/room/SvgDefs";
import SpeakerPositionsOverlay from "@/components/room/overlays/SpeakerPositionsOverlay";
import RvRoomBaseLayers from "@/components/room/rv/render/RvRoomBaseLayers";
import RvZonesAndOverlays from "@/components/room/rv/render/RvZonesAndOverlays";
import RvRenderSubwoofers from "@/components/room/rv/render/RvRenderSubwoofers";
import RvMlpRuler from "@/components/room/rv/render/RvMlpRuler";
import { SURROUND_WALL_GAP_M, sideWallX, rearWallY, fixedSideX, OVERHEAD_PAIR_MAP, floorDeg, mirrorX, clampToSegment, resolveSymmetricLCR, computeMinimumScreenDepthM } from "@/components/room/rv/utils/rvGeometry";
import { getAimingYawDeg, getPlanAimDeg, getYawForObject } from "@/components/room/rv/utils/rvAiming";
import { resolveProjectorPosition } from "@/components/room/rv/utils/resolveProjectorPosition";
import { skylightRectM } from "@/components/room/rv/utils/skylightGeometry";
import { arcPathForBand } from "@/components/room/rv/utils/arcPathForBand";
import { applyLiveSpeakerPositions } from "@/components/room/rv/utils/liveSpeakerPositions";
import { useLiveSpeakerPositionMap, useLiveGeometryInput } from "@/components/room/rv/hooks/useLiveSpeakerGeometry";
import { useProjectorThrowWarning } from "@/components/room/rv/hooks/useProjectorThrowWarning";
import { useMlpCalculation } from "@/components/room/rv/hooks/useMlpCalculation";
import { useSpeakersByRole } from "@/components/room/rv/hooks/useSpeakersByRole";
import { useEntitiesById } from "@/components/room/rv/hooks/useEntitiesById";
import { useExportMinScreenDepth } from "@/components/room/rv/hooks/useExportMinScreenDepth";
import { useActualScreenFrontY } from "@/components/room/rv/hooks/useActualScreenFrontY";
import { useRoomGeometry } from "@/components/room/rv/hooks/useRoomGeometry";
import { useScreenPlane } from "@/components/room/rv/hooks/useScreenPlane";
import { useRoomCoordinateConverters } from "@/components/room/rv/hooks/useRoomCoordinateConverters";
import { useFrontWideZonesComputed } from "@/components/room/rv/hooks/useFrontWideZonesComputed";
import { useOverheadZonesComputed } from "@/components/room/rv/hooks/useOverheadZonesComputed";
import { useP9CorridorsComputed } from "@/components/room/rv/hooks/useP9CorridorsComputed";
import { useP9StaticGuides } from "@/components/room/rv/hooks/useP9StaticGuides";
import { useRvPlanPan } from "@/components/room/rv/hooks/useRvPlanPan";
import { useZoneComponents } from "@/components/room/rv/hooks/useZoneComponents";
import { useRenderFrontWideZones } from "@/components/room/rv/hooks/useRenderFrontWideZones";
import { getDolbyZoneSpecs } from "@/components/room/rv/utils/getDolbyZoneSpecs";
import { buildSeatWallMeasurements } from "@/components/room/rv/utils/seatDimensionInfo";
import { useVisiblePlanSpeakers } from "@/components/room/rv/hooks/useVisiblePlanSpeakers";
import { useOverheadIconElements } from "@/components/room/rv/hooks/useOverheadIconElements";
import { useSideSurroundVisualSpanM } from "@/components/room/rv/hooks/useSideSurroundVisualSpanM";
import { useSeatMetricsCacheEffect } from "@/components/room/rv/hooks/useSeatMetricsCacheEffect";
import { useMouseUpHandler } from "@/components/room/rv/hooks/useMouseUpHandler";
import { speakerDraftGeometryChanged } from "@/components/room/rv/utils/speakerDragIntent";
import { useMouseDownHandler } from "@/components/room/rv/hooks/useMouseDownHandler";
import { useProjectorThrowToggle } from "@/components/room/rv/hooks/useProjectorThrowToggle";
import { useSeatGesture } from "@/components/room/rv/hooks/useSeatGesture";
import { finishPointerDrag, isDragPointer, primaryButtonHeld, releaseDragCapture } from "@/components/room/rv/utils/rvDragGesture";
import { isSeatHudDismissalPointerDown } from "@/components/room/rv/utils/seatHudSelectionAuthority";
import { useSpeakerDragUpdate } from "@/components/room/rv/hooks/useSpeakerDragUpdate";
import { useRoomCanvasMouseMove } from "@/components/room/rv/hooks/useRoomCanvasMouseMove";
import { clientToRoom } from "@/components/room/rv/utils/rvPointerToRoom";
import { useSubDragHandler } from "@/components/room/rv/hooks/useSubDragHandler";
import { useSubwooferCompatibilityActions } from "@/components/hooks/useSubwooferCompatibilityActions";
import { useCheckpointedCommits } from "@/components/room/bass/bda/bdaCheckpointAuthority";
import { useActiveProjectId } from "@/components/state/project-session";
import { useSeatDragHandler } from "@/components/room/rv/hooks/useSeatDragHandler";
import { useMlpDragHandler } from "@/components/room/rv/hooks/useMlpDragHandler";
import { useRoomElementAndProjectorDrag } from "@/components/room/rv/hooks/useRoomElementAndProjectorDrag";
import { useCustomWallDrag } from "@/components/room/rv/hooks/useCustomWallDrag";
import RvCustomWallLayer from "@/components/room/rv/render/RvCustomWallLayer";
import RvMlpMarker from "@/components/room/rv/render/RvMlpMarker";
import { subscribeMlpGrab, getMlpGrab, setMlpGrab } from "@/components/state/mlpGrabStore";
import { clearSeatDragLive } from "@/components/state/seatDragLiveStore";
import { clearRspDragLive } from "@/components/state/rspDragLiveStore";
import { currentRestoredWides } from '@/components/room/placement/restoredFrontWides';
import { useFrontWideAutoPlacement } from "@/components/room/rv/hooks/useFrontWideAutoPlacement";
import { useAutoHugSurroundsToWalls } from "@/components/room/rv/hooks/useAutoHugSurroundsToWalls";
import { useShiftSeatsToAngle } from "@/components/room/rv/hooks/useShiftSeatsToAngle";
import { useApplyLcrFromDetail } from "@/components/room/rv/hooks/useApplyLcrFromDetail";
import { useEffectiveRsp } from "@/components/room/rsp/useEffectiveRsp";
import { usePlanResizeObserver } from "@/components/room/rv/hooks/usePlanResizeObserver";
import { useHudComputation } from "@/components/room/rv/hooks/useHudComputation";
import { useSeatHoverLogic } from "@/components/room/rv/hooks/useSeatHoverLogic";
import { useRoomDerivedState } from "@/components/room/rv/hooks/useRoomDerivedState";
import { usePlanWheelZoom } from "@/components/room/rv/hooks/usePlanWheelZoom";
import { computeLcrZones } from "@/components/utils/rp22/lcrZoneAuthority";
import { useLiveImpactBaseline } from "@/components/room/rv/hooks/useLiveImpactBaseline";
import { useResetSideSurrounds } from "@/components/room/rv/hooks/useResetSideSurrounds";
import { rvIsOverheadRole, getByRoleArray } from "@/components/room/rv/utils/roomVisualisationUtils";

// New RP22 seat metrics import
import {
  metricP1_nearestWallM,
  rp22LevelForP1,
  rp22LevelForP4,
  metricP5_maxSurroundGapNoWrap,
  rp22LevelForP5_NoWrap,
  azimuthDegFromSeat
} from "@/components/utils/seatMetrics";

// NEW: Import centralized SPL engine
import { computeAllSeatSplMetrics, getSeatSplMetrics, getMlpSeat } from "@/components/utils/spl/centralSplEngine";

// NEW: Import shared seat HUD metrics calculator
import { computeSeatHudMetrics } from "@/components/utils/computeSeatHudMetrics";
import { buildSeatHudSnapshot } from "@/components/utils/buildSeatHudSnapshot";
import { useTooltipData } from '@/components/room/hooks/useTooltipData';
import { useOptionalSharedBassResults } from "@/components/room/bass/bassResultsStore";
import { evaluateAndRecordAll } from "@/components/room/placementZone/evaluateAndRecordAll";
import { clearAllPlacementWarnings } from "@/components/room/placementZone/placementWarningStore";

import {
  SIDE_ALLOW_OVERHANG,
  EPS,
  FADE_LEN_M,
  CORNER_CLEAR_M,
  BACKWALL_HYSTERESIS_M,
  RS_CLEAR_M,
  SS_RS_BUFFER_M,
  RS_EPS,
  DBG_RS,
  DBG_SS,
  DBG_UTIL,
  deg,
  clamp,
  horizontalAngleFromMLP,
  fwDeviationLevel,
  getCanonicalRoleGlobal,
  getSpeakerDims,
  rearSpeakerFootprintX,
  halfWidthOnWall,
  backWallYForDims,
  isOnBackWall,
  computeSymmetricXR,
  clampToAllowedWithExclusions,
  sideWallXAtBuffer,
  sideSurroundsOnBackWall,
  clampRearSideYWithSS,
  speakerOnWallYFootprint,
  nonCrossingClampDirectional,
  centerLaneForBackWall,
  computeBackWallInnerEdges,
  computeRearVisualLanes,
  resolveSymmetricY,
} from "@/components/room/rvPlanHelpers";

import {
  isSubRole,
  hasPos,
  isRenderableSpeaker,
  getChannelColor,
  RAD, rad2deg, yawDegToMLP, safeYawToMLP,
  PADDING, DEFAULT_W, DEFAULT_H,
  SCREEN_BAR_PX, SCREEN_BAR_HALF_PX,
  SCREEN_THICKNESS_M, toCmCeil,
  SPEAKER_STROKE_PX, STROKE_HALF_M,
  yHalfExtentM,
  targetMlpY57_5,
  SpeakerIcon,
  SpeakerRect,
} from "@/components/room/rv/RenderPrimitives";



export default forwardRef(function RoomVisualisation(props, ref) {
  const {
    analysisResult,
    placedSpeakers = [],
    onSetSpeakers,
    onSetSeatingPositions,
    onSetFrontSubs,
    onSetRearSubs,
    overlays: _overlays = {},
    sideLinked = false,
    seatingPositions = [],
    mlpPoint,
    roomElements = [],
    onSetRoomElements,
    frontSubs = [],
    rearSubs = [],
    frontSubsCfg,
    rearSubsCfg,
    dolbyLayout = "5.1",
    aimAtMLP = false,
    rowTarget,
    viewingDistanceOffsetM = 0,
    onLcrAngleComputed,
    onScreenPlaneChange,
    screen = {},
    mlpBasis = "front",
    showBaffle = true,
    showScreen = true,
    showBaffleWallLine = true,
    showScreenPlane = false,
    screenPlaneMode = 'autoTight',
    rp22AnglesEnabled = false,
    rspMode = 'auto_from_screen',
    manualRspY_m,
    onSetManualRspY_m,
    manualRspX_m,
    onSetManualRspX_m,
    onSetRspMode,
    onClearDesignatedRspSeatId,
    allSeatSplMetrics: allSeatSplMetricsProp = null,
    speakerPositionsView = 'off',
    showMlpRuler = false,
    exportMode = 'default',
    exportWidthPx,
    exportHeightPx,
    freeMoveLcr = false,
    showRoomModesOverlay = false,
    showThrowDistance = false,
    liveImpactMode = "summary",
    rp22DiagnosticOwner = "room-visualisation-live-impact",
  } = props;

  const appState = useAppState();
  const compat = useSubwooferCompatibilityActions(appState, frontSubsCfg, rearSubsCfg);
  const sharedBassResults = useOptionalSharedBassResults();
  // ── Safe bass design experimentation: checkpoint capture for manual sub moves ──
  // Manual subwoofer position changes (drag → mouseup → commitDraftSubPositions)
  // must capture a Restore Previous Design checkpoint BEFORE the committed position
  // change, using the SAME authority as BDA-applied recommendations. This reuses
  // useCheckpointedCommits — it does NOT create a second restore system. The
  // capture is a no-op when the current design is not coherent (stale/updating/
  // failed), so a failed experiment cannot destroy the last known-good restore
  // point, and repeated moves during a stale state do not overwrite the
  // checkpoint.
  const _activeProjectId = useActiveProjectId();
  const _rvProjectId = _activeProjectId || appState?.projectId || null;
  const _rvVersionId = appState?.activeVersionId || null;
  const { checkpointedCommitInstances, captureBeforeSubDrag } = useCheckpointedCommits({
    projectId: _rvProjectId,
    versionId: _rvVersionId,
    appState,
    completedBassAuthority: sharedBassResults?.completedBassAuthority,
    commitInstances: compat.commitInstances,
    commitSeating: appState?.setSeatingPositions,
  });
  const currentBassContract = sharedBassResults?.contract || null;
  const currentP19Result = currentBassContract?.productAnalysis?.parameters?.p19 || null;
  // ── Per-seat result seatId validation ──────────────────────────────────
  // Stale cached per-seat P19/P20 results whose seatIds don't match the
  // current rendered seatingPositions are filtered out so they can never
  // attach to the wrong physical seat. This is a safety net on top of the
  // bass fingerprint — if the fingerprint ever misses a geometry field, the
  // seatId-set mismatch catches it here.
  const currentP19Results = useMemo(() => {
    const results = currentBassContract?.bassResult?.seatResults?.P19 || [];
    if (!Array.isArray(results) || results.length === 0) return [];
    const seatIds = new Set(
      (Array.isArray(seatingPositions) ? seatingPositions : [])
        .map((s) => String(s?.id || ""))
        .filter(Boolean)
    );
    if (seatIds.size === 0) return results;
    const filtered = results.filter((r) => seatIds.has(String(r?.seatId || "")));
    if (filtered.length !== results.length && import.meta?.env?.DEV === true) {
      console.warn("[P19 seatId validation] Filtered stale results", {
        resultCount: results.length,
        seatCount: seatIds.size,
        matched: filtered.length,
        resultSeatIds: results.map((r) => r?.seatId),
        currentSeatIds: [...seatIds],
      });
    }
    return filtered;
  }, [currentBassContract?.bassResult?.seatResults?.P19, seatingPositions]);
  const currentP20Results = useMemo(() => {
    const results = currentBassContract?.bassResult?.seatResults?.P20 || [];
    if (!Array.isArray(results) || results.length === 0) return [];
    const seatIds = new Set(
      (Array.isArray(seatingPositions) ? seatingPositions : [])
        .map((s) => String(s?.id || ""))
        .filter(Boolean)
    );
    if (seatIds.size === 0) return results;
    return results.filter((r) => seatIds.has(String(r?.seatId || "")));
  }, [currentBassContract?.bassResult?.seatResults?.P20, seatingPositions]);
  const widthM  = Number(appState?.roomDims?.widthM)  || 4.5;
  const lengthM = Number(appState?.roomDims?.lengthM) || 6.0;
  const heightM = Number(appState?.roomDims?.heightM) || 2.4;
  const getSpeakerVisibility = appState?.getSpeakerVisibility || (() => true);

  const speakersEpoch = appState?.speakersEpoch || 0;
  const enableFrontWides = appState?.enableFrontWides || false;
  const appState_DBG_FW = appState?.DBG_FW || false;
  const overheadGlobalModel = appState?.overheadGlobalModel;
  const overheadFrontOverride = appState?.overheadFrontOverride;
  const overheadMidOverride = appState?.overheadMidOverride;
  const overheadRearOverride = appState?.overheadRearOverride;
  const useFrontGlobal = appState?.useFrontGlobal ?? true;
  const useMidGlobal   = appState?.useMidGlobal   ?? true;
  const useRearGlobal  = appState?.useRearGlobal  ?? true;
  const aimFrontWidesAtMLP = appState?.aimFrontWidesAtMLP ?? false;
  const aimSideSurroundsAtMLP = appState?.aimSideSurroundsAtMLP ?? false;
  const aimRearSurroundsAtMLP = appState?.aimRearSurroundsAtMLP ?? false;

  const centerX_m = widthM / 2;
  const clampY = (y) => Math.max(0.05, Math.min(lengthM - 0.05, Number(y) || 0));
  const EPS_M = 0.0005;
  const PLAN_TOP_PAD_PX = 60; // headroom for top dimension line + labels
  const BOTTOM_GUTTER_PX = 220; // ensures bottom speaker dimension lanes never clip

  const tvPresetKey = screen?.tvPresetKey || null;

  const getModelDimsM = useCallback((modelName, orientation = "vertical") => {
    const meta = getSpeakerModelMeta?.(modelName, tvPresetKey || orientation);
    
    return {
      widthM:    Number(meta?.widthM)    || 0.27,
      heightM:   Number(meta?.heightM)   || 0.27,
      depthM:    Number(meta?.depthM)    || 0.082,
      diameterM: Number(meta?.diameterM) || 0.27,
      round:     !!meta?.round,
      notFound:  !meta,
      sensitivity:           meta?.sensitivity || 87,
      impedance:             meta?.impedance || 8,
      sensitivity_dB_1w1m:   meta?.sensitivity_dB_1w1m || meta?.sensitivity || 87,
    };
  }, [tvPresetKey]);

  const getCanonicalRole = useCallback((role) => {
    const map = { SL:'SL',LS:'SL', SR:'SR',RS:'SR', SBL:'SBL',SBR:'SBR', LW:'LW',RW:'RW', FL:'FL',L:'FL', FC:'FC',C:'FC', FR:'FR',R:'FR' };
    const r = String(role || '').toUpperCase();
    return map[r] || r;
  }, []);

  // Stable transient selection key for speakers — used throughout the Room
  // Visualisation drag/selection path so legacy speakers without .id remain
  // selectable and draggable. Never written to the project or saved entities.
  const getSpeakerSelectionKey = useCallback((speaker) => {
    if (!speaker) return null;
    return speaker.id || getCanonicalRole(speaker.role) || speaker.role || null;
  }, [getCanonicalRole]);

  // --- MLP: use RoomDesigner anchor if available; DO NOT stick to seats ---

  // We assume widthM and lengthM are already defined earlier in this file.
  // If not, you can safely use 0 as fallback.
  const roomWidthM  = Number(widthM)  || 0;
  const roomLengthM = Number(lengthM) || 0;

  // Keep MLP Y safely inside the room
  const clampMlpY = (y) => {
    if (!Number.isFinite(y)) return roomLengthM > 0 ? roomLengthM * 0.58 : 3;
    const margin = 0.4; // 40cm buffer from front/back walls
    const minY = margin;
    const maxY = roomLengthM > 0 ? Math.max(minY, roomLengthM - margin) : y;
    return Math.max(minY, Math.min(maxY, y));
  };

  // The fixed RSP is the canonical green dot. useEffectiveRsp is the single
  // read-path: manual_position wins when manualRspY_m is finite.
  // Both X and Y are resolved here — X is room centreline in AUTO, or
  // manualRspX_m in manual_position.
  // ── Canonical RSP inputs (shared resolver — identical to reports) ───────
  // designatedRspSeat and rowDerivedRspYByMode are resolved from the same
  // appState + seatingPositions that reports use, so seat_bound and row-derived
  // modes produce the same coordinate in every view.
  const designatedRspSeat = useMemo(
    () => resolveDesignatedRspSeat(appState?.designatedRspSeatId, seatingPositions),
    [appState?.designatedRspSeatId, seatingPositions]
  );

  const rowDerivedRspYByMode = useMemo(
    () => resolveRowDerivedRspYByMode(seatingPositions, widthM, lengthM),
    [seatingPositions, widthM, lengthM]
  );

  const { effectiveRspY_m, effectiveRspX_m } = useEffectiveRsp({
    rspMode,
    manualRspY_m,
    manualRspX_m,
    roomWidthM: widthM,
    screenFrontPlaneM: resolveRspScreenFrontPlaneM(appState?.screenFrontPlaneM, screen),
    screenWidthM: resolveRspScreenWidthM(screen),
    currentMlpY_m: appState?.mlpY_m ?? null,
    rowDerivedRspYByMode,
    designatedRspSeat,
  });
  const _fixedRspY = Number.isFinite(effectiveRspY_m) ? effectiveRspY_m : undefined;
  const _fixedRspX = Number.isFinite(effectiveRspX_m) ? effectiveRspX_m : undefined;

  // RSP position ref for subwoofer symmetry RSP-equidistance checks.
  // Updated from the effective RSP on every render so the drag handler reads
  // the current RSP without re-creating its callback.
  const rspPointRef = useRef(null);
  // Keep the RSP position ref current for the subwoofer drag handler's
  // symmetry RSP-equidistance check. X is always the room centreline; Y is the
  // effective RSP Y.
  rspPointRef.current = (Number.isFinite(_fixedRspX) && Number.isFinite(_fixedRspY))
    ? { x: _fixedRspX, y: _fixedRspY }
    : (Number.isFinite(widthM) && Number.isFinite(_fixedRspY))
      ? { x: widthM / 2, y: _fixedRspY }
      : null;

  const mlp = useMlpCalculation({
    mlpPoint,
    seatingPositions,
    mlpBasis,
    roomWidthM: widthM,
    roomLengthM: lengthM,
    seatingBlockOffset: 0, // always treat as 0 so lockedMlpY wins (fixed RSP dot)
    lockedMlpY: _fixedRspY,
    lockedMlpX: _fixedRspX,
  });
  const mlpDotX_m = mlp.x;
  const mlpDotY_m = mlp.y;
  const mlpDotZ_m = mlp.z;

  const [hoveredSpeaker, setHoveredSpeaker] = useState(null);
  const [tooltip, setTooltip] = useState({ show: false, text: '' });
  const [dragState, setDragState] = useState({ dragging: false, draggedItemId: null, dragType: null });
  const [subDragTick, setSubDragTick] = useState(0);
  const [subSnapState, setSubSnapState] = useState(null);
  const rvWrapRef = useRef(null);
  const { dragging, draggedItemId, dragType } = dragState;
  const [draggingRole, setDraggingRole] = useState(null);
  const [hasManualOverheadEdit, setHasManualOverheadEdit] = useState(false);
  const [dragWarning, setDragWarning] = useState({ show: false, message: '', x: 0, y: 0 });
  const [constraintZones, setConstraintZones] = useState(null);
  const [zoom, setZoom] = React.useState(1.0);
  const [panX, setPanX] = React.useState(0);
  const [panY, setPanY] = React.useState(0);
  const [viewOffsetPx, setViewOffsetPx] = React.useState({ x: 0, y: 0 });
  const lastPointerRef = useRef({ x: 0, y: 0 });
  const [containerW, setContainerW] = useState(null);
  const [containerH, setContainerH] = useState(null);

  // Force a real measurement on mount/visibility.
  // (ResizeObserver sometimes doesn't fire until a later layout change.)
  const measurePlanBoundsNow = React.useCallback(() => {
    const el = planBoundsRef.current;
    if (!el) return;

    const r = el.getBoundingClientRect();
    if (!r || r.width <= 0 || r.height <= 0) return;

    // Round to 0.1px to avoid tiny wobble
    const w = Math.round(r.width * 10) / 10;
    const h = Math.round(r.height * 10) / 10;

    setContainerW((prev) => (prev === w ? prev : w));
    setContainerH((prev) => {
      const next = Math.max(420, h);
      return prev === next ? prev : next;
    });
  }, []);
  const [hudPinnedSeatId, setHudPinnedSeatId] = useState(null);
  const [hudHiddenWhenPinned, setHudHiddenWhenPinned] = useState(false);
  const [hudPinnedOffsetPx, setHudPinnedOffsetPx] = useState(null);
  
  // Draft positions for smooth dragging (only update real positions on drag end)
  const draftFrontSubsRef = useRef(null);
  const draftRearSubsRef = useRef(null);
  const isDraggingSubRef = useRef(false);
  const idleCommitTimerRef = useRef(null);
  // Seat draft (transient positions during seat drag — no state writes)
  const draftSeatsRef = useRef(null);
  const isDraggingSeatRef = useRef(false);
  const [seatDragTick, setSeatDragTick] = useState(0);
  // Speaker draft (transient positions during speaker drag — no state writes)
  const draftSpeakersRef = useRef(null);
  const isDraggingSpeakerDraftRef = useRef(false);
  const [speakerDragTick, setSpeakerDragTick] = useState(0);
  const _lastValidDraftFrontSubsRef = useRef(null);
  const _lastValidDraftRearSubsRef = useRef(null);
  // Absolute HUD position in canvas pixels (top-left of the HUD card)
const [hudBasePosPx, setHudBasePosPx] = useState(null);
  const planBoundsRef = useRef(null);
  const svgRef = useRef(null);
  const slsrModeRef = React.useRef('side');
  const rearModeRef = React.useRef('back');
  const lastInteractionEpoch = React.useRef(0);
  const rsLastLiveResetEpoch = React.useRef(0);
  const dragStartCanvasPosRef = useRef(null);
  const dragStartRoomPosRef = useRef(null);
  const dragStartSpeakerPosRef = useRef(null);
  const rsDragLockRef = useRef(null); // Declare rsDragLockRef here
  rsDragLockRef.current = null;
  const fwOffsetRef = React.useRef({ L: 0, R: 0 });
  const isDraggingFW = React.useRef(false);
  const isDraggingRearRef = React.useRef(0);
  const isDraggingSpeakerRef = useRef(false);
  const isAnyDraggingRef = React.useRef(false);
  const activeDragRef = useRef(null);
  const dragOffsetRoomRef = useRef({ x: 0, y: 0 });

  // Fix 5: when Restore Previous Design commits new canonical positions from
  // outside the drag flow, clear the stale draft/last-valid refs so the plan
  // redraws from the restored positions immediately instead of showing the
  // moved position until a page refresh.
  useSubwooferDraftResetSignal(_rvProjectId, _rvVersionId, () => {
    draftFrontSubsRef.current = null;
    draftRearSubsRef.current = null;
    _lastValidDraftFrontSubsRef.current = null;
    _lastValidDraftRearSubsRef.current = null;
    setSubDragTick((t) => t + 1);
  });

  const mlpDragActiveRef = useRef(false); // set synchronously in mousedown, never stale
  const seatDragStartRef = useRef(null);
  const draggedSubWallRef = useRef(null);
  const draggedSubTypeRef = useRef(null);
  const lastSentRef = useRef(null);
  const hudDragRef = useRef(null);
  const hudElRef = useRef(null);
  const isHudPinned = Boolean(hudPinnedSeatId);

  // P9 corridor selection — tracks which overhead row is selected for dynamic guidance
  const [selectedOverheadRow, setSelectedOverheadRow] = useState(null);
  const justSelectedOverheadRef = useRef(false);

  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (!isHudPinned) return;
      if (e.key === 'h' || e.key === 'H') {
        setHudHiddenWhenPinned(v => !v);
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isHudPinned]);

  useEffect(() => {
    if (!isHudPinned) {
      setHudPinnedOffsetPx(null);
      setHudHiddenWhenPinned(false);
      setHudBasePosPx(null); // allow auto-position on next hover
    }
  }, [isHudPinned]);

  useEffect(() => {
    if (isHudPinned && hudPinnedOffsetPx == null) {
      setHudPinnedOffsetPx(HUD_PINNED_INITIAL_OFFSET_PX);
    }
  }, [isHudPinned, hudPinnedOffsetPx]);

  // ---------------------------------------------------------------------------
  // HELPER FUNCTIONS (declare early to avoid TDZ)
  // ---------------------------------------------------------------------------

  // Helper to detect which wall a subwoofer is on
  const detectSubWall = useCallback((sub, W, L) => {
    if (!sub?.position) return null;
    const x = sub.position.x;
    const y = sub.position.y;
    const threshold = 0.05;
    
    if (Math.abs(y) < threshold) return 'front';
    if (Math.abs(y - L) < threshold) return 'rear';
    if (Math.abs(x) < threshold) return 'left';
    if (Math.abs(x - W) < threshold) return 'right';
    
    // Default to closest wall
    const distFront = y;
    const distRear = L - y;
    const distLeft = x;
    const distRight = W - x;
    const minDist = Math.min(distFront, distRear, distLeft, distRight);
    
    if (minDist === distFront) return 'front';
    if (minDist === distRear) return 'rear';
    if (minDist === distLeft) return 'left';
    return 'right';
  }, []);

  // Clamp helper (keeps HUD within the plan; safe fallback = window)
const clampHudOffset = useCallback((x, y) => {
  const hud = hudElRef.current;
  const host = planBoundsRef.current;
  if (!hud || !host) {
    return { x, y };
  }

  const hudRect = hud.getBoundingClientRect();
  const hostRect = host.getBoundingClientRect();

  const hudW = hudRect.width;
  const hudH = hudRect.height;

  // Allowed range so the HUD card stays fully inside the canvas
  const minX = 0;
  const minY = 0;
  const maxX = Math.max(0, hostRect.width  - hudW);
  const maxY = Math.max(0, hostRect.height - hudH);

  return {
    x: Math.max(minX, Math.min(maxX, x)),
    y: Math.max(minY, Math.min(maxY, y)),
  };
}, []);

  // The manual HUD drag handler is declared with the HUD position it starts
  // from — see "Seat HUD position" further down.


  // Helper to clamp HUD within canvas, pick side dynamically
  const placeHudForSeat = useCallback(({ seatX_px, seatY_px, hudW_px, hudH_px, canvasRect, padding = 8 }) => {
    if (!canvasRect) return { x: seatX_px + 14, y: seatY_px };

    const seatOnLeft = seatX_px < (canvasRect.x + canvasRect.width / 2);
    const targetX = seatOnLeft ? (seatX_px + 14) : (seatX_px - hudW_px - 14);
    const targetY = seatY_px - Math.min(24, hudH_px / 2);

    const minX = canvasRect.x + padding;
    const maxX = canvasRect.x + canvasRect.width - padding - hudW_px;
    const minY = canvasRect.y + padding;
    const maxY = canvasRect.y + canvasRect.height - padding - hudH_px;

    return { x: Math.max(minX, Math.min(maxX, targetX)), y: Math.max(minY, Math.min(maxY, targetY)) };
  }, []);

  // Safe value formatter for HUD
  const safeVal = useCallback((v, unit = '') => {
    return Number.isFinite(v) ? `${v.toFixed(1)}${unit}` : '—';
  }, []);

  // Equality check for subwoofer arrays during held-draft transition
  const areSubsEffectivelyEqual = useCallback((arr1, arr2, epsilon = EPS_M) => {
    const a = arr1 || [];
    const b = arr2 || [];

    if (a.length !== b.length) return false;

    for (let i = 0; i < a.length; i++) {
      const s1 = a[i];
      const s2 = b[i];
      if (!s1?.position || !s2?.position) return false;
      if (Math.abs(s1.position.x - s2.position.x) > epsilon) return false;
      if (Math.abs(s1.position.y - s2.position.y) > epsilon) return false;
    }
    return true;
  }, [EPS_M]);

  // Clear held draft refs when committed state has caught up OR when the
  // enabled instance count has changed. A stale draft must never be allowed
  // to preserve a removed sub — if the count differs, clear immediately.
  useEffect(() => {
    if (_lastValidDraftFrontSubsRef.current) {
      const held = _lastValidDraftFrontSubsRef.current;
      const committed = Array.isArray(frontSubs) ? frontSubs : [];
      if (held.length !== committed.length || areSubsEffectivelyEqual(held, committed)) {
        _lastValidDraftFrontSubsRef.current = null;
      }
    }

    if (_lastValidDraftRearSubsRef.current) {
      const held = _lastValidDraftRearSubsRef.current;
      const committed = Array.isArray(rearSubs) ? rearSubs : [];
      if (held.length !== committed.length || areSubsEffectivelyEqual(held, committed)) {
        _lastValidDraftRearSubsRef.current = null;
      }
    }
  }, [frontSubs, rearSubs, areSubsEffectivelyEqual]);

  // 4. HOOKS AND DERIVED STATE
  // Effect to cache the default position of side surrounds when they are first added
  // CRITICAL: Must be one-shot per speaker id to avoid update loops when other code rehydrates speakers.
  const slsrDefaultCapturedRef = useRef(new Set());

  useEffect(() => {
    if (typeof onSetSpeakers !== "function") return;
    if (!Array.isArray(placedSpeakers) || placedSpeakers.length === 0) return;

    // Quick check: do we have any SL/SR that lacks defaultPosition but has a real position?
    const needs = placedSpeakers.some(s => {
      const canon = getCanonicalRole(s?.role);
      if (canon !== "SL" && canon !== "SR") return false;

      const id = String(s?.id || "");
      if (!id) return false;

      // already captured once -> never try again (prevents loops if other code keeps dropping the field)
      if (slsrDefaultCapturedRef.current.has(id)) return false;

      const hasPos = Number.isFinite(s?.position?.x) && Number.isFinite(s?.position?.y);
      const hasDefault = !!s?.defaultPosition;
      return hasPos && !hasDefault;
    });

    if (!needs) return;

    onSetSpeakers(prev => {
      if (!Array.isArray(prev) || prev.length === 0) return prev;

      let changed = false;

      const next = prev.map(s => {
        const canon = getCanonicalRole(s?.role);
        if (canon !== "SL" && canon !== "SR") return s;

        const id = String(s?.id || "");
        if (!id) return s;

        // If we've already captured once for this id, never write again
        if (slsrDefaultCapturedRef.current.has(id)) return s;

        const hasPos = Number.isFinite(s?.position?.x) && Number.isFinite(s?.position?.y);
        const hasDefault = !!s?.defaultPosition;

        if (hasPos && !hasDefault) {
          changed = true;
          slsrDefaultCapturedRef.current.add(id);
          return { ...s, defaultPosition: { ...s.position } };
        }

        // Even if it already has defaultPosition, mark captured so we don't keep checking it
        if (hasDefault) {
          slsrDefaultCapturedRef.current.add(id);
        }

        return s;
      });

      return changed ? next : prev; // IMPORTANT: return prev to avoid pointless rerenders
    });
  }, [placedSpeakers, onSetSpeakers, getCanonicalRole]);

  // [B44] Bed surrounds are now seeded by SpeakerPlacement only.
  // RoomVisualisation is a READ-ONLY renderer for these roles.
  const BED_SURROUND_ROLES = new Set(['SL', 'SR', 'SBL', 'SBR', 'LW', 'RW']);

  // Unified "on side wall" test - used throughout the component
  const isOnSideWall = useCallback((side, spk, roomW, wallBufferM = WALL_BUFFER_M, tolM = 0.035) => {
    if (!spk || !spk.position || !spk.model) return false;

    const dims = getModelDimsM(spk.model);
    const halfDepth = (dims?.depthM ?? 0.082) / 2;
    const expectedX = side === 'L'
      ? (wallBufferM + halfDepth)
      : (roomW - (wallBufferM + halfDepth));

    const dx = Math.abs(Number(spk.position.x) - expectedX);
    return dx <= tolM;
  }, [getModelDimsM]);

  const byRole = useSpeakersByRole({
    placedSpeakers,
    getCanonicalRole
  });

  // NEW: Memo for LCR speakers, for P4 calculation
  const lcrSpeakers = useMemo(() => {
    return ['FL', 'FC', 'FR'].flatMap(role => getByRoleArray(byRole, role)).filter(Boolean);
  }, [byRole]);

const byId = useEntitiesById({
  placedSpeakers,
  seatingPositions,
  frontSubs,
  rearSubs
});

  // Removed seatBandXBounds - computed after overheadZones is defined

  const ids = React.useMemo(() => ({
    grid: `grid-${Math.random().toString(36).slice(2)}`,
    clip: `clip-${Math.random().toString(36).slice(2)}`
  }), []);

  // Resize observer with zero dimensions guard — delegated to hook
  usePlanResizeObserver({ planBoundsRef, setContainerW, setContainerH });

  // First-paint measurement (and a second pass on the next frame) so the plan
  // doesn't wait for some unrelated UI change (like opening Screen Size) to align.
  React.useLayoutEffect(() => {
    measurePlanBoundsNow();

    const raf1 = requestAnimationFrame(() => {
      measurePlanBoundsNow();
      const raf2 = requestAnimationFrame(() => {
        measurePlanBoundsNow();
      });
      // store raf2 id in closure
      (globalThis.__rvRaf2 = raf2);
    });

    return () => {
      cancelAnimationFrame(raf1);
      if (globalThis.__rvRaf2) cancelAnimationFrame(globalThis.__rvRaf2);
      globalThis.__rvRaf2 = null;
    };
  }, [measurePlanBoundsNow]);


  const aspect = `${Math.max(0.1, widthM)} / ${Math.max(0.1, lengthM)}`;

  // ANGLE HELPERS — lcrAimMode is the single source of truth for LCR yaw.
  // lcrAimMode === 'angled' → compute yaw to green dot / RSP
  // lcrAimMode === 'flat'   → zero angles (wall-flat rendering)
  const lcrAimAngled = appState?.lcrAimMode === 'angled';

  const lcrAngleInfo = useMemo(() => {
    if (!lcrAimAngled) return { L: 0, R: 0, averageAngle: 0, maxAbs: 0 };

    // Use the green dot as the live MLP target
    const mlpTarget = { x: mlpDotX_m, y: mlpDotY_m };

    const flSpeaker = placedSpeakers?.find(s => getCanonicalRole(s.role) === "FL" && isRenderableSpeaker(s));
    const frSpeaker = placedSpeakers?.find(s => getCanonicalRole(s.role) === "FR" && isRenderableSpeaker(s));

    const angleL = flSpeaker?.position ? safeYawToMLP(flSpeaker.position, mlpTarget) : 0;
    const angleR = frSpeaker?.position ? safeYawToMLP(frSpeaker.position, mlpTarget) : 0;

    const avg = (Math.abs(angleL) + Math.abs(angleR)) / 2;
    const averageAngle = Number.isFinite(avg) ? avg : 0;
    const maxAbs = Math.max(Math.abs(angleL), Math.abs(angleR));

    return { L: angleL, R: angleR, averageAngle, maxAbs };
  }, [lcrAimAngled, placedSpeakers, mlpDotX_m, mlpDotY_m, getCanonicalRole]);

  // Report LCR angle to parent (guarded - only when rounded value changes)
  const lastReportedLcrAngleRef = useRef(null);
  
  useEffect(() => {
    if (typeof onLcrAngleComputed !== "function") return;
    if (!Number.isFinite(lcrAngleInfo.averageAngle)) return;
    
    // Round to 0.1° to prevent float noise triggering updates
    const rounded = Math.round(lcrAngleInfo.averageAngle * 10) / 10;
    
    // Only call if value actually changed
    if (lastReportedLcrAngleRef.current === rounded) return;
    lastReportedLcrAngleRef.current = rounded;
    
    onLcrAngleComputed(rounded);
  }, [lcrAngleInfo.averageAngle, onLcrAngleComputed]);

  const { screenPlaneY, minScreenDepth } = useScreenPlane({
    placedSpeakers,
    frontSubs,
    aimAtMLP,
    lcrAngleInfo,
    screen,
    getModelDimsM,
    getCanonicalRole,
    mlpDotY_m,
    appState,
    onScreenPlaneChange,
    onScreenPlaneYChange: props.onScreenPlaneYChange,
    isDraggingRef: isDraggingSpeakerRef,
    readOnly: props.geometryReadOnly === true,
  });

  // Alias for backward compatibility with rest of component
  const actualScreenFrontY = screenPlaneY;

  // Single source of truth: prefer the live computed plane; fall back to app state only if not yet ready
  const screenFrontPlaneM = Number.isFinite(Number(screenPlaneY))
    ? Number(screenPlaneY)
    : Number(appState?.screenFrontPlaneM ?? 0);

  // Generic throw-ratio caution. Lens position (canonical projector resolver),
  // screen plane and the resolved screen image width are all already known here,
  // so the implied throw ratio is checked against a broad 1.30–2.80 sanity range.
  // Product-agnostic: no projector model, lens range or throw calculator is involved.
  const projectorPosition = useMemo(
    () => resolveProjectorPosition(roomElements, { widthM, lengthM }),
    [roomElements, widthM, lengthM]
  );
  const projectorThrowWarning = useProjectorThrowWarning({
    lensY: projectorPosition?.lensY,
    screenPlaneY: screenFrontPlaneM,
    screenWidthM: resolveRspScreenWidthM(screen),
    dragging: dragging && dragType === "projector",
  });

  // ZONE_DEPTH_M: derived from screenPlaneY (matches useScreenPlane's internal computation)
  const ZONE_DEPTH_M = useMemo(() => {
    const y = Number(screenPlaneY);
    const fallback = 0.30;
    const raw = Number.isFinite(y) ? y : fallback;
    return Math.max(0.10, Math.min(0.60, raw));
  }, [screenPlaneY]);

  const TOP_GUTTER_PX = 150; // reserved space above room for dimension lines
  const SPEAKER_PLAN_TOP_GUTTER_PX = 90;
  const SPEAKER_PLAN_BOTTOM_GUTTER_PX = 120;
  const SPEAKER_PLAN_SIDE_GUTTER_PX = 90;

  const {
    effectiveContainerW,
    effectiveContainerH,
    availW,
    availH,
    scale,
    roomRect,
    hasRoomRect,
    toPx,
    meterToCanvasX,
    meterToCanvasY,
    canvasToRoom,
    roomToCanvas,
    mlpPxX,
    mlpPxY,
    midX_m,
    mlpY_m,
    sideSurroundVisualSpanM,
    sideSurroundBounds,
    rearSurroundVisualLanes,
    rearSurroundZones,
    clampToSideBand,
    RS_BAND_W_M,
    lastSeatY_m,
    rsSideCorridor,
    rsRearCorridor,
  } = useRoomGeometry({
    exportWidthPx,
    exportHeightPx,
    containerW,
    containerH,
    widthM,
    lengthM,
    viewOffsetPx,
    mlp,
    seatingPositions,
    placedSpeakers,
    getModelDimsM,
    getCanonicalRole,
    PADDING,
    TOP_GUTTER_PX,
    CORNER_CLEAR_M,
    BACKWALL_HYSTERESIS_M,
    FADE_LEN_M,
    WALL_BUFFER_M,
    ZONE_DEPTH_M,
    rearModeRef,
  });

  // --- FRONT-WIDE ZONES (must be declared before any use) ---
  const frontWideZones = useFrontWideZonesComputed({
    mlp,
    widthM,
    lengthM,
    heightM,
    placedSpeakers,
    speakersEpoch,
    getModelDimsM,
    appState_DBG_FW,
    getCanonicalRole
  });

  // [DISABLED] Auto-seed FW speakers when enabled
  // Reason: RoomDesigner already creates LW/RW via 7.x swap logic.
  // This auto-seed introduces duplicate creation / re-creation timing issues.

  // --- OVERHEAD ZONES (must be declared EARLY, before handleSpeakerDrag) ---
  const overheadZones = useOverheadZonesComputed({
    seatingPositions,
    heightM,
    widthM,
    lengthM,
    mlpY_m,
    mlp,
    placedSpeakers,
    getCanonicalRole
  });

  // Overheads must never come further inboard than the outermost seat on that side.
  // We allow a tiny margin (tweeter centred in the baffle), but no more.
  const OVERHEAD_SEAT_MARGIN_M = 0.05; // 5 cm each side of seat centre

  function clampOverheadXToSeatSpan(xRoom, seatMinX, seatMaxX) {
    if (!Number.isFinite(xRoom) || !Number.isFinite(seatMinX) || !Number.isFinite(seatMaxX)) {
      return xRoom;
    }

    const roomCenterX = (seatMinX + seatMaxX) / 2;

    // LEFT side overhead: xRoom < roomCenterX
    // Do not allow it to move more inboard than (seatMinX + margin)
    if (xRoom < roomCenterX) {
      const innerLimitLeft = seatMinX + OVERHEAD_SEAT_MARGIN_M;
      if (xRoom > innerLimitLeft) {
        return innerLimitLeft;
      }
      return xRoom;
    }

    // RIGHT side overhead: xRoom > roomCenterX
    // Do not allow it to move more inboard than (seatMaxX - margin)
    if (xRoom > roomCenterX) {
      const innerLimitRight = seatMaxX - OVERHEAD_SEAT_MARGIN_M;
      if (xRoom < innerLimitRight) {
        return innerLimitRight;
      }
      return xRoom;
    }

    // Exactly on centre line – leave it (this should not normally happen for overheads)
    return xRoom;
  }

  // [B44] Auto-positioning of FW based on zones (delegated to hook)
  const restoredWides = currentRestoredWides(appState);
  useFrontWideAutoPlacement({
    restoredWides,
    isAnyDraggingRef,
    isDraggingFW,
    placedSpeakers,
    widthM,
    lengthM,
    frontWideZones,
    speakersEpoch,
    fwOffsetRef,
    onSetSpeakers,
    getModelDimsM,
    getCanonicalRole,
    clamp,
    SIDE_ALLOW_OVERHANG,
    mlp,
    aimFrontWidesAtMLP,
    lcrAngleInfo,
  });

  // Listen for reset-to-median event
  useEffect(() => {
    const handleReset = () => {
      // Reset offsets to zero
      fwOffsetRef.current = { L: 0, R: 0 };

      if (frontWideZones?.status !== 'ok') return;

      const W = widthM || 4.5;
      const L = lengthM || 6.0; // Added for yMaxClamped
      const WALL_BUFFER_FW = 0.02;

      onSetSpeakers(prev => (prev || []).map(s => {
        const role = getCanonicalRole(s.role);
        if (role !== 'LW' && role !== 'RW') return s;

        const zone = role === 'LW' ? frontWideZones.left : frontWideZones.right;
        if (!zone) return s;

        const dims = getModelDimsM(s.model);
        const halfDepth = (Number(dims?.depthM) || 0.082) / 2;
        const halfWidth = (Number(dims?.widthM) || 0.20) / 2;

        const xAtWall = role === 'LW'
          ? (WALL_BUFFER_FW + halfDepth)
          : (W - WALL_BUFFER_FW - halfDepth);

        // Calculate clamped Y for median
        const yMinClamped = (zone.yMin || 0) + (halfWidth * SIDE_ALLOW_OVERHANG);
        const yMaxClamped = (zone.yMax || L) - (halfWidth * SIDE_ALLOW_OVERHANG);
        const yClamped = clamp(zone.medianY, yMinClamped, yMaxClamped);


        return {
          ...s,
          position: {
            ...s.position,
            x: xAtWall,
            y: yClamped,
            z: s.position?.z ?? 1.1
          },
          positionSource: 'auto' // Clear user lock on reset
        };
      }));
    };

    window.addEventListener('b44:fw:resetToMedian', handleReset);
    return () => window.removeEventListener('b44:fw:resetToMedian', handleReset);
  }, [frontWideZones, widthM, lengthM, getModelDimsM, onSetSpeakers, getCanonicalRole]);

  // HEALTH-20B: the interaction state a speaker gesture is judged against.
  // Captured at the press, consumed by every movement frame and by the commit.
  const speakerDragIntentRef = useRef(null);

  // Drag state management — extracted to hook
  const { handleMouseDown } = useMouseDownHandler({
    byId, setDragState, setDragWarning, setTooltip, rsDragLockRef, getCanonicalRole,
    widthM, lengthM, canvasToRoom, svgRef,
    roomRect, scale, viewOffsetPx,
    isAnyDraggingRef, activeDragRef, isDraggingSpeakerRef, isDraggingRearRef, isDraggingFW,
    isDraggingSubRef, dragOffsetRoomRef, draggedSubWallRef, draggedSubTypeRef,
    draftFrontSubsRef, draftRearSubsRef, idleCommitTimerRef,
    frontSubs, rearSubs, frontSubsCfg, rearSubsCfg,
    isRenderableSpeaker, isDraggable,
    roomElements,
    rspMode,
    mlpDotX_m,
    mlpDotY_m,
    meterToCanvasY,
    seatDragStartRef,
    seatingPositions,
    draftSeatsRef,
    isDraggingSeatRef,
    draftSpeakersRef,
    isDraggingSpeakerDraftRef,
    placedSpeakers,
    captureBeforeSubDrag,
    speakerDragIntentRef,
  });

  // Display-only: clicking the projector toggles its throw line and label.
  const { throwVisible: projectorThrowVisible, handleMouseDownWithToggle: handleMouseDownWithProjectorToggle } =
    useProjectorThrowToggle(handleMouseDown);

  // Shared drag handler wrapper for all speakers (bed-layer and overhead).
  // `displayCentre` is the icon's rendered centre in room metres, supplied by the
  // layer that drew it — the grab offset is taken from what was actually grabbed.
  const bedLayerSpeakerMouseDownHandler = useCallback(
    (e, id, displayCentre) => handleMouseDown(e, id, "speaker", displayCentre),
    [handleMouseDown]
  );

  // Wrapped handler that also tracks selected overhead row for P9 corridors
  const bedLayerSpeakerMouseDownHandlerWithSelection = useCallback(
    (e, id, displayCentre) => {
      const speaker = placedSpeakers.find((s) => getSpeakerSelectionKey(s) === id);
      let isOverhead = false;
      if (speaker) {
        const role = String(speaker.role || "").toUpperCase();
        if (role.startsWith("TF")) { setSelectedOverheadRow("front"); isOverhead = true; }
        else if (role.startsWith("TM")) { setSelectedOverheadRow("mid"); isOverhead = true; }
        else if (role.startsWith("TR") || role.startsWith("TB")) { setSelectedOverheadRow("rear"); isOverhead = true; }
        else { setSelectedOverheadRow(null); }
      } else {
        setSelectedOverheadRow(null);
      }
      justSelectedOverheadRef.current = isOverhead;
      bedLayerSpeakerMouseDownHandler(e, id, displayCentre);
    },
    [bedLayerSpeakerMouseDownHandler, placedSpeakers]
  );

  const handleBedLayerSpeakerAimToggle = useCallback((speaker) => {
    const role = String(getCanonicalRole(speaker?.role) || '').toUpperCase();

    if (role === 'FL' || role === 'FR' || role === 'L' || role === 'R') {
      const nextMode = appState?.lcrAimMode === 'angled' ? 'flat' : 'angled';
      appState?.setLcrAimMode?.(nextMode);
      return;
    }

    if (role === 'LW' || role === 'RW') {
      appState?.setAimFrontWidesAtMLP?.(!(appState?.aimFrontWidesAtMLP ?? false));
      return;
    }

    if (role === 'SL' || role === 'SR' || /^SL\d+$/.test(role) || /^SR\d+$/.test(role)) {
      appState?.setAimSideSurroundsAtMLP?.(!(appState?.aimSideSurroundsAtMLP ?? false));
      return;
    }

    if (role === 'SBL' || role === 'SBR') {
      appState?.setAimRearSurroundsAtMLP?.(!(appState?.aimRearSurroundsAtMLP ?? false));
    }
  }, [appState, getCanonicalRole]);

  // Plan navigation: scroll pans; pinch and the on-canvas buttons zoom.
  const { resetView, isNonDefault: viewIsNonDefault, zoomIn, zoomOut } = usePlanWheelZoom({
    planBoundsRef,
    svgRef,
    zoom,
    panX,
    panY,
    viewOffsetPx,
    setZoom,
    setPanX,
    setPanY,
    setViewOffsetPx,
  });

  // Reset just-selected ref after drag ends (handles case where onClick doesn't fire)
  useEffect(() => {
    if (!dragging) {
      const timer = setTimeout(() => { justSelectedOverheadRef.current = false; }, 200);
      return () => clearTimeout(timer);
    }
  }, [dragging]);

  // Pan gesture — the plan's canvas panning, one authority. Dragging empty plan
  // space repositions the whole drawing at every zoom level, including the
  // fitted default view; seats, speakers, subwoofers and room elements keep
  // their own drag because they sit above the pan surface.
  const { onPanPointerDown, onPanPointerMove, onPanPointerUp, isPanning } = useRvPlanPan({
    viewOffsetPx,
    setViewOffsetPx,
    isDraggingSpeakerRef,
    dragging,
  });

  // Derived screen values still needed in RoomVisualisation (for LCR constraints, drag logic)
  const screenCenterX_m = (widthM || 4.5) / 2;
  const visibleWidthM = Math.max(0.1, Number(screen?.visibleWidthInches || 100) * 0.0254);

  // Compute LCR zone blocks — canonical authority: computeLcrZones (shared with
  // P3 and lcrConstraints). Uses the same ZONE_DEPTH_M (screen front-plane depth)
  // and 22.5°–30° angular wedge construction as the analysis engine.
  const lcrZoneBlocks = useMemo(() => {
    if (!mlp) return null;
    const zones = computeLcrZones({ mlpX: mlp.x, mlpY: mlp.y, zoneDepthM: ZONE_DEPTH_M });
    if (!zones) return null;
    return {
      left: { x_start: zones.left.xMin, x_end: zones.left.xMax, y_top: 0, y_bottom: ZONE_DEPTH_M },
      right: { x_start: zones.right.xMin, x_end: zones.right.xMax, y_top: 0, y_bottom: ZONE_DEPTH_M },
    };
  }, [mlp, ZONE_DEPTH_M]);

  // This useMemo prepares the visual zones for `calculateLcrConstraints`
  const visualConstraintZones = useMemo(() => {
    if (!lcrZoneBlocks) return null;
    return {
      LCR: {
        FL: { points: [{ x: lcrZoneBlocks.left.x_start }, { x: lcrZoneBlocks.left.x_end }] },
        FR: { points: [{ x: lcrZoneBlocks.right.x_start }, { x: lcrZoneBlocks.right.x_end }] },
      }
    };
  }, [lcrZoneBlocks]);

  // Compute listening area bounds from seating
  const listeningAreaBounds = useMemo(() => {
    if (!seatingPositions || seatingPositions.length === 0) {
      return null;
    }

    // Estimate seat depth (front-to-back) - typical cinema seat is ~0.6m
    const SEAT_DEPTH_M = 0.6;
    const halfDepth = SEAT_DEPTH_M / 2;

    const frontY = Math.min(...seatingPositions.map(s => (s.y || 0) - halfDepth));
    const rearY = Math.max(...seatingPositions.map(s => (s.y || 0) + halfDepth));

    return {
      frontY: Math.max(0, frontY),
      rearY: Math.min(lengthM || 6.0, rearY)
    };
  }, [seatingPositions, lengthM]);

  // ── Layer 2: speaker drag update hook ─────────────────────────────────────
  const handleSpeakerDragUpdate = useSpeakerDragUpdate({
    byId, onSetSpeakers, canvasToRoom,
    lastInteractionEpoch, fwOffsetRef, slsrModeRef, isDraggingFW,
    setHasManualOverheadEdit, setDragWarning,
    widthM, lengthM, screenCenterX_m, centerX_m,
    constraintZones, frontWideZones, overheadZones,
    placedSpeakers, seatingPositions, mlpDotY_m, freeMoveLcr, _overlays,
    sideSurroundVisualSpanM, rearSurroundVisualLanes, mlp,
    getModelDimsM, getCanonicalRole, getSpeakerDims, rsRearCorridor,
    clampOverheadXToSeatSpan, nonCrossingClampDirectional, fwDeviationLevel,
    horizontalAngleFromMLP, isOnSideWall, speakerOnWallYFootprint, clamp,
    isDraggable, isRenderableSpeaker,
    aimFrontWidesAtMLP, aimSideSurroundsAtMLP, aimRearSurroundsAtMLP, lcrAngleInfo,
    CORNER_CLEAR_M, BACKWALL_HYSTERESIS_M, SURROUND_WALL_GAP_M, SIDE_ALLOW_OVERHANG,
    WALL_BUFFER_M, EPS, timeNowMs,
    draftSpeakersRef,
    setSpeakerDragTick,
  });

  // ── Layer 3: lightweight wrapper (~5 lines) ───────────────────────────────
  const handleSpeakerDrag = useCallback((speakerId, newCanvasPos) => {
    handleSpeakerDragUpdate(speakerId, newCanvasPos);
  }, [handleSpeakerDragUpdate]);

  // MLP/RSP drag proximity dimension guides (Stage 1) — temporary, drag-only.
  const [mlpDragInfo, setMlpDragInfo] = useState(null);

  // GRABBED state for the RSP pick-up / free-move / click-to-place interaction.
  // Owned by mlpGrabStore so SeatingLayout's Reset button can cancel it.
  const mlpGrabbed = useSyncExternalStore(subscribeMlpGrab, getMlpGrab);

  useEffect(() => {
    if (dragType !== 'mlpMarker' && !mlpGrabbed) setMlpDragInfo(null);
  }, [dragType, mlpGrabbed]);

  const { handleMlpDrag } = useMlpDragHandler({
    canvasToRoom,
    lengthM,
    widthM,
    setMlpDragInfo,
    dragOffsetRoomRef,
  });

  const { handleSeatDrag, isSnapping: isSeatSnapping, clearSnap: clearSeatSnap, clearSeatDragBaseline } = useSeatDragHandler({
    canvasToRoom,
    lengthM,
    seatDragStartRef,
    draftSeatsRef,
    setSeatDragTick,
  });

  // Room element drag info (structured, only visible during roomElement drag)
  const [roomElementDragInfo, setRoomElementDragInfo] = useState(null);
  const [projectorDragInfo, setProjectorDragInfo] = useState(null);

  useEffect(() => {
    if (dragType !== 'roomElement') setRoomElementDragInfo(null);
  }, [dragType]);

  useEffect(() => {
    if (dragType !== 'projector') setProjectorDragInfo(null);
  }, [dragType]);

  // A seating-block drag draws no measurement overlay. The drag guide that used
  // to be computed here is what made a drag look like an activation of
  // Dimensions: dimensions are a completed-click result in Dimensions mode only.

  // Room Element + Projector drag handlers — extracted to keep this file
  // within the size limit. Custom Wall drag lives in useCustomWallDrag.
  const { handleRoomElementDrag, handleProjectorDrag } = useRoomElementAndProjectorDrag({
    onSetRoomElements, roomElements, widthM, lengthM, screenFrontPlaneM,
    setRoomElementDragInfo, setProjectorDragInfo,
  });

  // Custom Wall drag — whole-wall translate + endpoint snapping. Visual only.
  const {
    handleCustomWallDrag,
    selectedWallId, setSelectedWallId,
    snapIndicators, clearSnapIndicators,
  } = useCustomWallDrag({ roomElements, onSetRoomElements, widthM, lengthM });

  // ── ONE effective speaker position source ─────────────────────────────────
  // While a speaker is being dragged, its transient draft position IS the
  // effective position for every consumer (speaker visual, angle lines and
  // labels, pinned seat HUD, P5 / RP23 preview). Committed state is only
  // written on pointer-up, so no autosave or recalculation fires during drag.
  const liveSpeakerPositions = useLiveSpeakerPositionMap({
    draftSpeakersRef, dragType, speakerDragTick, placedSpeakers, getCanonicalRole,
  });

  const effectivePlacedSpeakers = useMemo(
    () => applyLiveSpeakerPositions(placedSpeakers, liveSpeakerPositions),
    [placedSpeakers, liveSpeakerPositions]
  );

  // Memo: speakers that are actually rendered as icons (single source of truth for overlays/metrics)
  const visiblePlanSpeakers = useVisiblePlanSpeakers({ placedSpeakers: effectivePlacedSpeakers, getCanonicalRole, getSpeakerVisibility, appState, dolbyLayout });

  // The seat HUD reads the geometric angles from the temporary drag position;
  // null (and no extra work) whenever nothing is being dragged.
  const liveGeometry = useLiveGeometryInput({
    liveSpeakerPositions, visiblePlanSpeakers, getCanonicalRole, getSpeakerModelMeta, mlp, lcrAimAngled, widthM,
  });

  // The baseline and the released result always come from the settled designer.
  // Only the card reads the draft during the gesture.
  const liveRp22 = analysisResult || {};
  const impactActive = dragging || mlpGrabbed || !!liveSpeakerPositions;

  const {
    baselineRp22,
    baselineP20Results,
    showLiveImpactCard,
    acceptBaseline,
    dismissCard,
    rebaseline,
  } = useLiveImpactBaseline({ dragging: impactActive, liveRp22, currentP20Results,
    enabled: liveImpactMode !== 'off', scope: [_rvProjectId, _rvVersionId].join('/') });

  // Helper to commit draft sub positions to real state.
  // On release, this commits to BOTH:
  //   1. Legacy CFG (frontSubsCfg/rearSubsCfg) for backward compatibility
  //   2. Canonical subwooferInstances[] — updating position.x/y for matched
  //      instances by legacyGroup + index. IDs, models, enabled state, gain,
  //      delay, polarity, and bottomHeightM are preserved unchanged.
  // Commit draft sub positions to real state on pointer release.
  // Stage 2: Build one next canonical array by exact stable id, then call
  // commitInstances once. The canonical array is written first, then both CFG
  // mirrors are derived from that exact next array. No CFG-first writes and no
  // separate setSubwooferInstances call. Disabled instances are preserved
  // byte-equivalent. Blocked unless canonical status is VALID.
  const commitDraftSubPositions = useCallback(() => {
    if (!compat?.hasCanonicalInstances) return;
    const currentInstances = Array.isArray(appState?.subwooferInstances) ? appState.subwooferInstances : [];
    if (currentInstances.length === 0) return;

    // Build a map of draft positions by exact stable id.
    const draftById = new Map();
    if (Array.isArray(draftFrontSubsRef.current)) {
      draftFrontSubsRef.current.forEach((s) => { if (s?.id) draftById.set(s.id, s); });
    }
    if (Array.isArray(draftRearSubsRef.current)) {
      draftRearSubsRef.current.forEach((s) => { if (s?.id) draftById.set(s.id, s); });
    }
    if (draftById.size === 0) return;

    // Build one next canonical array by exact id. Update only x/y and
    // positionSource for draft entries; preserve all unrelated and disabled
    // instances byte-equivalent. Do not regroup — preserve original order.
    let changed = false;
    const next = currentInstances.map((inst) => {
      if (!inst || inst.enabled === false) return inst;
      const draft = draftById.get(inst.id);
      if (!draft) return inst;
      const dx = Number(draft.position?.x);
      const dy = Number(draft.position?.y);
      const dRot = Number(draft.rotationDeg);
      const prevX = Number(inst.position?.x);
      const prevY = Number(inst.position?.y);
      const prevRot = Number(inst.rotationDeg) || 0;
      const newX = Number.isFinite(dx) ? dx : (Number.isFinite(prevX) ? prevX : 0);
      const newY = Number.isFinite(dy) ? dy : (Number.isFinite(prevY) ? prevY : 0);
      const newRot = Number.isFinite(dRot) ? dRot : prevRot;
      if (newX === prevX && newY === prevY && newRot === prevRot && inst.positionSource === "user") return inst;
      changed = true;
      return {
        ...inst,
        position: { x: newX, y: newY },
        rotationDeg: newRot,
        positionSource: "user",
      };
    });

    if (!changed) return;

    // One canonical-first commit: instances once, then both CFG mirrors derived
    // from the same next array. Routed through checkpointedCommitInstances so a
    // Restore Previous Design checkpoint is captured BEFORE the manual position
    // change — same authority as BDA-applied recommendations.
    checkpointedCommitInstances(next, {
      front: { placementMode: "manual", isManual: true },
      rear: { placementMode: "manual", isManual: true },
    });
  }, [compat, checkpointedCommitInstances, appState?.subwooferInstances]);

  // Sub drag — delegated to hook (instantiated here so commitDraftSubPositions is in scope)
  const { handleSubDrag } = useSubDragHandler({
    byId, canvasToRoom, widthM, lengthM, getModelDimsM,
    draggedSubTypeRef, draggedSubWallRef, dragOffsetRoomRef,
    draftFrontSubsRef, draftRearSubsRef,
    setSubDragTick, idleCommitTimerRef, commitDraftSubPositions,
    setSubSnapState,
    scale,
    rspPointRef,
  });

  // Commit draft seat positions to real state once on pointer release
  const commitDraftSeatPositions = useCallback(() => {
    clearSeatDragLive();
    if (!draftSeatsRef.current || !onSetSeatingPositions) return;
    const draftSeats = draftSeatsRef.current;
    const baseline = seatDragStartRef.current;
    const scoped = baseline?.scope === 'single' || baseline?.scope === 'row';
    const moved = s => Number.isFinite(baseline?.baselineYById?.[s.id]) && s.y !== baseline.baselineYById[s.id];
    if (scoped && (!draftSeats.some(moved) || props.geometryReadOnly || sharedBassResults?.editingBlocked || appState?.isFrozen?.('seating'))) return;
    if (scoped) props.onGuideSeatCommit?.();
    onSetSeatingPositions(draftSeats.map(s => scoped && !moved(s) ? s : { ...s, positionSource: 'user' }));

    // Sync the row position, never from one seat: a rebuild would move the others to follow it.
    if (baseline?.scope !== 'single' && (appState?.setSeatingBlockOffset || appState?.setRowCentersM)) {
      const row1Seats = draftSeats.filter(s => s.rowNumber === 1);
      const refSeats = row1Seats.length > 0 ? row1Seats : [draftSeats[0]];
      const newRow1Y = Math.round(
        (refSeats.reduce((sum, s) => sum + (Number(s.y) || 0), 0) / refSeats.length) * 100
      ) / 100;

      if (appState.setSeatingBlockOffset && Number.isFinite(newRow1Y)) {
        appState.setSeatingBlockOffset(newRow1Y);
      }

      if (appState.setRowCentersM) {
        const rowMap = new Map();
        draftSeats.forEach(s => {
          const rn = s.rowNumber;
          if (!Number.isInteger(rn)) return;
          if (!rowMap.has(rn)) rowMap.set(rn, []);
          rowMap.get(rn).push(Number(s.y) || 0);
        });
        if (rowMap.size > 0) {
          const sortedRows = Array.from(rowMap.keys()).sort((a, b) => a - b);
          const centers = sortedRows.map(rn => {
            const ys = rowMap.get(rn);
            const avg = ys.reduce((a, b) => a + b, 0) / ys.length;
            return Math.round(avg * 100) / 100;
          });
          appState.setRowCentersM(centers);
        }
      }
    }
  }, [onSetSeatingPositions, appState, props.onGuideSeatCommit, props.geometryReadOnly, sharedBassResults?.editingBlocked]);

  // Commit draft speaker positions to real state once on pointer release
  const commitDraftSpeakerPositions = useCallback(() => {
    if (!draftSpeakersRef.current || !onSetSpeakers) return;
    const draftSpeakers = draftSpeakersRef.current;
    // A draft that states the saved geometry is not a design change: nothing is
    // written, no positionSource is stamped, and no save or invalidation follows.
    if (!speakerDraftGeometryChanged(placedSpeakers, draftSpeakers, getSpeakerSelectionKey)) return;
    const draftMap = new Map(draftSpeakers.map(s => [getSpeakerSelectionKey(s), s]));
    // Evaluate EVERY placed speaker at its committed position after a move, so
    // two speakers outside their zones both highlight simultaneously.
    const committedSpeakers = placedSpeakers.map(s => {
      const draft = draftMap.get(getSpeakerSelectionKey(s));
      return draft ? { ...s, position: draft.position } : s;
    });
    evaluateAndRecordAll(committedSpeakers, {
      placedSpeakers: committedSpeakers,
      seatingPositions,
      dimensions: { widthM, lengthM, heightM },
      mlpPoint: mlp,
      screenFrontPlaneM,
      getSpeakerModelMeta,
    });
    onSetSpeakers(prev =>
      prev.map(s => {
        const draft = draftMap.get(getSpeakerSelectionKey(s));
        if (!draft) return s;
        return {
          ...s,
          position: draft.position,
          ...(draft.meta !== undefined ? { meta: draft.meta } : {}),
          ...(draft.positionSource !== undefined ? { positionSource: draft.positionSource } : {}),
          ...(draft.isOnRearWall !== undefined ? { isOnRearWall: draft.isOnRearWall } : {}),
        };
      })
    );
  }, [onSetSpeakers, dragType, draggedItemId, placedSpeakers, seatingPositions, widthM, lengthM, heightM, mlp, screenFrontPlaneM]);

  // Placement-zone warning — live drag feedback. While a speaker is being
  // dragged in Plan View, evaluate its draft position on every drag tick and
  // record the verdict. This starts the five-second highlight the moment the
  // speaker leaves its zone, restarts it on each further move while outside,
  // and clears it immediately when the speaker is dragged back inside. It only
  // runs while a real speaker drag is in progress, so opening a saved project
  // with speakers already outside their zones never triggers a warning.
  useEffect(() => {
    if (dragType !== 'speaker' || !draggedItemId) return;
    const draft = draftSpeakersRef.current;
    if (!Array.isArray(draft)) return;
    // Evaluate EVERY drafted speaker on each tick, so a move that leaves two
    // speakers outside their zones highlights both at once — not only the one
    // being dragged.
    evaluateAndRecordAll(draft, {
      placedSpeakers: draft,
      seatingPositions,
      dimensions: { widthM, lengthM, heightM },
      mlpPoint: mlp,
      screenFrontPlaneM,
      getSpeakerModelMeta,
    });
  }, [speakerDragTick, draggedItemId, dragType, placedSpeakers, seatingPositions, widthM, lengthM, heightM, mlp, screenFrontPlaneM]);

  // HEALTH-20B: a transformation change during a live speaker gesture re-anchors
  // the gesture on the speaker's CURRENT position, absorbing the change.
  const rebaseSpeakerDragAnchor = useCallback((speakerId, pointerRoom) => {
    const draft = Array.isArray(draftSpeakersRef.current)
      ? draftSpeakersRef.current.find((s) => s.id === speakerId) : null;
    const anchor = draft?.position || byId.get(speakerId)?.position;
    if (!pointerRoom || !Number.isFinite(Number(anchor?.x)) || !Number.isFinite(Number(anchor?.y))) return;
    dragOffsetRoomRef.current = { x: Number(anchor.x) - pointerRoom.x, y: Number(anchor.y) - pointerRoom.y };
  }, [byId]);

  // Mouse handling — delegated to extracted hook
  const { handleMouseMove } = useRoomCanvasMouseMove({
    activeDragRef,
    setDragState,
    setDragWarning,
    svgRef,
    canvasToRoom,
    roomToCanvas,
    scale,
    viewOffsetPx,
    dragOffsetRoomRef,
    roomRect,
    placedSpeakers,
    onSetSpeakers,
    constraintZones,
    centerX_m,
    screenCenterX_m,
    getCanonicalRole,
    lastInteractionEpoch,
    handleSpeakerDrag,
    handleSeatDrag,
    handleSubDrag,
    handleProjectorDrag,
    handleRoomElementDrag,
    handleMlpDrag,
    handleCustomWallDrag,
    mlpDragActiveRef,
    speakerDragIntentRef, rebaseSpeakerDragAnchor,
  });

  const { handleMouseUp: _handleMouseUpRaw } = useMouseUpHandler({
    dragType, draggedItemId, byId, getCanonicalRole, overheadZones, onSetSpeakers,
    setDragState, setDragWarning, setTooltip, rsDragLockRef, isDraggingRearRef, isDraggingFW,
    isDraggingSubRef, isAnyDraggingRef, isDraggingSpeakerRef, dragOffsetRoomRef,
    draggedSubWallRef, draggedSubTypeRef, draftFrontSubsRef, draftRearSubsRef, idleCommitTimerRef,
    isDraggingRef: props.isDraggingRef,
    widthM, getModelDimsM, commitDraftSubPositions,
    _lastValidDraftFrontSubsRef, _lastValidDraftRearSubsRef,
    isDraggingSeatRef,
    draftSeatsRef,
    commitDraftSeatPositions,
    isDraggingSpeakerDraftRef, speakerDragIntentRef,
    draftSpeakersRef,
    commitDraftSpeakerPositions,
    mlpDragInfo,
    onSetManualRspY_m,
    onSetManualRspX_m,
    onSetRspMode,
    onClearDesignatedRspSeatId,
    setSubSnapState,
  });

  // One synchronous end path. Capture loss, cancellation, outside release and
  // a move without the primary button all commit at most once and clear ownership.
  const handleMouseUp = useCallback((e, options) => {
    const gesture = finishPointerDrag(activeDragRef, e);
    if (!gesture) return;
    // A drag ending dismisses nothing: the Seat HUD is dismissed by the press
    // that starts an outside interaction, never by a release.
    isAnyDraggingRef.current = false;
    if (!getMlpGrab()) mlpDragActiveRef.current = false;
    try {
      _handleMouseUpRaw(e, gesture, options);
    } finally {
      clearSeatSnap();
      clearSeatDragBaseline();
      clearSeatDragLive();
      isDraggingSeatRef.current = false;
      isDraggingSpeakerRef.current = false;
      isDraggingSpeakerDraftRef.current = false;
      draftSeatsRef.current = null;
      draftSpeakersRef.current = null;
      setDragState({ dragging: false, draggedItemId: null, dragType: null });
      clearSnapIndicators();
      releaseDragCapture(gesture);
    }
  }, [_handleMouseUpRaw, clearSeatSnap, clearSeatDragBaseline, clearSnapIndicators]);

  useEffect(() => {
    if (!dragging || dragType !== "sub") setSubSnapState(null);
  }, [dragging, dragType]);

  // Listeners stay installed across renders. Ref callbacks see the latest
  // geometry/commit handlers; an immediate pointerup cannot hit stale React state.
  const pointerHandlersRef = useRef(null);
  pointerHandlersRef.current = { move: handleMouseMove, end: handleMouseUp };
  useEffect(() => {
    const onMove = (e) => {
      const gesture = activeDragRef.current;
      if (gesture && !isDragPointer(gesture, e)) return;
      if (gesture && !primaryButtonHeld(e)) {
        pointerHandlersRef.current.end(e, { commit: true });
        return;
      }
      pointerHandlersRef.current.move(e);
    };
    // Only a real release completes a gesture. Cancellation, lost capture, blur
    // and unmount discard the draft: the saved design keeps its geometry.
    const onEnd = (e) => pointerHandlersRef.current.end(e, { commit: true });
    const onCancel = (e) => pointerHandlersRef.current.end(e, { commit: false });
    const onBlur = () => pointerHandlersRef.current.end({}, { commit: false });
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onEnd, true);
    window.addEventListener('pointercancel', onCancel, true);
    window.addEventListener('lostpointercapture', onCancel, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onEnd, true);
      window.removeEventListener('pointercancel', onCancel, true);
      window.removeEventListener('lostpointercapture', onCancel, true);
      window.removeEventListener('blur', onBlur);
      pointerHandlersRef.current.end({}, { commit: false });
    };
  }, []);

  const handleSpeakerDragEnd = useCallback((role, newPosition) => {
    onSetSpeakers(prev => prev.map(s => (s.role === role ? { ...s, position: newPosition } : s)));
    setDraggingRole(null);
  }, [onSetSpeakers]);


  // Seat hover logic — delegated to hook
  const {
    effectiveHoveredSeat,
    tooltipData,
    speakerTooltip,
    handleSeatClick,
    dismissSeatHud,
    handleSeatMouseEnter,
    handleSeatMouseLeave,
    handleIconEnter,
    handleIconMove,
    handleIconLeave,
    handleIconClick,
  } = useSeatHoverLogic({
    seatingPositions,
    appState,
    hudPinnedSeatId,
    setHudPinnedSeatId,
    placedSpeakers: effectivePlacedSpeakers,
    suspendCacheWrites: !!liveSpeakerPositions,
    widthM,
    lengthM,
    heightM,
    screenFrontPlaneM,
    screen,
    mlp,
    allSeatSplMetricsProp,
    aimAtMLP,
    aimFrontWidesAtMLP,
    aimSideSurroundsAtMLP,
    aimRearSurroundsAtMLP,
    lcrAngleInfo,
    analysisResult,
    dolbyLayout,
    getCanonicalRole,
    registryNormaliseModelKey,
    getSpeakerModelMeta,
    rvWrapRef,
    computeAllSeatSplMetrics,
    officialP19Result: currentP19Result,
    perSeatP19Results: [], // P19 is RSP-only — no per-seat P19 results.
    perSeatP20Results: currentP20Results,
    liveGeometry,
  });

  // Seat click mode — one authority, shared with the Plan View toolbar control.
  const seatInfoMode = useSyncExternalStore(subscribeSeatInfoMode, getSeatInfoMode, getSeatInfoMode);

  // ── Seat plan gesture ─────────────────────────────────────────────────────
  // Guide only: drag a row, or select a seat first to move it alone.
  const { selectedSeatId, dimensionSeatId, clearSeatSelection, seatGesture } = useSeatGesture({
    guideActive: showRoomModesOverlay && exportMode === 'default' && !props.isPrinting,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleSeatClick,
    mode: seatInfoMode,
  });

  // Clear overhead selection when clicking on canvas background. Declared after
  // the gesture hook on purpose: a useCallback dependency array is evaluated
  // during render, so consuming clearSeatSelection above the hook that
  // declares it crashed the Room Designer in its temporal dead zone. Hook
  // results are only consumed below the hook that produces them.
  // ── Seat HUD dismissal — the one normal dismissal authority ──────────────
  // Dismissal is decided when an interaction STARTS, not when it ends: a press
  // that belongs to a seat or to the Seat HUD keeps the pinned seat and the HUD
  // exactly as they are, and a press that belongs to neither is a genuine
  // click-away. Nothing else dismisses them — not pointerup, not a drag ending,
  // not a seat save or a recalculation, not hover loss, and not the click the
  // browser dispatches after a release, so where the pointer is RELEASED never
  // matters.
  const handlePlanPointerDown = useCallback((e) => {
    if (!isSeatHudDismissalPointerDown(e?.target)) return;
    if (!justSelectedOverheadRef.current) {
      setSelectedOverheadRow(null);
    }
    justSelectedOverheadRef.current = false;
    dismissSeatHud();
    clearSeatSelection();
  }, [dismissSeatHud, clearSeatSelection]);

  // The HUD's own close control — an explicit close, kept separate from the
  // click-away authority above.
  const handleHudClose = useCallback(() => {
    dismissSeatHud();
    clearSeatSelection();
  }, [dismissSeatHud, clearSeatSelection]);

  // Dimensions mode: the three measurements for the active seat only, taken from
  // that seat's own listening position through the same authorities the seat drag
  // guide and the seat HUD use. Only one seat can be on screen at a time.
  const seatDimensions = useMemo(() => {
    if (seatInfoMode !== 'dimensions' || !dimensionSeatId) return null;
    const seats = Array.isArray(seatingPositions) ? seatingPositions : [];
    const seat = seats.find(s => String(s?.id) === String(dimensionSeatId));
    return buildSeatWallMeasurements(seat, { widthM, lengthM, screenFrontPlaneM });
  }, [seatInfoMode, dimensionSeatId, seatingPositions, widthM, lengthM, screenFrontPlaneM]);

  // Dimensions mode owns the plan: the HUD closes as the dimensions appear. Going
  // back to HUD mode re-opens the same seat's HUD, which the gesture hook does
  // when it sees the mode change.
  React.useEffect(() => {
    if (seatInfoMode === 'dimensions') dismissSeatHud();
  }, [seatInfoMode, dismissSeatHud]);

  // AUTOMATIC SEAT METRICS CACHE — extracted to hook
  // ---- Stable primitive revision inputs (avoid update loops) ----
  const analysisRev =
    Number.isFinite(Number(analysisResult?.__rev)) ? Number(analysisResult.__rev) : 0;
  const splRev =
    Number.isFinite(Number(allSeatSplMetricsProp?.__rev)) ? Number(allSeatSplMetricsProp.__rev) : 0;
  const mlpX = Number.isFinite(Number(mlp?.x)) ? Number(mlp.x) : NaN;
  const mlpY = Number.isFinite(Number(mlp?.y)) ? Number(mlp.y) : NaN;
  const mlpZ = Number.isFinite(Number(mlp?.z)) ? Number(mlp.z) : NaN;
  const lcrL = Number.isFinite(Number(lcrAngleInfo?.L)) ? Number(lcrAngleInfo.L) : 0;
  const lcrR = Number.isFinite(Number(lcrAngleInfo?.R)) ? Number(lcrAngleInfo.R) : 0;

  useSeatMetricsCacheEffect({
    seatingPositions, placedSpeakers, widthM, lengthM, heightM,
    screenFrontPlaneM, screen, mlp, allSeatSplMetrics: allSeatSplMetricsProp,
    aimAtMLP, aimFrontWidesAtMLP, aimSideSurroundsAtMLP, aimRearSurroundsAtMLP,
    lcrAngleInfo, analysisResult, dolbyLayout, appState,
    exportMode, isPrinting: props.isPrinting,
    analysisRev, splRev, mlpX, mlpY, mlpZ, lcrL, lcrR,
    getCanonicalRole,
  });

  // ── Seat HUD position — one authoritative calculation ─────────────────────
  // The seat-relative position is computed during render, before the HUD's first
  // visible frame, so the card is never drawn at a placeholder coordinate and
  // then corrected. A position the designer dragged wins over it; both are in
  // the same canvas-pixel space, so they can never disagree.
  const automaticHudPosPx = useMemo(() => {
    if (!effectiveHoveredSeat || typeof toPx !== 'function') return null;
    if (!roomRect || !Number.isFinite(scale)) return null;

    const [seatX_px, seatY_px] = toPx(
      Number(effectiveHoveredSeat.x ?? effectiveHoveredSeat.position?.x ?? 0),
      Number(effectiveHoveredSeat.y ?? effectiveHoveredSeat.position?.y ?? 0)
    );

    return computeAutomaticHudPosition({
      seatX_px,
      seatY_px,
      canvasW: containerW,
      canvasH: containerH,
    });
  }, [effectiveHoveredSeat, toPx, roomRect, scale, containerW, containerH]);

  const hudPositionPx = hudBasePosPx || automaticHudPosPx;

  // Manual drag: the card moves from the position it is actually showing — the
  // dragged position once one exists, otherwise the seat-relative position — and
  // that position is kept until it is cleared (unpin), exactly as before.
  const onHudHeaderMouseDown = useCallback((event) => {
    if (!planBoundsRef.current) return;

    const startBase = hudBasePosPx || automaticHudPosPx;
    if (!startBase) return;

    event.preventDefault();

    const startMouseX = event.clientX;
    const startMouseY = event.clientY;

    const handleMove = (moveEvent) => {
      const dx = moveEvent.clientX - startMouseX;
      const dy = moveEvent.clientY - startMouseY;

      setHudBasePosPx(clampHudOffset(startBase.x + dx, startBase.y + dy));
    };

    const handleUp = () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
    };

    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
  }, [clampHudOffset, hudBasePosPx, automaticHudPosPx]);


  // Phase 1: Calculate and log LCR constraints, and store them in state
  React.useEffect(() => {
    // Only consider speakers that are on the plan
    const activeSpeakers = placedSpeakers.filter(isRenderableSpeaker);

    // Use visualConstraintZones here as the input for calculation
    if (!activeSpeakers.length || !visualConstraintZones) return;

    try {
      const constraints = calculateLcrConstraints({
        placedSpeakers: activeSpeakers,
        zones: visualConstraintZones,
        room: { width: widthM, length: lengthM, height: heightM }, // Pass as object
        screen,
        getModelDimsM: getModelDimsM
      });
      setConstraintZones(constraints);
    } catch (error) {
      if (typeof console !== "undefined" && typeof console.warn === "function") {
        if (globalThis.__B44_LOGS) if (globalThis.__B44_LOGS) console.warn('[LCR Constraints] Error calculating constraints:', error);
      }
    }
  }, [placedSpeakers, widthM, lengthM, heightM, screen, visualConstraintZones, getModelDimsM]); // Use new dimension variables

  // Snap FL/FR to zone midpoints once constraintZones are ready.
  // This corrects generic seed positions (e.g. w*0.25) to the real approved zone centres.
  // Only snaps if the current X is outside the valid clamp range — speakers already
  // inside the zone (i.e. placed by a drag) are not moved.
  useEffect(() => {
    if (isAnyDraggingRef.current) return; // Skip while drag is active
    if (!onSetSpeakers || !constraintZones?.FL || !constraintZones?.FR) return;

    const flSpeaker = placedSpeakers.find(s => getCanonicalRole(s.role) === 'FL');
    const frSpeaker = placedSpeakers.find(s => getCanonicalRole(s.role) === 'FR');
    const fcSpeaker = placedSpeakers.find(s => getCanonicalRole(s.role) === 'FC');

    const flClamp = constraintZones.FL.clamp;
    const frClamp = constraintZones.FR.clamp;

    // Zone midpoints: the natural resting position for each LCR speaker
    const flZoneMid = (flClamp.minX + flClamp.maxX) / 2;
    const frZoneMid = (frClamp.minX + frClamp.maxX) / 2;

    const flCurrentX = Number(flSpeaker?.position?.x);
    const frCurrentX = Number(frSpeaker?.position?.x);
    const fcCurrentX = Number(fcSpeaker?.position?.x);

    // Only snap if currently outside the allowed zone (i.e. still at hardcoded seed)
    // Never snap a speaker that has ever been user-positioned (positionSource === 'user').
    const isUserPositioned = (s) => s?.positionSource === 'user';

    const flNeedsSnap = flSpeaker && !isUserPositioned(flSpeaker) && Number.isFinite(flCurrentX) &&
      (flCurrentX < flClamp.minX - EPS || flCurrentX > flClamp.maxX + EPS);
    const frNeedsSnap = frSpeaker && !isUserPositioned(frSpeaker) && Number.isFinite(frCurrentX) &&
      (frCurrentX < frClamp.minX - EPS || frCurrentX > frClamp.maxX + EPS);
    const fcNeedsSnap = fcSpeaker && !isUserPositioned(fcSpeaker) && Number.isFinite(fcCurrentX) &&
      Math.abs(fcCurrentX - centerX_m) > EPS_M;

    if (!flNeedsSnap && !frNeedsSnap && !fcNeedsSnap) return;

    onSetSpeakers(prev => prev.map(s => {
      const role = getCanonicalRole(s.role);
      if (role === 'FL' && flNeedsSnap) return { ...s, position: { ...(s.position || {}), x: flZoneMid } };
      if (role === 'FR' && frNeedsSnap) return { ...s, position: { ...(s.position || {}), x: frZoneMid } };
      if (role === 'FC' && fcNeedsSnap) return { ...s, position: { ...(s.position || {}), x: centerX_m } };
      return s;
    }));
  }, [constraintZones, centerX_m, placedSpeakers, onSetSpeakers, getCanonicalRole]);

  // [REMOVED] Redundant useEffect for LCR yaw was here.

  // [NEW] Auto-hug ALL surrounds to walls — delegated to hook
  useAutoHugSurroundsToWalls({
    restoredWides,
    placedSpeakers,
    widthM,
    lengthM,
    onSetSpeakers,
    isAnyDraggingRef,
    getCanonicalRole,
    getModelDimsM,
    sideSurroundVisualSpanM,
    mlp,
    aimSideSurroundsAtMLP,
    aimRearSurroundsAtMLP,
    aimFrontWidesAtMLP,
    lcrAngleInfo,
  });

  // [FC_CENTERLINE_LOCK] — Enforce FC X = room centerline only. Never moves other fields.
  // Skips user-positioned FC so drag result is never overwritten.
  useEffect(() => {
    if (isAnyDraggingRef.current) return; // Skip while drag is active
    if (!placedSpeakers?.length || !onSetSpeakers) return;

    let needsFix = false;
    const next = placedSpeakers.map(sp => {
      const role = getCanonicalRole(sp.role);
      if (role === 'FC' && sp.positionSource !== 'user') {
        const x = Number(sp.position?.x);
        if (!Number.isFinite(x) || Math.abs(x - centerX_m) > EPS_M) {
          needsFix = true;
          // Surgical: only fix position.x, preserve everything else exactly
          return { ...sp, position: { ...sp.position, x: centerX_m } };
        }
      }
      return sp;
    });

    if (needsFix) onSetSpeakers(next);
  }, [placedSpeakers, onSetSpeakers, centerX_m, getCanonicalRole]);

  // Active no-go enforcement for ceiling skylights: nudges any auto-placed
  // in-ceiling (overhead) speaker that lands inside a skylight opening out of
  // it. Manual (positionSource === 'user') overheads and all wall elements are
  // left untouched, so existing placement behaviour is preserved.
  useOverheadSkylightNoGo({
    placedSpeakers,
    onSetSpeakers,
    roomElements,
    widthM,
    lengthM,
    heightM,
    getModelDimsM,
    isAnyDraggingRef,
  });

  // [B44] DISABLED: SL/SR auto-adjust removed — was a no-op (early return).
  // SBL/SBR auto-adjust (disabled) removed — was a no-op (early return) and only added noise/size.

  // A) Hard-gate the legacy front-wide ribbon generation
  const ENABLE_LEGACY_FRONT_WIDE_RIBBON = false;

  // ADDED: Step 1 & 3: Confirm missing keys and create a temporary adapter for LCR
  const { augmentedZones, zoneKeysLabel } = useMemo(() => {
    const newZones = analysisResult?.zones ? { ...analysisResult.zones } : {};

    // Step 3: If LCR zone data is missing from the analysis engine, create a temporary one.
    if (!newZones.LCR?.points?.length) {
      const fl = placedSpeakers.find(s => ['FL', 'L'].includes(String(s.role).toUpperCase()));
      const fr = placedSpeakers.find(s => ['FR', 'R'].includes(String(s.role).toUpperCase()));

      if (fl?.position && fr?.position) { // Check if speaker positions exist before using widthM and lengthM
        const WALL_BUFFER_M_LCR_ADAPTER = 0.01;
        const LCR_ZONE_DEPTH_M = ZONE_DEPTH_M;
        const roomWidth = widthM || 4.5; // Use new widthM

        newZones.LCR = {
          points: [
            { x: Math.max(0, fl.position.x - 0.2), y: WALL_BUFFER_M_LCR_ADAPTER },
            { x: Math.min(roomWidth, fr.position.x + 0.2), y: WALL_BUFFER_M_LCR_ADAPTER + LCR_ZONE_DEPTH_M },
            { x: Math.min(roomWidth, fr.position.x + 0.2), y: WALL_BUFFER_M_LCR_ADAPTER },
            { x: Math.max(0, fl.position.x - 0.2), y: WALL_BUFFER_M_LCR_ADAPTER + LCR_ZONE_DEPTH_M },
          ]
        };
      }
    }

    // Step 1: Create a QA label to display the keys present in the final zones object
    const label = `zones: ${Object.keys(newZones).join(',')}`;

    return { augmentedZones: newZones, zoneKeysLabel: label };
  }, [analysisResult?.zones, placedSpeakers, widthM, lengthM, ZONE_DEPTH_M, getCanonicalRole]);

  // Consolidate overlays for rendering
  const overlaysForRendering = useMemo(() => {
    if (!hasRoomRect) return {};

    const base = { ...(_overlays || {}) };

    // NEW: Add listening area bounds for overhead zone clamping
    if (listeningAreaBounds) {
      base.listeningArea = listeningAreaBounds;
    }

    // FW zones are always computed, but overlay visibility is controlled separately
    base.FRONT_WIDE = frontWideZones;

    // This flag controls ONLY the visual overlay band, not icon rendering
    // Use `enableFrontWides` from appState to control overlay visibility.
    base.enableFrontWides = enableFrontWides;
    base.enableRp22Angles = rp22AnglesEnabled;
    
    // REMOVED: base.showOverheadZones and base.OVERHEADS derivations
    // Overhead corridors are controlled directly by OVERHEADS_2/4/6 toggles

    // Debug: Log overlay state for diagnostics
    if (typeof console !== 'undefined') {
      if (globalThis.__B44_LOGS) console.log('[RV] overlaysForRendering built', {
        overheadToggles: {
          OVERHEADS_2: !!_overlays?.OVERHEADS_2,
          OVERHEADS_4: !!_overlays?.OVERHEADS_4,
          OVERHEADS_6: !!_overlays?.OVERHEADS_6,
          enableDolbyZones: !!_overlays?.enableDolbyZones,
        }
      });
    }

    return base;
  }, [_overlays, listeningAreaBounds, frontWideZones, enableFrontWides, rp22AnglesEnabled]);

  // Rendering-only draft speaker collection — merges draft positions into placedSpeakers
  // for visual rendering (overhead icons, etc.). Never enters analysis dependencies.
  const renderSpeakers = useMemo(() => {
    if (!Array.isArray(draftSpeakersRef.current)) {
      return placedSpeakers;
    }
    const draftById = new Map(
      draftSpeakersRef.current.map((speaker) => [getSpeakerSelectionKey(speaker), speaker])
    );
    return placedSpeakers.map((speaker) => {
      const draft = draftById.get(getSpeakerSelectionKey(speaker));
      return draft || speaker;
    });
  }, [placedSpeakers, speakerDragTick]);

  // Dynamic P9 target corridors for selected overhead row (.6 layouts)
  const p9DynamicCorridors = useP9CorridorsComputed({
    selectedOverheadRow,
    rsp: mlp,
    placedSpeakers: renderSpeakers,
    roomDims: { widthM, lengthM, heightM },
    getCanonicalRole,
    dolbyLayout,
    overheadZones,
  });

  // Fixed P9 reference guides for .4 layouts — independent of speaker drag
  const p9StaticGuides = useP9StaticGuides({
    rsp: mlp,
    roomDims: { widthM, lengthM, heightM },
    dolbyLayout,
    overheadZones,
    getCanonicalRole,
  });

  // .4 → static guides; .6 → dynamic corridors; .2 → not applicable
  const p9Corridors = p9StaticGuides.applicable ? p9StaticGuides : p9DynamicCorridors;

  // Overhead speaker icons — extracted to hook
  const overheadIconElements = useOverheadIconElements({ placedSpeakers: renderSpeakers, toPx, scale, setHoveredSpeaker, overheadGlobalModel, useFrontGlobal, useMidGlobal, useRearGlobal, overheadFrontOverride, overheadMidOverride,   overheadRearOverride, bedLayerSpeakerMouseDownHandler: bedLayerSpeakerMouseDownHandlerWithSelection, handleIconEnter, handleIconMove, handleIconLeave, handleIconClick });

  // Front-wide zone rendering helper — extracted to hook
  const renderFrontWideZones = useRenderFrontWideZones({
    hasRoomRect,
    frontWideZones,
    widthM,
    lengthM,
    roomRect,
    scale,
    ZONE_DEPTH_M,
  });

  // Derived overhead count — used by useZoneComponents and overheadCorridorsOn
  const overheadCount = Array.isArray(placedSpeakers)
    ? placedSpeakers.filter(s => rvIsOverheadRole(s?.role)).length
    : 0;

  // Memoize individual zone components with unique IDs
  const ZoneComponents = useZoneComponents({
    seatingPositions,
    widthM,
    lengthM,
    scale,
    toPx,
    roomRect,
    mlpY_m,
    placedSpeakers,
    heightM,
    screen,
    lcrZoneBlocks,
    ZONE_DEPTH_M,
    frontWideZones,
    renderFrontWideZones,
    mlp,
    getCanonicalRole,
    overheadCount,
    overheadZones,
    overlaysForRendering,
    dolbyLayout,
    FADE_LEN_M,
  });


  // Seating shift helper — extracted to hook
  const { shiftSeatsToMaintainAngle } = useShiftSeatsToAngle({ lengthM, screen, seatingPositions, onSetSeatingPositions });

  const resetSideSurroundsToDefault = useResetSideSurrounds({
    onSetSpeakers,
    widthM,
    lengthM,
    sideSurroundVisualSpanM,
    getCanonicalRole,
    getSpeakerDims,
    fixedSideX,
    tvPresetKey,
  });

  // Expose functions so parent components can call them
  useImperativeHandle(ref, () => ({
    shiftSeatsToMaintainAngle,
    resetSideSurrounds: resetSideSurroundsToDefault,
    rebaseline,
    hasBaseline: () => baselineRp22 !== null,
  }), [shiftSeatsToMaintainAngle, resetSideSurroundsToDefault, rebaseline, baselineRp22]);

  // LCR overlay event listener — extracted to hook
  useApplyLcrFromDetail({ onSetSpeakers, widthM, lengthM, getCanonicalRole });

  // Derived state: seat label sets
  const {
    rowFrontWallLabelSeatIds,
    rowDistanceLabelSeatIds,
  } = useRoomDerivedState({
    dolbyLayout,
    placedSpeakers,
    seatingPositions,
    speakerPositionsView,
    overlays: _overlays,
    appState,
    getCanonicalRole,
  });

  // --- RSP pick-up / free-move / click-to-place interaction ---
  //
  // LOCKED → hold 3 s → GRABBED → release button (no commit) → free-move Y →
  // single click → place → LOCKED.  Escape while GRABBED → cancel → LOCKED.

  // Long-press activation: enter GRABBED, seed floating Y from the EXACT current
  // canonical RSP {x, y} so the dot NEVER jumps.  X is always centreline.
  const handleMlpLongPressActivate = useCallback((currentX, currentY) => {
    const x = Number(currentX);
    const y = Number(currentY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    setMlpGrab(true);
    mlpDragActiveRef.current = true;
    setMlpDragInfo({ visible: true, x, y });
  }, [setMlpDragInfo]);

  // Compute a clamped Y (1 cm resolution, room-bounded) from a pointer event.
  const _computeMlpYFromPointer = useCallback((e) => {
    if (!svgRef.current) return null;
    // Placement must undo the same zoom/pan transform as the live move.
    const cursorRoom = clientToRoom({
      svgElement: svgRef.current, clientX: e.clientX, clientY: e.clientY,
      roomRect, scale, viewOffsetPx,
    });
    if (!cursorRoom) return null;
    const roomLen = Number(lengthM) || 6.0;
    const MARGIN = 0.20;
    const rawY = Number(cursorRoom?.y);
    if (!Number.isFinite(rawY)) return null;
    const clampedY = Math.max(MARGIN, Math.min(roomLen - MARGIN, rawY));
    return Math.round(clampedY * 100) / 100;
  }, [svgRef, roomRect, scale, viewOffsetPx, lengthM]);

  // Single click to place: commit floating Y, switch to manual_position, exit
  // GRABBED.  The click location determines the final Y.
  const handleMlpPlaceClick = useCallback((e) => {
    if (!getMlpGrab()) return;
    e.preventDefault?.();
    e.stopPropagation?.();
    const finalY = _computeMlpYFromPointer(e);
    if (Number.isFinite(finalY)) {
      onSetManualRspY_m?.(finalY);
      onSetManualRspX_m?.(null);
      onSetRspMode?.("manual_position");
      // Placing the RSP via click-to-place breaks any seat binding — the RSP
      // is now a free-floating point, not bound to a designated seat.
      onClearDesignatedRspSeatId?.();
    }
    setMlpGrab(false);
    mlpDragActiveRef.current = false;
    setMlpDragInfo(null);
    clearRspDragLive();
  }, [_computeMlpYFromPointer, onSetManualRspY_m, onSetManualRspX_m, onSetRspMode, onClearDesignatedRspSeatId]);

  // Cancel: Escape while GRABBED → restore last committed Y → LOCKED.
  const handleMlpCancel = useCallback(() => {
    setMlpGrab(false);
    mlpDragActiveRef.current = false;
    setMlpDragInfo(null);
    clearRspDragLive();
  }, []);

  // SVG background mousedown — while GRABBED, any click on the canvas places.
  const handleSvgMouseDown = useCallback((e) => {
    if (!getMlpGrab()) return;
    handleMlpPlaceClick(e);
  }, [handleMlpPlaceClick]);

  // Escape key listener — cancel GRABBED on Escape.
  useEffect(() => {
    if (!mlpGrabbed) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleMlpCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mlpGrabbed, handleMlpCancel]);

  // While GRABBED, render the marker from the draft {x, y} (mlpDragInfo) so it
  // follows the pointer live without triggering the canonical RSP authority
  // chain (useEffectiveRsp → mlpY_m → seat responses → RP22).
  const _mlpMarkerDragging = mlpGrabbed && mlpDragInfo?.visible && Number.isFinite(mlpDragInfo?.y);
  const _mlpMarkerY = _mlpMarkerDragging ? mlpDragInfo.y : mlpDotY_m;
  const _mlpMarkerX = (_mlpMarkerDragging && Number.isFinite(mlpDragInfo?.x)) ? mlpDragInfo.x : mlpDotX_m;

  const MLPMarker = (
    <RvMlpMarker
      toPx={toPx}
      mlpDotX_m={_mlpMarkerX}
      mlpDotY_m={_mlpMarkerY}
      _overlays={_overlays}
      exportMode={exportMode}
      rspMode={rspMode}
      grabbed={mlpGrabbed}
      onLongPressActivate={handleMlpLongPressActivate}
      onPlaceClick={handleMlpPlaceClick}
    />
  );

  const canvasStyle = {
    margin: '0 auto',
    padding: '24px',
    width: '100%',
    maxWidth: 'none',
    overflow: 'hidden',
    position: 'relative'
  };

  const svgW = containerW;
  const svgH = containerH;


  // The pinned offset is carried on the pin's own first frame: the pin state
  // stores that same offset, so it cannot shift the card again when it lands.
  const { hudDynamicStyle } = useHudComputation({
    isHudPinned,
    hudPinnedOffsetPx: hudPinnedOffsetPx || HUD_PINNED_INITIAL_OFFSET_PX,
    hudHiddenWhenPinned,
  });

  // RP22 overhead corridors: shown whenever overheads are present in the layout  
  const overheadCorridorsOn = overheadCount > 0;


// --- Main render ---
// SAFETY: local fallbacks in case parent metrics/ids are not initialised yet
const svgWSafe = Number(svgW) || Math.max(1, Number(roomRect?.width)  || 1200);
const svgHSafe = (Number(svgH) || Math.max(1, Number(roomRect?.height) || 800)) + BOTTOM_GUTTER_PX;
const idsGrid = (ids && ids.grid) ? ids.grid : 'b44_grid_fallback';
const idsClip = (ids && ids.clip) ? ids.clip : 'b44_clip_fallback';

  // Derive frontSubs and rearSubs: empty array when config is inactive
  // Rendering gate derives from the actual rendering array (canonical instances
  // via bassInputAdapter), not the CFG mirror which may lag one frame.
  const frontSubsActive = Array.isArray(frontSubs) && frontSubs.length > 0;
  const rearSubsActive = Array.isArray(rearSubs) && rearSubs.length > 0;
  const safeFrontSubs = frontSubsActive ? frontSubs : [];
  const safeRearSubs = rearSubsActive ? rearSubs : [];

  return (
      <RvPlanCanvas
        measureMode={!!props.measureMode && exportMode === 'default' && !props.isPrinting}
        svgRef={svgRef}
        planBoundsRef={planBoundsRef}
        rvWrapRef={rvWrapRef}
        aspect={aspect}
        handlePlanPointerDown={handlePlanPointerDown}
        lastPointerRef={lastPointerRef}
        onResetView={resetView}
        onZoomIn={zoomIn}
        onZoomOut={zoomOut}
        showResetView={viewIsNonDefault}
        canvasStyle={canvasStyle}
        svgWSafe={svgWSafe}
        svgHSafe={svgHSafe}
        idsGrid={idsGrid}
        idsClip={idsClip}
        ids={ids}
        scale={scale}
        svgW={svgW}
        svgH={svgH}
        handleMouseMove={handleMouseMove}
        handleMouseUp={handleMouseUp}
        handleSvgMouseDown={handleSvgMouseDown}
        mlpGrabbed={mlpGrabbed}
        roomRect={roomRect}
        placedSpeakers={placedSpeakers}
        getCanonicalRole={getCanonicalRole}
        dolbyLayout={dolbyLayout}
        onPanPointerDown={onPanPointerDown}
        onPanPointerMove={onPanPointerMove}
        onPanPointerUp={onPanPointerUp}
        isPanning={isPanning}
        zoom={zoom}
        panX={panX}
        panY={panY}
        viewOffsetPx={viewOffsetPx}
        widthM={widthM}
        lengthM={lengthM}
        heightM={heightM}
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
        screen={screen}
        actualScreenFrontY={actualScreenFrontY}
        showBaffle={showBaffle}
        showScreen={showScreen}
        SCREEN_THICKNESS_M={SCREEN_THICKNESS_M}
        screenFrontPlaneM={screenFrontPlaneM}
        screenPlaneMode={screenPlaneMode}
        mlp={mlp}
        mlpPoint={mlpPoint}
        seatingPositions={seatingPositions}
        augmentedZones={augmentedZones}
        getModelDimsM={getModelDimsM}
        WALL_BUFFER_M={WALL_BUFFER_M}
        overheadZones={overheadZones}
        p9Corridors={p9Corridors}
        dragging={dragging}
        draggedItemId={draggedItemId}
        frontWideZones={frontWideZones}
        hasRoomRect={hasRoomRect}
        ZoneComponents={ZoneComponents}
        getDolbyZoneSpecs={getDolbyZoneSpecs}
        arcPathForBand={arcPathForBand}
        roomElements={roomElements}
        getSpeakerVisibility={getSpeakerVisibility}
        appState={appState}
        rolesForLayout={rolesForLayout}
        showMlpRuler={showMlpRuler}
        draftFrontSubsRef={draftFrontSubsRef}
        draftRearSubsRef={draftRearSubsRef}
        frontSubs={safeFrontSubs}
        rearSubs={safeRearSubs}
        frontSubsCfg={frontSubsCfg}
        rearSubsCfg={rearSubsCfg}
        showRoomModesOverlay={showRoomModesOverlay && exportMode === 'default' && !props.isPrinting}
        modeRange={props.modeRange}
        showThrowDistance={showThrowDistance || projectorThrowVisible}
        handleMouseDown={handleMouseDownWithProjectorToggle}
        rowFrontWallLabelSeatIds={rowFrontWallLabelSeatIds}
        rowDistanceLabelSeatIds={rowDistanceLabelSeatIds}
        _overlays={_overlays}
        hudPinnedSeatId={null}
        handleSeatMouseEnter={handleSeatMouseEnter}
        handleSeatMouseLeave={handleSeatMouseLeave}
        handleSeatClick={handleSeatClick}
        clampMlpY={clampMlpY}
        MLPMarker={MLPMarker}
        overheadIconElements={overheadIconElements}
        aimAtMLP={aimAtMLP}
        aimFrontWidesAtMLP={aimFrontWidesAtMLP}
        aimSideSurroundsAtMLP={aimSideSurroundsAtMLP}
        aimRearSurroundsAtMLP={aimRearSurroundsAtMLP}
        lcrAngleInfo={lcrAngleInfo}
        bedLayerSpeakerMouseDownHandler={bedLayerSpeakerMouseDownHandler}
        onSpeakerAimToggle={handleBedLayerSpeakerAimToggle}
        handleIconEnter={handleIconEnter}
        handleIconMove={handleIconMove}
        handleIconLeave={handleIconLeave}
        handleIconClick={handleIconClick}
        effectiveHoveredSeat={effectiveHoveredSeat}
        visiblePlanSpeakers={visiblePlanSpeakers}
        floorDeg={floorDeg}
        dragWarning={dragWarning}
        tooltip={tooltip}
        hoveredSpeaker={hoveredSpeaker}
        tooltipData={tooltipData}
        hudDynamicStyle={hudDynamicStyle}
        onHudHeaderMouseDown={onHudHeaderMouseDown}
        onHudClose={handleHudClose}
        hudElRef={hudElRef}
        setHudHiddenWhenPinned={setHudHiddenWhenPinned}
        hudHiddenWhenPinned={hudHiddenWhenPinned}
        isHudPinned={isHudPinned}
        speakerTooltip={speakerTooltip}
        hudPosition={hudPositionPx}
        subDragTick={subDragTick}
        subSnapState={subSnapState}
        lastValidDraftFrontSubs={_lastValidDraftFrontSubsRef.current}
        lastValidDraftRearSubs={_lastValidDraftRearSubsRef.current}
        draftSeatsRef={draftSeatsRef}
        seatDragTick={seatDragTick}
        draftSpeakersRef={draftSpeakersRef}
        speakerDragTick={speakerDragTick}
        liveSpeakerPositions={liveSpeakerPositions}
        dragImpact={{ baseline: baselineRp22, live: liveRp22, baselineP20Results, currentP20Results,
          inputs: props.impactInputs, kind: mlpGrabbed ? 'mlpMarker' : dragType || (liveSpeakerPositions ? 'speaker' : null),
          isActive: impactActive, cardVisible: liveImpactMode !== 'off' && (impactActive || showLiveImpactCard),
          bass: sharedBassResults?.roomPreviewResult, bassUpdating: sharedBassResults?.roomPreviewUpdating }}
        onAcceptBaseline={acceptBaseline}
        onDismissCard={dismissCard}
        isPostDrag={!impactActive && showLiveImpactCard}
        liveImpactMode={liveImpactMode}
        roomElementDragInfo={roomElementDragInfo}
        projectorDragInfo={projectorDragInfo}
        customWallSelectedId={selectedWallId}
        onSelectCustomWall={setSelectedWallId}
        customWallSnapIndicators={snapIndicators}
        projectorThrowWarning={{
          ...projectorThrowWarning,
          lensX: projectorPosition?.lensX ?? null,
          lensY: projectorPosition?.lensY ?? null,
        }}
        seatDimensions={seatDimensions}
        dimensionSeatId={dimensionSeatId}
        selectedSeatId={selectedSeatId}
        seatGesture={seatGesture}
        mlpDragInfo={mlpDragInfo}
        dragType={dragType}
        isSeatSnapping={isSeatSnapping}
      />
  );
});