"use client";

import React, { useMemo, useState, useEffect, useCallback, useRef } from "react";
import { __b44SigFor, __b44SameSpeakers } from '@/components/utils/speakerEqualityUtils';
import UnifiedSurroundsConfigExtracted from './UnifiedSurroundsConfig';
import { useSpeakerSelection } from '@/components/state/speakerSelectionStore';
import OverheadChannelsPanel from './OverheadChannelsPanel';
import { useFinalSafetyPass } from './hooks/useFinalSafetyPass';
import {
  resolveInitialWallPosition,
  resolveCanonicalRsp,
  hasInvalidAutomaticRearPair,
} from '@/components/room/placement/initialSpeakerPlacement';
import {
  readAcousticCentreGroups,
  applyAcousticCentreForGroup,
  resolveSurroundAcousticCentreDefaults,
} from '@/components/room/surrounds/surroundAcousticCentreAuthority';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAppState } from '@/components/AppStateProvider';
import { audioConfigurations } from '../data/audioConfigurations';
import SevenLayoutSwitcher from './SevenLayoutSwitcher';
import { CollapsiblePanel } from '@/components/ui/CollapsiblePanel';
import { computeMLPAndPrimary } from '@/components/utils/computeMLPAndPrimary';
import { getSpeakerModelMeta, getModelsByCategoryOrdered, normaliseModelKey } from "@/components/models/speakers/registry";
import RP22LabelledLevelPill from '@/components/ui/RP22LabelledLevelPill';
import { timeNowMs } from "@/components/utils/timeNow";
import { getCanonicalRole } from "@/components/utils/surroundRoleMap";
import { applyLayoutChangeInheritance, isValidModel } from "@/components/room/placement/surroundModelInheritance";
import { useSurroundModelInheritance } from "@/components/room/placement/useSurroundModelInheritance";
import { ensureAtmosOverheads, getTargetOverheadIds, resolveInheritedOverheadModel } from "@/components/room/utils/dolbyHelpers";
import { getMlpSeat } from "@/components/utils/spl/centralSplEngine";
import SurroundSplStrip from '@/components/speakers/SurroundSplStrip';
import LCRPanel from './LCRPanel';
import { p2LevelForFormat } from '@/components/utils/p2ChannelAuthority';

const P13_THRESHOLDS_REC = { L1: 99, L2: 102, L3: 105, L4: 108 };
const P13_THRESHOLDS_MIN = { L1: 96, L2: 99, L3: 102, L4: 105 };

// Helper: compute RP22 level from SPL thresholds
function computeRP22Level(splDb, thresholds) {
  if (!Number.isFinite(splDb)) return null;
  if (splDb >= thresholds.L4) return 4;
  if (splDb >= thresholds.L3) return 3;
  if (splDb >= thresholds.L2) return 2;
  if (splDb >= thresholds.L1) return 1;
  return 'FAIL';
}

function buildRoleMap(list) {
  const m = new Map();
  (Array.isArray(list) ? list : []).forEach((s) => {
    const raw = String(s.role || "").toUpperCase();
    const canon = getCanonicalRole(raw);
    m.set(raw, s);
    m.set(canon, s);
  });
  return m;
}

const SURROUND_BED_ROLES = new Set(['SL', 'SR', 'SBL', 'SBR', 'LW', 'RW']);
const LCR_ROLES = new Set(["FL", "FC", "FR"]);

const UnifiedSurroundsConfig = UnifiedSurroundsConfigExtracted;
const MemoizedUnifiedSurroundsConfig = React.memo(UnifiedSurroundsConfig);

function formatDolbyLabel(key) {
  const [a = "5", b = "1", c = "0"] = String(key).split(".");
  const overheads = Number(c) || 0;
  return overheads > 0 ? `${a}.${b}.${overheads} Dolby Atmos` : `${a}.${b} Surround`;
}

