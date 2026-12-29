"use client";
import EditingPause from '@/components/roomdesigner/EditingPause';
import React, { useState, useMemo, useCallback, useEffect, useRef, Suspense, useSyncExternalStore } from "react";
import { Ruler, Speaker } from "lucide-react";
import { SidebarInset } from "@/components/ui/sidebar"; // NEW: Import SidebarInset
import { CollapsiblePanel } from "@/components/ui/CollapsiblePanel";
import ResizableTwoColumnLayout from "@/components/ui/ResizableTwoColumnLayout";
import ResetDesignerDialog from "@/components/roomdesigner/ResetDesignerDialog";
import { useGuideRange } from "@/components/room/bass/seatingGuide/guideStore";
import AppStateProvider, { useAppState, useScreenFrontPlaneY } from "@/components/AppStateProvider";
import { useActiveProjectId } from "@/components/state/project-session";
import { useCanonicalProject } from "@/components/state/projectHydrationStore";
import buildEngineeringPublicationDesignState from "@/components/roomdesigner/utils/buildEngineeringPublicationDesignState";
import { publishDesignReviewHandoff, publishBassPendingIndicator, clearBassPendingIndicator, clearDesignReviewHandoff, publishAsdrUnavailableIndicator, clearAsdrUnavailableIndicator, publishSeatPriorityFingerprint, clearSeatPriorityFingerprint, publishRoomDimsMissingIndicator, clearRoomDimsMissingIndicator, readDesignReviewHandoff, publishPartialDesignRating, clearPartialDesignRating } from "@/components/state/designReviewHandoff";
import { isRetainedSummaryStillValid } from "@/components/state/designRatingPublicationAuthority";
import { buildSeatPriorityFingerprint } from "@/components/utils/seatScopeAuthority";
import { useEngineeringPublicationEffect } from "@/components/proposal/engineeringAuthority/useEngineeringPublicationEffect";
import EngineeringPublicationStatus from "@/components/engineering/EngineeringPublicationStatus";

// Hooks and utils (kept eager; they are light and provide guards below)
import { useRP22AnalysisEngine } from "@/components/hooks/useRP22AnalysisEngine";
import { computeMLPAndPrimary } from "@/components/utils/computeMLPAndPrimary";
import { serializeProject } from "@/components/utils/serializeProject";
import { equalizeBedAngles } from "@/components/optimizer/equalizeBedAngles";
import { getBedPads, computeFrontRowCenter } from "@/components/room/padsGeometry";
import { backSweepGaps, backSweepGap2 } from "@/components/utils/surroundBackSweep";
import { placeSubsForFrontWall } from "@/components/room/utils/placeSubs";
import { debug } from "@/components/utils/consolePolyfill";
import { safeGroup, safeTable } from "@/components/utils/safeLog"; // NEW: Import safe logging
import { getSpeakerModelMeta } from "@/components/models/speakers/registry"; // NEW: For model metadata
import { yHalfExtentM_physical, isRenderableSpeaker } from "@/components/room/rv/RenderPrimitives"; // PHYSICAL half-extent (no render stroke) for persisted geometry
import { calculateLcrConstraints } from "@/components/room/constraints/lcrConstraints";
import { detectFrontStageMode } from "@/components/roomdesigner/utils/lcrHeightAuthority";
import { placeSubwoofers } from '@/components/room/placement/placeSubwoofers'; // NEW import // FIX: Added 'from' keyword
import { computeFrontWideZonesStrict } from "@/components/utils/frontWideZones"; // NEW import
import { SHOW_DEBUG_LOGS } from '../components/utils/diagnostics'; // NEW: Import SHOW_DEBUG_LOGS
import { distanceFor57_5FromWidth, buildRowCenters } from '@/components/room/seatingUtils';
import { useEffectiveRsp } from '@/components/room/rsp/useEffectiveRsp';
import { resolveRspScreenFrontPlaneM, resolveRspScreenWidthM } from '@/components/room/rsp/screenGeometryResolver';
import { useRoomDesignerPlacementOptimisers } from '@/components/room/bass/stage2/useRoomDesignerPlacementOptimisers';
import { computeAllSeatSplMetrics, getMlpSeat } from "@/components/utils/spl/centralSplEngine";
import { usePriceCalculation } from "@/components/pricing/usePriceCalculation";
import { useAbfuserInclusion } from "@/components/roomdesigner/useAbfuserInclusion";
import { useRoomDesignerCommercialSelections } from "@/components/roomdesigner/useRoomDesignerCommercialSelections";
import { computeSeatHudMetrics } from "@/components/utils/computeSeatHudMetrics";
import { rolesForLayout } from "@/components/utils/surroundRoleMap";
import { deriveSubwoofersFromCfg } from "@/components/utils/deriveSubwoofersFromCfg";
import { bassInputAdapter } from "@/components/utils/subwooferInstanceMigration";
import { drawableSubwoofers } from "@/components/utils/subwooferDrawingAuthority";
import { safeCanon, mergePreserveOverheads, cloneRoleWithModel, speakersEqual, preserveSurroundModels } from "@/components/room/utils/speakerHelpers";
import { DOLBY_PRESETS, seedSpeakersFromPreset, getTargetOverheadIds, ensureAtmosOverheads } from "@/components/room/utils/dolbyHelpers";
import { getModelDimsM } from "@/components/roomdesigner/utils/getModelDimsM";
import { useUrlQuery, useSurroundGroupDepths, parseProjectJson, getMlpPoint } from "@/components/roomdesigner/RoomDesignerHelpers";
import { _isNum, _degToRad, _wrap180, _projectHalfExtent, _getDimsM } from "@/components/roomdesigner/utils/speakerDepthHelpers";
import { useFrontWideZones } from "@/components/hooks/useFrontWideZones";
import { useAnalysisSpeakers } from "@/components/hooks/useAnalysisSpeakers";
import { useAllSeatSplMetrics } from "@/components/hooks/useAllSeatSplMetrics";
import { useProjectLoader } from "@/components/hooks/useProjectLoader";
import SharedProjectReadOnlyBanner from "@/components/roomdesigner/SharedProjectReadOnlyBanner";
import { useAuth } from "@/lib/AuthContext";
import EditingControlBanner from "@/components/roomdesigner/EditingControlBanner";
import { useEditingControl } from "@/components/roomdesigner/useEditingControl";
import { useSpeakerSystemStore } from "@/components/hooks/useSpeakerSystemStore";
import { useSpeakerReconciliation } from "@/components/hooks/useSpeakerReconciliation";
import { useSeatingRebuild } from "@/components/hooks/useSeatingRebuild";
import { useSeatingCentreline } from "@/components/hooks/useSeatingCentreline"; import { useScreenSizeReposition, isFixedScreenSeating } from "@/components/hooks/useScreenSizeReposition";
import { useSubwooferSync } from "@/components/hooks/useSubwooferSync";
import { useInRoomDepths } from "@/components/hooks/useInRoomDepths";
import RoomDesignerHeader from "@/components/roomdesigner/RoomDesignerHeader";
import RoomDesignerPlanToolbar from "@/components/roomdesigner/RoomDesignerPlanToolbar";
import ViewModeLayout from "@/components/roomdesigner/ViewModeLayout";
import WorkspaceViewSelector from "@/components/roomdesigner/WorkspaceViewSelector";
import AimLoudspeakerControls from "@/components/roomdesigner/AimLoudspeakerControls";
import OptionsPanel from "@/components/roomdesigner/OptionsPanel";
import RoomDesignerControlsPanel from "@/components/roomdesigner/RoomDesignerControlsPanel";
import PersistentBackgroundAnalysis from "@/components/roomdesigner/PersistentBackgroundAnalysis";
import BassBackgroundAnalysisOwner from "@/components/room/bass/BassBackgroundAnalysisOwner";
import PlacementGuidePreparation from "@/components/room/bass/seatingGuide/usePlacementGuidePreparation";
import FrontElevation from "@/components/room/FrontElevation";
import SideElevationPanel from "@/components/room/SideElevationPanel";
import IsometricView from "@/components/room/isometric/IsometricView";
import { useGuardedSetter } from "@/components/roomdesigner/useGuardedSetter";
import { useElevationDragHandlers } from "@/components/roomdesigner/hooks/useElevationDragHandlers";
import { useSubwooferCompatibilityActions } from "@/components/hooks/useSubwooferCompatibilityActions";
import { subscribeAsdrVisibility, getAsdrVisibility, setAsdrVisibility } from "@/components/state/asdrVisibilityStore";
import { useAppDesignRating } from "@/components/hooks/useAppDesignRating";
import { useVersionedEngineeringAuthority } from "@/components/engineering/useVersionedEngineeringAuthority";
import { hasMinimumSystemForAsdr } from "@/components/utils/minimumSystemForAsdr";
import DesignRecommendationEngine from "@/components/recommendations/DesignRecommendationEngine";

// Safe lazy imports that work with both named and default exports
const RoomDimensions = React.lazy(() =>
import("@/components/room/RoomDimensions").
then((m) => ({ default: m.default ?? m.RoomDimensions }))
);

const ScreenConfiguration = React.lazy(() =>
import("@/components/room/ScreenConfiguration").
then((m) => ({ default: m.default ?? m.ScreenConfiguration }))
);

const SeatingLayout = React.lazy(() =>
import("@/components/room/SeatingLayout").
then((m) => ({ default: m.default ?? m.SeatingLayout }))
);

const SpeakerPlacement = React.lazy(() =>
import("@/components/room/SpeakerPlacement").
then((m) => ({ default: m.default ?? m.SpeakerPlacement }))
);

const RoomElements = React.lazy(() =>
import("@/components/room/RoomElements").
then((m) => ({ default: m.default ?? m.RoomElements }))
);

// BassResponse is now rendered exclusively inside BassDesignAssistant.
// The standalone import was dead code — removed to avoid confusion.

// Direct imports (these are default exports)
// Fix: Change RoomVisualisation to be lazy-loaded as it's used within Suspense.
const RoomVisualisation = React.lazy(() =>
import("@/components/room/RoomVisualisation").
then((m) => ({ default: m.default ?? m.RoomVisualisation }))
);
import { ErrorBoundary } from "@/components/dev/ErrorBoundary";
import SubwooferMenu from "@/components/room/SubwooferMenu"; // new
import SpeakerPositionsReadout from "@/components/room/SpeakerPositionsReadout";

import RP22CompliancePanel from "@/components/rp22/RP22CompliancePanel";

// (debug log removed to save space)