function SpeakerPlacementImpl(props) {
  const dimensions = props?.dimensions; // legacy alias to prevent ReferenceError
  
  // SINGLE app-state read (do not call useAppState twice)
  const appState = useAppState() || {};
  const { splConfig = {}, updateGlobalSpl } = appState;

  const [surroundsPowerInputValue, setSurroundsPowerInputValue] = useState(
    String(splConfig?.surroundsW ?? 100)
  );

  useEffect(() => {
    setSurroundsPowerInputValue(String(splConfig?.surroundsW || 100));
  }, [splConfig?.surroundsW]);
  
  // Define dimsSafe early - always exists, always has valid numbers
  const dimsSafe = React.useMemo(() => {
    const src = dimensions || props.roomDimensions || {};
    return {
      width: Number(src.width ?? src.widthM) || 4.5,
      length: Number(src.length ?? src.lengthM) || 6.0,
      height: Number(src.height ?? src.heightM) || 2.4,
    };
  }, [dimensions, props.roomDimensions]);
  
  const {
    disabled = false,
    dimensions: dimensionsProp, // NEW: Room dimensions from parent
    sevenBedLayoutType,
    onSevenBedLayoutTypeChange,
    dolbyPreset,
    onDolbyPresetChange,
    lcrAimMode = "flat",
    onChangeLcrAimMode = () => {},
    lcrAngleDeg = 0,
    allSeatSplMetrics, // NEW: SPL data from parent
    extraSurroundCount,
    onExtraSurroundCountChange,
    allowExtraSurrounds,
  } = props;



  const {
    speakerSystem, setSpeakerSystem, seatingPositions, setDolbyConfig,
    showToast,
    setUseWidesInsteadOfRears, 
    overheadGlobalModel,
    setOverheadGlobalModel,
    overheadFrontOverride,
    setOverheadFrontOverride,
    overheadMidOverride,
    setOverheadMidOverride,
    overheadRearOverride,
    setOverheadRearOverride,
    useFrontGlobal,
    setUseFrontGlobal,
    useMidGlobal,
    setUseMidGlobal,
    useRearGlobal,
    setUseRearGlobal,
  } = appState;

  // CRITICAL: Effective room dimensions - NEVER empty, always has valid numbers
  // This ensures resetSurroundPositions always gets usable W/L/H values
  // NOTE: dimsSafe is already defined at top of function - this is effectiveDims
  const effectiveDims = React.useMemo(() => {
    const propW = Number(dimensionsProp?.width ?? dimensionsProp?.widthM);
    const propL = Number(dimensionsProp?.length ?? dimensionsProp?.lengthM);
    const propH = Number(dimensionsProp?.height ?? dimensionsProp?.heightM);
    
    const appW = Number(appState?.roomDims?.widthM ?? appState?.roomDims?.width);
    const appL = Number(appState?.roomDims?.lengthM ?? appState?.roomDims?.length);
    const appH = Number(appState?.roomDims?.heightM ?? appState?.roomDims?.height);
    
    const DEFAULT_WIDTH = 4.5;
    const DEFAULT_LENGTH = 6.0;
    const DEFAULT_HEIGHT = 2.4;
    
    const finalWidth = (Number.isFinite(propW) && propW > 0) ? propW 
                     : (Number.isFinite(appW) && appW > 0) ? appW 
                     : DEFAULT_WIDTH;
    
    const finalLength = (Number.isFinite(propL) && propL > 0) ? propL 
                      : (Number.isFinite(appL) && appL > 0) ? appL 
                      : DEFAULT_LENGTH;
    
    const finalHeight = (Number.isFinite(propH) && propH > 0) ? propH 
                      : (Number.isFinite(appH) && appH > 0) ? appH 
                      : DEFAULT_HEIGHT;
    
    const result = {
      width: finalWidth,
      length: finalLength,
      height: finalHeight,
      widthM: finalWidth,
      lengthM: finalLength,
      heightM: finalHeight,
    };
    
    // DEBUG: Show dimension sources
    if (globalThis.__B44_LOGS) {
      console.log('[SP effectiveDims]', {
        propDims: dimensionsProp,
        appDims: appState?.roomDims,
        effectiveDims: result,
        W: finalWidth,
        L: finalLength,
        H: finalHeight,
      });
    }
    
    return result;
  }, [
    dimensionsProp?.width, dimensionsProp?.widthM,
    dimensionsProp?.length, dimensionsProp?.lengthM,
    dimensionsProp?.height, dimensionsProp?.heightM,
    appState?.roomDims?.widthM, appState?.roomDims?.width,
    appState?.roomDims?.lengthM, appState?.roomDims?.length,
    appState?.roomDims?.heightM, appState?.roomDims?.height,
  ]);

  if (globalThis.__B44_LOGS) console.log("[B44] DIMENSIONS CHECK", {
    propDims: dimensionsProp,
    effectiveDims: effectiveDims,
    width: effectiveDims?.width,
    length: effectiveDims?.length,
    height: effectiveDims?.height,
  });

  const frontSubsCfg = appState?.frontSubsCfg || props?.frontSubsCfg || { 
    enabled: false, count: 0, model: null, placement: "front" 
  };

  const rearSubsCfg = appState?.rearSubsCfg || props?.rearSubsCfg || { 
    enabled: false, count: 0, model: null, placement: "rear" 
  };

  const subWarnings = appState?.subWarnings || { front: [], rear: [] };

  const _rawPreset = (typeof dolbyPreset === "string" && dolbyPreset) || (typeof appState?.dolbyLayout === "string" && appState.dolbyLayout);
  const effectivePreset = _rawPreset || ((speakerSystem?.placedSpeakers?.length ?? 0) > 0 ? "5.1" : "");

  // Is the current bed layout a 7.x variant?
  const is7xBed = React.useMemo(() => {
    const preset = String(effectivePreset || "");
    return preset.startsWith("7.1") || preset.startsWith("7.2");
  }, [effectivePreset]);

  // For 7.x layouts, sevenBedLayoutType is the single source of truth.
  // For 5.x and 9.x we don't use "instead of" logic – 5.x has no rears/wides, 9.x has both.
  const useWides = React.useMemo(() => {
    if (!is7xBed) return false;
    return String(sevenBedLayoutType || "").toLowerCase() === "wides";
  }, [is7xBed, sevenBedLayoutType]);

  // Keep global appState.setUseWidesInsteadOfRears in sync with the 7.x layout toggle
  React.useEffect(() => {
    if (!appState || typeof appState.setUseWidesInsteadOfRears !== "function") return;
    if (!is7xBed) {
      // For non-7.x layouts, enforce "false" so 5.x and 9.x behave predictably
      appState.setUseWidesInsteadOfRears(false);
      return;
    }
    appState.setUseWidesInsteadOfRears(useWides);
  }, [appState, is7xBed, useWides]);

  const allowedRoles = React.useMemo(() => {
    const layout = String(effectivePreset || "5.1");
    const major = parseInt(layout.split(".")[0], 10) || 5;

    // Sides exist for any 5.x / 7.x / 9.x bed layout
    const roles = new Set();

    if (major >= 5) {
      roles.add("SL");
      roles.add("SR");
    }

    // 7.x – either rears OR wides, depending on useWides
    const showRears = (major === 7 && !useWides) || major >= 9;
    const showWides7 = major === 7 && !!useWides;

    if (showRears || major >= 9) {
      roles.add("SBL");
      roles.add("SBR");
    }

    if (showWides7 || major >= 9) {
      roles.add("LW");
      roles.add("RW");
    }

    return roles;
  }, [effectivePreset, useWides]);

  const placedSpeakers = useMemo(() => speakerSystem?.placedSpeakers || [], [speakerSystem?.placedSpeakers]);
  const lastPresetRef = useRef(effectivePreset);
  const __b44LastEffectSigRef = useRef({});

  // [B44] Surround reset flow (model selection -> central hydrate)
  const needsSurroundResetRef = React.useRef(false);
  const lastSurroundModelKeyRef = React.useRef(null);

  const globalSurroundModel = useMemo(() => {
    if (!Array.isArray(placedSpeakers)) return null;
    
    for (const spk of placedSpeakers) {
      const canon = getCanonicalRole(spk.role);
      if (SURROUND_BED_ROLES.has(canon) && spk.model && spk.model !== "off" && spk.model !== "none") {
        return spk.model;
      }
    }
    
    return null;
  }, [placedSpeakers]);

  const overheadCount = useMemo(() => {
    if (!effectivePreset) return 0;
    const parts = effectivePreset.split('.');
    if (parts.length < 3) return 0;
    return parseInt(parts[2]) || 0;
  }, [effectivePreset]);

  const CORNER_CLEARANCE_M = 0.50;
  const WALL_BUFFER_M = 0.01;

  // Local model-dim helper (SpeakerPlacement must not depend on RV helpers)
  const getModelDimsM = React.useCallback((model) => {
    const meta = getSpeakerModelMeta(model);
    return {
      widthM: Number(meta?.widthM) || 0.27,
      depthM: Number(meta?.depthM) || 0.082,
    };
  }, []);

  const getHuggingCenterLines = useCallback((speakerModel, roomDimensions) => {
    const W = Number(roomDimensions?.width ?? roomDimensions?.widthM) || 0;
    const L = Number(roomDimensions?.length ?? roomDimensions?.lengthM) || 0;
    const { widthM, depthM } = getModelDimsM(speakerModel);
    const shortEdge = Math.min(widthM, depthM);
    const longEdge = Math.max(widthM, depthM);

    return {
      leftWallX: shortEdge / 2 + WALL_BUFFER_M,
      rightWallX: W - shortEdge / 2 - WALL_BUFFER_M,
      backWallY: L - shortEdge / 2 - WALL_BUFFER_M,
      shortEdge,
      longEdge
    };
  }, [getModelDimsM, WALL_BUFFER_M]);

  const applyCornerClearance = useCallback((position, role, speakerModel, roomDimensions, zones) => {
  const W = Number(roomDimensions?.width ?? roomDimensions?.widthM) || 0;
  const L = Number(roomDimensions?.length ?? roomDimensions?.lengthM) || 0;
    const hugging = getHuggingCenterLines(speakerModel, roomDimensions);
    const { shortEdge, longEdge } = hugging;
    
    let { x, y, z } = position;
    
    // [B44] Defensive check: if inputs are not finite, return position as-is
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(W) || !Number.isFinite(L) ||
        !Number.isFinite(shortEdge) || !Number.isFinite(longEdge)) {
      console.warn('[applyCornerClearance] Non-finite input detected', { x, y, W, L, shortEdge, longEdge });
      return { x, y, z };
    }
    
    const isOnLeftWall = Math.abs(x - hugging.leftWallX) < 0.001;
    const isOnRightWall = Math.abs(x - hugging.rightWallX) < 0.001;
    const isOnBackWall = Math.abs(y - hugging.backWallY) < 0.001;
    
    const zone = zones?.[role] || {};
    
    if (isOnBackWall) {
      // Zone boundaries (default to full room width if not specified)
      const zoneXMin = Number.isFinite(zone.xMin) ? zone.xMin : 0;
      const zoneXMax = Number.isFinite(zone.xMax) ? zone.xMax : W;
      
      // Calculate clearance bounds
      const cornerClearanceLeft = CORNER_CLEARANCE_M + (shortEdge / 2);
      const cornerClearanceRight = W - (CORNER_CLEARANCE_M + (shortEdge / 2));
      
      // Minimum X (furthest right we can push from left edge)
      const xMinWithClearance = Math.max(
        zoneXMin,
        cornerClearanceLeft,
        shortEdge / 2  // minimum room bounds
      );
      
      // Maximum X (furthest left we can push from right edge)
      const xMaxWithClearance = Math.min(
        zoneXMax,
        cornerClearanceRight,
        W - (shortEdge / 2)  // maximum room bounds
      );
      
      // [B44] If constraints are impossible (min > max), use safe mid-zone position
      if (xMinWithClearance >= xMaxWithClearance) {
        if (globalThis.__B44_LOGS) console.warn(`[applyCornerClearance] Impossible X range for ${role} on back wall. Using safe center.`, {
          xMinWithClearance,
          xMaxWithClearance,
          W,
          shortEdge,
          CORNER_CLEARANCE_M
        });
        x = (xMinWithClearance + xMaxWithClearance) / 2;
        // Ensure x is still finite
        if (!Number.isFinite(x)) {
          x = W / 2;  // Ultimate fallback
        }
      } else {
        // Normal clamping
        x = Math.max(xMinWithClearance, Math.min(xMaxWithClearance, x));
      }
      
    } else if (isOnLeftWall || isOnRightWall) {
      // Zone boundaries (default to full room length if not specified)
      const zoneYMin = Number.isFinite(zone.yMin) ? zone.yMin : 0;
      const zoneYMax = Number.isFinite(zone.yMax) ? zone.yMax : L;
      
      // Calculate clearance bounds
      const cornerClearanceRear = L - (CORNER_CLEARANCE_M + (longEdge / 2));
      
      // Minimum Y (furthest back we can push from front edge)
      const yMinFromZone = Math.max(
        zoneYMin,
        longEdge / 2  // minimum room bounds
      );
      
      // Maximum Y (furthest forward we can push from rear edge)
      const yMaxWithRearClearance = Math.min(
        zoneYMax,
        cornerClearanceRear,
        L - (longEdge / 2)  // maximum room bounds
      );
      
      // [B44] If constraints are impossible (min > max), use safe mid-zone position
      if (yMinFromZone >= yMaxWithRearClearance) {
        if (globalThis.__B44_LOGS) console.warn(`[applyCornerClearance] Impossible Y range for ${role} on side wall. Using safe center.`, {
          yMinFromZone,
          yMaxWithRearClearance,
          L,
          longEdge,
          CORNER_CLEARANCE_M
        });
        y = (yMinFromZone + yMaxWithRearClearance) / 2;
        // Ensure y is still finite
        if (!Number.isFinite(y)) {
          y = L / 2;  // Ultimate fallback
        }
      } else {
        // Normal clamping
        y = Math.max(yMinFromZone, Math.min(yMaxWithRearClearance, y));
      }
    }
    
    // [B44] Final safety check
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      if (globalThis.__B44_LOGS) console.error('[applyCornerClearance] FINAL NaN DETECTED. Using room center fallback.', { x, y, role });
      return { x: W / 2, y: L / 2, z };
    }
    
    return { x, y, z };
  }, [getHuggingCenterLines, CORNER_CLEARANCE_M]);

  const applyRoomBoundsClamp = useCallback((position, speakerModel, roomDimensions) => {
    const W = Number(roomDimensions?.width ?? roomDimensions?.widthM) || 0;
    const L = Number(roomDimensions?.length ?? roomDimensions?.lengthM) || 0;
    const { shortEdge } = getHuggingCenterLines(speakerModel, roomDimensions);
    
    let { x, y, z } = position;
    
    // [B44] Defensive check: ensure all values are finite
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(W) || 
        !Number.isFinite(L) || !Number.isFinite(shortEdge)) {
      if (globalThis.__B44_LOGS) console.warn('[applyRoomBoundsClamp] Non-finite input detected', { x, y, W, L, shortEdge });
      // Return unclamped position to preserve any partial validity
      return { x, y, z };
    }
    
    const minX = shortEdge / 2;
    const maxX = W - shortEdge / 2;
    const minY = shortEdge / 2;
    const maxY = L - shortEdge / 2;
    
    // [B44] Safety check: if room is too small for speaker, use room center
    if (minX >= maxX || minY >= maxY) {
      if (globalThis.__B44_LOGS) console.warn('[applyRoomBoundsClamp] Room too small for speaker dimensions', {
        W, L, shortEdge, minX, maxX, minY, maxY
      });
      return { x: W / 2, y: L / 2, z };
    }
    
    x = Math.max(minX, Math.min(maxX, x));
    y = Math.max(minY, Math.min(maxY, y));
    
    // [B44] Final safety check
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      if (globalThis.__B44_LOGS) console.error('[applyRoomBoundsClamp] FINAL NaN DETECTED after clamping', { x, y });
      return { x: W / 2, y: L / 2, z };
    }
    
    return { x, y, z };
  }, [getHuggingCenterLines]);

  // [B44 CRITICAL]: Do NOT snap surrounds to MLP when x/y are missing.
  // Let bad coordinates stay bad so we can debug why ray-casting failed,
  // rather than silently teleporting speakers to the MLP.
  function safePos(pos, mlp, fallbackZ = 1.1) {
    const p = pos || {};

    const x = Number.isFinite(p.x) ? p.x : p.x; // pass through, even if undefined/NaN
    const y = Number.isFinite(p.y) ? p.y : p.y;
    const z = Number.isFinite(p.z) ? p.z : fallbackZ;

    // Debug warning when coordinates are invalid (temporary)
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      if (globalThis.__B44_LOGS) console.warn('[SP safePos] Non-finite coordinates detected (will NOT fallback to MLP):', {
        pos: p,
        x,
        y,
        z
      });
    }

    return { x, y, z };
  }

  const mlpPoint = useMemo(() => {
    const W = Number(effectiveDims?.width ?? effectiveDims?.widthM) || 0;
    const L = Number(effectiveDims?.length ?? effectiveDims?.lengthM) || 0;
    return computeMLPAndPrimary(
      seatingPositions || [], 
      W, 
      L, 
      "front"
    )?.mlp || null;
  }, [seatingPositions, effectiveDims?.width, effectiveDims?.widthM, effectiveDims?.length, effectiveDims?.lengthM]);

  const setSpeakers = useCallback((updater) => {
    setSpeakerSystem(prev => {
      const current = Array.isArray(prev?.placedSpeakers) ? prev.placedSpeakers : [];
      const next = (typeof updater === "function") ? updater(current) : updater;
      const nextArr = Array.isArray(next) ? next : [];

      if (typeof __b44SameSpeakers === "function" && __b44SameSpeakers(nextArr, current)) {
        return prev;
      }

      return { ...prev, placedSpeakers: nextArr };
    });
  }, [setSpeakerSystem]);

  // Surround and front-wide heights live on the speakers themselves: the panel
  // reads the acoustic centre each group actually holds and writes a typed value
  // straight back to that group, so the controls and the drawing share one value.
  const roomHeightM = Number(effectiveDims?.height ?? effectiveDims?.heightM) || 2.8;

  const acousticCentreDefaults = useMemo(
    () => resolveSurroundAcousticCentreDefaults(seatingPositions, roomHeightM),
    [seatingPositions, roomHeightM]
  );

  const acousticCentreGroups = useMemo(
    () => readAcousticCentreGroups(placedSpeakers, roomHeightM),
    [placedSpeakers, roomHeightM]
  );

  const handleAcousticCentreChange = useCallback((group, valueM) => {
    setSpeakers((prev) => applyAcousticCentreForGroup(prev, group, valueM, roomHeightM));
  }, [setSpeakers, roomHeightM]);

  // A speaker picked in the elevation brings its controls into view: the
  // Surround Channels panel opens itself, so the highlighted control is on
  // screen and ready to edit.
  const selection = useSpeakerSelection();
  const [surroundsPanelOpen, setSurroundsPanelOpen] = useState(false);
  useEffect(() => {
    if (selection.source === 'drawing' && selection.primary) setSurroundsPanelOpen(true);
  }, [selection.token, selection.source, selection.primary]);

  const canSides = allowedRoles.has('SL') && allowedRoles.has('SR');
  const canRears = allowedRoles.has('SBL') && allowedRoles.has('SBR');
  const canWides = allowedRoles.has('LW') && allowedRoles.has('RW');
  const isNineBed = canRears && canWides;

  const is7xOrHigher = useMemo(() => {
    const major = Number(String(effectivePreset).split(".")[0]) || 5;
    return major >= 7;
  }, [effectivePreset]);

  // NEW: Get MLP seat for SPL displays (use passed allSeatSplMetrics from parent)
  const mlpSeat = useMemo(() => {
    return getMlpSeat(seatingPositions || []);
  }, [seatingPositions]);

  // Surround config state (initialize from AppState if available)
  const [surroundConfig, setSurroundConfig] = useState(() => {
    const savedModel = appState?.globalSurroundModel;
    // Strip _s suffix for UI display
    const cleanedModel = savedModel && savedModel.endsWith && savedModel.endsWith("_s") 
      ? savedModel.slice(0, -2) 
      : savedModel;
    const master = cleanedModel && cleanedModel !== 'off' && cleanedModel !== 'none' ? cleanedModel : "off";
    return {
      value: { master, side: master, rear: master, wide: master },
      override: { side: false, rear: false, wide: false },
    };
  });

  // Rehydrate local surroundConfig when appState.globalSurroundModel is restored
  // (covers the case where the provider restores it after this component already mounted)
  useEffect(() => {
    const savedModel = appState?.globalSurroundModel;
    const cleaned = savedModel && savedModel.endsWith && savedModel.endsWith("_s")
      ? savedModel.slice(0, -2)
      : savedModel;
    const master = cleaned && cleaned !== 'off' && cleaned !== 'none' ? cleaned : "off";

    setSurroundConfig(prev => {
      if (prev.value.master === master) return prev; // nothing changed — no loop
      return {
        ...prev,
        value: {
          master,
          side:  prev.override.side  ? prev.value.side  : master,
          rear:  prev.override.rear  ? prev.value.rear  : master,
          wide:  prev.override.wide  ? prev.value.wide  : master,
        },
        // preserve existing override flags exactly
        override: prev.override,
      };
    });
  }, [appState?.globalSurroundModel]);

  // Sync non-overridden group values to master whenever master changes
  useEffect(() => {
    const master = surroundConfig?.value?.master;
    if (!master || master === 'off') return;
    setSurroundConfig(prev => {
      const next = { ...prev, value: { ...prev.value } };
      let changed = false;
      if (!prev.override.side && prev.value.side !== master) { next.value.side = master; changed = true; }
      if (!prev.override.rear && prev.value.rear !== master) { next.value.rear = master; changed = true; }
      if (!prev.override.wide && prev.value.wide !== master) { next.value.wide = master; changed = true; }
      return changed ? next : prev;
    });
  }, [surroundConfig?.value?.master]);

  // Input signature ref for idempotence
  const lastSurroundResetSigRef = React.useRef(null);

  // MOVE resetSurroundPositions HERE (before it's used in handlers/effects)
  const resetSurroundPositions = useCallback(
    (layoutString, mlp, dims, currentSpeakers, modelKeyParam) => {
      const list = Array.isArray(currentSpeakers) ? currentSpeakers : [];

      const W = Number(dims?.width);
      const L = Number(dims?.length);

      // GUARD 1: Input signature check - skip if inputs haven't changed
      const sig = JSON.stringify({
        layout: String(layoutString || ''),
        model: String(modelKeyParam || '').trim(),
        W: Math.round((W || 0) * 1000) / 1000,
        L: Math.round((L || 0) * 1000) / 1000,
        mode: sevenBedLayoutType,
        mlpX: Math.round((mlp?.x || 0) * 1000) / 1000,
        mlpY: Math.round((mlp?.y || 0) * 1000) / 1000,
      });

      // A demonstrably invalid AUTOMATIC rear pair is never preserved by the
      // signature alone: if SBL and SBR overlap, or either is on the wrong side,
      // the pass must run so the pair is corrected. Manual positions are
      // excluded from that test, so deliberate adjustments stay protected and
      // the guard still suppresses redundant work in the ordinary case.
      const invalidAutoRearPair = hasInvalidAutomaticRearPair(list, { widthM: W, lengthM: L });

      if (lastSurroundResetSigRef.current === sig && !invalidAutoRearPair) {
        console.log('[SP resetSurroundPositions CALLBACK] NO-OP (same inputs)');
        return list;
      }

      lastSurroundResetSigRef.current = sig;

      console.log('[SP resetSurroundPositions CALLBACK] HIT', { layoutString, modelKeyParam, W, L, dims, speakerCount: Array.isArray(currentSpeakers) ? currentSpeakers.length : null });

      // If room dims are not usable, do nothing (do NOT null anything)
      if (!Number.isFinite(W) || W <= 0 || !Number.isFinite(L) || L <= 0) {
        if (globalThis.__B44_LOGS) console.warn('[SP resetSurroundPositions] ABORT: invalid dims', { W, L, dims });
        return list;
      }

      // Normalise / accept model keys like "evolve-2-1_s" before checks
      const rawKey = String(modelKeyParam || '').trim();
      const normKey = (typeof normaliseModelKey === 'function') ? normaliseModelKey(rawKey) : rawKey;
      const keyLower = String(normKey || '').trim().toLowerCase();
      const modelOn = !!keyLower && keyLower !== 'off' && keyLower !== 'none';

      if (!modelOn) {
        if (globalThis.__B44_LOGS) console.log('[SP resetSurroundPositions] model OFF -> no placement');
        return list;
      }

      const earZ = 1.1;
      const INSET = 0.02;

      // Layout: do we expect rears?
      const major = parseInt(String(layoutString || '5.1').split('.')[0], 10) || 5;
      const useWidesInsteadOfRears = (sevenBedLayoutType === 'wides');
      const expectsRears = (major >= 9) || (major === 7 && !useWidesInsteadOfRears);

      const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
      const hasXY = (s) => Number.isFinite(s?.position?.x) && Number.isFinite(s?.position?.y);

      // Ensure we can look up by canonical role
      const byCanon = new Map();
      list.forEach(s => byCanon.set(getCanonicalRole(s?.role), s));

      // Rear-validity helper: only treat an existing SBL/SBR position as good if
      // it is genuinely near the rear wall and on the correct room half.
      const isValidRearPos = (canonRole, pos) => {
        if (canonRole !== 'SBL' && canonRole !== 'SBR') return true; // non-rears: always pass
        if (!Number.isFinite(pos?.x) || !Number.isFinite(pos?.y)) return false;
        if (pos.y < L - 0.30) return false; // too far from rear wall
        if (canonRole === 'SBL' && pos.x >= W * 0.5) return false; // SBL must be left half
        if (canonRole === 'SBR' && pos.x <= W * 0.5) return false; // SBR must be right half
        return true;
      };

      // ── ONE initial placement authority ─────────────────────────────────
      // The position written by ensure() below is already the FINAL wall-hugged
      // position, resolved in the same update that assigns the model. Assigning
      // a model therefore never moves a speaker, and the plan view's wall-hug
      // effect finds nothing to correct afterwards.
      const placementRsp = resolveCanonicalRsp({
        roomDims: { widthM: W, lengthM: L },
        mlpX_m: appState?.mlpX_m,
        mlpY_m: appState?.mlpY_m,
        fallbackMlp: mlpPoint,
      });

      const placementAimState = {
        aimFrontWidesAtMLP: appState?.aimFrontWidesAtMLP,
        aimSideSurroundsAtMLP: appState?.aimSideSurroundsAtMLP,
        aimRearSurroundsAtMLP: appState?.aimRearSurroundsAtMLP,
      };

      const ensure = (canonRole, xFrac, yVal) => {
        const existing = byCanon.get(canonRole);
        if (!existing) return;

        // Placement never installs a speaker: the role's own model is preserved
        // exactly as it is, so an unassigned role is positioned for the format
        // but stays out of the design until the user selects a model for it.
        const sm = String(existing?.model || '').trim().toLowerCase();
        const speakerModelOn = !!sm && sm !== 'off' && sm !== 'none';

        // An installed speaker keeps its installation position, and a position
        // the designer established by hand is never overwritten. For SBL/SBR the
        // existing position must also be genuinely rear-valid.
        const isUserPlaced = existing?.positionSource === 'user';
        if (hasXY(existing) && (speakerModelOn || isUserPlaced) && isValidRearPos(canonRole, existing.position)) return;

        // A position this validator has just rejected is never fed back in as
        // the seed. Without this, an overlapping automatic rear pair would be
        // "corrected" straight back onto the coordinate it already holds,
        // because the authority respects a seeded X. Non-rear roles always pass
        // isValidRearPos, so their existing position is seeded exactly as before.
        const seedPosition = isValidRearPos(canonRole, existing?.position) ? existing?.position : null;

        // Roles placed earlier in this same pass (sides before wides) already
        // hold their FINAL coordinates, so front wides resolve from the true
        // front and side surround geometry in one consistent result — never from
        // a nominal seed, and never from a value another effect has yet to set.
        const resolved = resolveInitialWallPosition({
          role: canonRole,
          model: existing?.model,
          roomDims: { widthM: W, lengthM: L, heightM: Number(dims?.height) || null },
          rsp: placementRsp,
          aimState: placementAimState,
          lcrAngleInfo: null,
          seatingPositions,
          enableFrontWides: appState?.enableFrontWides,
          placedSpeakers: Array.from(byCanon.values()),
          existingPosition: seedPosition,
          getModelDimsM,
          getCanonicalRoleFn: getCanonicalRole,
        });

        const x = Number.isFinite(resolved?.x) ? resolved.x : clamp(W * xFrac, INSET, W - INSET);
        const y = Number.isFinite(resolved?.y) ? resolved.y : clamp(yVal, INSET, L - INSET);
        const z = Number.isFinite(resolved?.z) ? resolved.z : earZ;

        byCanon.set(canonRole, {
          ...existing,
          model: existing?.model,
          position: { ...(existing.position || {}), x, y, z },
        });
      };

      // Sides always get sane defaults if present and model is on
      ensure('SL', 0.02 / W, (Number.isFinite(mlp?.y) ? mlp.y : L * 0.58));
      ensure('SR', 1 - (0.02 / W), (Number.isFinite(mlp?.y) ? mlp.y : L * 0.58));

      // Wides (if present) get a stable front-ish default
      ensure('LW', 0.15, L * 0.40);
      ensure('RW', 0.85, L * 0.40);

      // Rears MUST be forced when layout expects them
      if (expectsRears) {
        const backY = L - 0.10;
        ensure('SBL', 0.25, backY);
        ensure('SBR', 0.75, backY);
      }

      const out = Array.from(byCanon.values());

      // GUARD 2: Position comparison - only return new array if positions actually changed
      const EPS = 0.001;
      const posChanged = (a, b) => {
        if (!a || !b) return true;
        const dx = Math.abs((a.x ?? 0) - (b.x ?? 0));
        const dy = Math.abs((a.y ?? 0) - (b.y ?? 0));
        const dz = Math.abs((a.z ?? 0) - (b.z ?? 0));
        return dx > EPS || dy > EPS || dz > EPS;
      };

      const isSurroundRole = (role) => {
        const r = String(role || "").toUpperCase();
        return r === "SL" || r === "SR" || r === "SBL" || r === "SBR" || r === "LW" || r === "RW";
      };

      const currByRole = new Map();
      list.forEach(s => {
        const r = String(s?.role || "").toUpperCase();
        if (r) currByRole.set(r, s);
      });

      let anyChanged = false;
      out.forEach(s => {
        if (!isSurroundRole(s?.role)) return;
        const prev = currByRole.get(String(s.role).toUpperCase());
        if (!prev) { anyChanged = true; return; }
        if (posChanged(prev.position, s.position)) {
          anyChanged = true;
        }
      });

      if (!anyChanged) {
        console.log('[SP resetSurroundPositions CALLBACK] NO-OP (positions unchanged)');
        return list;
      }

      if (globalThis.__B44_LOGS) {
        const trace = out
          .filter(s => ['SBL','SBR'].includes(getCanonicalRole(s?.role)))
          .map(s => ({ role: s?.role, model: s?.model, x: s?.position?.x, y: s?.position?.y, z: s?.position?.z }));
        console.log('[SP resetSurroundPositions] OUTPUT rears:', trace, { W, L, expectsRears, model: normKey });
      }

      return out;
    },
    [
      sevenBedLayoutType,
      // Initial placement context: the same published authorities the plan view
      // reads, so a placed speaker lands where it will stay.
      appState?.mlpX_m,
      appState?.mlpY_m,
      appState?.aimFrontWidesAtMLP,
      appState?.aimSideSurroundsAtMLP,
      appState?.aimRearSurroundsAtMLP,
      appState?.enableFrontWides,
      seatingPositions,
      getModelDimsM,
      mlpPoint,
    ]
  );

  // SPEAKER-01: user-driven layout changes hand newly required surround / overhead
  // roles the existing Surround Model (All) / Overhead Model (All) immediately.
  const layoutIntentRef = React.useRef(false);
  const markLayoutIntent = React.useCallback(() => {
    layoutIntentRef.current = true;
    setTimeout(() => { layoutIntentRef.current = false; }, 2000);
  }, []);
  const placeInheritedSurrounds = React.useCallback((list, modelKey) => {
    lastSurroundResetSigRef.current = null; // new roles must be positioned even for identical inputs
    return resetSurroundPositions(effectivePreset, mlpPoint, dimsSafe, list, modelKey);
  }, [resetSurroundPositions, effectivePreset, mlpPoint, dimsSafe]);
  const overheadInheritParams = {
    overheadGlobalModel, overheadFrontOverride, overheadMidOverride, overheadRearOverride,
    useFrontGlobal, useMidGlobal, useRearGlobal,
  };
  useSurroundModelInheritance({
    allowedRoles,
    layout: effectivePreset,
    enabled: !!appState?.isHydrated && !disabled && !!mlpPoint,
    intentRef: layoutIntentRef,
    setSpeakers,
    speakers: placedSpeakers,
    config: surroundConfig,
    fallbackModel: appState?.globalSurroundModel,
    place: placeInheritedSurrounds,
    canon: getCanonicalRole,
    overheadTargets: getTargetOverheadIds(String(effectivePreset || "").split(" ")[0].split("_")[0]),
    placeOverheads: current => ensureAtmosOverheads({
      placedSpeakers: current, dolbyPreset: effectivePreset, roomDimensions: dimsSafe, ...overheadInheritParams,
    }),
    overheadModelFor: (role) => resolveInheritedOverheadModel(role, overheadInheritParams) || null,
  });

  // A previously saved 7-bed layout can still contain only the opposite pair.
  // Offer an explicit repair. Opening or viewing the design must not change it.
  const installed = new Set(placedSpeakers.filter(s => isValidModel(s.model)).map(s => getCanonicalRole(s.role)));
  const requestedPair = useWides ? ['LW', 'RW'] : ['SBL', 'SBR'];
  const oppositePair = useWides ? ['SBL', 'SBR'] : ['LW', 'RW'];
  const pairMismatch = is7xBed && oppositePair.every(role => installed.has(role))
    && requestedPair.every(role => !installed.has(role));
  const canRepair = !disabled && appState.isHydrated && !!mlpPoint && isValidModel(surroundConfig.value.master);
  function applySelectedPair() {
    if (!pairMismatch || !canRepair) return;
    setSpeakers(current => {
      const present = new Set(current.filter(s => isValidModel(s.model)).map(s => getCanonicalRole(s.role)));
      if (!oppositePair.every(r => present.has(r)) || requestedPair.some(r => present.has(r))) return current;
      const result = applyLayoutChangeInheritance({
        speakers: current, prevAllowed: new Set(['SL','SR', ...oppositePair]),
        allowed: allowedRoles, config: surroundConfig, canon: getCanonicalRole,
      });
      const placed = placeInheritedSurrounds(result.speakers, surroundConfig.value.master);
      return requestedPair.every(r => placed.some(s => getCanonicalRole(s.role) === r &&
        isValidModel(s.model) && Number.isFinite(s.position?.x) && Number.isFinite(s.position?.y))) ? placed : current;
    });
  }

  // [B44] Central surround hydration (the ONLY place resetSurroundPositions is called)
  useEffect(() => {
    if (!needsSurroundResetRef.current) return;

    // Only hydrate if a real model is selected
    const modelKey = String(lastSurroundModelKeyRef.current || "").trim();
    const ms = modelKey.toLowerCase();
    if (!modelKey || ms === "off" || ms === "none") {
      needsSurroundResetRef.current = false;
      return;
    }

    // Hydrate positions now
    setSpeakers(prev => {
      const layout = String(effectivePreset || "5.1").split(" ")[0].split("_")[0];
      const next = resetSurroundPositions(layout, mlpPoint, effectiveDims, prev, modelKey);
      
      // IDEMPOTENT GUARD: only update if something actually changed
      if (__b44SameSpeakers(prev, next)) {
        console.log('[SP resetSurroundPositions CALLBACK] NO-OP (positions unchanged)');
        return prev;
      }
      
      return Array.isArray(next) ? next : prev;
    });

    // Consume the request
    needsSurroundResetRef.current = false;
  }, [setSpeakers, resetSurroundPositions, effectivePreset, mlpPoint, dimensions]);



  // NEW: Auto-hydrate surround positions when layout or 7.x toggle changes
  // This ensures SBL/SBR and LW/RW appear WITHOUT requiring zone toggles
  useEffect(() => {
    if (!Array.isArray(placedSpeakers) || placedSpeakers.length === 0) return;
    if (!mlpPoint || !effectiveDims) return;
    if (!effectivePreset) return;

    const masterSurroundModel = String(surroundConfig?.value?.master || 'off');

    // Only run when layout changes OR when surround model becomes available
    const __layoutSig = __b44SigFor({
      preset: effectivePreset,
      useWides: useWides,
      globalModel: masterSurroundModel,
    });

    if (__b44LastEffectSigRef.current.layoutHydrate === __layoutSig) return;
    __b44LastEffectSigRef.current.layoutHydrate = __layoutSig;

    // GATE: If no surround model is selected yet, don't hydrate (wait for user to select)
    if (!masterSurroundModel || masterSurroundModel === 'off' || masterSurroundModel === 'none') {
      if (globalThis.__B44_LOGS) console.log('[SP HYDRATE] Skipping: no global surround model');
      return;
    }

    if (globalThis.__B44_LOGS) console.log('[SP HYDRATE] Running for layout change', {
      preset: effectivePreset,
      useWides: useWides,
      globalModel: masterSurroundModel,
    });

    // Force one hydration pass to ensure speakers exist with positions
    setSpeakers(current => {
    const reset = resetSurroundPositions(effectivePreset, mlpPoint, dimsSafe, current, masterSurroundModel);

      if (__b44SameSpeakers(current, reset)) return current;
      return reset;
    });
    }, [
    effectivePreset,
    useWides,
    surroundConfig?.value?.master,
    placedSpeakers?.length,
    mlpPoint,
    effectiveDims,
    resetSurroundPositions,
    setSpeakers,
    ]);

  useEffect(() => {
    // HARD GUARD: if there are no speakers, SpeakerPlacement must do nothing.
    // Subs can exist independently; we must not “seed” or “reset” surrounds here.
    if (!Array.isArray(placedSpeakers) || placedSpeakers.length === 0) {
      return;
    }
    if (!mlpPoint || !effectiveDims) return;

    // ---- build a stable input signature for this effect ----
    const __sig = __b44SigFor({
      w: (effectiveDims?.width ?? effectiveDims?.widthM) ?? null,
      l: (effectiveDims?.length ?? effectiveDims?.lengthM) ?? null,
      h: (effectiveDims?.height ?? effectiveDims?.heightM) ?? null,
      mlpX: mlpPoint?.x ?? null,
      mlpY: mlpPoint?.y ?? null,
      preset: effectivePreset ?? null,
      globalModel: globalSurroundModel ?? null,
      roles: Array.from(allowedRoles).sort(),
      speakers: placedSpeakers.map(s => ({
        role: s?.role ?? null,
        model: s?.model ?? null,
        x: s?.position?.x ?? null,
        y: s?.position?.y ?? null,
        source: s?.positionSource ?? null
      }))
    });

    if (__b44LastEffectSigRef.current.speakerApply === __sig) return;
    __b44LastEffectSigRef.current.speakerApply = __sig;

    // ---- early exit if room dimensions are not usable ----
    const W = Number(effectiveDims?.width ?? effectiveDims?.widthM);
    const L = Number(effectiveDims?.length ?? effectiveDims?.lengthM);
    if (!Number.isFinite(W) || W <= 0 || !Number.isFinite(L) || L <= 0) {
      if (globalThis.__B44_LOGS) console.warn('[SP speakerApply] ABORT: invalid room dimensions', { W, L });
      return;
    }

    // ---- existing logic: compute the next speakers array ----
    // Inheritance may already have replaced the bed in this same React batch.
    // Position the latest list, never the pre-switch render's speakers.
    setSpeakers((current) => {
      const preserveUserPositions = (current || []).filter(s => {
        const canon = getCanonicalRole(s.role);
        return SURROUND_BED_ROLES.has(canon) && s.positionSource === 'user';
      });

      // Use the UI-selected surround model (NOT globalSurroundModel) to drive placement
      const uiModelRaw = String(surroundConfig?.value?.master || "off").trim();
      const uiModelLower = uiModelRaw.toLowerCase();
      const modelKeyForPlacement = (uiModelLower === "off" || uiModelLower === "none") ? null : uiModelRaw;

      const resetOut = (Array.isArray(current) && current.length > 0)
        ? resetSurroundPositions(
            effectivePreset,
            mlpPoint,
            dimsSafe,
            current,
            modelKeyForPlacement
          )
        : (current || []);

      const nextSpeakers = resetOut.map(speaker => {
        const userVersion = preserveUserPositions.find(u =>
          getCanonicalRole(u.role) === getCanonicalRole(speaker.role)
        );
        return userVersion || speaker;
      });

      if (globalThis.__B44_LOGS) {
        console.log('[SP] speakerApply effect OUTPUT:', nextSpeakers.map(s => ({
          role: s.role,
          model: s.model,
          hasPos: !!s.position
        })));
      }

      return nextSpeakers;
    });

    lastPresetRef.current = effectivePreset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
    effectivePreset,
    surroundConfig?.value?.master,
    mlpPoint?.x, mlpPoint?.y,
    effectiveDims?.width, effectiveDims?.widthM,
    effectiveDims?.length, effectiveDims?.lengthM,
    effectiveDims?.height, effectiveDims?.heightM,
    allowedRoles
    ]);

  const is7ChannelBed = effectivePreset && (effectivePreset.startsWith('7.1') || effectivePreset.startsWith('7.2'));

  // ---------------------------------------------------------------------------
  // FRONT-WIDE AUTO MEDIAN (RP22 - UNCONDITIONAL, but respects user lock)
  // LW / RW sit at the midpoint between FL/SL and FR/SR respectively.
  // This runs whenever speakers or effectiveDims change, independent of overlay state.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!canWides || !effectiveDims) return;

    // The RP22 front-wide zone authority is the single writer for LW/RW whenever
    // its zones are available. This legacy median pass is the fallback for when
    // they are not, and must never run in succession with it.
    if (props?.frontWideOverlay?.status === 'ok') return;

    const __sig = __b44SigFor({
      w: effectiveDims?.width ?? null,
      l: effectiveDims?.length ?? null,
      canWides,
      fl: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'FL')?.position,
      fr: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'FR')?.position,
      sl: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'SL')?.position,
      sr: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'SR')?.position,
      lw: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'LW'),
      rw: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'RW')
    });

    if (__b44LastEffectSigRef.current.fwMedian === __sig) return;
    __b44LastEffectSigRef.current.fwMedian = __sig;

    setSpeakers((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      if (!list.length) return prev;

      // Only bother if there are front-wides in the system
      const hasFW = list.some((s) => {
        const canon = getCanonicalRole(s.role);
        return canon === "LW" || canon === "RW";
      });
      if (!hasFW) return prev;

      const W = Number(effectiveDims?.width ?? effectiveDims?.widthM) || 0;
      const L = Number(effectiveDims?.length ?? effectiveDims?.lengthM) || 0;
      if (!W || !L) return prev;

      const byCanon = new Map();
      list.forEach((s) => {
        byCanon.set(getCanonicalRole(s.role), s);
      });

      let changed = false;

      // Shared Y for LW/RW (keeps them locked as a pair from the start)
      const FLy = byCanon.get("FL")?.position?.y;
      const FRy = byCanon.get("FR")?.position?.y;
      const SLy = byCanon.get("SL")?.position?.y;
      const SRy = byCanon.get("SR")?.position?.y;

      const hasYAnchors =
        Number.isFinite(FLy) && Number.isFinite(FRy) &&
        Number.isFinite(SLy) && Number.isFinite(SRy);

      const sharedMedianY = hasYAnchors
        ? (((FLy + SLy) / 2) + ((FRy + SRy) / 2)) / 2
        : null;

      const updated = list.map((s) => {
        const canon = getCanonicalRole(s.role);
        if (canon !== "LW" && canon !== "RW") return s;

        // [B44 POSITION LOCK] Skip user-positioned speakers
        if (s.positionSource === 'user') return s;

        const frontRole = canon === "LW" ? "FL" : "FR";
        const sideRole  = canon === "LW" ? "SL" : "SR";

        const front = byCanon.get(frontRole);
        const side  = byCanon.get(sideRole);

        const fx = front?.position?.x;
        const fy = front?.position?.y;
        const sx = side?.position?.x;
        const sy = side?.position?.y;

        // If anchors aren't both valid, leave this FW alone
        if (
          !Number.isFinite(fx) || !Number.isFinite(fy) ||
          !Number.isFinite(sx) || !Number.isFinite(sy)
        ) {
          return s;
        }

        // RP22 "median distance" along the listening plane: midpoint of Y
        const medianY = (Number.isFinite(sharedMedianY) ? sharedMedianY : (fy + sy) / 2);

        // X is pinned to the side wall using the hugging helpers
        const hugging = getHuggingCenterLines(s.model, effectiveDims);
        const wallX =
          canon === "LW"
            ? hugging.leftWallX
            : hugging.rightWallX;

        let pos = {
          x: wallX,
          y: medianY,
          z: Number.isFinite(s.position?.z) ? s.position.z : 1.1,
        };

        // Respect buffer / corners but keep it on the wall
        pos = applyCornerClearance(pos, canon, s.model, effectiveDims, {});
        pos = applyRoomBoundsClamp(pos, s.model, effectiveDims);

        if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
          return s;
        }

        const old = s.position || {};
        const dx = Math.abs((old.x ?? 0) - pos.x);
        const dy = Math.abs((old.y ?? 0) - pos.y);

        if (dx < 0.001 && dy < 0.001) {
          return s;
        }

        changed = true;
        return { ...s, position: pos };
      });

      return changed ? updated : prev;
      });
      }, [
      canWides,
      effectiveDims?.width,
      effectiveDims?.widthM,
      effectiveDims?.length,
      effectiveDims?.lengthM,
      applyCornerClearance,
      applyRoomBoundsClamp,
      getHuggingCenterLines,
      setSpeakers,
      // React to changes in FL/FR/SL/SR positions
      placedSpeakers?.find(s => getCanonicalRole(s.role) === 'FL')?.position?.x,
      placedSpeakers?.find(s => getCanonicalRole(s.role) === 'FL')?.position?.y,
      placedSpeakers?.find(s => getCanonicalRole(s.role) === 'FR')?.position?.x,
      placedSpeakers?.find(s => getCanonicalRole(s.role) === 'FR')?.position?.y,
      placedSpeakers?.find(s => getCanonicalRole(s.role) === 'SL')?.position?.x,
      placedSpeakers?.find(s => getCanonicalRole(s.role) === 'SL')?.position?.y,
      placedSpeakers?.find(s => getCanonicalRole(s.role) === 'SR')?.position?.x,
      placedSpeakers?.find(s => getCanonicalRole(s.role) === 'SR')?.position?.y,
      ]);

      // --- FINAL FRONT-WIDE Y CORRECTION -----------------------------------------
      // Ensures LW and RW always sit at the true median between front and side
      // surrounds on their own side. We only touch the Y position; X is already
      // wall-pinned by the hugging logic.
      // [B44 POSITION LOCK] Only adjusts auto-positioned speakers
      useEffect(() => {
      // Fallback only — see the front-wide median pass above.
      if (props?.frontWideOverlay?.status === 'ok') return;

      const __sig = __b44SigFor({
      w: effectiveDims?.width ?? null,
      l: effectiveDims?.length ?? null,
      flY: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'FL')?.position?.y,
      frY: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'FR')?.position?.y,
      slY: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'SL')?.position?.y,
      srY: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'SR')?.position?.y,
      lwY: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'LW')?.position?.y,
      rwY: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'RW')?.position?.y,
      lwSrc: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'LW')?.positionSource,
      rwSrc: placedSpeakers?.find(s => getCanonicalRole(s.role) === 'RW')?.positionSource
    });

    if (__b44LastEffectSigRef.current.fwYCorrect === __sig) return;
    __b44LastEffectSigRef.current.fwYCorrect = __sig;

    setSpeakers(prev => {
      if (!Array.isArray(prev) || prev.length === 0) return prev;

      const get = (role) =>
        prev.find(s => s && s.role === role && s.position);

      const FL = get('FL');
      const FR = get('FR');
      const SL = get('SL');
      const SR = get('SR');
      const LW = get('LW');
      const RW = get('RW');

      // If any of the anchors are missing, do nothing.
      if (!FL || !FR || !SL || !SR || !LW || !RW) return prev;
      
      // [B44 POSITION LOCK] Skip if user has manually placed either FW speaker
      if (LW.positionSource === 'user' || RW.positionSource === 'user') return prev;

      const targetYL = (FL.position.y + SL.position.y) / 2;
      const targetYR = (FR.position.y + SR.position.y) / 2;
      const targetY = (targetYL + targetYR) / 2;

      const EPS = 0.001;
      const needsLeftAdjust  = LW.positionSource !== 'user' && Math.abs(LW.position.y - targetY) > EPS;
      const needsRightAdjust = RW.positionSource !== 'user' && Math.abs(RW.position.y - targetY) > EPS;

      if (!needsLeftAdjust && !needsRightAdjust) {
        return prev; // already correct — avoid infinite loops
      }

      return prev.map(sp => {
        if (!sp || !sp.position) return sp;

        if (sp.role === 'LW' && needsLeftAdjust) {
          return {
            ...sp,
            position: {
              ...sp.position,
              y: targetY,   // keep existing x (already wall-pinned)
            },
          };
        }

        if (sp.role === 'RW' && needsRightAdjust) {
          return {
            ...sp,
            position: {
              ...sp.position,
              y: targetY,
            },
          };
        }

        return sp;
        });
        });
        // Depend on room geometry / toggles so this runs when things change,
        // but the EPS guard above prevents unnecessary setState loops.
        }, [
        effectiveDims?.width,
        effectiveDims?.widthM,
        effectiveDims?.length,
        effectiveDims?.lengthM,
        setSpeakers,
        // React to FL/FR/SL/SR position changes
        placedSpeakers?.find(s => getCanonicalRole(s.role) === 'FL')?.position?.y,
        placedSpeakers?.find(s => getCanonicalRole(s.role) === 'FR')?.position?.y,
        placedSpeakers?.find(s => getCanonicalRole(s.role) === 'SL')?.position?.y,
        placedSpeakers?.find(s => getCanonicalRole(s.role) === 'SR')?.position?.y,
        ]);

        // --- FINAL FRONT-WIDE X-AXIS SYMMETRY CORRECTION --------------------------
        // Ensures LW and RW are perfectly mirrored on the X-axis around the room center.
        // This runs after all other positioning and clamping, correcting any asymmetries.
        useEffect(() => {
        if (!canWides || !effectiveDims) return;

        // Fallback only — see the front-wide median pass above.
        if (props?.frontWideOverlay?.status === 'ok') return;

        const W = Number(effectiveDims?.width ?? effectiveDims?.widthM);
        if (!Number.isFinite(W) || W <= 0) return;

        const lw = placedSpeakers?.find(s => getCanonicalRole(s.role) === 'LW');
        const rw = placedSpeakers?.find(s => getCanonicalRole(s.role) === 'RW');

        // Only symmetrize auto-placed speakers with valid positions
        if (!lw || !rw || lw.positionSource === 'user' || rw.positionSource === 'user') return;
        if (!Number.isFinite(lw.position?.x) || !Number.isFinite(rw.position?.x)) return;

        const roomCenter = W / 2;
        const lwDist = roomCenter - lw.position.x;
        const rwDist = rw.position.x - roomCenter;
        const avgDist = (lwDist + rwDist) / 2;

        const EPS = 1e-4;
        if (Math.abs(lwDist - avgDist) > EPS || Math.abs(rwDist - avgDist) > EPS) {
        if (globalThis.__B44_LOGS) console.log('[SP] Applying FW X-symmetry correction');

        setSpeakers(prev => {
        let changed = false;
        const next = prev.map(s => {
          const canon = getCanonicalRole(s.role);
          if ((canon === 'LW' || canon === 'RW') && s.positionSource !== 'user' && Number.isFinite(s.position?.x)) {
            const newX = canon === 'LW' ? (roomCenter - avgDist) : (roomCenter + avgDist);
            if (Math.abs(s.position.x - newX) > EPS) {
              changed = true;
              return { ...s, position: { ...s.position, x: newX } };
            }
          }
          return s;
        });
        return changed ? next : prev;
        });
        }
        }, [
        canWides,
        effectiveDims?.width,
        effectiveDims?.widthM,
        placedSpeakers?.find(s => getCanonicalRole(s.role) === 'LW')?.position?.x,
        placedSpeakers?.find(s => getCanonicalRole(s.role) === 'RW')?.position?.x,
        placedSpeakers?.find(s => getCanonicalRole(s.role) === 'LW')?.positionSource,
        placedSpeakers?.find(s => getCanonicalRole(s.role) === 'RW')?.positionSource,
        setSpeakers
        ]);

  const resetOnlyFrontWidesToDefaults = useCallback(() => {
    if (!mlpPoint || !effectiveDims || !canWides) {
        if (showToast) {
        if (globalThis.__B44_LOGS) console.info('Front-Wide speakers are not enabled or room data missing.');
        showToast('Front-Wide speakers are not enabled or room data missing.', 'info');
    }
        return;
    }

    setSpeakers(currentSpeakers => {
        const otherSpeakers = currentSpeakers.filter(s => {
            const canonicalRole = getCanonicalRole(s.role);
            return !['LW', 'RW'].includes(canonicalRole);
        });

        const existingSpeakersMap = new Map();
        currentSpeakers.forEach(s => existingSpeakersMap.set(getCanonicalRole(s.role), s));

        const newFWSpeakers = [];
        const fwRoles = ['LW', 'RW'];

        const W = Number(effectiveDims?.width ?? effectiveDims?.widthM) || 4.5;
        const L = Number(effectiveDims?.length ?? effectiveDims?.lengthM) || 6.0;

        fwRoles.forEach(role => {
            const existing = existingSpeakersMap.get(role);
            let model = existing?.model || existingSpeakersMap.get(role === 'LW' ? 'SL' : 'SR')?.model || 'off';

            if (model === 'off') return;

            let xAtWall;
            const medianY = L / 2;

            if (role === 'LW') {
                const hugging = getHuggingCenterLines(model, effectiveDims);
                xAtWall = hugging.leftWallX;
            } else if (role === 'RW') {
                const hugging = getHuggingCenterLines(model, effectiveDims);
                xAtWall = hugging.rightWallX;
            } else {
                return;
            }

            newFWSpeakers.push({
                id: existing?.id || `${role}-${timeNowMs()}`,
                role,
                model,
                position: {
                    x: xAtWall,
                    y: medianY,
                    z: 1.1
                },
                rotation: { x: 0, y: 0, z: 0 },
                draggable: true
            });
        });

        return [...otherSpeakers, ...newFWSpeakers];
    });
    if (showToast) {
        if (globalThis.__B44_LOGS) console.log('Front-Wide speakers reset to median positions.');
        showToast('Front-Wide speakers reset to median positions.', 'success');
        }
        }, [mlpPoint, effectiveDims, canWides, setSpeakers, showToast, getHuggingCenterLines]);

  useEffect(() => {
    const handler = () => {
      window.dispatchEvent(new CustomEvent('b44:fw:resetToMedian'));
    };
    window.addEventListener('b44:fw:resetToMedian', handler);
    return () => {
      window.removeEventListener('b44:fw:resetToMedian', handler);
    };
  }, [resetOnlyFrontWidesToDefaults]);

  useFinalSafetyPass({ placedSpeakers, effectivePreset, useWides, effectiveDims, allowedRoles, setSpeakers, surroundConfig });

  return (
    <div className="space-y-4 font-sans" style={{ fontFamily: 'Didact Gothic, Century Gothic, sans-serif' }}>
      <div className="space-y-3 mt-4">
        <Label htmlFor="system-config" className="text-[#1B1A1A] font-bold text-base block">System Configuration</Label>
        <Select 
          value={effectivePreset} 
          onValueChange={(v) => { markLayoutIntent(); if (setDolbyConfig) setDolbyConfig(v); if (onDolbyPresetChange) onDolbyPresetChange(v); if (props.onImmediateDolbyUpdate) props.onImmediateDolbyUpdate(v); }}
          disabled={disabled}
        >
          <SelectTrigger id="system-config" className="w-full h-10 px-3 py-2 mt-1 bg-white border border-[#DCDBD6] rounded-md hover:border-[#213428] focus:border-[#213428] focus:ring-1 focus:ring-[#213428] focus:outline-none">
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
              <span className="text-2xl font-semibold" style={{ color: "#213428" }}>
                {effectivePreset ? formatDolbyLabel(effectivePreset) : "Select configuration"}
              </span>
              {effectivePreset && (
                <span style={{ fontSize: '12px', color: '#9C9A95', marginLeft: '16px', flexShrink: 0, fontWeight: 500 }}>
                  {p2LevelForFormat(effectivePreset)}
                </span>
              )}
            </span>
          </SelectTrigger>
          <SelectContent>
            {Object.keys(audioConfigurations).map(preset => (
              <SelectItem key={preset} value={preset} style={{ color: "#213428" }}>
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <span>{formatDolbyLabel(preset)}</span>
                  <span style={{ fontSize: '12px', color: '#9C9A95', marginLeft: '16px', flexShrink: 0, fontWeight: 500 }}>
                    {p2LevelForFormat(preset)}
                  </span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>


      
      {is7ChannelBed && (
        <SevenLayoutSwitcher
          layout={sevenBedLayoutType}
          onLayoutChange={(v) => { markLayoutIntent(); if (onSevenBedLayoutTypeChange) onSevenBedLayoutTypeChange(v); }}
          disabled={disabled}
        />
      )}

      {pairMismatch && (
        <div role="alert" className="rounded-lg border border-[#DCDBD6] p-3 text-sm">
          <p>The saved speakers differ from the selected layout. Check the speaker plan before using the assessment.</p>
          {canRepair && <Button type="button" onClick={applySelectedPair} className="mt-2">
            {useWides ? "Replace rear surrounds with front wides" : "Replace front wides with rear surrounds"}
          </Button>}
        </div>
      )}

      <CollapsiblePanel title="LCR" defaultOpen>
        <LCRPanel 
          setSpeakers={setSpeakers} 
          dimensions={dimensions}
          lcrAimMode={lcrAimMode}
          onChangeLcrAimMode={onChangeLcrAimMode}
          lcrAngleDeg={lcrAngleDeg}
          mlpPoint={mlpPoint}
          disabled={disabled}
          allSeatSplMetrics={allSeatSplMetrics}
          onP12Update={props?.onP12Update}
        />
      </CollapsiblePanel>

      <CollapsiblePanel
        title="Surround Channels"
        defaultOpen={false}
        isOpen={surroundsPanelOpen}
        onToggle={() => setSurroundsPanelOpen((open) => !open)}
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left column: configuration and mounting */}
        <div className="space-y-3">
        {!isNineBed && is7xBed && ( 
          <div className="mb-4 p-3 rounded-lg border border-[#E6E4DD] bg-[#F8F8F7]">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm font-medium text-[#1B1A1A]">Use Front Wides instead of Rear Surrounds</Label>
                <p className="text-xs text-[#625143] mt-1">Toggles the 7-bed layer between SBL/SBR and LW/RW.</p>
              </div>
              <Switch
                checked={useWides} 
                onCheckedChange={(v) => {
                  if (onSevenBedLayoutTypeChange) {
                    markLayoutIntent();
                    onSevenBedLayoutTypeChange(v ? "wides" : "rears");
                  }
                }}
                disabled={disabled}
              />
            </div>
          </div>
        )}

        <MemoizedUnifiedSurroundsConfig
          placedSpeakers={placedSpeakers}
          setSpeakers={setSpeakers}
          mlpPoint={mlpPoint}
          dolbyPreset={effectivePreset}
          sevenBedLayoutType={sevenBedLayoutType}
          dimensions={dimensions}
          getHuggingCenterLines={getHuggingCenterLines}
          applyCornerClearance={applyCornerClearance}
          applyRoomBoundsClamp={applyRoomBoundsClamp}
          disabled={disabled}
          allowedRoles={allowedRoles}
          canSides={canSides}
          canRears={canRears}
          canWides={canWides}
          is7xOrHigher={is7xOrHigher}
          safePos={safePos}
          effectivePreset={effectivePreset} 
          useWides={useWides}
          resetSurroundPositions={resetSurroundPositions}
          surroundConfig={surroundConfig}
          setSurroundConfig={setSurroundConfig}
          needsSurroundResetRef={needsSurroundResetRef}
          lastSurroundModelKeyRef={lastSurroundModelKeyRef}
          extraSurroundCount={extraSurroundCount}
          onExtraSurroundCountChange={onExtraSurroundCountChange}
          allowExtraSurrounds={allowExtraSurrounds}
          acousticCentre={{
            groups: acousticCentreGroups,
            defaults: acousticCentreDefaults,
            onChange: handleAcousticCentreChange,
          }}
        />
        </div>

        {/* Right column: performance */}
        <div className="space-y-3">
        <div>
          <SurroundSplStrip
            allSeatSplMetrics={allSeatSplMetrics}
            mlpSeat={mlpSeat}
            dolbyLayout={effectivePreset}
            placedSpeakers={placedSpeakers}
            mlpPoint={mlpPoint}
            roomDims={effectiveDims}
            setSpeakers={setSpeakers}
            disabled={disabled}
            frontWideOverlay={props.frontWideOverlay}
            sevenBedLayoutType={sevenBedLayoutType}
          />

          {/* Amplifier Power (Surrounds) */}
          <div className="space-y-2 mt-4">
            <Label className="text-xs text-[#625143]">Amplifier Power (Surrounds)</Label>
            <div className="relative">
              <Input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={surroundsPowerInputValue}
                onChange={(e) => {
                  const newValue = e.target.value;
                  // Allow only digits while typing
                  if (newValue !== '' && !/^\d+$/.test(newValue)) return;
                  
                  setSurroundsPowerInputValue(newValue);
                  
                  if (newValue === '') return;
                  
                  const val = parseInt(newValue, 10);
                  if (Number.isFinite(val) && val >= 1 && val <= 5000) {
                    updateGlobalSpl?.({ surroundsW: val });
                  }
                }}
                onBlur={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (!Number.isFinite(val) || val < 1 || val > 5000) {
                    const lastValid = splConfig?.surroundsW || 100;
                    setSurroundsPowerInputValue(String(lastValid));
                  } else {
                    const clamped = Math.max(1, Math.min(5000, val));
                    setSurroundsPowerInputValue(String(clamped));
                    if (clamped !== (splConfig?.surroundsW || 100)) {
                      updateGlobalSpl?.({ surroundsW: clamped });
                    }
                  }
                }}
                disabled={disabled}
                className="pr-8"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#625143] pointer-events-none">
                W
              </span>
            </div>
          </div>

          {/* P13 Mode toggle (independent from P12) */}
          <div className="space-y-2 mt-4">
            <Label className="text-xs text-[#625143]">Parameter 13. Non-screen speakers SPL capability at RSP</Label>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={splConfig?.p13Mode === 'minimum' || !splConfig?.p13Mode ? 'default' : 'outline'}
                className={
                  splConfig?.p13Mode === 'minimum' || !splConfig?.p13Mode
                    ? 'flex-1 bg-[#213428] text-white hover:bg-[#213428]/90'
                    : 'flex-1 border-[#DCDBD6] text-[#3E4349] hover:bg-[#F8F8F7]'
                }
                onClick={() => updateGlobalSpl?.({ p13Mode: 'minimum' })}
                disabled={disabled}
              >
                Minimum
              </Button>
              <Button
                type="button"
                size="sm"
                variant={splConfig?.p13Mode === 'recommended' ? 'default' : 'outline'}
                className={
                  splConfig?.p13Mode === 'recommended'
                    ? 'flex-1 bg-[#213428] text-white hover:bg-[#213428]/90'
                    : 'flex-1 border-[#DCDBD6] text-[#3E4349] hover:bg-[#F8F8F7]'
                }
                onClick={() => updateGlobalSpl?.({ p13Mode: 'recommended' })}
                disabled={disabled}
              >
                Recommended
              </Button>
            </div>
          </div>
          
          {(() => {
            // Compute worst-case Surround SPL for P13 using the exact tile values
            if (!allSeatSplMetrics) return null;

            // Use synthetic "mlp" entry (green dot), fallback to mlpSeat
            const mlpMetrics = allSeatSplMetrics.get("mlp");
            const seatMetrics = mlpMetrics || (mlpSeat ? allSeatSplMetrics.get(mlpSeat.id) : null);

            if (!seatMetrics?.spl?.surrounds) return null;

            // Get the same ceiled values shown in SurroundSplStrip tiles (formatDb ceils)
            const surroundTileSplDb = Object.values(seatMetrics.spl.surrounds)
              .map(s => s?.value)
              .filter(v => Number.isFinite(v))
              .map(v => Math.ceil(v)); // formatDb uses Math.ceil

            if (surroundTileSplDb.length === 0) return null;

            const pillBasisDb = Math.min(...surroundTileSplDb);
            
            // Use P13-specific mode (independent from P12) — splConfig already destructured at top of component
            const isMinimumMode = splConfig?.p13Mode === 'minimum' || !splConfig?.p13Mode;
            const thresholds = isMinimumMode ? P13_THRESHOLDS_MIN : P13_THRESHOLDS_REC;
            
            const level = computeRP22Level(pillBasisDb, thresholds);

            return (
              <RP22LabelledLevelPill
                level={level}
                label="RP22 P13 (Surrounds)"
              />
            );
          })()}
        </div>
        </div>
        </div>
      </CollapsiblePanel>

      <OverheadChannelsPanel
        overheadCount={overheadCount}
        overheadGlobalModel={overheadGlobalModel} setOverheadGlobalModel={setOverheadGlobalModel}
        overheadFrontOverride={overheadFrontOverride} setOverheadFrontOverride={setOverheadFrontOverride}
        overheadMidOverride={overheadMidOverride} setOverheadMidOverride={setOverheadMidOverride}
        overheadRearOverride={overheadRearOverride} setOverheadRearOverride={setOverheadRearOverride}
        useFrontGlobal={useFrontGlobal} setUseFrontGlobal={setUseFrontGlobal}
        useMidGlobal={useMidGlobal} setUseMidGlobal={setUseMidGlobal}
        useRearGlobal={useRearGlobal} setUseRearGlobal={setUseRearGlobal}
        disabled={disabled}
        placedSpeakers={placedSpeakers}
        setSpeakers={setSpeakers}
        mlpPoint={mlpPoint}
        effectivePreset={effectivePreset}
        allSeatSplMetrics={allSeatSplMetrics}
        mlpSeat={mlpSeat}
      />
    </div>
  );
}

export default function SpeakerPlacement(props) {
  const { extraSurroundCount, onExtraSurroundCountChange, allowExtraSurrounds, ...restProps } = props;
  
  return (
    <SpeakerPlacementImpl 
      {...restProps}
      extraSurroundCount={extraSurroundCount}
      onExtraSurroundCountChange={onExtraSurroundCountChange}
      allowExtraSurrounds={allowExtraSurrounds}
    />
  );
}