function RoomDesignerWithState() {
  // All hook calls must be unconditional and at the top level
  const appState = useAppState();
  React.useEffect(() => {
    if (!import.meta.env?.DEV || !globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) return;
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) if (entry.duration >= 200) {
        console.info('[designer-task]', Math.round(performance.timeOrigin + entry.startTime), Math.round(entry.duration));
      }
    });
    observer.observe({ type: 'longtask' });
    return () => observer.disconnect();
  }, []);
  const sessionActiveProjectId = useActiveProjectId();
  const { projectId: initialProjectIdFromUrl } = useUrlQuery();

  // Single source of truth for the project ID.
  // A valid project identity is always required — the page shell redirects to
  // Projects when neither a URL param nor a session active project is present,
  // so resolvedProjectId is guaranteed non-null inside RoomDesignerWithState.
  const resolvedProjectId = initialProjectIdFromUrl || sessionActiveProjectId || null;
  const isProjectMode = true;

  // NEW: Refs for speaker rescue on room resize
  const prevRoomDimsRef = useRef(null);
  const isDraggingRef = useRef(false);
  const visualisationRef = React.useRef(null);
  const didUserRequestResetRef = useRef(false);
  const fixedScreenSeatsRef = useRef(null);
  const lastScreenWidthForMlpRef = useRef(null);
  const lastScreenFrontPlaneForMlpRef = useRef(null);

  // NEW: Seating config epoch tracking for loaded projects
  const [seatingConfigEpoch, setSeatingConfigEpoch] = useState(0);
  const seatingLoadedEpochRef = useRef(0);



  // Temporary variables for values that might be undefined if appState is null
  // (Assumes AppStateProvider has been updated to provide these)
  const _roomDims = appState?.roomDims;
  const _setRoomDims = appState?.setRoomDims;

  // CRITICAL: Define stableDimensions EARLY (before any hooks that use it)
  // This is the canonical room dimensions object used throughout RoomDesigner
  const stableDimensions = useMemo(() => {
    const dims = {
      width: Number(_roomDims?.widthM) || 4.5,
      length: Number(_roomDims?.lengthM) || 6.0,
      height: Number(_roomDims?.heightM) || 2.8,
      widthM: Number(_roomDims?.widthM) || 4.5,
      lengthM: Number(_roomDims?.lengthM) || 6.0,
      heightM: Number(_roomDims?.heightM) || 2.8,
    };

    if (globalThis.__B44_LOGS) {
      console.log('[RoomDesigner] stableDimensions', dims);
    }

    return dims;
  }, [_roomDims?.widthM, _roomDims?.lengthM, _roomDims?.heightM]);

  const dimensions = stableDimensions; // legacy alias to prevent ReferenceError

  const _selectedSpeakersByRole = appState?.selectedSpeakersByRole;
  const _setSelectedSpeakersByRole = appState?.setSelectedSpeakersByRole;
  const _speakerNodes = appState?.speakerNodes;
  const _setSpeakerNodes = appState?.setSpeakerNodes;

  const _seatingPositions = appState?.seatingPositions;
  const seats = Array.isArray(_seatingPositions) ? _seatingPositions : [];


  const _seatingRows = appState?.seatingRows;
  const _seatsPerRow = appState?.seatsPerRow;
  const _seatsPerRowByRow = appState?.seatsPerRowByRow; // NEW
  const _setSeatsPerRowByRow = appState?.setSeatsPerRowByRow; // NEW
  const _seatingBlockOffset = appState?.seatingBlockOffset;
  const _seatSpacing = appState?.seatSpacing;
  const _mlpBasis = appState?.mlpBasis;
  // SEPARATION: seatingArrangementBasis controls how rows are distributed around the
  // fixed RSP anchor. It is independent of the true RSP position (driven by seatingBlockOffset).
  // Initialise from persisted mlpBasis so loaded projects restore correctly.
  const [seatingArrangementBasis, _setSeatingArrangementBasis] = useState(
    () => appState?.mlpBasis || 'front'
  );
  const setSeatingArrangementBasis = React.useCallback((next) => {
    _setSeatingArrangementBasis(next);
    // NOTE: intentionally not calling appState.setMlpBasis here.
    // seatingArrangementBasis is local to RoomDesigner for row-distribution only.
    // The true RSP is always derived from mlpY_m (screen geometry + offset).
  }, []);
  const _roomElements = appState?.roomElements;
  const _frozenTabs = appState?.frozenTabs;
  const _isFrozen = appState?.isFrozen;
  const _sevenBedLayoutType = appState?.sevenBedLayoutType;
  const _overlays = appState?.overlays;
  const _setOverlays = appState?.setOverlays;
  // Speaker Positions is now an On/Off toggle (Plan View only).
  // Migrate legacy values: 'plan'/'both' -> 'plan' (On); 'off'/'table'/other -> 'off' (Off).
  const rawSpeakerPositionsView = _overlays?.SPEAKER_POSITIONS_VIEW;
  const speakerPositionsView = rawSpeakerPositionsView === 'plan' || rawSpeakerPositionsView === 'both'
    ? 'plan'
    : 'off';
  const setSpeakerPositionsView = useCallback((nextView) => {
    if (!_setOverlays || (nextView !== 'off' && nextView !== 'plan')) return;
    _setOverlays((previous) => ({ ...(previous || {}), SPEAKER_POSITIONS_VIEW: nextView }));
  }, [_setOverlays]);
  const _frontSubsCfg = appState?.frontSubsCfg;
  const _rearSubsCfg = appState?.rearSubsCfg;
  const setSubwoofers = appState?.setSubwoofers;
  const _screen = appState?.screen;
  const _setScreen = appState?.setScreen;
  const _enableFrontWides = appState?.enableFrontWides;
  const _setEnableFrontWides = appState?.setEnableFrontWides;
  const _rowSpacingM = appState?.rowSpacingM;
  const _setRowSpacingM = appState?.setRowSpacingM;
  const _overheadGlobalModel = appState?.overheadGlobalModel;
  const _setOverheadGlobalModel = appState?.setOverheadGlobalModel;
  const _overheadFrontOverride = appState?.overheadFrontOverride;
  const _setOverheadFrontOverride = appState?.setOverheadFrontOverride;
  const _overheadMidOverride = appState?.overheadMidOverride;
  const _setOverheadMidOverride = appState?.setOverheadMidOverride;
  const _overheadRearOverride = appState?.overheadRearOverride;
  const _setOverheadRearOverride = appState?.setOverheadRearOverride;
  const _useFrontGlobal = appState?.useFrontGlobal;
  const _setUseFrontGlobal = appState?.setUseFrontGlobal;
  const _useMidGlobal = appState?.useMidGlobal;
  const _setUseMidGlobal = appState?.setUseMidGlobal;
  const _useRearGlobal = appState?.useRearGlobal;
  const _setUseRearGlobal = appState?.setUseRearGlobal;


  const store = useSpeakerSystemStore();



  // Use session active project ID (from Projects page), fallback to URL param for legacy support
  const activeProjectId = sessionActiveProjectId || initialProjectIdFromUrl;



  // Use AppState dolbyLayout directly (no local state override)
  const dolbyPreset = appState?.dolbyLayout || "5.1";
  const setDolbyPreset = appState?.setDolbyLayout;
  const [lcrAngleDeg, setLcrAngleDeg] = useState(0); // Live angle readout
  const [subWarnings, setSubWarnings] = useState({ front: [], rear: [] });

  // Commercial selections (manual extras, price-display basis, difficulty) are
  // app state, hydrated from the loaded version: report navigation, refresh and
  // reopen cannot reset a priced selection to its default.
  const {
    manualExtras, setManualExtras,
    priceMode, setPriceMode,
    showPrices, setShowPrices,
    difficultyMultiplier, setDifficultyMultiplier,
  } = useRoomDesignerCommercialSelections(appState);
  const [soundbarSelections, setSoundbarSelections] = useState({});
  const showAsdr = useSyncExternalStore(subscribeAsdrVisibility, getAsdrVisibility);
  // Abfuser authority: the ADI recommendation plus the included (priced)
  // quantity. The recommendation is the default inclusion, a manual override is
  // preserved, and Acoustic Treatment off includes nothing.
  // The included quantity may only be written back once the project has finished
  // loading, so a transient pre-hydration recommendation can never become the
  // stored (priced) selection.
  const { abfuserRecommendation, includedAbfuserQty } = useAbfuserInclusion(appState, {
    hydrated: appState?.isProjectHydrationReady === true,
  });
  const [showMlpRuler, setShowMlpRuler] = useState(false); // MLP Position Ruler toggle
  const [localLiveImpactMode, setLocalLiveImpactMode] = React.useState("off");
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [freeMoveLcr, setFreeMoveLcr] = useState(false); // Free Move (LCR) toggle
  const [modeRange, setModeRange] = useGuideRange();
  const [measureMode, setMeasureMode] = useState(false);
  useEffect(() => { setMeasureMode(false); }, [resolvedProjectId, appState?.activeVersionId]);
  const [leftPanelView, setLeftPanelView] = useState('plan'); // 'plan' | 'front' | 'side'
  const [sideElevationWall, setSideElevationWall] = useState('right'); // 'left' | 'right'
  // Workspace view mode: 'split' (default) | 'plan' | 'technical'. Presentation only.
  const [viewMode, setViewMode] = useState('split');

  // --- bed rears required? (SBL/SBR) ---
  const layoutMajor = parseInt(String(dolbyPreset || "5.1").split(".")[0], 10) || 5;
  const isNineBedLayout = layoutMajor >= 9;
  const useWidesInsteadOfRears = _sevenBedLayoutType === "wides";
  const expectsRears = layoutMajor >= 9 || layoutMajor === 7 && !useWidesInsteadOfRears;
  
  // Extra surrounds only for 9.x.x layouts
  const allowExtraSurrounds = isNineBedLayout;
  
  // LCR aim from AppState (persisted)
  const lcrAimMode = appState?.lcrAimMode || "flat";
  const setLcrAimMode = appState?.setLcrAimMode;

  // screen state is now managed directly by AppState, removed local useState here.

  // Track preset changes to prevent unnecessary re-seeding
  const lastPresetRef = React.useRef(dolbyPreset);
  useEffect(() => {lastPresetRef.current = dolbyPreset;}, [dolbyPreset]);
  
  // NEW: Auto-reset extra surrounds count only after a real 9-bed -> non-9-bed transition
  const didSkipInitialLoadedExtraSurroundResetRef = useRef(false);
  const prevIsNineBedLayoutRef = useRef(isNineBedLayout);

  useEffect(() => {
    const wasNineBedLayout = prevIsNineBedLayoutRef.current;
    prevIsNineBedLayoutRef.current = isNineBedLayout;

    // Never reset on the first pass after mount / reopen.
    if (!didSkipInitialLoadedExtraSurroundResetRef.current) {
      didSkipInitialLoadedExtraSurroundResetRef.current = true;
      return;
    }

    // Only react to a real layout transition, not to loaded extraSurroundCount changes.
    if (wasNineBedLayout === isNineBedLayout) {
      return;
    }

    if (isNineBedLayout) {
      return;
    }

    // Only force reset after a real allowed -> disallowed layout change.
    if (wasNineBedLayout && (appState?.extraSurroundCount ?? 0) !== 0) {
      appState?.setExtraSurroundCount?.(0);
    }
  }, [
    isNineBedLayout,
    appState?.extraSurroundCount,
    appState?.setExtraSurroundCount
  ]);

  // NOTE: stableDimensions is already defined earlier (line 1539) - do not redeclare

  // ⚠️ Hoisted memos so they’re initialized before any effects that depend on them
  // stableScreen now directly depends on _screen from appState
  const stableScreen = useMemo(() => ({
    mountMode: _screen?.mountMode || "floating",
    visibleWidthInches: Number(_screen?.visibleWidthInches) || 100,
    aspectRatio: _screen?.aspectRatio || "16:9",
    floatDepthM: Number(_screen?.floatDepthM) || 0.20,
    heightFromFloorM: Number(_screen?.heightFromFloorM) || 0.5,
    manualMode: _screen?.manualMode || false,
    manualWidthM: Number(_screen?.manualWidthM) || 0,
    manualHeightM: Number(_screen?.manualHeightM) || 0,
    tvPresetKey: _screen?.tvPresetKey || null,
    tvWidthMm: Number(_screen?.tvWidthMm) || null,
  }), [_screen?.visibleWidthInches, _screen?.aspectRatio, _screen?.floatDepthM, _screen?.heightFromFloorM, _screen?.manualMode, _screen?.manualWidthM, _screen?.manualHeightM, _screen?.mountMode, _screen?.tvPresetKey, _screen?.tvWidthMm]);

  // --- Screen width used for MLP + row centres (must be available even if Screen Size panel was never opened) ---
  const screenVisibleWidthInchesEffective = useMemo(() => {
    const s = stableScreen || _screen || appState?.screen || {};

    // 0) TV preset is authoritative when present
    const TV_KEY_TO_INCHES = { tv65: 55.55, tv77: 67.36, tv83: 72.52, tv100: 87.80 };
    if (s?.tvPresetKey && TV_KEY_TO_INCHES[s.tvPresetKey]) {
      return TV_KEY_TO_INCHES[s.tvPresetKey];
    }

    // 1) Preferred: already in inches
    const vwi = Number(s?.visibleWidthInches);
    if (Number.isFinite(vwi) && vwi > 0) return vwi;

    // 2) Manual width in metres -> inches
    const mw = Number(s?.manualWidthM);
    if (Number.isFinite(mw) && mw > 0) return mw / 0.0254;

    // 3) Manual height + aspect ratio -> width
    const mh = Number(s?.manualHeightM);
    const ar = Number(s?.aspectRatio);
    if (Number.isFinite(mh) && mh > 0 && Number.isFinite(ar) && ar > 0) {
      return (mh * ar) / 0.0254;
    }

    // 4) If nothing exists yet, use a conservative default so we DON'T drift
    // (This is only a temporary geometry anchor; once the real screen width arrives,
    //  the effect will run again and seats/MLP will update.)
    return 120; // 120" default
  }, [stableScreen, _screen, appState?.screen]);

  // Compute MLP (green dot) and row centers from screen plane
  useEffect(() => {
    // In manual_position mode, manualRspY_m is the sole authority for mlpY_m.
    // The effectiveRspY_m write-back effect (below) handles updates.
    // This screen-geometry writer must not run or it will overwrite the manual RSP.
    const currentRspMode = appState?.rspMode || "auto_from_screen";
    if (currentRspMode === "manual_position" || currentRspMode === "seat_bound") return;

    // Pull needed values
    // Prefer the published screen front plane from RV.
    // IMPORTANT: Do NOT calculate/store mlpY_m until this is a real finite number,
    // otherwise the MLP dot "locks in" a consistent wrong offset on first load.
    const screenFrontPlaneM_raw = appState?.screenFrontPlaneM;
    // Use real value when available; otherwise derive a first-pass fallback so the
    // green dot is positioned correctly on first load without waiting for RV to publish.
    const screenFrontPlaneM =
      (Number.isFinite(screenFrontPlaneM_raw) && screenFrontPlaneM_raw > 0)
        ? Number(screenFrontPlaneM_raw)
        : (Number.isFinite(Number(_screen?.screenPlaneY_m)) && Number(_screen?.screenPlaneY_m) > 0
            ? Number(_screen?.screenPlaneY_m)
            : (Number.isFinite(Number(_screen?.floatDepthM)) && Number(_screen?.floatDepthM) > 0
                ? Number(_screen?.floatDepthM)
                : 0.20));

    // Same viewable-width authority as the displayed RSP (useEffectiveRsp below).
    const screenVisibleWidthM = resolveRspScreenWidthM(_screen);

    const rows = Number(_seatingRows) || 1;
    const rowSpacing = Number(_rowSpacingM) || 1.8; // default 1.8m
    // SEPARATION: use seatingArrangementBasis (not _mlpBasis / true RSP basis)
    // to distribute rows around the fixed RSP anchor (fixedMlpY).
    const mlpReference = seatingArrangementBasis; // 'front' | 'back' | 'all'

    // Must have screen width
    if (!Number.isFinite(screenVisibleWidthM)) {
      return;
    }

    // First-load scratch guard: if starter mlpY_m is already written and user hasn't
    // changed seating yet, don't overwrite the clean starter anchor on first pass.
    // EXCEPTION: always re-run when the screen width has changed so MLP tracks 57.5°.
    const hasProjectId = resolvedProjectId || projectIdState;
    const screenWidthChanged = lastScreenWidthForMlpRef.current !== null &&
      Math.abs(lastScreenWidthForMlpRef.current - screenVisibleWidthInchesEffective) > 0.01;
    lastScreenWidthForMlpRef.current = screenVisibleWidthInchesEffective;

    // Also bypass the guard when the live screen plane has moved (e.g. front speaker clearance)
    // On first load (ref is null), treat it as changed if real plane differs from fallback
    const fallbackScreenPlaneM =
      (Number.isFinite(Number(_screen?.screenPlaneY_m)) && Number(_screen?.screenPlaneY_m) > 0)
        ? Number(_screen?.screenPlaneY_m)
        : Number(_screen?.floatDepthM) || 0.20;

    const screenPlaneChanged =
      lastScreenFrontPlaneForMlpRef.current === null
        ? Math.abs(screenFrontPlaneM - fallbackScreenPlaneM) > 0.005
        : Math.abs(lastScreenFrontPlaneForMlpRef.current - screenFrontPlaneM) > 0.005; // 5mm threshold

    lastScreenFrontPlaneForMlpRef.current = screenFrontPlaneM;

    // 1. Compute ideal distance for 57.5° FOV (base position)
    const idealDistM = distanceFor57_5FromWidth(screenVisibleWidthM);

    // AUTO RSP: always pure screen geometry, never offset by seatingBlockOffset.
    // seatingBlockOffset shifts seats only — it must NOT move the RSP green dot.
    const fixedMlpY = screenFrontPlaneM + idealDistM;

    if (
      loadState?.phase === "scratch" &&
      !hasProjectId &&
      (seatingLoadedEpochRef?.current ?? 0) === 0 &&
      !screenWidthChanged &&
      !screenPlaneChanged &&
      Number.isFinite(appState?.mlpY_m) &&
      Math.abs(Number(appState.mlpY_m) - fixedMlpY) <= 0.005
    ) {
      return;
    }
    if (SHOW_DEBUG_LOGS && globalThis.__B44_LOGS) console.log('[MLP 57.5° verify]', { screenFrontPlaneM: screenFrontPlaneM.toFixed(3), screenVisibleWidthM: screenVisibleWidthM.toFixed(3), idealDistM: idealDistM.toFixed(3), offset: Number(_seatingBlockOffset), fixedMlpY: fixedMlpY.toFixed(3) });

    // 3. Build row centers around the FIXED MLP according to reference mode
    let centersRaw = buildRowCenters?.(fixedMlpY, rows, rowSpacing, mlpReference) || [];

    // SAFETY: if buildRowCenters misbehaves or returns wrong length, force one centre per row
    if (!Array.isArray(centersRaw) || centersRaw.length !== rows) {
      if (SHOW_DEBUG_LOGS) {
        if (globalThis.__B44_LOGS) console.warn(`[Seats] buildRowCenters returned ${centersRaw?.length ?? 'null'} centers for ${rows} rows. Using fallback.`);
      }
      centersRaw = [];
      for (let i = 0; i < rows; i++) {
        centersRaw.push(fixedMlpY + i * rowSpacing);
      }
    }

    // 4. Clamp row centers to room bounds
    const len = Number(stableDimensions?.length) || Number(appState?.roomDims?.lengthM) || 6.0;
    const MIN_Y = 0.40;
    const MAX_Y = len - 0.40;
    const _clampY = (y) => Math.max(MIN_Y, Math.min(MAX_Y, y));

    const centers = centersRaw.map((y) => _clampY(y));

    // ADI Apply must not rewrite the established row centres when the auto RSP
    // changes. On cold reopen, the saved user-placed seats/centres are authority.
    const fixedAdi = isFixedScreenSeating(fixedScreenSeatsRef, appState,
      stableDimensions.length, stableDimensions.width, seatingConfigEpoch);
    const restoredFixed = !screenRepositionRef.current && appState?.isProjectHydrationReady &&
      Array.isArray(appState?.seatingPositions) && appState.seatingPositions.length > 0 &&
      appState.seatingPositions.every(s => s.positionSource === "user") &&
      seatingConfigEpoch === seatingLoadedEpochRef.current && !didUserRequestResetRef.current;
    if (!fixedAdi && !restoredFixed && typeof appState?.setRowCentersM === 'function') {
      appState.setRowCentersM(centers);
    }

    // 5. Store the FIXED MLP position (green dot).
    // This is always derived from the 57.5° distance + viewing offset, never from row centres.
    const mlpRounded = Math.round(fixedMlpY * 1000) / 1000;

    if (typeof appState?.setMlpY_m === 'function') {
      appState.setMlpY_m((prev) => {
        const prevRounded = Number.isFinite(prev) ? Math.round(prev * 1000) : null;
        const newRounded = Math.round(mlpRounded * 1000);
        return prevRounded === newRounded ? prev : mlpRounded;
      });
    }

    // Temporary telemetry (remove after verify)
    if (SHOW_DEBUG_LOGS && typeof console !== 'undefined' && Math.random() < 0.05) {
      if (globalThis.__B44_LOGS) console.log('[MLP]', {
        frontY: screenFrontPlaneM.toFixed(3),
        idealM: idealDistM.toFixed(3),
        fixedMlpY: mlpRounded.toFixed(3)
      });
      if (globalThis.__B44_LOGS) console.log('[ROWS]', {
        mode: mlpReference,
        count: rows,
        spacing: rowSpacing.toFixed(3),
        frontY: centers[0]?.toFixed(3),
        backY: centers[centers.length - 1]?.toFixed(3)
      });
    }
  }, [
  appState?.screenFrontPlaneM,
  screenVisibleWidthInchesEffective,
  _seatingBlockOffset,
  _seatingRows,
  seatingArrangementBasis, // row distribution — does NOT redefine RSP
  _rowSpacingM,
  appState?.setMlpY_m,
  appState?.setRowCentersM,
  stableDimensions?.length,
  appState?.roomDims?.lengthM,
  _screen?.screenPlaneY_m,
  _screen?.floatDepthM,
  _screen?.manualSize]
  );

  // ── mlpAnchorEffective moved below X publication effect (Stage B1) ──────────
  // It now uses appState.mlpX_m (canonical green-dot X) instead of roomWidth/2.

  // ── RSP: effectiveRspY_m from useEffectiveRsp ────────────────────────────────
  // screenWidthM is derived the same way the existing MLP effect derives it.
  const _rspScreenWidthM = Number(screenVisibleWidthInchesEffective) * 0.0254;

  // Phase 3C: derive rowDerivedRspYByMode from the existing computeMLPAndPrimary result.
  // computeMLPAndPrimary already groups seats by row internally — no new calculation needed.
  const _rowDerivedRspYByMode = useMemo(() => {
    const result = computeMLPAndPrimary(
      Array.isArray(_seatingPositions) ? _seatingPositions : [],
      stableDimensions.width,
      stableDimensions.length,
      "front", // mlpBasis is irrelevant here; we only need rowDerivedRspYByMode
    );
    return result?.rowDerivedRspYByMode ?? {};
  }, [_seatingPositions, stableDimensions.width, stableDimensions.length]);

  // Resolve the designated RSP seat (seat_bound mode) from seating positions.
  const _designatedRspSeat = useMemo(() => {
    const seatId = appState?.designatedRspSeatId;
    if (!seatId) return null;
    const seat = (Array.isArray(_seatingPositions) ? _seatingPositions : []).find((s) => s?.id === seatId);
    if (!seat) return null;
    const x = Number(seat.x);
    const y = Number(seat.y);
    const z = Number.isFinite(Number(seat.z)) ? Number(seat.z) : 1.2;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { id: seat.id, x, y, z };
  }, [appState?.designatedRspSeatId, _seatingPositions]);

  const { effectiveRspX_m, effectiveRspY_m, rspSourceLabel } = useEffectiveRsp({
    rspMode: appState?.rspMode || "auto_from_screen",
    manualRspY_m: appState?.manualRspY_m ?? null,
    manualRspX_m: appState?.manualRspX_m ?? null,
    roomWidthM: Number(stableDimensions?.width) || 0,
    screenFrontPlaneM: resolveRspScreenFrontPlaneM(appState?.screenFrontPlaneM, _screen),
    screenWidthM: resolveRspScreenWidthM(_screen),
    rowCentersM: appState?.rowCentersM || [],
    seatingPositions: appState?.seatingPositions || [],
    currentMlpY_m: appState?.mlpY_m ?? null,
    rowDerivedRspYByMode: _rowDerivedRspYByMode,
    designatedRspSeat: _designatedRspSeat,
  });

  // Write effectiveRspY_m → appState.mlpY_m for auto_from_screen and manual_position.
  // Uses the identical rounding/tolerance pattern as the existing MLP useEffect so
  // React never sees a spurious state update and no loop is introduced.
  const _rspModeForEffect = appState?.rspMode || "auto_from_screen";
  useEffect(() => {
    if (_rspModeForEffect !== "auto_from_screen" && _rspModeForEffect !== "manual_position" && _rspModeForEffect !== "seat_bound") return;
    if (!Number.isFinite(effectiveRspY_m)) return;
    if (typeof appState?.setMlpY_m !== "function") return;

    const mlpRounded = Math.round(effectiveRspY_m * 1000) / 1000;
    appState.setMlpY_m((prev) => {
      const prevRounded = Number.isFinite(prev) ? Math.round(prev * 1000) : null;
      const newRounded = Math.round(mlpRounded * 1000);
      return prevRounded === newRounded ? prev : mlpRounded;
    });
  }, [_rspModeForEffect, effectiveRspY_m, appState?.setMlpY_m]);

  // Stage B1: Publish canonical green-dot X (effectiveRspX_m) → appState.mlpX_m.
  // Same rounding/tolerance pattern as Y publication to avoid loops.
  useEffect(() => {
    if (_rspModeForEffect !== "auto_from_screen" && _rspModeForEffect !== "manual_position" && _rspModeForEffect !== "seat_bound") return;
    if (!Number.isFinite(effectiveRspX_m)) return;
    if (typeof appState?.setMlpX_m !== "function") return;

    const mlpXRounded = Math.round(effectiveRspX_m * 1000) / 1000;
    appState.setMlpX_m((prev) => {
      const prevRounded = Number.isFinite(prev) ? Math.round(prev * 1000) : null;
      const newRounded = Math.round(mlpXRounded * 1000);
      return prevRounded === newRounded ? prev : mlpXRounded;
    });
  }, [_rspModeForEffect, effectiveRspX_m, appState?.setMlpX_m]);

  // Stage B1: mlpAnchorEffective is the true canonical green-dot RSP position.
  // X comes from appState.mlpX_m (published from effectiveRspX_m), Y from appState.mlpY_m.
  // No centreline reconstruction — manual off-centre X is preserved.
  const mlpAnchorEffective = useMemo(() => {
    const roomWidthM = Number(stableDimensions?.width) || 0;
    const cx = roomWidthM > 0 ? roomWidthM / 2 : 0;

    const mlpX = Number(appState?.mlpX_m);
    const mlpY = Number(appState?.mlpY_m);
    const x = Number.isFinite(mlpX) ? mlpX : cx;
    if (Number.isFinite(mlpY)) {
      // RSP ear height: 1.20 m default. When the RSP is bound to a designated seat, use that
      // seat's ear height (including any riser/platform contribution) so P17 (and any other
      // z-aware analysis) references the true listening height instead of the flat default.
      const rspMode = appState?.rspMode;
      const seatZ = (rspMode === "seat_bound" && _designatedRspSeat && Number.isFinite(Number(_designatedRspSeat.z)))
        ? Number(_designatedRspSeat.z)
        : 1.2;
      return { x, y: mlpY, z: seatZ };
    }

    // Fallback: if mlpY_m not yet computed, derive from primary seat as a one-time bootstrap.
    const seats = Array.isArray(appState?.seatingPositions) ? appState.seatingPositions : [];
    if (seats.length > 0 && Number.isFinite(roomWidthM)) {
      const primarySeat = seats.find(s => s.isPrimary);
      if (primarySeat) {
        const cy = Number(primarySeat.y ?? primarySeat.position?.y);
        const cz = Number(primarySeat.z ?? primarySeat.position?.z);
        if (Number.isFinite(cy)) return { x, y: cy, z: Number.isFinite(cz) ? cz : 1.2 };
      }
    }

    return null;
  }, [appState?.mlpX_m, appState?.mlpY_m, stableDimensions?.width, appState?.seatingPositions, appState?.rspMode, _designatedRspSeat]);

  // ── Explicit Stage 1/2 placement search ───────────────────────────
  // Heavy placement work receives a unique request identity from a deliberate
  // post-result user action. The hooks bind that request to their first valid
  // fingerprint and refuse to follow later geometry/model/target changes.
  // Stage 2 receives the Stage 1 fingerprint the current geometry + selected
  // quantity WOULD produce, so it can recognise a matching completed Stage 1
  // result and release scheduling — the Stage 1 → Stage 2 fingerprint handoff.
  const {
    stage1Optimisation,
    stage2Optimisation,
    recommendationsActive,
    bassHeavyAction,
  } = useRoomDesignerPlacementOptimisers({
    projectId: activeProjectId,
    versionId: appState?.activeVersionId,
    roomDims: stableDimensions,
    rspPosition: mlpAnchorEffective,
    seatingPositions: _seatingPositions,
    appState,
  });

  // manualRspY_m is not yet set, seed it from the current mlpY_m.
  // A ref prevents this from firing more than once per mode entry.
  const _didInitManualRspRef = useRef(false);
  useEffect(() => {
    if (_rspModeForEffect !== "manual_position") {
      // Reset the guard when leaving manual_position so it re-fires if mode is re-entered.
      _didInitManualRspRef.current = false;
      return;
    }
    if (_didInitManualRspRef.current) return;
    if (appState?.manualRspY_m != null && Number.isFinite(Number(appState.manualRspY_m))) return;

    const currentMlp = appState?.mlpY_m;
    if (!Number.isFinite(currentMlp)) return;
    if (typeof appState?.setManualRspY_m !== "function") return;

    _didInitManualRspRef.current = true;
    appState.setManualRspY_m(currentMlp);
  }, [_rspModeForEffect, appState?.manualRspY_m, appState?.mlpY_m, appState?.setManualRspY_m]);
  // ── END RSP ───────────────────────────────────────────────────────────────

  const placedSpeakers = appState?.speakerSystem?.placedSpeakers || [];
  if (SHOW_DEBUG_LOGS && globalThis.__B44_LOGS) {
    console.log('[ROOM placedSpeakers]', placedSpeakers.map(s => String(s?.role)));
  }
  const engineSpeakers = Array.isArray(placedSpeakers) ? placedSpeakers : [];

  // ANALYSIS MUST ONLY USE SPEAKERS THAT ARE ACTUALLY "IN THE DRAWING"
  // (VALID POSITION + REAL MODEL + VISIBLE BY LAYOUT RULES)
  // Extracted to useAnalysisSpeakers — uses canonical sevenBedLayoutType resolution
  // so visibility / reconciliation / analysis all agree on 7.x rears vs wides.
  const analysisSpeakers = useAnalysisSpeakers({
    placedSpeakers,
    speakerSystem: appState?.speakerSystem,
    sevenBedLayoutType: appState?.sevenBedLayoutType,
    getSpeakerVisibility: appState?.getSpeakerVisibility,
    dolbyPreset,
  });

  // For "Aim Loudspeaker" depth metrics: only consider speakers active in current layout
  // Parse bed count from Dolby preset (e.g., "5.1" → 5, "7.1" → 7, "9.1" → 9)
  const _parseBedCount = (layoutStr) => {
    const m = String(layoutStr || "").match(/^(\d+)(?:\.\d+)?/);
    return m ? Number(m[1]) : null;
  };

  const _bedCount = _parseBedCount(dolbyPreset);

  // Allowed bed speaker roles for the CURRENT layout (excludes ghost speakers from previous configs)
  const _allowedBedRoles = React.useMemo(() => {
    const s = new Set(["FL","FC","FR","SL","SR"]); // 5.1 minimum
    if (_bedCount >= 7) {
      // 7.x adds SBL/SBR OR LW/RW (based on sevenBedLayoutType)
      if (_sevenBedLayoutType === 'wides') {
        s.add("LW"); s.add("RW");
      } else {
        s.add("SBL"); s.add("SBR");
      }
    }
    if (_bedCount >= 9) {
      // 9.x includes BOTH rears AND wides
      s.add("SBL"); s.add("SBR");
      s.add("LW"); s.add("RW");
    }
    return s;
  }, [_bedCount, _sevenBedLayoutType]);

  // Filtered speaker list for "Aim Loudspeaker" depth calculation (includes all active drawn surrounds)
  const placedSpeakersForAim = React.useMemo(() => {
    if (!Array.isArray(placedSpeakers) || placedSpeakers.length === 0) return [];
    const sideSurroundsAreActive = _allowedBedRoles.has("SL") || _allowedBedRoles.has("SR");
    return placedSpeakers.filter((sp) => {
      const r = safeCanon(sp?.role);
      return _allowedBedRoles.has(r) || (sideSurroundsAreActive && (/^SL\d*$/.test(r) || /^SR\d*$/.test(r)));
    });
  }, [placedSpeakers, _allowedBedRoles]);


  // Position signature for live updates when speaker positions change
  const _posSig = React.useMemo(() => {
    return (placedSpeakersForAim || [])
      .map(s => `${s.id || s.role}:${Number(s?.position?.x).toFixed(4)},${Number(s?.position?.y).toFixed(4)}`)
      .join("|");
  }, [placedSpeakersForAim]);

  // Yaw signature for live updates when speaker aim changes
  const _yawSig = React.useMemo(() => {
    return (placedSpeakersForAim || [])
      .map(s => `${s.id || s.role}:${Number(s?.yaw ?? s?.yawDeg ?? s?.rotation ?? s?.rotationDeg ?? 0).toFixed(2)}`)
      .join("|");
  }, [placedSpeakersForAim]);

  // In-room depth calculation (extracted to useInRoomDepths hook)
  const inRoomDepthsCm = useInRoomDepths({
    placedSpeakersForAim,
    posSig: _posSig,
    yawSig: _yawSig,
    widthM: stableDimensions.width,
    lengthM: stableDimensions.length,
    mlpAnchorEffective,
    aimFrontWidesAtMLP: appState?.aimFrontWidesAtMLP,
    aimSideSurroundsAtMLP: appState?.aimSideSurroundsAtMLP,
    aimRearSurroundsAtMLP: appState?.aimRearSurroundsAtMLP,
  });

  // NEW: Compute centralized SPL data for all seats (powers sidebar SPL cards AND HUD)
  const allSeatSplMetrics = useAllSeatSplMetrics({
    _seatingPositions,
    analysisSpeakers,
    appState,
    mlpAnchorEffective,
    getSpeakerModelMeta,
  });

  // Compute diagnostic values
  const widthM =
  typeof stableScreen?.widthMeters === 'number' && stableScreen.widthMeters > 0 ?
  stableScreen.widthMeters :
  (Number(stableScreen?.visibleWidthInches) || 0) * 0.0254;

  // Derive primarySeatingPosition: seat closest to the canonical green-dot RSP.
  // Used for UI/report labelling only — NOT passed to the engine (engine uses mlpPointOverride).
  // Stage B1: no centreline lock — preserves the real seat coordinate for presentation.
  const primarySeatingPosition = useMemo(() => {
    if (!Array.isArray(seats) || seats.length === 0) return null;
    const anchor = mlpAnchorEffective;
    if (!anchor || !Number.isFinite(anchor.y)) return seats[0] || null;
    let closest = null;
    let minDist = Infinity;
    for (const seat of seats) {
      const dx = (Number(seat.x) || 0) - anchor.x;
      const dy = (Number(seat.y) || 0) - anchor.y;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) { minDist = dist; closest = seat; }
    }
    return closest || null;
  }, [seats, mlpAnchorEffective]);

  // ✅ Compute frontWideZones BEFORE analysisResult to avoid TDZ
  const enableFrontWides = _enableFrontWides;

  const frontWideZones = useFrontWideZones({
    enableFrontWides,
    mlpAnchorEffective,
    stableDimensions,
    placedSpeakers,
    getSpeakerModelMeta,
    SHOW_DEBUG_LOGS,
  });

  // ── Stage 2: Settled-input gate for RP22 after manual RSP release ───────────
  // After RSP release, mlpAnchorEffective changes immediately but placedSpeakers
  // (LCR y/z, rotation) and screen clearance take several render cycles to
  // settle via the geometry effects below. This gate retains the previous settled
  // RP22 inputs until all geometry has caught up, then runs one authoritative
  // RP22 calculation. Prevents transient RP22 publications (flat LCR: 2→1, angled: 4→1).
  const _settledInputsRef = useRef({
    placedSpeakers: engineSpeakers,
    visiblePlanSpeakers: analysisSpeakers,
    mlpPointOverride: mlpAnchorEffective,
    screen: _screen,
    seatSplMetrics: allSeatSplMetrics,
  });
  const [settledMlpY, setSettledMlpY] = useState(mlpAnchorEffective?.y ?? null);
  const _settleRafRef = useRef(null);

  useEffect(() => {
    // Schedule a settle check on next animation frame. If any key input changes
    // before the frame fires, the previous rAF is cancelled and rescheduled — so
    // settledMlpY only updates once all geometry has stopped changing.
    if (_settleRafRef.current != null) cancelAnimationFrame(_settleRafRef.current);
    _settleRafRef.current = requestAnimationFrame(() => {
      _settleRafRef.current = null;
      setSettledMlpY(mlpAnchorEffective?.y ?? null);
    });
    return () => {
      if (_settleRafRef.current != null) {
        cancelAnimationFrame(_settleRafRef.current);
        _settleRafRef.current = null;
      }
    };
  }, [mlpAnchorEffective?.y, engineSpeakers, analysisSpeakers, _screen, allSeatSplMetrics]);

  const _isRspSettled = settledMlpY === mlpAnchorEffective?.y;

  // Update settled inputs ref only when settled (never read + write same render).
  if (_isRspSettled) {
    _settledInputsRef.current = {
      placedSpeakers: engineSpeakers,
      visiblePlanSpeakers: analysisSpeakers,
      mlpPointOverride: mlpAnchorEffective,
      screen: _screen,
      seatSplMetrics: allSeatSplMetrics,
    };
  }

  const _settled = _settledInputsRef.current;
  const _effectivePlacedSpeakers = _isRspSettled ? engineSpeakers : _settled.placedSpeakers;
  const _effectiveVisiblePlanSpeakers = _isRspSettled ? analysisSpeakers : _settled.visiblePlanSpeakers;
  const _effectiveMlpPointOverride = _isRspSettled ? mlpAnchorEffective : _settled.mlpPointOverride;
  const _effectiveScreen = _isRspSettled ? _screen : _settled.screen;
  const _effectiveSeatSplMetrics = _isRspSettled ? allSeatSplMetrics : _settled.seatSplMetrics;
  // ── END Stage 2 ────────────────────────────────────────────────────────────

  // ✅ analysisResult uses internal overlay calculation (no props needed)
  const rp22Inputs = {
    diagnosticOwner: "room-designer-authority",
    // P14–P20 are owned by BassBackgroundAnalysisOwner and its workers.
    // Do not run the retired synchronous bass simulator in this geometry pass.
    includeBassAnalysis: false,
    placedSpeakers: _effectivePlacedSpeakers,
    visiblePlanSpeakers: _effectiveVisiblePlanSpeakers,
    // ── TEMP DIAG: pass diagnostic-only params (no calculation effect) ──
    _diagnosticIsRspSettled: _isRspSettled,
    _diagnosticProjectInfo: { id: resolvedProjectId, name: appState?.projectName },
    _diagnosticEngineSpeakers: engineSpeakers,
    _diagnosticSettledPlacedSpeakersLength: _settled?.placedSpeakers?.length,
    _diagnosticAnalysisSpeakers: analysisSpeakers,
    // ── END TEMP DIAG ──
    seatingPositions: seats,
    dimensions: stableDimensions, // Use stableDimensions (derived from appState.roomDims)
    mlpBasis: "front", // fixed stable value — does not vary with seating arrangement
    sevenBedLayoutType: appState?.sevenBedLayoutType,
    extraSurroundCount: appState?.extraSurroundCount,
    p15ConstructionLevel: appState?.p15ConstructionLevel,
    screen: _effectiveScreen,
    screenFrontPlaneM: appState?.screenFrontPlaneM,
    dolbyLayout: dolbyPreset,
    mlpPointOverride: _effectiveMlpPointOverride, // Use same MLP as FW overlay (green dot)
    seatSplMetrics: _effectiveSeatSplMetrics,
    overheadState: {
      globalModel: _overheadGlobalModel,
      frontOverride: _overheadFrontOverride,
      midOverride: _overheadMidOverride,
      rearOverride: _overheadRearOverride,
      useFrontGlobal: _useFrontGlobal,
      useMidGlobal: _useMidGlobal,
      useRearGlobal: _useRearGlobal,
      aimFrontWidesAtMLP: appState?.aimFrontWidesAtMLP,
      aimSideSurroundsAtMLP: appState?.aimSideSurroundsAtMLP,
      aimRearSurroundsAtMLP: appState?.aimRearSurroundsAtMLP,
      speakerSystem: appState?.speakerSystem,
      sevenBedLayoutType: appState?.sevenBedLayoutType,
      getSpeakerVisibility: appState?.getSpeakerVisibility,
    },
    aimState: {
      lcrAimMode: appState?.lcrAimMode,
      aimFrontWidesAtMLP: appState?.aimFrontWidesAtMLP,
      aimSideSurroundsAtMLP: appState?.aimSideSurroundsAtMLP,
      aimRearSurroundsAtMLP: appState?.aimRearSurroundsAtMLP,
      speakerSystem: appState?.speakerSystem,
      sevenBedLayoutType: appState?.sevenBedLayoutType,
      getSpeakerVisibility: appState?.getSpeakerVisibility,
    }
  };
  const analysisResult = useRP22AnalysisEngine(rp22Inputs);


  // Canonical rendering authority: derive front/rear rendering arrays directly
  // from subwooferInstances via bassInputAdapter. This eliminates the one-frame
  // delay of the legacy useSubwooferSync → appState.subwoofers path, so quantity
  // changes (especially decreases) are reflected in the plan immediately.
  // Side-wall (left/right) instances remain in the canonical collection but are
  // not forced into front/rear — they are preserved for the bass engine.
  const { frontSubsForRendering, rearSubsForRendering } = React.useMemo(() => {
    const instances = Array.isArray(appState?.subwooferInstances) ? appState.subwooferInstances : [];
    const adapted = bassInputAdapter(instances, {
      frontOrientation: appState?.frontSubsCfg?.orientation ?? null,
      rearOrientation: appState?.rearSubsCfg?.orientation ?? null,
    });
    return {
      // A cabinet is drawn only once its actual product (and so its real
      // dimensions) is known; an arrangement without models keeps its quantity
      // and positions but draws nothing.
      frontSubsForRendering: drawableSubwoofers(adapted.filter(s => s?.group === 'front')),
      rearSubsForRendering: drawableSubwoofers(adapted.filter(s => s?.group === 'rear')),
    };
  }, [appState?.subwooferInstances, appState?.frontSubsCfg?.orientation, appState?.rearSubsCfg?.orientation]);

  // Single commercial pricing authority for every app surface. Product choices,
  // acoustic treatment and manual extras all enter this one calculation.
  const priceData = usePriceCalculation({
    placedSpeakers,
    frontSubsCfg: _frontSubsCfg,
    rearSubsCfg: _rearSubsCfg,
    difficultyMultiplier,
    priceMode,
    manualExtras,
    soundbarSelections,
    acousticTreatmentEnabled: appState?.acousticTreatmentEnabled ?? false,
    selectedAbfuserQty: includedAbfuserQty,
    screen: _screen,
  });

  const publishedPriceData = useMemo(() => ({
    projectId: resolvedProjectId || null,
    showPrices,
    baseTotal: priceData.baseTotal,
    finalTotal: priceData.displayTotal ?? priceData.finalTotal,
    displayTotal: priceData.displayTotal ?? priceData.finalTotal,
    difficultyMultiplier: priceData.difficultyMultiplier,
    incompletePriceCount: priceData.incompletePriceCount || 0,
    priceMode: priceData.priceMode,
    territoryLabel: priceData.territoryLabel,
    territoryCode: priceData.territoryCode,
    currency: priceData.currency,
    priceListAvailable: priceData.priceListAvailable,
    priceMapLoading: priceData.priceMapLoading,
    breakdown: priceData.breakdown,
    inactiveBreakdown: priceData.inactiveBreakdown || [],
    baseTotalExVat: priceData.baseTotalExVat,
    vatAmount: priceData.vatAmount,
    finalTotalExVat: priceData.finalTotalExVat,
    finalTotalIncVat: priceData.finalTotalIncVat,
    ...(priceData.internationalPricing ? { internationalPricing: priceData.internationalPricing } : {}),
  }), [resolvedProjectId, showPrices, priceData]);

  // Publish the same complete snapshot for the persistent sidebar.
  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      window.__ROOM_DESIGNER_PRICE__ = publishedPriceData;
    }
  }, [publishedPriceData]);

  const setSpeakers = React.useMemo(
    () => typeof store?.setSpeakers === "function" ? store?.setSpeakers : () => {},
    [store?.setSpeakers]
  );

  // NEW: Hydrate speaker system from handoff nodes (only if no speakers placed yet)
  useEffect(() => {
    // === Manual seeding mode (leave speakers empty until user acts)
    const AUTOSEED_ON_LOAD = false; // set true only if you want auto-hydration again

    if (!AUTOSEED_ON_LOAD) return; // <-- new hard guard, prevents any seeding

    // Only proceed if speakerNodes are available and not empty
    if (!_speakerNodes || !Array.isArray(_speakerNodes) || _speakerNodes.length === 0) {
      return;
    }

    // Check if we already have speakers in the scene that are 5.1 bed speakers
    // This uses canonical roles to be flexible (e.g., Ls maps to SL)
    const existingSpeakers = placedSpeakers || [];
    const has51BedRoles = ['FL', 'FC', 'FR', 'SL', 'SR'].some((role) =>
    existingSpeakers.some((s) => safeCanon(s.role) === role)
    );

    // Only hydrate from handoff if no 5.1 bed speakers exist yet in the current design
    if (!has51BedRoles && setSpeakers) {
      if (globalThis.__B44_LOGS) debug('[Speakers] Hydrating speakers from SPL handoff data (speakerNodes).');
      const hydratedSpeakers = _speakerNodes.map((node) => ({
        id: node.id || node.role, // Use ID or role for unique ID
        role: safeCanon(node.role), // Canonicalize roles (e.g., L -> FL, Ls -> SL)
        brand: node.brand,
        model: node.model,
        position: { x: node.x, y: node.y, z: node.z },
        rotation_deg: node.rotation_deg || 0,
        isLineSource: node.isLineSource || false
      }));

      // Set Dolby preset to 5.1 if handoff happens, to match the speaker set
      setDolbyPreset("5.1");

      setSpeakers(hydratedSpeakers);
    } else if (_speakerNodes && _speakerNodes.length > 0 && has51BedRoles) {
      if (globalThis.__B44_LOGS) debug('[Speakers] Skipping SPL handoff hydration: 5.1 speakers already present.');
    }
  }, [_speakerNodes, placedSpeakers, setSpeakers, setDolbyPreset]); // Dependencies: _speakerNodes, placedSpeakers (to check existence), setSpeakers, setDolbyPreset


  // NEW: Guarded setters for each tab (tab names align with UI below)
  const { setScreenGuarded, screenRepositionRef } = useScreenSizeReposition({ appState, roomLengthM: stableDimensions.length, roomWidthM: stableDimensions.width, reference: seatingArrangementBasis, fixedScreenSeatsRef, seatingConfigEpoch });
  const setSeatingPositionsGuarded = useGuardedSetter(appState?.setSeatingPositions, 'seating');
  const setSeatingRowsGuarded = useGuardedSetter(appState?.setSeatingRows, 'seating');
  const setSeatsPerRowGuarded = useGuardedSetter(appState?.setSeatsPerRow, 'seating');
  const setSeatsPerRowByRowGuarded = useGuardedSetter(appState?.setSeatsPerRowByRow, 'seating');
  
  // Epoch-aware seating setters (bump epoch on user change)
  // Guarded setters MUST be created at top-level (hooks rule)
  const seatSpacingSetterGuarded = useGuardedSetter(appState?.setSeatSpacing, 'seating');
  const rowSpacingSetterGuarded = useGuardedSetter(_setRowSpacingM, 'seating');
  const seatingBlockOffsetSetterGuarded = useGuardedSetter(appState?.setSeatingBlockOffset, 'seating');

  // Wrapped callbacks that also bump the seating epoch
  const setSeatSpacingGuarded = React.useCallback((next) => {
    setSeatingConfigEpoch((n) => n + 1);
    seatSpacingSetterGuarded?.(next);
  }, [seatSpacingSetterGuarded]);

  const setRowSpacingGuarded = React.useCallback((next) => {
    setSeatingConfigEpoch((n) => n + 1);
    rowSpacingSetterGuarded?.(next);
  }, [rowSpacingSetterGuarded]);

  // IMPORTANT: do not depend on the guarded setter identity (it can change)
  // and always fall back to the raw setter if needed.
  const setSeatingBlockOffsetGuarded = React.useCallback((next) => {
    setSeatingConfigEpoch((n) => n + 1);

    // Prefer guarded setter, but never let a missing/changed ref block updates
    if (typeof seatingBlockOffsetSetterGuarded === 'function') {
      seatingBlockOffsetSetterGuarded(next);
      return;
    }

    if (typeof appState?.setSeatingBlockOffset === 'function') {
      appState.setSeatingBlockOffset(next);
    }
  }, [seatingBlockOffsetSetterGuarded, appState?.setSeatingBlockOffset]);

  const setMlpBasisGuarded = useGuardedSetter(appState?.setMlpBasis, 'seating');

  // Sync seatingArrangementBasis from persisted mlpBasis when a project loads.
  // This ensures a saved mlpBasis value (e.g., 'back') is correctly restored.
  const _syncedMlpBasisRef = React.useRef(null);
  React.useEffect(() => {
    const loaded = appState?.mlpBasis;
    if (typeof loaded === 'string' && loaded !== _syncedMlpBasisRef.current) {
      _syncedMlpBasisRef.current = loaded;
      _setSeatingArrangementBasis(loaded);
    }
  }, [appState?.mlpBasis]);
  const setRoomElementsGuarded = useGuardedSetter((next) => {
    const widthM = Number(appState?.roomDims?.widthM ?? appState?.dimensions?.widthM);
    const lengthM = Number(appState?.roomDims?.lengthM ?? appState?.dimensions?.lengthM);

    const safe = Array.isArray(next) ? next : [];

    const normalised = safe.map((e, idx) => {
      // Custom walls use endpoint geometry (p1/p2), not wall/pos_m. Pass through
      // without normalisation so their visual geometry is preserved verbatim.
      if (e?.type === 'custom_wall') {
        return {
          ...e,
          _id: e?._id ?? idx + 1,
          p1: { x: Number(e?.p1?.x) || 0, y: Number(e?.p1?.y) || 0 },
          p2: { x: Number(e?.p2?.x) || 0, y: Number(e?.p2?.y) || 0 },
          thickness_m: Math.max(0.02, Number(e?.thickness_m) || 0.10),
          restriction: e?.restriction === 'on' ? 'on' : 'off',
        };
      }

      const wall = String(e?.wall || 'front');

      const L = Number.isFinite(Number(e?.length_m)) ? Number(e.length_m) : 0.9;
      const T = Number.isFinite(Number(e?.thickness_m)) ? Number(e.thickness_m) : 0.05;

      // pos_m is ALWAYS "along the wall":
      // front/rear => X distance from left
      // left/right => Y distance from front
      let p = Number(e?.pos_m);
      if (!Number.isFinite(p)) p = 0;

      // clamp so it never jumps out of range on restore
      if (Number.isFinite(widthM) && Number.isFinite(lengthM)) {
        if (wall === 'front' || wall === 'rear') {
          const maxP = Math.max(0, widthM - L);
          p = Math.min(Math.max(0, p), maxP);
        } else if (wall === 'left' || wall === 'right') {
          const maxP = Math.max(0, lengthM - L);
          p = Math.min(Math.max(0, p), maxP);
        }
      }

      return {
        ...e,
        // keep stable identity
        _id: e?._id ?? idx + 1,
        // keep types consistent across page changes
        wall,
        length_m: L,
        thickness_m: T,
        pos_m: p,
        // preserve projector-specific fields
        wall_offset_m: Number.isFinite(Number(e?.wall_offset_m)) ? Number(e.wall_offset_m) : undefined,
        height_m: Number.isFinite(Number(e?.height_m)) ? Number(e.height_m) : undefined,
        __label: String(e?.label || e?.__label || `Element ${idx + 1}`),
      };
    });

    appState?.setRoomElements(normalised);
  }, 'elements');

  // Pass appState as the first argument to useProjectLoader
  const {
    projectId: projectIdState,
    projectName,
    loadState,
    autosaveStatus,
    handleSaveProject: triggerSaveProject,
    reloadProject,
    waitForDepartingSave
  } = useProjectLoader(    appState, // Pass appState here
    {
      projectIdFromUrl: resolvedProjectId,
      isProjectMode,
      dolbyPreset,
      dimensions: stableDimensions, // Pass stableDimensions for serializeProject's old fields
      screen: _screen, seatingPositions: _seatingPositions, roomElements: _roomElements,
      overlays: _overlays, frozenTabs: _frozenTabs,
      setDimensions: _setRoomDims, // Set appState.roomDims directly
      setScreen: _setScreen, setSeatingPositions: appState?.setSeatingPositions,
      setRoomElements: appState?.setRoomElements,
      setOverlays: _setOverlays, setDolbyConfig: appState?.setDolbyConfig,
      setDolbyPreset,
      setSpeakerSystem: store.setSpeakerSystem,
      placedSpeakers: placedSpeakers,
      sevenBedLayoutType: _sevenBedLayoutType,
      setSevenBedLayoutType: appState?.setSevenBedLayoutType,
      frontSubsCfg: _frontSubsCfg,
      rearSubsCfg: _rearSubsCfg,
      setFrontSubsCfg: appState?.setFrontSubsCfg,
      setRearSubsCfg: appState?.setRearSubsCfg,
      lcrAimMode,
      setLcrAimMode,
      enableFrontWides: _enableFrontWides,
      setEnableFrontWides: _setEnableFrontWides,
      selectedSpeakersByRole: _selectedSpeakersByRole,
      setSelectedSpeakersByRole: _setSelectedSpeakersByRole,
      speakerNodes: _speakerNodes,
      setSpeakerNodes: _setSpeakerNodes,
      overheadGlobalModel: _overheadGlobalModel,
      overheadFrontOverride: _overheadFrontOverride,
      overheadMidOverride: _overheadMidOverride,
      overheadRearOverride: _overheadRearOverride,
      useFrontGlobal: _useFrontGlobal,
      useMidGlobal: _useMidGlobal,
      useRearGlobal: _useRearGlobal,
      setOverheadGlobalModel: _setOverheadGlobalModel,
      setOverheadFrontOverride: _setOverheadFrontOverride,
      setOverheadMidOverride: _setOverheadMidOverride,
      setOverheadRearOverride: _setOverheadRearOverride,
      setUseFrontGlobal: _setUseFrontGlobal,
      setUseMidGlobal: _setUseMidGlobal,
      setUseRearGlobal: _setUseRearGlobal,
      rowSpacingM: _rowSpacingM,
      setRowSpacingM: _setRowSpacingM,
      seatsPerRowByRow: _seatsPerRowByRow,
      setSeatsPerRowByRow: _setSeatsPerRowByRow,
      freeMoveLcr: freeMoveLcr,
      setFreeMoveLcr: setFreeMoveLcr,
      globalSurroundModel: appState?.globalSurroundModel,
      setGlobalSurroundModel: appState?.setGlobalSurroundModel,
      extraSurroundCount: appState?.extraSurroundCount,
      setExtraSurroundCount: appState?.setExtraSurroundCount,
    });

  // SHARE-02B: manage collaborative editing control for pilot projects.
  const { user: designerUser, isLoadingAuth } = useAuth();
  const editingControl = useEditingControl(projectIdState, {
    designerUser: isLoadingAuth ? null : designerUser ?? null,
    beforeRelease: waitForDepartingSave,
    reloadLatest: () => reloadProject(undefined, { beforeEditing: true }),
  });

  useEffect(() => {
    if (appState && typeof appState.setSubWarnings === 'function') {
      appState.setSubWarnings(subWarnings);
    }
  }, [subWarnings, appState]);

  // LCR re-clamp (compacted)
  useEffect(() => {
    if (isDraggingRef.current) return; // Skip while drag is active
    if (loadState.phase !== 'loaded' || !placedSpeakers.length || !analysisResult?.zones) return;
    try {
      const getModelDims = (modelId) => getSpeakerModelMeta(modelId) || {};
      const constraints = calculateLcrConstraints({ placedSpeakers, zones: analysisResult.zones, room: stableDimensions, screen: stableScreen, getModelDims });
      let needsUpdate = false;
      const updatedSpeakers = placedSpeakers.map((speaker) => { const constraint = constraints[speaker.role]; if (!constraint) return speaker; const currentX = speaker.position.x; const { minX, maxX } = constraint.clamp; if (currentX < minX || currentX > maxX) { needsUpdate = true; const newX = Math.max(minX, Math.min(maxX, currentX)); if (globalThis.__B44_LOGS) debug(`[Resize Re-clamp] Clamping ${speaker.role} X from ${currentX} to ${newX}`); return { ...speaker, position: { ...speaker.position, x: newX } }; } return speaker; });
      if (needsUpdate) { if (globalThis.__B44_LOGS) debug('[Resize Re-clamp] Adjusting LCR positions.'); setSpeakers((prev) => mergePreserveOverheads(prev, updatedSpeakers, dolbyPreset)); }
    } catch (error) { if (globalThis.__B44_LOGS) console.warn('[Resize Re-clamp] Error:', error); }
  }, [placedSpeakers, analysisResult?.zones, stableDimensions, stableScreen, setSpeakers, loadState.phase]);

  // Speaker rescue on room resize (compacted)
  useEffect(() => {
    if (isDraggingRef.current) return; if (_isFrozen && _isFrozen('speakers')) return;
    const W = stableDimensions.width; const L = stableDimensions.length;
    if (!(W > 0 && L > 0)) return;
    const prev = prevRoomDimsRef.current;
    if (prev && prev.width === W && prev.length === L) return;
    prevRoomDimsRef.current = { width: W, length: L };
    // On first pass (prev === null): still run rescue if any speaker is out of bounds.
    // This ensures loaded projects get the same correction as interactive resizes.
    const INSET = 0.01; let anyOutOfBounds = false;
    const rescued = placedSpeakers.map((spk) => { if (!spk.position || !Number.isFinite(spk.position.x) || !Number.isFinite(spk.position.y)) return spk; const x = spk.position.x; const y = spk.position.y; if (!(x < 0 || x > W || y < 0 || y > L)) return spk; anyOutOfBounds = true; return { ...spk, position: { ...spk.position, x: Math.max(INSET, Math.min(W - INSET, x)), y: Math.max(INSET, Math.min(L - INSET, y)) } }; });
    if (anyOutOfBounds) setSpeakers((prev) => preserveSurroundModels(prev, rescued, appState));
  }, [stableDimensions.width, stableDimensions.length, placedSpeakers, _isFrozen, setSpeakers]);

  // Seat boundary handling on room resize is non-destructive: coordinates are
  // never silently clamped. Out-of-bounds seats after a resize are surfaced as
  // a specific warning by <SeatBoundaryWarning /> in the controls panel, so the
  // designer can reposition them or regenerate seating explicitly.

  // Ref to hold the latest required screen clearance computed during a speaker drag.
  // Written on every mouse move, committed once when drag ends to avoid per-pixel jitter.
  const pendingScreenReqRef = useRef(null);

  // Commit pending screen clearance once when drag ends (placedSpeakers is the trigger proxy).
  useEffect(() => {
    if (isDraggingRef?.current) return;
    const pending = pendingScreenReqRef.current;
    if (!pending || !_setScreen) return;
    pendingScreenReqRef.current = null;
    const { req, mountMode } = pending;
    if (mountMode === 'floating') {
      if ((Number(_screen?.floatDepthM) || 0) < req) _setScreen(prev => ({ ...prev, floatDepthM: req }));
    } else {
      if ((Number(_screen?.speakerClearanceM) || 0) < req) _setScreen(prev => ({ ...prev, speakerClearanceM: req }));
    }
  }, [placedSpeakers, _screen, _setScreen]);

  // Effect to lock LCR to front wall + z=1.2, and drive screen clearance.
  // GUARD: skip during hydration/load — derived geometry must not persist
  // unless the user has performed an authorised design action.
  useEffect(() => {
    if (loadState?.phase !== 'loaded') return;
    if (_isFrozen && _isFrozen('speakers')) return;
    if (!placedSpeakers || !placedSpeakers.length) return;
    if (!mlpAnchorEffective) return;
    const isDragging = isDraggingRef?.current;
    const gapM = 0.01;
    let needsUpdate = false;
    let maxFrontExtentY = 0;
    // Detect front stage mode so FL/FR use their own height authority
    // (lcrLRHeightM) in center_only mode, not the centre/soundbar height.
    const frontStageMode = detectFrontStageMode(placedSpeakers);
    const lcrHeightMVal = Number.isFinite(appState?.splConfig?.lcrHeightM) ? appState.splConfig.lcrHeightM : 1.2;
    const updated = placedSpeakers.map((spk) => {
      const role = safeCanon(spk.role);
      if (!['FL', 'FC', 'FR'].includes(role)) return spk;
      const ms = String(spk.model ?? "").trim().toLowerCase();
      if (!ms || ms === "off" || ms === "none") return spk;
      const meta = getSpeakerModelMeta(spk.model) || {};
      const depthM = Number(meta.depthM) || 0.082;
      const widthM = Number(meta.widthM) || 0.27;
      let targetYawDeg = 0;
      if (lcrAimMode === "angled" && spk.position) {
        const dx = mlpAnchorEffective.x - spk.position.x;
        const dy = mlpAnchorEffective.y - spk.position.y;
        targetYawDeg = Math.abs(Math.atan2(dx, dy) * 180 / Math.PI);
      }
      const halfExtentM = yHalfExtentM_physical(depthM, widthM, targetYawDeg);
      const wallY = gapM + halfExtentM;
      const actualCentreY = Number.isFinite(spk.position?.y) ? spk.position.y : wallY;
      const willStayAtActual = spk.positionSource === 'user' && actualCentreY >= wallY - 0.001;
      const finalCentreY = willStayAtActual ? actualCentreY : wallY;
      if (finalCentreY + halfExtentM > maxFrontExtentY) maxFrontExtentY = finalCentreY + halfExtentM;
      if (isDragging) return spk; // skip speaker position corrections during drag
      if (willStayAtActual) return spk;
      // In center_only mode, FL/FR z is managed by the LCRPanel auto-follow
      // effect (lcrLRHeightM). This effect only corrects Y (wall position) for
      // FL/FR; it must not snap their z to the centre/soundbar height.
      if (frontStageMode === 'center_only' && (role === 'FL' || role === 'FR')) {
        if (Math.abs((spk.position?.y ?? 0) - wallY) > 0.001) {
          needsUpdate = true;
          return { ...spk, position: { ...spk.position, y: wallY } };
        }
        return spk;
      }
      // FC (center_only) and all LCR (standard/integrated_lcr): correct Y + Z.
      const lcrTargetZ = lcrHeightMVal;
      if (Math.abs((spk.position?.y ?? 0) - wallY) > 0.001 || Math.abs((spk.position?.z ?? lcrTargetZ) - lcrTargetZ) > 0.001) {
        needsUpdate = true;
        return { ...spk, position: { ...spk.position, y: wallY, z: lcrTargetZ } };
      }
      return spk;
    });
    if (needsUpdate) setSpeakers((prev) => mergePreserveOverheads(prev, updated, dolbyPreset));
    // Push screen front plane out to maintain >= 1cm clearance from the farthest LCR extent.
    // Works for ALL mount modes: floating drives floatDepthM; baffle/recessed drives speakerClearanceM
    if (maxFrontExtentY > 0 && _setScreen) {
      const req = Math.round((maxFrontExtentY + gapM) * 1000) / 1000;
      const mountMode = _screen?.mountMode || 'baffle';
      if (isDragging) {
        // During drag: store latest required value without writing state (prevents jitter).
        // The commit effect above will flush it on drag end.
        pendingScreenReqRef.current = { req, mountMode };
        return;
      }
      pendingScreenReqRef.current = null;
      if (mountMode === 'floating') {
        if ((Number(_screen?.floatDepthM) || 0) < req) _setScreen(prev => ({ ...prev, floatDepthM: req }));
      } else {
        // baffle / recessed: speakerClearanceM IS the screen front plane in AppStateProvider
        if ((Number(_screen?.speakerClearanceM) || 0) < req) _setScreen(prev => ({ ...prev, speakerClearanceM: req }));
      }
    }
  }, [placedSpeakers, _isFrozen, setSpeakers, lcrAimMode, mlpAnchorEffective, _screen, _setScreen, appState?.splConfig?.lcrHeightM, loadState?.phase]);

  // NEW: Effect to lock FC speaker to room centerline.
  // GUARD: skip during hydration/load — derived geometry must not persist.
  useEffect(() => {
    if (loadState?.phase !== 'loaded') return;
    if (isDraggingRef.current) return; // Skip while drag is active
    if (!placedSpeakers.length || _isFrozen && _isFrozen('speakers') || !stableDimensions.width) return;

    const fcSpeaker = placedSpeakers.find((s) => safeCanon(s.role) === 'FC');
    const centerX = stableDimensions.width / 2;

    if (fcSpeaker && Math.abs(fcSpeaker.position.x - centerX) > 0.001) {// 1mm tolerance
      if (globalThis.__B44_LOGS) debug('[Speakers] Locking FC speaker to room centerline.');
      setSpeakers((prevSpeakers) => prevSpeakers.map((s) => {
        if (safeCanon(s.role) === 'FC') {
          return { ...s, position: { ...(s.position || {}), x: centerX } };
        }
        return s;
      }));
    }
  }, [placedSpeakers, _isFrozen, stableDimensions.width, setSpeakers, loadState?.phase]);

  // Speaker aiming (inline, compacted).
  // GUARD: skip during hydration/load — derived aiming must not persist.
  useEffect(() => {
    if (loadState?.phase !== 'loaded') return;
    if (isDraggingRef.current) return;
    if (!placedSpeakers.length || _isFrozen && _isFrozen('speakers') || !mlpAnchorEffective) return;
    const aimLCR = lcrAimMode === "angled"; const aimFW = appState?.aimFrontWidesAtMLP || false; const aimSide = appState?.aimSideSurroundsAtMLP || false; const aimRear = appState?.aimRearSurroundsAtMLP || false;
    const yawToMLP = (spkPos, mlpPos) => { const dx = mlpPos.x - spkPos.x; const dy = mlpPos.y - spkPos.y; return Math.atan2(dx, dy) * 180 / Math.PI; };
    const canRotateSafely = (pos, yawDeg, model) => { const meta = getSpeakerModelMeta(model); const w = meta?.widthM || 0.27; const d = meta?.depthM || 0.082; const yawRad = yawDeg * Math.PI / 180; const cosY = Math.cos(yawRad); const sinY = Math.sin(yawRad); const hw = w / 2; const hd = d / 2; const corners = [{ x: hw * cosY - hd * sinY, y: hw * sinY + hd * cosY }, { x: -hw * cosY - hd * sinY, y: -hw * sinY + hd * cosY }, { x: hw * cosY + hd * sinY, y: hw * sinY - hd * cosY }, { x: -hw * cosY + hd * sinY, y: -hw * sinY - hd * cosY }]; const buffer = 0.01; for (const c of corners) { const wx = pos.x + c.x; const wy = pos.y + c.y; if (wx < buffer || wx > stableDimensions.width - buffer || wy < buffer || wy > stableDimensions.length - buffer) return false; } return true; };
    const updated = placedSpeakers.map((spk) => {
      const canon = safeCanon(spk.role); if (!spk.position) return spk;
      let shouldAim = false;
      if (canon === 'FL' || canon === 'FR') shouldAim = aimLCR; else if (canon === 'LW' || canon === 'RW') shouldAim = aimFW; else if (canon === 'SL' || canon === 'SR') shouldAim = aimSide; else if (canon === 'SBL' || canon === 'SBR') shouldAim = aimRear;
      if (!shouldAim) {
        if (canon === 'FL' || canon === 'FR') { if (lcrAimMode === "flat") { const cy = spk.rotation?.y || 0; if (Math.abs(cy) > 0.001) return { ...spk, rotation: { ...(spk.rotation || {}), y: 0 } }; } return spk; }
        if (['LW','RW','SL','SR','SBL','SBR'].includes(canon)) { const cy = spk.rotation?.y || 0; if (Math.abs(cy) > 0.001) return { ...spk, rotation: { ...(spk.rotation || {}), y: 0 } }; }
        return spk;
      }
      const targetYaw = yawToMLP(spk.position, mlpAnchorEffective);
      const safe = canRotateSafely(spk.position, targetYaw, spk.model);
      const finalYaw = safe ? targetYaw : spk.rotation?.y || 0;
      const currentYaw = spk.rotation?.y || 0;
      if (Math.abs(finalYaw - currentYaw) < 0.001) return spk;
      return { ...spk, rotation: { ...(spk.rotation || {}), y: finalYaw } };
    });
    const changed = updated.some((spk, i) => Math.abs((spk?.rotation?.y || 0) - (placedSpeakers[i]?.rotation?.y || 0)) > 0.001);
    if (changed) setSpeakers((prev) => preserveSurroundModels(prev, updated, appState));
  }, [placedSpeakers, mlpAnchorEffective, lcrAimMode, appState?.aimFrontWidesAtMLP, appState?.aimSideSurroundsAtMLP, appState?.aimRearSurroundsAtMLP, stableDimensions.width, stableDimensions.length, _isFrozen, setSpeakers, loadState?.phase]);


  // 7.x bed layout swap: inline (kept compact)
  useEffect(() => {
    if (isDraggingRef.current) return;
    if (loadState?.phase === "loaded") return;
    if (!dolbyPreset || _isFrozen && _isFrozen('speakers')) return;
    const rawPreset = String(dolbyPreset || '').split(' ')[0].split('_')[0];
    const parts = rawPreset.split('.');
    const heights = parseInt(parts[2], 10) || 0;
    if (heights > 0) return;
    const is7ChannelBed = dolbyPreset && (dolbyPreset.startsWith('7.1') || dolbyPreset.startsWith('7.2'));
    if (!is7ChannelBed) return;
    const currentSpeakers = placedSpeakers || [];
    const hasWides = currentSpeakers.some((s) => s.role === 'LW' || s.role === 'RW');
    const hasRears = currentSpeakers.some((s) => s.role === 'SBL' || s.role === 'SBR');
    const earZ = 1.1;
    const globalSurroundModel = appState?.globalSurroundModel;
    const hint = typeof window !== "undefined" && window.__SURROUND_MODEL_HINT_ || null;
    const byRole = new Map(currentSpeakers.map((s) => [s.role, s]));
    const applyGlobalModelToRoles = (list, roles) => {
      if (!globalSurroundModel) return list;
      const ms = String(globalSurroundModel).trim().toLowerCase();
      if (!ms || ms === 'off' || ms === 'none') return list;
      return list.map((spk) => {
        const canon = safeCanon(spk.role);
        if (!roles.includes(canon)) return spk;
        const cm = String(spk.model || '').trim().toLowerCase();
        if (!cm || cm === 'off' || cm === 'none') return { ...spk, model: globalSurroundModel };
        return spk;
      });
    };
    if (_sevenBedLayoutType === 'wides' && !hasWides && hasRears) {
      if (globalThis.__B44_LOGS) debug('[Speakers] Switching SBL/SBR -> LW/RW');
      const lw = cloneRoleWithModel(byRole, 'SBL', 'LW', globalSurroundModel || hint);
      lw.position = { x: stableDimensions.width * 0.15, y: stableDimensions.length * 0.4, z: earZ };
      const rw = cloneRoleWithModel(byRole, 'SBR', 'RW', globalSurroundModel || hint);
      rw.position = { x: stableDimensions.width * 0.85, y: stableDimensions.length * 0.4, z: earZ };
      const nextList = currentSpeakers.filter((s) => s.role !== 'SBL' && s.role !== 'SBR').concat([lw, rw]);
      setSpeakers((prev) => { let merged = mergePreserveOverheads(prev, nextList, dolbyPreset); merged = applyGlobalModelToRoles(merged, ['LW', 'RW']); if (speakersEqual(prev, merged)) return prev; return merged; });
    } else if (_sevenBedLayoutType === 'rears' && hasWides && !hasRears) {
      if (globalThis.__B44_LOGS) debug('[Speakers] Switching LW/RW -> SBL/SBR');
      const sbl = cloneRoleWithModel(byRole, 'LW', 'SBL', globalSurroundModel || hint);
      sbl.position = { x: stableDimensions.width * 0.25, y: stableDimensions.length - 0.1, z: earZ };
      const sbr = cloneRoleWithModel(byRole, 'RW', 'SBR', globalSurroundModel || hint);
      sbr.position = { x: stableDimensions.width * 0.75, y: stableDimensions.length - 0.1, z: earZ };
      const nextList = currentSpeakers.filter((s) => s.role !== 'LW' && s.role !== 'RW').concat([sbl, sbr]);
      setSpeakers((prev) => { let merged = mergePreserveOverheads(prev, nextList, dolbyPreset); merged = applyGlobalModelToRoles(merged, ['SBL', 'SBR']); if (speakersEqual(prev, merged)) return prev; return merged; });
    }
  }, [_sevenBedLayoutType, dolbyPreset, placedSpeakers, setSpeakers, stableDimensions.width, stableDimensions.length, _isFrozen]);

  // Speaker reconciliation extracted to useSpeakerReconciliation hook
  // Clean slate: immediately after a user-triggered reset
  const isCleanSlateMode = !!didUserRequestResetRef.current;

  useSpeakerReconciliation({
    appState, dolbyPreset, stableDimensions, setSpeakers, _isFrozen, placedSpeakers,
    _sevenBedLayoutType, lastPresetRef, _overheadGlobalModel, _overheadFrontOverride,
    _overheadMidOverride, _overheadRearOverride, _useFrontGlobal, _useMidGlobal, _useRearGlobal,
    loadState, resolvedProjectId, projectIdState, didUserRequestResetRef,
    isCleanSlateMode,
  });

  // Overhead seeding (compacted)
  useEffect(() => {
    if (!dolbyPreset || !_overheadGlobalModel) return;
    if (_isFrozen && _isFrozen("speakers")) return;
    const hasProjectId = resolvedProjectId || projectIdState;
    if (loadState?.phase === "loaded" && hasProjectId) return;
    const normalized = String(dolbyPreset).split(" ")[0].split("_")[0];
    const parts = normalized.split(".");
    const heights = parts.length >= 3 ? parseInt(parts[2], 10) || 0 : 0;
    if (!heights) return;
    const hasAnyOverheads = Array.isArray(placedSpeakers) && placedSpeakers.some((spk) => safeCanon(spk.role || "").startsWith("T"));
    if (hasAnyOverheads) return;
    setSpeakers((prev) => ensureAtmosOverheads({ placedSpeakers: prev, dolbyPreset, roomDimensions: stableDimensions, overheadGlobalModel: _overheadGlobalModel, overheadFrontOverride: _overheadFrontOverride, overheadMidOverride: _overheadMidOverride, overheadRearOverride: _overheadRearOverride, useFrontGlobal: _useFrontGlobal, useMidGlobal: _useMidGlobal, useRearGlobal: _useRearGlobal }));
  }, [dolbyPreset, placedSpeakers, _overheadGlobalModel, _overheadFrontOverride, _overheadMidOverride, _overheadRearOverride, _useFrontGlobal, _useMidGlobal, _useRearGlobal, setSpeakers, _isFrozen]);

  // Seating rebuild extracted to useSeatingRebuild hook
  useSeatingRebuild({
    appState, resolvedProjectId, projectIdState, loadState, seatingConfigEpoch,
    seatingLoadedEpochRef, didUserRequestResetRef, _seatsPerRowByRow, _seatingRows,
    _seatsPerRow, _seatSpacing, _rowSpacingM, _mlpBasis, seatingArrangementBasis,
    stableDimensions, screenRepositionRef, fixedScreenSeatsRef,
    _rowEarHeights: appState?.rowEarHeights,
  });

  // Seating is always laterally centred on half the internal room width.
  useSeatingCentreline({ appState, resolvedProjectId, projectIdState, loadState });

  // Manual seating generation - single source of truth
  const handleGenerateSeating = React.useCallback((overrides = {}) => {
    // If the seating tab is locked, do nothing
    if (_isFrozen && _isFrozen('seating')) return;

    // Bump epoch to mark user-driven change
    setSeatingConfigEpoch((n) => n + 1);

    // 1. Spacing (use override if given, otherwise keep current)
    const seatSpacingVal =
    Number(overrides.seatSpacing ?? _seatSpacing ?? 0.6) || 0.6;

    const rowSpacingVal =
    Number(overrides.rowSpacingM ?? _rowSpacingM ?? 1.8) || 1.8;

    // 2. Build the list of seats per row

    let list = [];

    // Case A: caller sends an explicit list, e.g. [3,3] or [4,3,2]
    if (Array.isArray(overrides.seatsPerRowByRow) && overrides.seatsPerRowByRow.length) {
      list = overrides.seatsPerRowByRow.map((n) =>
      Math.max(1, parseInt(n || 1, 10))
      );
    } else {
      // Case B: fall back to "numberOfRows" + "seatsPerRow"
      const rows = Math.max(
        1,
        parseInt(overrides.numberOfRows ?? _seatingRows ?? 1, 10)
      );
      const seats = Math.max(
        1,
        parseInt(overrides.seatsPerRow ?? _seatsPerRow ?? 3, 10)
      );
      list = Array.from({ length: rows }, () => seats);
    }

    // Safety: always at least one row
    if (!list.length) {
      list = [Math.max(1, parseInt(_seatsPerRow ?? 3, 10))];
    }

    const rowsCount = list.length;

    // 3. Update global state (this is what drives the plan view)

    // how many rows
    if (typeof setSeatingRowsGuarded === 'function') {
      setSeatingRowsGuarded(rowsCount);
    }

    // legacy single "seatsPerRow" — keep roughly in sync (first row)
    if (typeof setSeatsPerRowGuarded === 'function') {
      setSeatsPerRowGuarded(list[0] ?? 3);
    }

    // spacing
    if (typeof setSeatSpacingGuarded === 'function') {
      setSeatSpacingGuarded(seatSpacingVal);
    }

    // REMOVED: Do not write rowSpacingM here. Let the control be the only writer.
    // The spacing value is already in state and will be used by the seat-builder effect.

    // NEW: per-row list used by the seat-builder effect
    if (typeof setSeatsPerRowByRowGuarded === 'function') {
      setSeatsPerRowByRowGuarded([...list]); // spread = new array so React notices
    }
  }, [
  _isFrozen,
  _seatSpacing,
  _seatingRows,
  _seatsPerRow,
  setSeatingRowsGuarded,
  setSeatsPerRowGuarded,
  setSeatsPerRowByRowGuarded,
  setSeatSpacingGuarded]
  );

  // Normalise isPrimary flags: mark the seat closest to mlpAnchorEffective as
  // primary for the existing acoustic/RSP authority. Seat priority is a
  // separate user classification and is never changed by this effect.
  useEffect(() => {
    if (loadState?.phase === 'loading') return;

    const prev = Array.isArray(_seatingPositions) ? _seatingPositions : [];
    if (prev.length === 0) return;

    const anchor = mlpAnchorEffective;

    // Find id of the seat closest to the fixed RSP anchor
    let closestId = null;
    if (anchor && Number.isFinite(anchor.y)) {
      let minDist = Infinity;
      for (const seat of prev) {
        const dx = (Number(seat.x) || 0) - anchor.x;
        const dy = (Number(seat.y) || 0) - anchor.y;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) { minDist = dist; closestId = seat.id; }
      }
    } else {
      closestId = prev[0]?.id;
    }

    // Only update if an isPrimary flag differs.
    const flagsChanged = prev.some(s => !!s.isPrimary !== (s.id === closestId));
    if (!flagsChanged) return;

    const seatsWithFlags = prev.map(s => ({ ...s, isPrimary: s.id === closestId }));
    (appState?.setSeatingPositions || (() => {}))(seatsWithFlags);
  }, [_seatingPositions, mlpAnchorEffective, appState?.setSeatingPositions, loadState?.phase]);

  const handleResetPositions = React.useCallback(() => {
    if (_isFrozen && _isFrozen('speakers')) return;
    
    // Close dialog
    setShowResetConfirm(false);
    
    // Call single reset action from AppStateProvider
    if (typeof appState?.resetRoomDesignerToDefaults === 'function') {
      appState.resetRoomDesignerToDefaults();
    }
    
    // Set reset flag so reconciliation effects run
    fixedScreenSeatsRef.current = null;
    didUserRequestResetRef.current = true;
    
    // Clear flag after effects complete
    setTimeout(() => {
      didUserRequestResetRef.current = false;
    }, 100);
  }, [_isFrozen, appState]);

  const handleOptimiseAll = React.useCallback(() => {
    if (_isFrozen && _isFrozen('speakers')) return;
    try {
      const spks = Array.isArray(placedSpeakers) ? placedSpeakers : [];
      if (spks.length < 2) return;
      const bedRoles = new Set(["FWL", "FWR", "LW", "RW", "SL", "SR", "LS", "RS", "LRS", "RRS", "SBL", "SBR", "LR", "RR"]);
      const bedSpeakers = spks.filter((s) => bedRoles.has(String(s.role).toUpperCase())).map((s) => ({ id: String(s.id || s.role), role: String(s.role).toUpperCase(), position: { x: Number(s.position?.x) || 0, y: Number(s.position?.y) || 0 } }));
      if (bedSpeakers.length < 2) return;
      const pads = getBedPads({ dimensions: stableDimensions, seatingPositions: _seatingPositions });
      // Use the fixed RSP anchor exclusively. If unavailable, fall back to room centre.
      const mlpForOptimization = mlpAnchorEffective || {
        x: stableDimensions.width / 2,
        y: stableDimensions.length * 0.6,
        z: 1.2,
      };
      const eq = equalizeBedAngles({ dimensions: { width: stableDimensions.width, length: stableDimensions.length }, mlp: mlpForOptimization, speakers: bedSpeakers, pads, targets: [50, 60, 80], weights: { evenness: 1.0, pad: 5.0, target: 0.6 }, steps: 250 });
      const byId = new Map(eq.map((s) => [s.id, s]));
      const surRoles = new Set(["FWL", "FWR", "LW", "RW", "SL", "SR", "LS", "RS", "LRS", "RRS", "SBL", "SBR", "LR", "RR"]);
      const surrogate = spks.filter((s) => surRoles.has(String(s.role).toUpperCase())).map((s) => ({ position: { x: byId.get(String(s.id || s.role))?.position?.x ?? s.position?.x ?? 0, y: byId.get(String(s.id || s.role))?.position?.y ?? s.position?.y ?? 0 } }));
      const gaps = surrogate.length ? surrogate.length === 2 ? [backSweepGap2(mlpForOptimization, surrogate[0].position, surrogate[1].position)] : backSweepGaps(mlpForOptimization, surrogate.map((p) => ({ position: p.position }))) : [];
      let maxGap = gaps.length ? Math.max(...gaps) : 0;
      if (maxGap < 80) { for (const item of eq) { const pad = pads[item.role]; if (!pad) continue; const EPS = 0.03; if (pad.axis === "y") { const mid = (pad.min + pad.max) / 2; item.position.y += item.position.y >= mid ? EPS : -EPS; item.position.y = Math.max(pad.min, Math.min(pad.max, item.position.y)); } else { const mid = (pad.min + pad.max) / 2; item.position.x += item.position.x >= mid ? EPS : -EPS; item.position.x = Math.max(pad.min, Math.min(pad.max, item.position.x)); } } }
      const byIdAfter = new Map(eq.map((s) => [s.id, s]));
      const merged = spks.map((s) => { const k = String(s.id || s.role); const u = byIdAfter.get(k); if (!u) return s; return { ...s, position: { ...(s.position || {}), x: u.position.x, y: u.position.y } }; });
      if (globalThis.__B44_LOGS) console.log('[RD] optimiseAll -> roles', merged.map((s) => safeCanon(s.role)));
      setSpeakers((prev) => mergePreserveOverheads(prev, merged, dolbyPreset));
    } catch (e) { if (globalThis.__B44_LOGS) console.error("[OptimiseAll] failed:", e); }
  }, [placedSpeakers, stableDimensions, _seatingPositions, seatingArrangementBasis, _isFrozen, setSpeakers, mlpAnchorEffective]);

  // Elevation drag callbacks — extracted to keep this file under the line limit
  const compat = useSubwooferCompatibilityActions(appState, _frontSubsCfg, _rearSubsCfg);
  const { handleLcrSpeakerMoved, handleFrontSubMoved } = useElevationDragHandlers({
    setSpeakers,
    setSubwoofers,
    stableDimensions,
    placedSpeakers,
    appState,
    _frontSubsCfg,
    compat,
  });

  // decide which overlay toggles are relevant for the current system configuration
  const overlayRelevance = React.useMemo(() => {
    const preset = String(dolbyPreset || "5.1");
    const parts = preset.split(".");
    const major = Number(parts[0] || 5) || 5; // 5, 7, 9...
    const heights = Number(parts[2] || 0) || 0; // 0, 2, 4, 6...
    const type = String(_sevenBedLayoutType || "").toLowerCase(); // 'wides' | 'rears' | ''

    const is5x = major >= 5;
    const is7x = major >= 7;

    return {
      // always allowed
      LCR: true,
      RP22_ANGLES: true,
      enableDolbyZones: true, // NEW: Dolby Zones toggle is always relevant

      // bed surrounds
      SIDE_SURROUND: is5x,
      REAR_SURROUND: is7x && type === "rears",
      FRONT_WIDES: is7x, // Show Front Wide toggle for all 7.x configs

      // overheads — show only the matching count
      OVERHEADS_2: heights === 2,
      OVERHEADS_4: heights === 4,
      OVERHEADS_6: heights === 6
    };
  }, [dolbyPreset, _sevenBedLayoutType]);

  // Consolidate overlays for rendering
  const overlaysForRendering = useMemo(() => {
    // Start with the existing _overlays from appState (which contains boolean toggles)
    const base = { ...(_overlays || {}) };

    // This `FRONT_WIDE` key in `base` will now hold the full `frontWideZones` object
    // (which includes status like 'disabled', 'no-mlp', 'ok', etc.)
    base.FRONT_WIDE = frontWideZones;

    // This flag is what RoomVisualisation will use to decide if it should render the zones
    // AND if it should show the HUD for front wides.
    base.enableFrontWides = _enableFrontWides;

    // REMOVED: base.OVERHEADS derivation - overhead corridors controlled by individual OVERHEADS_X toggles
    // REMOVED: base.showOverheadZones - overhead zones gated by OVERHEADS_X, not enableDolbyZones

    return base;
  }, [_overlays, frontWideZones, _enableFrontWides]);

  // Subwoofer sync extracted to useSubwooferSync hook (must be before any conditional return)
  useSubwooferSync({ appState, stableDimensions, frontSubsCfg: _frontSubsCfg, rearSubsCfg: _rearSubsCfg });

  // ── Artcoustic System Design Rating (app compact card) ──
  // Minimum 5.1 system gate: ASDR is not calculated or published until the
  // design has an LCR stage, surrounds, and at least one subwoofer.
  const minimumSystemMet = React.useMemo(
    () => hasMinimumSystemForAsdr(placedSpeakers, appState),
    [placedSpeakers, appState?.subwoofers, appState?.subwooferInstances]
  );

  const appDesignRating = useAppDesignRating({
    appState,
    seats,
    analysisResult,
    placedSpeakers,
    stableDimensions,
    projectId: resolvedProjectId || projectIdState || "free",
    versionId: appState?.activeVersionId || "free",
    minimumSystemMet,
  });

  // Compliance is also a consumer of the saved version authority. On a cold
  // reopen, use the restored complete summary (including durable bass overlay)
  // without requiring the Bass panel to mount. While a project is unfinished,
  // keep showing the live working summary so analysis can continue normally.
  const restoredEngineeringAuthority = useVersionedEngineeringAuthority(
    resolvedProjectId || projectIdState || null,
    appState?.activeVersionId || null,
  );
  const complianceEngineeringSummary = restoredEngineeringAuthority.reportComplete
    ? (restoredEngineeringAuthority.snapshot?.engineeringSummary
      ?? restoredEngineeringAuthority.snapshot?.rating?.engineeringSummary
      ?? appDesignRating?.engineeringSummary
      ?? null)
    : (appDesignRating?.engineeringSummary ?? null);

  // Feed the completed-assessment witness to AppStateProvider so room-dimension
  // edits only show the recalculation warning when a durable Published
  // Engineering assessment existed for this version. The witness is true once a
  // publication exists for the version and stays true after a dimension change
  // invalidates it, so subsequent changes keep warning. The dimension-change
  // warning is cleared when a fresh complete assessment is published for the
  // current design (reportComplete becomes true again after recalculation).
  // The witness is the authoritative matching-publication check: a previous
  // engineering assessment counts as completed only when its durable
  // publication matched (and was acknowledged for) the design as it stood
  // immediately before the dimension change. An unrelated historical
  // publication that no longer matches the current design must NOT trigger the
  // room-dimension warning. `reportComplete` is true only while the restored
  // publication matches the current design; the effect captures that state, and
  // markLayoutRefreshPending reads the ref at edit time (before re-render), so
  // it holds the pre-edit matching verdict.
  const hadCompletedAssessment = !!restoredEngineeringAuthority?.reportComplete;
  React.useEffect(() => {
    appState?.setHadCompletedAssessment?.(hadCompletedAssessment);
  }, [hadCompletedAssessment, appState]);
  React.useEffect(() => {
    if (restoredEngineeringAuthority?.reportComplete) {
      appState?.clearLayoutRefreshPending?.();
    }
  }, [restoredEngineeringAuthority?.reportComplete, appState]);

  const [designRecommendations, setDesignRecommendations] = React.useState(null);

  // Publish the already-settled Room Designer authority for same-window and
  // direct/new-tab Design Review loads. This is transport only — Design Review
  // still does not mount another analysis or recommendation engine.
  React.useEffect(() => {
    const handoffProjectId = resolvedProjectId || projectIdState || null;

    // Minimum 5.1 system gate: do not publish any ASDR snapshot to Design
    // Review until the system has LCR, surrounds, and at least one subwoofer.
    // Clear any previously published snapshot so a partial system cannot leak.
    if (!minimumSystemMet) {
      clearDesignReviewHandoff(handoffProjectId, appState?.activeVersionId || null);
      return;
    }

    const currentSeats = Array.isArray(_seatingPositions) ? _seatingPositions : [];
    const perSeatResults = analysisResult?.perSeatRp22 || {};
    const hasCompleteSeatJoin =
      currentSeats.length > 0 &&
      currentSeats.every((seat) => seat?.id && perSeatResults[seat.id]);
    const analysisCountsMatch =
      Number(analysisResult?.analysisDetails?.totalSeats) === currentSeats.length &&
      Number(analysisResult?.analysisDetails?.totalSpeakers) === placedSpeakers.length;

    // Do not persist transient default/previous-project results while the next
    // project is hydrating or before every current seat joins to its result.
    // Do not publish a pending rating — isPendingBass is the authoritative gate
    // (false for both final and retained same-fingerprint ratings).
    if (
      !handoffProjectId ||
      loadState?.phase !== "loaded" ||
      appState?.isProjectHydrationReady !== true ||
      !hasCompleteSeatJoin ||
      !analysisCountsMatch
    ) {
      return;
    }

    // FIX 3: P14 target unselected — publish a null rating so the sidebar
    // shows "Select Bass Target to complete design rating" instead of a
    // partial non-bass numeric ASDR. Priority: insufficient system >
    // P14 unselected > bass pending > final ASDR.
    if (appDesignRating?.isP14TargetUnselected === true) {
      publishDesignReviewHandoff({
        projectId: handoffProjectId,
        versionId: appState?.activeVersionId || null,
        calculationFingerprint: appDesignRating?.bassReadiness?.fingerprint || null,
        showAsdr,
        rating: null,
        engineeringSummary: null,
        recommendations: null,
        analysisResult,
        seatingPositions: currentSeats,
        placedSpeakers,
        frontSubs: frontSubsForRendering,
        rearSubs: rearSubsForRendering,
        screen: _screen,
        dolbyLayout: dolbyPreset,
        mlpPoint: mlpAnchorEffective,
        priceData: publishedPriceData,
      });
      return;
    }

    if (!appDesignRating) {
      return;
    }

    // ── Publication readiness gate ──
    // Do NOT publish a numeric canonical Design Rating while bass authority is
    // provisional for the current project/version/fingerprint. A partial
    // numeric rating (e.g. 68/63/66 with P14/P18/P19/P20 excluded) must never
    // be published as the canonical Engineering Summary. The single
    // isDesignRatingPublishable predicate decides; no consumer duplicates the
    // readiness rule.
    if (appDesignRating.isPublishable !== true) {
      const versionId = appState?.activeVersionId || null;
      const existing = versionId
        ? readDesignReviewHandoff(handoffProjectId, versionId)
        : null;
      const currentSeatPriorityFp = buildSeatPriorityFingerprint(currentSeats);
      const stillValid = isRetainedSummaryStillValid(existing, {
        projectId: handoffProjectId,
        versionId,
        seatPriorityFingerprint: currentSeatPriorityFp,
        bassFingerprint: appDesignRating?.bassReadiness?.fingerprint || null,
      });

      if (stillValid) {
        // Retain the existing settled same-fingerprint summary — do not
        // overwrite it with a newly computed partial one.
        return;
      }

      // Fail closed: publish neutral loading state. The bass-pending
      // indicator (published separately) lets the sidebar show
      // "Calculating bass analysis…" without a partial numeric score.
      publishDesignReviewHandoff({
        projectId: handoffProjectId,
        versionId,
        calculationFingerprint: appDesignRating?.bassReadiness?.fingerprint || null,
        showAsdr,
        rating: null,
        engineeringSummary: null,
        recommendations: null,
        analysisResult,
        seatingPositions: currentSeats,
        placedSpeakers,
        frontSubs: frontSubsForRendering,
        rearSubs: rearSubsForRendering,
        screen: _screen,
        dolbyLayout: dolbyPreset,
        mlpPoint: mlpAnchorEffective,
        priceData: publishedPriceData,
      });
      return;
    }

    // Publishable — bass is ready (or retained same-fingerprint) and the
    // rating is complete. Publish the full numeric Engineering Summary.
    publishDesignReviewHandoff({
      projectId: handoffProjectId,
      versionId: appState?.activeVersionId || null,
      calculationFingerprint: appDesignRating?.bassReadiness?.fingerprint || null,
      showAsdr,
      rating: appDesignRating,
      engineeringSummary: appDesignRating?.engineeringSummary ?? null,
      p19SeatAuthority: appDesignRating?.engineeringSummary?.p19SeatAuthority ?? appDesignRating?.p19SeatAuthority ?? null,
      recommendations: designRecommendations,
      seatDesignRatings: appDesignRating?.seatDesignRatings ?? null,
      analysisResult,
      seatingPositions: currentSeats,
      // Stage D: drawing state for Design Review (read-only, no second engine)
      placedSpeakers,
      frontSubs: frontSubsForRendering,
      rearSubs: rearSubsForRendering,
      screen: _screen,
      dolbyLayout: dolbyPreset,
      mlpPoint: mlpAnchorEffective,
      priceData: publishedPriceData,
    });
  }, [showAsdr, appDesignRating, designRecommendations, analysisResult, resolvedProjectId, projectIdState, _seatingPositions, placedSpeakers, frontSubsForRendering, rearSubsForRendering, _screen, dolbyPreset, mlpAnchorEffective, publishedPriceData, loadState?.phase, appState?.isProjectHydrationReady, appState?.activeVersionId, minimumSystemMet]);

  // Phase 1A: Database-backed Published Engineering Authority.
  // This runs ALONGSIDE the browser handoff above — it does NOT replace it.
  // The browser handoff remains exactly as-is for legacy compatibility.
  // This effect publishes the settled engineering summary to the database
  // via the publishEngineering backend function (debounced, idempotent).
  // Phase 1A.5: Full engineering fingerprint — the publication key represents
  // the entire published engineering summary, not just bass. Built from the
  // curated design state below (room, seating, speakers, subs, screen, RSP,
  // RP22 assumptions, engine/RP22/algorithm revisions).
  // Project identity for the frozen publication facts, read from the same
  // canonical hydration source the rest of the app reads.
  const publicationIdentity = useCanonicalProject()?.identity || null;

  const engineeringPublicationDesignState = React.useMemo(
    () => buildEngineeringPublicationDesignState({
      appState,
      projectName,
      dolbyPreset,
      placedSpeakers,
      identity: publicationIdentity,
    }),
    [appState, placedSpeakers, projectName, dolbyPreset, publicationIdentity],
  );

  const engineeringPublication = useEngineeringPublicationEffect({
    projectId: resolvedProjectId || projectIdState || null,
    versionId: appState?.activeVersionId || null,
    minimumSystemMet,
    isPublishable: appDesignRating?.isPublishable === true,
    bassReadiness: appDesignRating?.bassReadiness,
    retainedFromRefresh: appDesignRating?.retainedFromRefresh === true,
    engineeringSummary: appDesignRating?.engineeringSummary ?? null,
    bassFingerprint: appDesignRating?.bassReadiness?.fingerprint || null,
    ready: loadState?.phase === "loaded"
      && !["saving", "dirty", "error"].includes(autosaveStatus)
      && appState?.isProjectHydrationReady === true
      && minimumSystemMet,
    designState: engineeringPublicationDesignState,
    priceMapLoading: publishedPriceData.priceMapLoading === true,
    // Legacy P17 auto-refresh: the saved publication for this version, read by
    // the same durable authority the report reads. When it still holds the
    // earlier variance basis (scored P17, no windowLevel) and the current design
    // is ready, the publication effect republishes through the existing
    // canonical path once, so the fresh coverage-window basis is written.
    durablePublication: restoredEngineeringAuthority?.durable?.publication || null,
  });

  // Publish the current live seat-priority fingerprint so the sidebar can
  // detect when a published scoped rating was calculated from a different
  // priority set than the current one. This is a lightweight indicator (NOT a
  // rating) published to a separate window property, updated on every seating
  // change — including priority toggles that do not trigger acoustic
  // recalculation.
  React.useEffect(() => {
    const fpProjectId = resolvedProjectId || projectIdState || null;
    if (!fpProjectId) return;
    const fp = buildSeatPriorityFingerprint(_seatingPositions);
    publishSeatPriorityFingerprint(fpProjectId, fp);
    return () => {
      clearSeatPriorityFingerprint(fpProjectId);
    };
  }, [_seatingPositions, resolvedProjectId, projectIdState]);

  // Publish a lightweight bass-pending indicator (NOT a rating) so the
  // sidebar can show "Calculating bass analysis…" during initial bass
  // settling. This does not write to __ROOM_DESIGNER_ASDR__ or localStorage.
  React.useEffect(() => {
    const indicatorProjectId = resolvedProjectId || projectIdState || null;
    if (!indicatorProjectId) return;
    publishBassPendingIndicator(
      indicatorProjectId,
      appDesignRating?.isPendingBass === true,
      appDesignRating?.isP14TargetUnselected === true,
    );
    return () => {
      clearBassPendingIndicator(indicatorProjectId);
    };
  }, [resolvedProjectId, projectIdState, appDesignRating?.isPendingBass, appDesignRating?.isP14TargetUnselected]);

  // Publish a lightweight ASDR-unavailable indicator (NOT a rating) so the
  // sidebar can show the minimum-system message before any ASDR exists.
  React.useEffect(() => {
    const indicatorProjectId = resolvedProjectId || projectIdState || null;
    if (!indicatorProjectId) return;
    publishAsdrUnavailableIndicator(indicatorProjectId, !minimumSystemMet);
    return () => {
      clearAsdrUnavailableIndicator(indicatorProjectId);
    };
  }, [resolvedProjectId, projectIdState, minimumSystemMet]);

  // Publish a lightweight room-dimensions-missing indicator (NOT a rating) so
  // the sidebar can show "Room dimensions required" when an established
  // project has missing or invalid saved dimensions. The integrity flag is
  // set during hydration and cleared when the designer edits a dimension.
  React.useEffect(() => {
    const indicatorProjectId = resolvedProjectId || projectIdState || null;
    if (!indicatorProjectId) return;
    publishRoomDimsMissingIndicator(
      indicatorProjectId,
      appDesignRating?.isRoomDimsMissing === true,
    );
    return () => {
      clearRoomDimsMissingIndicator(indicatorProjectId);
    };
  }, [resolvedProjectId, projectIdState, appDesignRating?.isRoomDimsMissing]);

  // Publish a lightweight, version-scoped Live Partial Design Rating (NOT a
  // completed publication) so the sidebar can show a live partial Design Index
  // with coverage and unavailable groups (bass) while the completed rating is
  // not yet publishable. Cleared when the completed rating is publishable, so
  // the sidebar shows the authoritative completed card instead. This never
  // carries completed-rating authority and never triggers bass calculation.
  React.useEffect(() => {
    const partialProjectId = resolvedProjectId || projectIdState || null;
    const partialVersionId = appState?.activeVersionId || null;
    if (!partialProjectId || !partialVersionId) return;
    if (appDesignRating?.isPublishable === true) {
      clearPartialDesignRating(partialProjectId, partialVersionId);
      return;
    }
    publishPartialDesignRating(partialProjectId, partialVersionId, appDesignRating?.partialDesignRating ?? null);
    return () => {
      clearPartialDesignRating(partialProjectId, partialVersionId);
    };
  }, [resolvedProjectId, projectIdState, appState?.activeVersionId, appDesignRating?.isPublishable, appDesignRating?.partialDesignRating]);

  // IMPORTANT: This check must remain after all hook calls to avoid conditional hook call errors.
  if (!appState) {
    return <div className="p-6 text-sm">Loading Room Designer…</div>;
  }

  // Safely destructure appState properties for JSX or non-hook logic after the conditional return
  const {
    seatingPositions, seatingRows, seatsPerRow,
    seatingBlockOffset, seatSpacing, mlpBasis, roomElements,
    subwoofers,
    setScreenWall, setDolbyConfig, isFrozen, freezeTab, unfreezeTab, frozenTabs,
    overlays, setOverlays, setSevenBedLayoutType,
    frontSubsCfg, setFrontSubsCfg, rearSubsCfg, setRearSubsCfg,
    enableFrontWides: appStateEnableFrontWides, setEnableFrontWides: appStateSetEnableFrontWides,
    // Overhead state from AppStateProvider (single source of truth)
    overheadGlobalModel: overheadGlobalModelFromState,
    setOverheadGlobalModel: setOverheadGlobalModelFromState,
    overheadFrontOverride: overheadFrontOverrideFromState,
    setOverheadFrontOverride: setOverheadFrontOverrideFromState,
    overheadMidOverride: overheadMidOverrideFromState,
    setOverheadMidOverride: setOverheadMidOverrideFromState,
    overheadRearOverride: overheadRearOverrideFromState,
    setOverheadRearOverride: setOverheadRearOverrideFromState,
    useFrontGlobal: useFrontGlobalFromState,
    setUseFrontGlobal: setUseFrontGlobalFromState,
    useMidGlobal: useMidGlobalFromState,
    setUseMidGlobal: setUseMidGlobalFromState,
    useRearGlobal: useRearGlobalFromState,
    setUseRearGlobal: setUseRearGlobalFromState,
    showRoomModesOverlay,
  } = appState;

  const updateGlobalSplWithProjectSync = (patch) => {
    appState?.updateGlobalSpl?.(patch);
  };

  const safeLiveImpactMode = ["off", "summary", "detailed"].includes(appState?.liveImpactMode)
    ? appState.liveImpactMode
    : localLiveImpactMode;
  const safeSetLiveImpactMode = typeof appState?.setLiveImpactMode === "function"
    ? appState.setLiveImpactMode
    : setLocalLiveImpactMode;

  const sameProject = projectIdState && String(projectIdState) === String(resolvedProjectId);
  if (!sameProject || editingControl.designerEntry === "checking") {
    return <div role="status" className="p-4">Loading</div>;
  }
  if (editingControl.designerEntry !== "ordinary" &&
      !(editingControl.designerEntry === "controlled" && editingControl.projectId === String(projectIdState) &&
        (editingControl.status === "editing" || editingControl.paused))) {
    if (editingControl.status === "in_use" && editingControl.projectId === String(projectIdState)) return <EditingControlBanner />;
    if (["acquiring", "syncing"].includes(editingControl.status)) return <div role="status" className="p-4">Loading</div>;

    const message = "We couldn’t confirm access to this project.";
    return <div role="status" className="p-4">{message} <a href="/Projects">Return to Projects</a></div>;
  }

  return (
    <>
      {editingControl.paused ? <EditingPause control={editingControl} /> : <EditingControlBanner />}
      <SharedProjectReadOnlyBanner />
      <ResetDesignerDialog
        open={showResetConfirm}
        onOpenChange={setShowResetConfirm}
        onConfirm={handleResetPositions}
      />

      <BassBackgroundAnalysisOwner key={`${resolvedProjectId || "free"}::${appState?.activeVersionId || "free"}`} scopeId={resolvedProjectId || "free"} versionId={appState?.activeVersionId || "free"} engineeringPublication={{ ...engineeringPublication, durable: restoredEngineeringAuthority.durable }}>
      <PlacementGuidePreparation state={appState} />
      <PersistentBackgroundAnalysis
        appState={appState}
        roomDims={stableDimensions}
        seatingPositions={seatingPositions}
        frontSubsCfg={frontSubsCfg}
        rearSubsCfg={rearSubsCfg}
      />
      {showAsdr && minimumSystemMet && (
        <DesignRecommendationEngine
          key={`asdr-recommendations:${resolvedProjectId || projectIdState || "free"}`}
          appState={appState}
          seats={seats}
          placedSpeakers={placedSpeakers}
          screen={_screen}
          dolbyLayout={dolbyPreset}
          dimensions={stableDimensions}
          mlpPoint={mlpAnchorEffective}
          projectId={resolvedProjectId || projectIdState || "free"}
          baselineRating={appDesignRating}
          allowUkPricing={priceData?.priceListAvailable === true && priceData?.territoryCode === "UK"}
          soundbarSelections={appState?.soundbarSelections || null}
          onRecommendationsChange={setDesignRecommendations}
        />
      )}
      {/* SCROLL-01A — content-sized, never capped at one viewport: the page must
          be able to grow past the visible height so the outer application page
          can scroll the upper information away from the workspace. */}
      <div className="flex flex-col bg-[#F8F8F7]" style={{ minHeight: "100%" }}>
        <style>{`
          .brand-btn{
            background:#213428 !important;
            color:#fff !important;
            border-color:transparent !important;
          }
          .brand-btn:hover{ background:#3E4349 !important; }
          details[open] summary svg {
            transform: rotate(180deg) !important;
          }
        `}</style>

      <RoomDesignerHeader
        loadState={loadState}
        autosaveStatus={editingControl.paused && editingControl.saveOutcomeUnverified ? "verifying" : autosaveStatus}
        reloadProject={reloadProject}
        projectIdState={projectIdState}
        activeProjectId={activeProjectId}
        isProjectMode={isProjectMode}
        handleSaveProject={triggerSaveProject}
        loadedVersionId={appState?.activeVersionId || null}
        priceData={publishedPriceData}
      />

      {isProjectMode && <EngineeringPublicationStatus publication={engineeringPublication}
        projectId={resolvedProjectId || projectIdState || null} versionId={appState?.activeVersionId || null} />}

      {/* Persistent Workspace View selector — always visible across all three modes. */}
      <WorkspaceViewSelector viewMode={viewMode} onViewModeChange={setViewMode} />

      <ViewModeLayout
        viewMode={viewMode}
        initialLeftWidth={720}
        minLeftWidth={480}
        minRightWidth={420}
        leftContent={(
          <>

        <section
          className="relative bg-white border border-[#DCDBD6] rounded-2xl overflow-hidden"
          style={{
            minWidth: 0,
            minHeight: 0,
            height: "100%"
          }}>

          {/* View selector bar */}
          <div style={{ display: 'flex', gap: 2, padding: '6px 10px', borderBottom: '1px solid #DCDBD6', background: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16 }}>
            {[['plan', 'PLAN VIEW'], ['front', 'FRONT ELEVATION'], ['side', 'SIDE ELEVATION'], ['isometric', 'ISOMETRIC VIEW']].map(([key, label]) => (
              <button
                key={key}
                onClick={() => { setMeasureMode(false); setLeftPanelView(key); }}
                style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.06em', padding: '4px 10px', borderRadius: 6, border: leftPanelView === key ? '1px solid #213428' : '1px solid transparent', background: leftPanelView === key ? '#213428' : 'transparent', color: leftPanelView === key ? '#fff' : '#625143', cursor: 'pointer', transition: 'all 0.15s' }}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Plan toolbar — only shown in plan view */}
          {leftPanelView === 'plan' && <RoomDesignerPlanToolbar
            modes={{ enabled: showRoomModesOverlay, toggle: appState.setShowRoomModesOverlay, range: modeRange, setRange: setModeRange }}
            measureMode={measureMode}
            setMeasureMode={setMeasureMode}
            allowExtraSurrounds={allowExtraSurrounds}
            extraSurroundCount={appState?.extraSurroundCount}
            dolbyPreset={dolbyPreset}
            frontSubsCfg={_frontSubsCfg}
            rearSubsCfg={_rearSubsCfg}
            subwooferInstances={appState?.subwooferInstances}
            overlayRelevance={overlayRelevance}
            overlays={_overlays}
            setOverlays={_setOverlays}
            enableFrontWides={_enableFrontWides}
            setEnableFrontWides={_setEnableFrontWides}
            freeMoveLcr={freeMoveLcr}
            setFreeMoveLcr={setFreeMoveLcr}
            liveImpactMode={safeLiveImpactMode}
            setLiveImpactMode={safeSetLiveImpactMode}
            seatingPositions={_seatingPositions}
            onMoveRsp={(y) => {
              if (!Number.isFinite(y)) return;
              // Same committed manual-position authority as the plan's green dot.
              // No seat, row-priority or screen geometry changes.
              appState?.setManualRspY_m?.(y);
              appState?.setManualRspX_m?.(null);
              appState?.setRspMode?.("manual_position");
              appState?.setDesignatedRspSeatId?.(null);
            }}
          />}

          {/* Content area */}
          <div style={{ height: leftPanelView === 'plan' ? 'calc(100% - 76px)' : 'calc(100% - 44px)', overflow: 'auto' }}>
            <ErrorBoundary name="RoomVisualisation">
              <Suspense fallback={<div className="p-4">Loading 3D View...</div>}>
                {(() => {
                  if (globalThis.__B44_LOGS) console.log('[RD] passing placedSpeakers to RoomVisualisation', {
                    count: Array.isArray(placedSpeakers) ? placedSpeakers.length : 0,
                    roles: (placedSpeakers || []).map((s) => safeCanon(s.role)),
                    dolbyPreset
                  });
                  return null;
                })()}
                {leftPanelView === 'plan' && <RoomVisualisation
                  measureMode={measureMode}
                  ref={visualisationRef}
                  mlpPoint={mlpAnchorEffective}
                  analysisResult={analysisResult || {}}
                  impactInputs={safeLiveImpactMode === 'off' ? null : rp22Inputs}
                  placedSpeakers={placedSpeakers}
                  frontSubs={frontSubsForRendering}
                  rearSubs={rearSubsForRendering}
                  frontSubsCfg={frontSubsCfg}
                  rearSubsCfg={rearSubsCfg}
                  dimensions={stableDimensions}
                  seatingPositions={_seatingPositions}
                  screen={_screen}
                  onSetSpeakers={setSpeakers}
                  onSetSeatingPositions={appState?.setSeatingPositions}
                  onSetFrontSubs={appState?.setFrontSubsCfg} onSetRearSubs={appState?.setRearSubsCfg}
                  onScreenPlaneYChange={(y) => _setScreen?.((prev) => ({ ...prev, screenPlaneY_m: y }))}
                  overlays={overlaysForRendering}
                  roomElements={_roomElements}
                  onSetRoomElements={appState?.setRoomElements}
                  dolbyLayout={dolbyPreset}
                  aimAtMLP={lcrAimMode === "angled"}
                  onLcrAngleComputed={setLcrAngleDeg}
                  rowTarget={null}
                  viewingDistanceOffsetM={_seatingBlockOffset}
                  setSeatingBlockOffsetGuarded={setSeatingBlockOffsetGuarded}
                  mlpBasis={seatingArrangementBasis}
                  rp22AnglesEnabled={_overlays?.RP22_ANGLES}
                  allSeatSplMetrics={allSeatSplMetrics}
                  speakerPositionsView={speakerPositionsView}
                  showMlpRuler={showMlpRuler}
                  isDraggingRef={isDraggingRef}
                  extraSurroundCount={appState?.extraSurroundCount ?? 0}
                  showRoomModesOverlay={showRoomModesOverlay} modeRange={modeRange}
                  freeMoveLcr={freeMoveLcr}
                  rspMode={appState?.rspMode || "auto_from_screen"}
                  manualRspX_m={appState?.manualRspX_m ?? null}
                  manualRspY_m={appState?.manualRspY_m ?? null}
                  onSetManualRspX_m={appState?.setManualRspX_m}
                  onSetManualRspY_m={appState?.setManualRspY_m}
                  onSetRspMode={appState?.setRspMode}
                  onClearDesignatedRspSeatId={() => appState?.setDesignatedRspSeatId?.(null)}
                  liveImpactMode={safeLiveImpactMode} />}

                {leftPanelView === 'front' && (
                  <FrontElevation
                    dimensions={stableDimensions}
                    screen={_screen}
                    placedSpeakers={placedSpeakers}
                    frontSubs={frontSubsForRendering}
                    frontSubsCfg={frontSubsCfg}
                    onLcrSpeakerMoved={handleLcrSpeakerMoved} onFrontSubMoved={handleFrontSubMoved}
                    onScreenHeightFromFloorChange={(h) => setScreenGuarded(prev => ({ ...prev, heightFromFloorM: h }))}
                    isDraggingRef={isDraggingRef}
                  />
                )}

                {leftPanelView === 'side' && (
                  <SideElevationPanel
                    stableDimensions={stableDimensions}
                    screen={_screen}
                    seatingPositions={_seatingPositions}
                    mlpAnchorEffective={mlpAnchorEffective}
                    roomElements={_roomElements}
                    placedSpeakers={placedSpeakers}
                    frontSubsForRendering={frontSubsForRendering}
                    frontSubsCfg={frontSubsCfg}
                    rearSubsForRendering={rearSubsForRendering}
                    rearSubsCfg={rearSubsCfg}
                    setScreenGuarded={setScreenGuarded}
                    setSpeakers={setSpeakers}
                    compat={compat}
                    appState={appState}
                    sideElevationWall={sideElevationWall}
                    setSideElevationWall={setSideElevationWall}
                  />
                )}

                {leftPanelView === 'isometric' && (
                  <IsometricView
                    appState={appState}
                    stableDimensions={stableDimensions}
                    placedSpeakers={placedSpeakers}
                    seatingPositions={_seatingPositions}
                    mlpPoint={mlpAnchorEffective}
                    screen={_screen}
                    roomElements={_roomElements}
                    dolbyLayout={dolbyPreset}
                    getSpeakerVisibility={appState?.getSpeakerVisibility}
                    projectId={resolvedProjectId}
                    versionId={appState?.activeVersionId || null}
                    showRoomDims={!!_overlays?.ROOM_DIMS}
                  />
                )}

              </Suspense>
            </ErrorBoundary>
          </div>

        </section>
          </>
        )}
        rightContent={(
          <RoomDesignerControlsPanel
            appState={appState}
            projectId={resolvedProjectId || projectIdState || null}
            versionId={appState?.activeVersionId || null}
            isFrozen={isFrozen}
            _roomDims={_roomDims}
            _setRoomDims={_setRoomDims}
            roomElements={roomElements}
            setRoomElementsGuarded={setRoomElementsGuarded}
            stableDimensions={stableDimensions}
            _screen={_screen}
            setScreenGuarded={setScreenGuarded}
            seatingPositions={seatingPositions}
            dolbyPreset={dolbyPreset}
            handleGenerateSeating={handleGenerateSeating}
            _seatsPerRowByRow={_seatsPerRowByRow}
            setSeatsPerRowByRowGuarded={setSeatsPerRowByRowGuarded}
            seatsPerRow={seatsPerRow}
            setSeatsPerRowGuarded={setSeatsPerRowGuarded}
            seatingRows={seatingRows}
            setSeatingRowsGuarded={setSeatingRowsGuarded}
            seatSpacing={seatSpacing}
            setSeatSpacingGuarded={setSeatSpacingGuarded}
            _rowSpacingM={_rowSpacingM}
            setRowSpacingGuarded={setRowSpacingGuarded}
            _seatingBlockOffset={_seatingBlockOffset}
            setSeatingBlockOffsetGuarded={setSeatingBlockOffsetGuarded}
            seatingArrangementBasis={seatingArrangementBasis}
            setSeatingArrangementBasis={setSeatingArrangementBasis}
            visualisationRef={visualisationRef}
            showMlpRuler={showMlpRuler}
            setShowMlpRuler={setShowMlpRuler}
            _sevenBedLayoutType={_sevenBedLayoutType}
            setSevenBedLayoutType={setSevenBedLayoutType}
            setDolbyPreset={setDolbyPreset}
            lcrAimMode={lcrAimMode}
            setLcrAimMode={setLcrAimMode}
            lcrAngleDeg={lcrAngleDeg}
            overheadGlobalModelFromState={overheadGlobalModelFromState}
            setOverheadGlobalModelFromState={setOverheadGlobalModelFromState}
            overheadFrontOverrideFromState={overheadFrontOverrideFromState}
            setOverheadFrontOverrideFromState={setOverheadFrontOverrideFromState}
            overheadMidOverrideFromState={overheadMidOverrideFromState}
            setOverheadMidOverrideFromState={setOverheadMidOverrideFromState}
            overheadRearOverrideFromState={overheadRearOverrideFromState}
            setOverheadRearOverrideFromState={setOverheadRearOverrideFromState}
            useFrontGlobalFromState={useFrontGlobalFromState}
            setUseFrontGlobalFromState={setUseFrontGlobalFromState}
            useMidGlobalFromState={useMidGlobalFromState}
            setUseMidGlobalFromState={setUseMidGlobalFromState}
            useRearGlobalFromState={useRearGlobalFromState}
            setUseRearGlobalFromState={setUseRearGlobalFromState}
            allSeatSplMetrics={allSeatSplMetrics}
            updateGlobalSplWithProjectSync={updateGlobalSplWithProjectSync}
            frontWideZones={frontWideZones}
            isNineBedLayout={isNineBedLayout}
            speakerPositionsView={speakerPositionsView}
            setSpeakerPositionsView={setSpeakerPositionsView}
            drawingView={leftPanelView}
            placedSpeakers={placedSpeakers}
            _seatingPositions={_seatingPositions}
            frontSubsCfg={frontSubsCfg}
            setFrontSubsCfg={setFrontSubsCfg}
            rearSubsCfg={rearSubsCfg}
            setRearSubsCfg={setRearSubsCfg}
            subWarnings={subWarnings}
            frontSubsForRendering={frontSubsForRendering}
            rearSubsForRendering={rearSubsForRendering}
            analysisResult={analysisResult}
            engineeringSummary={complianceEngineeringSummary}
            p19SeatAuthority={complianceEngineeringSummary?.p19SeatAuthority ?? appDesignRating?.p19SeatAuthority ?? null}
            freeMoveLcr={freeMoveLcr}
            showPrices={showPrices}
            setShowPrices={setShowPrices}
            showAsdr={showAsdr}
            setShowAsdr={setAsdrVisibility}
            difficultyMultiplier={difficultyMultiplier}
            setDifficultyMultiplier={setDifficultyMultiplier}
            priceData={priceData}
            priceMode={priceMode}
            setPriceMode={setPriceMode}
            manualExtras={manualExtras}
            setManualExtras={setManualExtras}
            soundbarSelections={soundbarSelections}
            setSoundbarSelections={setSoundbarSelections}
            _frontSubsCfg={_frontSubsCfg}
            _rearSubsCfg={_rearSubsCfg}
            rspMode={appState?.rspMode || "auto_from_screen"}
            onRspModeChange={appState?.setRspMode}
            manualRspX_m={appState?.manualRspX_m ?? null}
            onManualRspX_mChange={appState?.setManualRspX_m}
            manualRspY_m={appState?.manualRspY_m ?? null}
            onManualRspY_mChange={appState?.setManualRspY_m}
            designatedRspSeatId={appState?.designatedRspSeatId ?? null}
            onSetDesignatedRspSeatId={appState?.setDesignatedRspSeatId}
            linkEarPlatformHeights={appState?.linkEarPlatformHeights ?? true}
            onLinkEarPlatformHeightsChange={appState?.setLinkEarPlatformHeights}
            acousticTreatmentEnabled={appState?.acousticTreatmentEnabled ?? false}
            setAcousticTreatmentEnabled={appState?.setAcousticTreatmentEnabled}
            // The panel shows the STORED quantity, not the included quantity:
            // switching treatment off includes nothing while the dealer's own
            // quantity stays intact, ready to be restored when it is switched
            // back on. Pricing still follows includedAbfuserQty.
            selectedAbfuserQty={Number(appState?.selectedAbfuserQty) || 0}
            setSelectedAbfuserQty={appState?.setSelectedAbfuserQty}
            abfuserRecommendation={abfuserRecommendation}
          />
        )}
      />
    </div>
    </BassBackgroundAnalysisOwner>
    </>);

}

// RoomDesignerPage shell is in pages/RoomDesignerPage.jsx
export default RoomDesignerWithState;