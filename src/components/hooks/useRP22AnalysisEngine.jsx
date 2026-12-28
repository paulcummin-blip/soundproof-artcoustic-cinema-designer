// hooks/useRP22AnalysisEngine.js
import { useMemo } from 'react';
import { SHOW_DEBUG_LOGS } from "@/components/utils/diagnostics";
import { degreesBetweenVectors } from '../utils/geometryUtils';
import { pickMLP } from '../utils/seatingUtils';
import { RP22_CATALOG } from "@/components/data/rp22Catalog";
import { computeBackSweepGaps, levelFromGap } from "@/components/utils/RP22Geometry";
import { computeSurroundRingGaps, rp22LevelForP5, isEligibleP5Surround } from "@/components/utils/p5SurroundGaps";
import { computeP6Authority } from "@/components/utils/rp22/canonicalP6Authority";
import { computeSeatRoles } from "@/components/utils/seatRoles";
import { getUpperSpeakersForSeat, computeUpperVerticalAnglesForSeat, computeUpperSplSpreadForSeat } from "../utils/rp22UpperSeatMetrics";
import { computeScreenVarianceMetrics, computeWideSurroundUpperVarianceMetrics, computeBassVarianceMetrics } from "../utils/rp22SeatResponseConsistency";
import { computeP16ForSeat, computeP17ForAllSeats } from "../utils/rp22HfOffAxis";
import { formatP20Deviation } from "@/components/utils/rp22/levels";
import { buildP17SeatMetric } from "@/components/utils/rp22/buildP17SeatMetric";
import { getSpeakerModelMeta, MODELS, normaliseModelKey } from "@/components/models/speakers/registry";
import { useAppState } from "@/components/AppStateProvider";
import { getSeatSplMetrics } from '@/components/utils/spl/centralSplEngine';
import { computeFrontWideZonesStrict } from "@/components/utils/frontWideZones";
import { rp23LevelForAngleDeg, rp23DisplayAngleDeg, resolveVisibleScreenWidthInches } from '@/components/utils/viewingAngleUtils';
import { useSeatResponses } from "@/components/room/hooks/useSeatResponses";
import { hasUnknownInstalledSubwoofer } from "@/components/utils/subwooferDrawingAuthority";
import { INSTANCE_STATUS } from "@/components/utils/subwooferInstanceCompatibility";
import {
  computeTransitionFrequencyHz,
  computeParam14LfeCapability,
  computeParam18BassExtension,
  computeParam19Deviation,
  computeParam20SeatConsistency,
  applyDesignEqCurve,
} from "@/components/utils/rp22BassMetrics";
import { evaluateCanonicalP2 } from "@/components/utils/rp22/canonicalP2Authority";
import { computeP10RspNormalisedSpread } from "@/components/utils/rp22/p10RspNormalisation";
import { P4_SCREEN_CHANNELS, p4ChannelSplDb } from "@/components/utils/rp22/p4ScreenChannelAuthority";
import { p7WholeDegrees } from "@/components/utils/rp22/p7DisplayAuthority";
import { resolveRp22DesignValue } from "@/components/utils/rp22/resolveRp22DesignValue";
import { resolveParamThresholds } from "@/components/report/technical/roomParameterLevelAuthority";
import { formatSplDisplay } from "@/components/utils/splDisplayFormatter";
import { gradeP1Distance } from "@/components/utils/rp22/p1LevelAuthority";
import { computeP11Compliance } from "@/components/utils/rp22/computeP11Compliance";
import {
  NO_ZONAL_SPEAKER_LAYER_REASON,
  buildOverheadNotApplicableMetric,
  buildSingleOverheadRowNotApplicableMetric,
  countDistinctOverheadRows,
  hasOverheadLayer,
  hasZonalSpeakerLayer,
} from "@/components/utils/rp22/overheadLayerAuthority";
import { clampLcrZoneDepth, computeLcrZones, isCentreInZone } from "@/components/utils/rp22/lcrZoneAuthority";
import { isIntegratedLcrSpeaker } from "../../../shared/channelArchitecture";
import { resolveBassAssessmentBand } from "@/components/utils/bassAssessmentBandAuthority";
import { logRp22EngineDiagnostic } from "@/components/utils/rp22RuntimeDiagnostic";
import { resolveAssumedParameterResult } from "@/components/utils/assumedParameterAuthority";

// TEMPORARY P18/P19 execution trace — display-only, no calculation control flow.
let temporaryAnalysisRunId = 0;
let temporaryP18ExecutionCount = 0;
let temporaryP19ExecutionCount = 0;
let temporaryReferenceCounter = 0;
let temporaryLatestP18P19Trace = {};
const temporaryReferenceIds = new WeakMap();
const temporaryReferenceId = (value) => {
  if (!value || (typeof value !== "object" && typeof value !== "function")) return null;
  if (!temporaryReferenceIds.has(value)) temporaryReferenceIds.set(value, ++temporaryReferenceCounter);
  return temporaryReferenceIds.get(value);
};
export const getTemporaryP18P19Trace = () => temporaryLatestP18P19Trace;
export const recordTemporaryP18P19DragMove = (payload) => {
  temporaryLatestP18P19Trace = { ...temporaryLatestP18P19Trace, temporaryDragMove: payload };
};
export const recordTemporaryP18P19DragEnd = (payload) => {
  temporaryLatestP18P19Trace = { ...temporaryLatestP18P19Trace, temporaryDragEnd: payload };
};

// Safe helpers
const asArr = (x) => (Array.isArray(x) ? x : []);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const hasRealModel = (s) => {
  const ms = String(s?.model ?? "").trim().toLowerCase();
  return !!ms && ms !== "off" && ms !== "none";
};

// plan view: x = lateral, y = fore/aft
function azimuthFromMLP(mlp, p) {
  if (!mlp || !p || !isNum(mlp.x) || !isNum(mlp.y) || !isNum(p.x) || !isNum(p.y)) return 0;
  const dx = p.x - mlp.x;   // lateral
  const dy = p.y - mlp.y;   // fore/aft
  const deg = Math.atan2(dx, dy) * 180 / Math.PI; // left -, right +
  return (deg + 360) % 360; // 0..360
}

function evaluateParameter5AllLayouts(placedSpeakers, seatingPositions, mlpBasis = "front", visiblePlanSpeakers = null) {
  const speakers = Array.isArray(visiblePlanSpeakers)
    ? visiblePlanSpeakers
    : asArr(placedSpeakers);
  const seats = asArr(seatingPositions);
  if (!speakers.length || !seats.length) return null;

  const seatsWithRoles = computeSeatRoles(seats);
  const primarySeats = seatsWithRoles.filter(s => s.isPrimary);
  const src = primarySeats.length ? primarySeats : seatsWithRoles;

  const mlp = pickMLP(mlpBasis, src);
  
  // NULL-SAFE GUARD
  if (!mlp || !Number.isFinite(mlp.x) || !Number.isFinite(mlp.y)) {
    return null;
  }

  // Bed-layer surrounds including wides/sides/rears + extra surrounds (SL2/SR2...)
  const surrounds = speakers
    .filter(s => isEligibleP5Surround(String(s.role)))
    .map(s => ({ id: s.id || s.role, role: s.role, position: s.position }))
    .filter(s => isNum(s?.position?.x) && isNum(s?.position?.y));

  if (surrounds.length < 2) return null;

  // P5 RP22 rule: adjacent visible gaps only, no wraparound.
  // Use the same no-wrap azimuth logic as the HUD/drawing path.
  const items = [];
  for (const s of surrounds) {
    const dx = s.position.x - mlp.x;
    const dy = s.position.y - mlp.y;
    const rad = Math.atan2(dx, -dy);
    let a = rad * (180 / Math.PI);
    if (a > 180) a -= 360;
    if (a <= -180) a += 360;
    const theta = (a + 360) % 360;
    items.push({ role: s.role, theta });
  }
  items.sort((a, b) => a.theta - b.theta);

  const adjGaps = [];
  for (let i = 0; i < items.length - 1; i++) {
    adjGaps.push(items[i + 1].theta - items[i].theta);
  }

  if (!adjGaps.length) return null;

  const maxGap = Math.max(...adjGaps);

  const p5CatalogEntry = RP22_CATALOG["5"];
  const lvlP5 = p5CatalogEntry.levels;
  let level5 = 1;
  if (lvlP5.L4 != null && maxGap <= lvlP5.L4) level5 = 4;   // <= 50 = L4
  else if (lvlP5.L3 != null && maxGap <= lvlP5.L3) level5 = 3; // <= 60 = L3
  else if (lvlP5.L2 != null && maxGap <= lvlP5.L2) level5 = 2; // <= 80 = L2

  return {
    number: 5,
    title: p5CatalogEntry.title,
    level: level5,
    value: Number(maxGap.toFixed(1)),
    unit: p5CatalogEntry.unit,
    gaps: adjGaps,
    note: "Back-arc gaps (MLP)"
  };
}

// Exported so initial placement grades P7 with this same function (ADI-POS-01B).
export function evaluateFrontWideDeviation(speakers, seating, mlpBasis = "front", mlpPointOverride = null, dimensions = null, visiblePlanSpeakers = null) {
  // Use visiblePlanSpeakers when provided
  const speakersToUse = Array.isArray(visiblePlanSpeakers)
    ? visiblePlanSpeakers
    : (Array.isArray(speakers) ? speakers : []);
  const seatsWithRoles = computeSeatRoles(asArr(seating));
  const primarySeats = seatsWithRoles.filter(s => s.isPrimary);
  const src = primarySeats.length ? primarySeats : seatsWithRoles;
  
  // Use passed mlpPoint (green dot) if available, else fall back to seat-based MLP
  const mlpUsed = mlpPointOverride && Number.isFinite(mlpPointOverride.x) && Number.isFinite(mlpPointOverride.y)
    ? mlpPointOverride
    : pickMLP(mlpBasis, src);
  
  // NULL-SAFE GUARD
  if (!mlpUsed || !Number.isFinite(mlpUsed.x) || !Number.isFinite(mlpUsed.y)) {
    return { number: 7, title: RP22_CATALOG["7"].title, level: null, value: null, unit: RP22_CATALOG["7"].unit, overlay: null, note: "Front Wide angular deviation", deviation: null, perSide: null, status: "no_data" };
  }

  // Helper to get position from any format
  const getPos = (s) => {
    if (!s) return null;
    if (s.position && isNum(s.position.x) && isNum(s.position.y)) return s.position;
    if (s.pos && isNum(s.pos.x) && isNum(s.pos.y)) return s.pos;
    if (isNum(s.x) && isNum(s.y)) return { x: s.x, y: s.y };
    return null;
  };

  // Normalize role (handle aliases)
  const normalizeRole = (role) => {
    const r = String(role || '').toUpperCase();
    if (r === 'L' || r === 'FL') return 'L';
    if (r === 'R' || r === 'FR') return 'R';
    if (r === 'LS' || r === 'SL') return 'LS';
    if (r === 'RS' || r === 'SR') return 'RS';
    if (r === 'LW' || r === 'FWL' || r === 'WL' || r === 'LFW') return 'LW';
    if (r === 'RW' || r === 'FWR' || r === 'WR' || r === 'RFW') return 'RW';
    return r;
  };

  // Find speakers by normalized role
  const findSpeaker = (targetRole) => {
    const spk = speakersToUse.find(s => normalizeRole(s.role) === targetRole);
    if (!spk) return null;
    const pos = getPos(spk);
    return pos ? { ...spk, position: pos } : null;
  };

  const LW = findSpeaker('LW');
  const RW = findSpeaker('RW');

  // Helper for azimuth calculation (0° = +Y, 90° = +X)
  const azimuthDeg = (from, to) => {
    if (!from || !to || !isNum(from.x) || !isNum(from.y) || !isNum(to.x) || !isNum(to.y)) return NaN;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    return (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
  };

  // Helper for circular delta (0..180)
  const circDelta = (a, b) => {
    if (!isNum(a) || !isNum(b)) return NaN;
    let diff = Math.abs(a - b);
    if (diff > 180) diff = 360 - diff;
    return diff;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // NEW PATH: Compute overlay median truth internally (same util as overlay)
  // ═══════════════════════════════════════════════════════════════════════════
  if (LW && RW && dimensions) {
    const roomWidthM = Number(dimensions.widthM || dimensions.width);
    const roomLengthM = Number(dimensions.lengthM || dimensions.length);
    
    if (isNum(roomWidthM) && roomWidthM > 0 && isNum(roomLengthM) && roomLengthM > 0) {
      try {
        // Call the SAME utility the overlay uses
        const fwZones = computeFrontWideZonesStrict({
          mlpPoint: mlpUsed,
          dimensions: { width: roomWidthM, length: roomLengthM },
          placedSpeakers: speakersToUse,
          getModelDimsM: getSpeakerModelMeta,
          rp22BoundDeg: 10
        });
        
        // If overlay truth is valid, use it
        if (fwZones?.status === 'ok' && 
            fwZones?.left?.status === 'ok' && 
            fwZones?.right?.status === 'ok' &&
            isNum(fwZones.left.medianY) && 
            isNum(fwZones.right.medianY)) {
          
          const idealLWPoint = {
            x: Number.isFinite(fwZones.left.xWall) ? fwZones.left.xWall : 0.01,
            y: fwZones.left.medianY
          };

          const idealRWPoint = {
            x: Number.isFinite(fwZones.right.xWall) ? fwZones.right.xWall : roomWidthM - 0.01,
            y: fwZones.right.medianY
          };

          if (
            !Number.isFinite(idealLWPoint.x) ||
            !Number.isFinite(idealLWPoint.y) ||
            !Number.isFinite(idealRWPoint.x) ||
            !Number.isFinite(idealRWPoint.y)
          ) {
            throw new Error('Invalid front wide median marker point');
          }
          
          const azActualLW = azimuthDeg(mlpUsed, LW.position);
          const azIdealLW = azimuthDeg(mlpUsed, idealLWPoint);
          const devLW = circDelta(azActualLW, azIdealLW);
          
          const azActualRW = azimuthDeg(mlpUsed, RW.position);
          const azIdealRW = azimuthDeg(mlpUsed, idealRWPoint);
          const devRW = circDelta(azActualRW, azIdealRW);
          
          const validDevs = [devLW, devRW].filter(v => isNum(v));
          if (validDevs.length > 0) {
            const maxDev = Math.max(...validDevs);
            // P7 states whole degrees and rounds down (6.99° → 6°): the graded
            // design value is the whole degree, while `deviation` keeps the exact
            // measurement for diagnostics.
            const wholeDev = p7WholeDegrees(maxDev);
            
            // Grade using RP22 thresholds
            const p7CatalogEntry = RP22_CATALOG["7"];
            const lvlP7 = p7CatalogEntry.levels;
            let level7 = 1;
            if (lvlP7.L4 != null && wholeDev <= lvlP7.L4) level7 = 4;
            else if (lvlP7.L3 != null && wholeDev <= lvlP7.L3) level7 = 3;
            else if (lvlP7.L2 != null && wholeDev <= lvlP7.L2) level7 = 2;
            
            return {
              number: 7,
              title: p7CatalogEntry.title,
              level: level7,
              value: wholeDev,
              unit: p7CatalogEntry.unit,
              overlay: null,
              note: "Deviation from RP22 median (overlay truth)",
              deviation: maxDev,
              perSide: {
                LW: { deviation: devLW, targetAngle: azIdealLW, actualAngle: azActualLW },
                RW: { deviation: devRW, targetAngle: azIdealRW, actualAngle: azActualRW }
              },
              status: "ok"
            };
          }
        }
      } catch (e) {
        // Silently fall through to bisector method on error
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[P7] Overlay truth calculation failed, using bisector fallback:', e);
        }
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // FALLBACK PATH: Use bisector method (legacy)
  // ═══════════════════════════════════════════════════════════════════════════
  const L  = findSpeaker('L');
  const R  = findSpeaker('R');
  const LS = findSpeaker('LS');
  const RS = findSpeaker('RS');

  const calcSide = (front, side, wide) => {
    if (!front || !side || !wide) return { deviation: null, targetAngle: null, actualAngle: null };
    
    const mlpPos = mlpUsed;
    const frontVec = { x: front.position.x - mlpPos.x, y: front.position.y - mlpPos.y };
    const sideVec  = { x: side.position.x  - mlpPos.x, y: side.position.y  - mlpPos.y };
    const wideVec  = { x: wide.position.x  - mlpPos.x, y: wide.position.y  - mlpPos.y };

    const magFront = Math.hypot(frontVec.x, frontVec.y) || 1;
    const magSide = Math.hypot(sideVec.x, sideVec.y) || 1;
    const magWide = Math.hypot(wideVec.x, wideVec.y) || 1;

    const bisector = {
      x: (frontVec.x / magFront) + (sideVec.x / magSide),
      y: (frontVec.y / magFront) + (sideVec.y / magSide)
    };
    const bisectorNorm = Math.hypot(bisector.x, bisector.y) || 1;
    const bisectorUnit = { x: bisector.x / bisectorNorm, y: bisector.y / bisectorNorm };
    
    const wideUnit = { x: wideVec.x / magWide, y: wideVec.y / magWide };

    const deviation = degreesBetweenVectors(bisectorUnit, wideUnit);
    
    const getAngle = (vec) => (vec.x === 0 && vec.y === 0) ? 0 : (Math.atan2(vec.x, vec.y) * 180 / Math.PI + 360) % 360;

    return {
      deviation,
      targetAngle: getAngle(bisectorUnit),
      actualAngle: getAngle(wideUnit),
    };
  };

  const detailsL = calcSide(L, LS, LW);
  const detailsR = calcSide(R, RS, RW);

  const deviations = [detailsL.deviation, detailsR.deviation].filter(v => v !== null && isNum(v));
  if (!deviations.length) {
    return {
      number: 7,
      title: RP22_CATALOG["7"].title,
      level: null,
      value: null,
      unit: RP22_CATALOG["7"].unit,
      overlay: null,
      note: "Front Wide angular deviation from bisector",
      deviation: null,
      perSide: { LW: detailsL, RW: detailsR },
      status: "no_data"
    };
  }

  const avgDev = deviations.reduce((a,b)=>a+b,0) / deviations.length;

  const p7CatalogEntry = RP22_CATALOG["7"];
  const lvlP7 = p7CatalogEntry.levels;
  // Whole degrees, rounded down — the same rule as the primary path.
  const wholeDev = p7WholeDegrees(avgDev);
  let level7 = 1;
  if (lvlP7.L4 != null && wholeDev <= lvlP7.L4) level7 = 4;
  else if (lvlP7.L3 != null && wholeDev <= lvlP7.L3) level7 = 3;
  else if (lvlP7.L2 != null && wholeDev <= lvlP7.L2) level7 = 2;

  return {
    number: 7,
    title: p7CatalogEntry.title,
    level: level7,
    value: wholeDev,
    unit: p7CatalogEntry.unit,
    overlay: null,
    note: "Front Wide angular deviation from bisector (fallback)",
    deviation: avgDev,
    perSide: {
      LW: detailsL,
      RW: detailsR
    },
    status: "ok"
  };
}

// Helper to normalize role names
const getCanonicalRole = (role) => String(role || "").toUpperCase();

// Stable immutable empty-array sentinel — used when bass analysis is disabled
// so that the seatResponses reference never changes between unrelated renders.
const EMPTY_SEAT_RESPONSES = Object.freeze([]);

export const useRP22AnalysisEngine = ({ placedSpeakers, seatingPositions, dimensions, mlpBasis, mlpPointOverride, seatSplMetrics, overheadState, aimState, screen, screenFrontPlaneM, dolbyLayout, visiblePlanSpeakers, includeBassAnalysis = true, diagnosticOwner = "unknown/unattributed", _diagnosticIsRspSettled = null, _diagnosticProjectInfo = null, _diagnosticEngineSpeakers = null, _diagnosticSettledPlacedSpeakersLength = null, _diagnosticAnalysisSpeakers = null } = {}) => {
  // Report consumers disable this calculation path and present only the completed bass authority.
  const liveSeatResponses = useSeatResponses(includeBassAnalysis);
  const seatResponses = includeBassAnalysis ? liveSeatResponses : EMPTY_SEAT_RESPONSES;
  // Active subwoofer models — used to enforce the product LF boost guard in the
  // RP22 Design EQ stage (applyDesignEqCurve). We take the MOST restrictive
  // (highest) approved usable -6 dB limit across enabled subs, since a multi-sub
  // system cannot be boosted below the worst sub's usable LF limit.
  const appState = useAppState();
  // P12/P13 target basis — the SAME selected modes the speaker controls and
  // Design Rating authority use. The engine must grade with these, not with
  // hardcoded Recommended thresholds, so every surface agrees.
  const p12Mode = appState?.p12Mode === 'recommended' ? 'recommended' : 'minimum';
  const p13Mode = appState?.splConfig?.p13Mode === 'recommended' ? 'recommended' : 'minimum';
  const subwoofers = appState?.subwoofers ?? null;
  const instanceStatus = appState?.subwooferInstancesStatus ?? INSTANCE_STATUS.UNINITIALISED;
  const bassAnalysisBlocked = instanceStatus === INSTANCE_STATUS.ERROR || instanceStatus === INSTANCE_STATUS.UNINITIALISED || hasUnknownInstalledSubwoofer(appState?.subwooferInstances);
  // Memoised so that activeSubs keeps a stable reference across renders that
  // don't actually change the committed subwoofer array (e.g. transient sub
  // drag ticks). Without this, the IIFE recreates activeSubs every render and
  // invalidates the RP22 useMemo dependency below, triggering ~1 full RP22
  // analysis per pointer-move frame.
  const designEqSystemLimits = useMemo(() => {
    const activeSubs = (Array.isArray(subwoofers) ? subwoofers : []).filter((sub) => sub?.enabled !== false);
    const usableLfValues = activeSubs
      .map((sub) => MODELS.find((model) => model.key === normaliseModelKey(sub.model))?.approvedUsableLfHzMinus6dB)
      .filter(isNum);
    return {
      activeSubs,
      usableLfHz: usableLfValues.length ? Math.max(...usableLfValues) : null,
    };
  }, [subwoofers]);
  const designEqUsableLfHz = designEqSystemLimits.usableLfHz;
  // RP22 P14 is always post-EQ — it does not follow the Bass Response graph's visual
  // raw/EQ toggle (that toggle is display-only). See computeParam14LfeCapability call below.

  const evaluateOverheads = (speakers, seats, roomHeight) => {
    // This is where real P9, P10, P11, P13 logic would go.
    // For now, return dummy placeholder levels to unblock the UI.
    return {
        P9Level: 2,
        P10Level: 3,
        P11Level: 4,
        P13Level: 2,
    };
  };

  // Helper to resolve overhead model (same logic as RoomVisualisation)
  const resolveOverheadModel = (speaker, overheadState) => {
    if (!speaker || !speaker.role) return speaker.model || null;
    
    const role = String(speaker.role).toUpperCase();
    if (!role.startsWith('T')) return speaker.model || null;
    
    // Determine zone position
    let zonePosition = null;
    if (['TFL', 'TFR', 'TFC'].includes(role)) {
      zonePosition = 'front';
    } else if (['TL', 'TR', 'TML', 'TMR'].includes(role)) {
      zonePosition = 'mid';
    } else if (['TBL', 'TBR', 'TBC'].includes(role)) {
      zonePosition = 'rear';
    }
    
    if (!zonePosition) return speaker.model || null;
    
    // Get effective model for this position
    const global = overheadState?.globalModel;
    
    if (zonePosition === 'front') {
      return overheadState?.useFrontGlobal 
        ? global 
        : (overheadState?.frontOverride || global);
    }
    if (zonePosition === 'mid') {
      return overheadState?.useMidGlobal 
        ? global 
        : (overheadState?.midOverride || global);
    }
    if (zonePosition === 'rear') {
      return overheadState?.useRearGlobal 
        ? global 
        : (overheadState?.rearOverride || global);
    }
    
    return speaker.model || null;
  };

  const memoizedResult = useMemo(() => {
    const temporaryRunId = ++temporaryAnalysisRunId;
    const temporaryTimestamp = new Date().toISOString();
    const safeSpeakers = Array.isArray(placedSpeakers) ? placedSpeakers : [];
    const safeSeats = Array.isArray(seatingPositions) ? seatingPositions : [];
    if (SHOW_DEBUG_LOGS && globalThis.__B44_LOGS) console.log("[RP22 ENGINE TRACE]", JSON.stringify({
      owner: diagnosticOwner,
      runId: temporaryRunId,
      timestamp: temporaryTimestamp,
      mlpY: Number.isFinite(Number(mlpPointOverride?.y)) ? Number(mlpPointOverride.y) : null,
      speakerCount: safeSpeakers.length,
      seatCount: safeSeats.length,
    }));
    const temporaryTrace = {
      analysisRunId: temporaryRunId,
      timestamp: temporaryTimestamp,
      p18ExecutionCount: temporaryP18ExecutionCount,
      p19ExecutionCount: temporaryP19ExecutionCount,
      mainTryCatchThrew: false,
      caughtErrorMessage: null,
      caughtErrorStack: null,
    };
    const gradedParameters = { primary: {}, secondary: null };

    // RP22 Parameter 2 — discrete speaker configuration from canonical layout
    gradedParameters.primary[2] = evaluateCanonicalP2(dolbyLayout);

    // Extract room height early for use throughout
    // Prefer explicit heightM, fallback to generic height, then default 2.5 m
    const rawHeight =
      dimensions && (dimensions.heightM ?? dimensions.height);

    const roomHeightM = Number.isFinite(Number(rawHeight))
      ? Number(rawHeight)
      : 2.5;

    if (safeSpeakers.length === 0 || safeSeats.length === 0) {
      temporaryLatestP18P19Trace = { ...temporaryTrace, earlyReturn: true };
      return { gradedParameters, analysisDetails: { hasSecondarySeating: false } };
    }

    const seatsWithRoles = computeSeatRoles(safeSeats);
    const primarySeats = seatsWithRoles.filter(s => s.isPrimary);
    const secondarySeats = seatsWithRoles.filter(s => s.isSecondary);

    const hasSecondarySeating = secondarySeats.length > 0;

    // RP22 Parameter 5 — graded entry
    const p5Result = evaluateParameter5AllLayouts(safeSpeakers, safeSeats, mlpBasis, visiblePlanSpeakers);
    if (p5Result) {
      gradedParameters.primary[p5Result.number] = {
        title: p5Result.title,
        level: p5Result.level,
        value: p5Result.value,
        unit: p5Result.unit,
        overlay: null,
        note: p5Result.note
      };
    } else {
      gradedParameters.primary[5] = null;
    }

    // Detailed Param 5 (pairs list and stats) using CW back-arc gaps (wrap omitted)
    // Uses isEligibleP5Surround to match the per-seat grader — includes SL2/SR2/SL3/SR3...
    // Stage B1: P5 RSP/reference follows the canonical green-dot (mlpPointOverride)
    // when available. pickMLP (seat-row centroid) is a defensive legacy fallback only.
    const mlpSrc = primarySeats.length ? primarySeats : seatsWithRoles;
    const mlp = (mlpPointOverride && isNum(mlpPointOverride.x) && isNum(mlpPointOverride.y))
      ? { x: Number(mlpPointOverride.x), y: Number(mlpPointOverride.y), z: isNum(mlpPointOverride.z) ? Number(mlpPointOverride.z) : 1.2 }
      : pickMLP(mlpBasis, mlpSrc);
    const speakersForP5Detail = Array.isArray(visiblePlanSpeakers) ? visiblePlanSpeakers : safeSpeakers;

    const surrounds = speakersForP5Detail
      .filter(s => isEligibleP5Surround(String(s.role)))
      .filter(s => isNum(s?.position?.x) && isNum(s?.position?.y))
      .filter(hasRealModel) // CRITICAL: NO MODEL = NO SPEAKER (NO GHOSTS)
      .map(s => ({
        id: String(s.id || s.role),
        role: String(s.role),
        position: { x: Number(s.position.x), y: Number(s.position.y) }
      }));

    let param5 = { gaps: [], maxGap: 0, std: 0, level: 4, target: 80, label: "Back-arc gaps (MLP)" };
    let surroundGaps = null;

    if (mlp && Number.isFinite(mlp.x) && Number.isFinite(mlp.y) && surrounds.length >= 2) { // Added check for mlp coordinates
      const result = computeBackSweepGaps(surrounds, mlp);
      const inner = Array.isArray(result.gaps) ? result.gaps : [];
      const backArcPairs = Array.isArray(result.pairs) ? result.pairs : [];

      const maxGap = inner.length ? Math.max(...inner) : 0;
      const mean = inner.length ? inner.reduce((a, g) => a + g, 0) / inner.length : 0;
      const std = inner.length ? Math.sqrt(inner.reduce((a, g) => a + Math.pow(g - mean, 2), 0) / inner.length) : 0;

      param5 = {
        gaps: inner.map(g => Number((+g).toFixed(1))),
        maxGap: Number((+maxGap).toFixed(1)),
        std: Number((+std).toFixed(2)),
        level: levelFromGap(maxGap),
        target: 80,
        label: "Back-arc gaps (MLP)"
      };

      const lines = backArcPairs.map(([a, b], i) => `${a.role} → ${b.role} ~${(inner[i] ?? 0).toFixed(0)}° (target 80°)`);
      const n = inner.length;
      surroundGaps = {
        ordered: surrounds,
        angles: inner,
        stats: {
          n,
          min: n ? Math.min(...inner) : 0,
          max: n ? Math.max(...inner) : 0,
          std: Number((+std).toFixed(2))
        },
        lines
      };
    }

    // RP22 Parameter 7 — Front Wides (use overlay median truth computed internally)
    const p7Result = evaluateFrontWideDeviation(
      safeSpeakers, 
      safeSeats, 
      mlpBasis, 
      mlpPointOverride,
      dimensions,
      visiblePlanSpeakers
    );
    if (p7Result.level !== null) {
      gradedParameters.primary[p7Result.number] = {
        title: p7Result.title,
        level: p7Result.level,
        value: p7Result.value,
        unit: p7Result.unit,
        overlay: p7Result.overlay,
        note: p7Result.note
      };
    } else {
      gradedParameters.primary[7] = null;
    }

    // RP22 Parameter 11 — computed after speakersWithResolvedOverheads (see below)

    // RP22 Parameter 3 — Screen wall speakers in LCR zones (binary: L4 or FAIL)
    // Canonical authority: lcrZoneAuthority.js — same zone geometry, RSP, and
    // screen front-plane depth as the Room Designer visible LCR overlay and drag
    // constraint. Compliance = cabinet centre within zone (inclusive), directly
    // implementing the permitted 50% cabinet overhang rule.
    (() => {
      const mlpForP3 = mlpPointOverride && isNum(mlpPointOverride.x) && isNum(mlpPointOverride.y)
        ? mlpPointOverride
        : (mlp && isNum(mlp.x) && isNum(mlp.y) ? mlp : null);

      // Resolve the authoritative screen front-plane depth — same authority as
      // the Room Designer overlay (ZONE_DEPTH_M). screenFrontPlaneM is the
      // live-computed screen plane Y passed from RoomVisualisation; fall back to
      // the project-stored value only when the live value is unavailable.
      const screenPlaneYForP3 = Number.isFinite(Number(screenFrontPlaneM))
        ? Number(screenFrontPlaneM)
        : Number(screen?.frontPlaneM);

      const zoneDepthM = clampLcrZoneDepth(screenPlaneYForP3);

      // Missing authoritative geometry → P3 unavailable (not FAIL)
      if (!mlpForP3 || zoneDepthM == null) {
        gradedParameters.primary[3] = {
          title: "Number of screen wall speakers allowed outside of recommended zonal locations",
          level: null,
          value: null,
          unit: "speakers",
          formatted: null,
          status: "no_data"
        };
        return;
      }

      const zones = computeLcrZones({ mlpX: mlpForP3.x, mlpY: mlpForP3.y, zoneDepthM });

      if (!zones) {
        gradedParameters.primary[3] = {
          title: "Number of screen wall speakers allowed outside of recommended zonal locations",
          level: null,
          value: null,
          unit: "speakers",
          formatted: null,
          status: "no_data"
        };
        return;
      }

      const speakersForP3 = Array.isArray(visiblePlanSpeakers) ? visiblePlanSpeakers : safeSpeakers;
      const fl = speakersForP3.find(s => { const r = String(s.role || '').toUpperCase(); return r === 'FL' || r === 'L'; });
      const fr = speakersForP3.find(s => { const r = String(s.role || '').toUpperCase(); return r === 'FR' || r === 'R'; });

      // INTEGRATED LCR SOUNDBAR — one cabinet carries the left, centre and right
      // channels, so there are no separate left/right speakers to test. The
      // configuration is recognised from the selected soundbar model itself (the
      // catalogue's own frontStageType), not from an LCR model selection. Our
      // design rule is that an integrated LCR soundbar places its left and right
      // channels outside the recommended RP22 screen-speaker zones, so both are
      // outside: a deliberate design compromise and a COMPLETE assessment (FAIL),
      // never a missing one. Separate LCR configurations are unaffected.
      const frontCentre = speakersForP3.find(s => {
        const r = String(s.role || '').toUpperCase();
        return r === 'FC' || r === 'C';
      });
      if (frontCentre && isIntegratedLcrSpeaker(
        frontCentre,
        getSpeakerModelMeta(frontCentre.model, screen?.tvPresetKey ?? null, {}),
      )) {
        gradedParameters.primary[3] = {
          title: "Number of screen wall speakers allowed outside of recommended zonal locations",
          level: "FAIL",
          value: 2,
          unit: "speakers",
          formatted: "2 speakers",
          status: "ok",
          integratedLcr: true,
          note: "An integrated LCR soundbar carries the left, centre and right channels in one cabinet, so its left and right channels sit outside the recommended RP22 screen-speaker zones. This is an intentional design compromise, and the three channels are fixed within the cabinet.",
        };
        return;
      }

      // P3 requires valid authoritative geometry for BOTH FL and FR before it
      // can be definitively scored. A missing speaker for either channel
      // means P3 cannot be evaluated → no_data.
      if (!fl || !fr) {
        gradedParameters.primary[3] = {
          title: "Number of screen wall speakers allowed outside of recommended zonal locations",
          level: null,
          value: null,
          unit: "speakers",
          formatted: null,
          status: "no_data"
        };
        return;
      }

      // Centre-within-zone test (inclusive boundaries). null = non-finite
      // authoritative position — P3 cannot be scored without valid geometry
      // for both channels.
      const flResult = isCentreInZone(fl.position?.x, zones.left);
      const frResult = isCentreInZone(fr.position?.x, zones.right);

      if (flResult == null || frResult == null) {
        gradedParameters.primary[3] = {
          title: "Number of screen wall speakers allowed outside of recommended zonal locations",
          level: null,
          value: null,
          unit: "speakers",
          formatted: null,
          status: "no_data"
        };
        return;
      }

      const failCount =
        (flResult === false ? 1 : 0) +
        (frResult === false ? 1 : 0);

      gradedParameters.primary[3] = {
        title: "Number of screen wall speakers allowed outside of recommended zonal locations",
        level: failCount > 0 ? "FAIL" : "L4",
        value: failCount,
        unit: "speakers",
        formatted: `${failCount} speaker${failCount === 1 ? "" : "s"}`,
        status: "ok"
      };
    })();

    // RP22 Parameter 12 — Screen speakers SPL at RSP (rounded UP to whole dB)
    const p12CatalogEntry = RP22_CATALOG["12"];
    let p12Result = null;
    
    if (seatSplMetrics) {
      // Use synthetic "mlp" entry (green dot) preferentially, fallback to first primary seat
      const mlpMetrics = getSeatSplMetrics(seatSplMetrics, "mlp");
      const seatMetrics = mlpMetrics || (primarySeats.length > 0 
        ? getSeatSplMetrics(seatSplMetrics, primarySeats[0].id || `seat-${primarySeats[0].x}-${primarySeats[0].y}`)
        : null);
      
      if (seatMetrics && seatMetrics.screen) {
        const lSpl = seatMetrics.screen.FL?.value || seatMetrics.screen.L?.value;
        const cSpl = seatMetrics.screen.FC?.value || seatMetrics.screen.C?.value;
        const rSpl = seatMetrics.screen.FR?.value || seatMetrics.screen.R?.value;
        
        if (isNum(lSpl) && isNum(cSpl) && isNum(rSpl)) {
          const minSplRaw = Math.min(lSpl, cSpl, rSpl);
          const minSpl = resolveRp22DesignValue(12, minSplRaw); // 1 dB favourable ceil

          // Grade using the SAME mode-aware canonical threshold authority as
          // the speaker controls and Design Rating — never hardcoded thresholds.
          const p12Thresholds = resolveParamThresholds({ id: 12 }, p12Mode, null, null);
          let level12 = 0;
          if (minSpl >= p12Thresholds.L4) level12 = 4;
          else if (minSpl >= p12Thresholds.L3) level12 = 3;
          else if (minSpl >= p12Thresholds.L2) level12 = 2;
          else if (minSpl >= p12Thresholds.L1) level12 = 1;

          p12Result = {
            title: p12CatalogEntry?.title || "Screen speakers SPL capability at RSP",
            level: level12 > 0 ? `L${level12}` : null,
            value: minSpl,
            formatted: formatSplDisplay(minSpl),
            unit: p12CatalogEntry?.unit || "dB SPL (C)",
            status: "ok",
            targetBasis: p12Mode,
          };
        }
      }
    }
    
    gradedParameters.primary[12] = p12Result || {
      title: p12CatalogEntry?.title || "Screen speakers SPL capability at RSP",
      level: null,
      value: null,
      unit: p12CatalogEntry?.unit || "dB SPL (C)",
      status: "no_data"
    };

    // RP22 Parameter 13 — Non-screen speakers SPL at RSP (with limiter attribution)
    const p13CatalogEntry = RP22_CATALOG["13"];
    let p13Result = null;
    
    if (seatSplMetrics) {
      // Use synthetic "mlp" entry (green dot) preferentially, fallback to first primary seat
      const mlpMetrics = getSeatSplMetrics(seatSplMetrics, "mlp");
      const seatMetrics = mlpMetrics || (primarySeats.length > 0 
        ? getSeatSplMetrics(seatSplMetrics, primarySeats[0].id || `seat-${primarySeats[0].x}-${primarySeats[0].y}`)
        : null);
      
      if (seatMetrics) {
        // Collect SPL values by group with canonical role mapping
        const groups = [];
        
        // Helper to find min SPL for specific roles in surrounds/uppers
        const getSplForRoles = (category, roles) => {
          if (!seatMetrics[category]) return null;
          const values = roles
            .map(role => seatMetrics[category][role]?.value)
            .filter(isNum);
          return values.length > 0 ? Math.min(...values) : null;
        };
        
        // Front Wides (FW) - Priority 1
        const fwSpl = getSplForRoles('surrounds', ['LW', 'RW', 'FWL', 'FWR']);
        if (fwSpl !== null) groups.push({ spl: fwSpl, label: 'FW', priority: 1 });
        
        // Side Surrounds (SS) - Priority 2
        const ssSpl = getSplForRoles('surrounds', ['SL', 'SR', 'LS', 'RS']);
        if (ssSpl !== null) groups.push({ spl: ssSpl, label: 'SS', priority: 2 });
        
        // Rear Surrounds (RS) - Priority 3
        const rsSpl = getSplForRoles('surrounds', ['SBL', 'SBR', 'LR', 'RR']);
        if (rsSpl !== null) groups.push({ spl: rsSpl, label: 'RS', priority: 3 });
        
        // Overheads (OH) - Priority 4 (all T-prefixed roles)
        const ohValues = seatMetrics.uppers ? 
          Object.entries(seatMetrics.uppers)
            .filter(([role]) => role.startsWith('T'))
            .map(([_, data]) => data?.value)
            .filter(isNum) : [];
        if (ohValues.length > 0) {
          groups.push({ spl: Math.min(...ohValues), label: 'OH', priority: 4 });
        }
        
        if (groups.length > 0) {
          // Find minimum SPL across all groups (raw)
          const minSplRaw = Math.min(...groups.map(g => g.spl));
          const minSpl = resolveRp22DesignValue(13, minSplRaw); // 1 dB favourable ceil
          
          // Find limiting group (with tie-breaking by priority) - use raw for detection
          const limitingGroup = groups
            .filter(g => Math.abs(g.spl - minSplRaw) < 0.001) // Match within 0.001 dB
            .sort((a, b) => a.priority - b.priority)[0]; // Lowest priority wins
          
          // Grade using the SAME mode-aware canonical threshold authority as
          // the speaker controls and Design Rating — never hardcoded thresholds.
          const p13Thresholds = resolveParamThresholds({ id: 13 }, null, p13Mode, null);
          let level13 = 0;
          if (minSpl >= p13Thresholds.L4) level13 = 4;
          else if (minSpl >= p13Thresholds.L3) level13 = 3;
          else if (minSpl >= p13Thresholds.L2) level13 = 2;
          else if (minSpl >= p13Thresholds.L1) level13 = 1;

          p13Result = {
            title: p13CatalogEntry?.title || "Non-screen speakers SPL capability at RSP",
            level: level13 > 0 ? `L${level13}` : null,
            value: minSpl,
            formatted: formatSplDisplay(minSpl),
            unit: p13CatalogEntry?.unit || "dB SPL (C)",
            limitingGroup: limitingGroup.label,
            status: "ok",
            targetBasis: p13Mode,
          };
        }
      }
    }
    
    gradedParameters.primary[13] = p13Result || {
      title: p13CatalogEntry?.title || "Non-screen speakers SPL capability at RSP",
      level: null,
      value: null,
      unit: p13CatalogEntry?.unit || "dB SPL (C)",
      status: "no_data"
    };

    // RP22 Parameter 15 — permanent L2 design assumption until a measured
    // result is published. The canonical helper owns the level and display.
    const p15CatalogEntry = RP22_CATALOG["15"];
    gradedParameters.primary[15] = {
      title: p15CatalogEntry?.title || "Background noise floor",
      unit: p15CatalogEntry?.unit || "NCB",
      ...resolveAssumedParameterResult(15),
    };

    gradedParameters.secondary = null;

    // ── RP22 Bass Parameters (18 / 19 / 20) — from current bass engine output ──
    // Source-of-truth: per-seat { frequency, spl } curves from BassResponseEngine.
    let bassP14 = null;
    let bassP18 = null;
    let bassP19 = null;
    let bassP20 = null;
    let __p18DebugData = null; // TEMP debug capture (read-only)
    // Declared OUTSIDE the try so the per-seat P20 block below can read it.
    // Prefer the synthetic "rsp" entry (measured at the green RSP marker);
    // fall back to the first primary / first seat only if it is absent.
    const rspSeatIdForBass =
      (Array.isArray(seatResponses) && seatResponses.some(r => r?.seatId === "rsp"))
        ? "rsp"
        : (primarySeats.length > 0 && primarySeats[0]?.id) ||
          (safeSeats[0]?.id) ||
          null;
    if (bassAnalysisBlocked) {
      bassP14 = null; bassP18 = null; bassP19 = null; bassP20 = null;
    } else
    try {
      const transitionHz = computeTransitionFrequencyHz({
        widthM: dimensions?.widthM ?? dimensions?.width,
        lengthM: dimensions?.lengthM ?? dimensions?.length,
        heightM: dimensions?.heightM ?? dimensions?.height,
      });

      const rspBassResponse = rspSeatIdForBass
        ? (seatResponses.find((r) => String(r?.seatId) === String(rspSeatIdForBass))?.responseData) || null
        : null;
      temporaryTrace.rspSeatIdForBass = rspSeatIdForBass;
      temporaryTrace.rspCoordinate = {
        x: Number(dimensions?.widthM ?? dimensions?.width) / 2,
        y: appState?.mlpY_m ?? null,
        z: 1.2,
      };
      temporaryTrace.seatResponsesReference = temporaryReferenceId(seatResponses);
      temporaryTrace.rspBassResponseReference = temporaryReferenceId(rspBassResponse);
      temporaryTrace.rspBassResponseLength = Array.isArray(rspBassResponse) ? rspBassResponse.length : 0;
      const usableSeatResponses = Array.isArray(seatResponses) ? seatResponses : [];

      if (rspBassResponse && Array.isArray(rspBassResponse) && rspBassResponse.length > 0) {
        // RP22 P14/P18/P19 are compliance/design estimates and always use the
        // post-EQ design curve. The Bass Response EQ toggle is visual only.
        // Design EQ is applied once here; P14 receives designEqEnabled=false
        // to avoid a second application.
        const rp22BassComplianceUsesDesignEq = true;
        const finalRspBassCurve = rp22BassComplianceUsesDesignEq
          ? applyDesignEqCurve(
              rspBassResponse,
              designEqSystemLimits.usableLfHz,
              designEqSystemLimits.activeSubs
            )
          : rspBassResponse;
        bassP14 = computeParam14LfeCapability(finalRspBassCurve, false);
        const p18InputCurve = finalRspBassCurve;
        const p18TargetFrequencies = [15, 16, 18, 20, 22, 25];
        const nearestRawEntries = (curve) => p18TargetFrequencies.map((targetHz) => {
          if (!Array.isArray(curve) || curve.length === 0) return { targetHz, entry: null };
          const entry = curve.reduce((nearest, point) => (
            Math.abs(point.frequency - targetHz) < Math.abs(nearest.frequency - targetHz) ? point : nearest
          ));
          return { targetHz, entry };
        });
        // TEMP P18 input capture — references and entries are observed immediately before the live call.
        __p18DebugData = {
          inputVariableName: "p18InputCurve",
          exactArgument: "computeParam18BassExtension(p18InputCurve, bassP14)",
          inputReference: temporaryReferenceId(p18InputCurve),
          inputLength: Array.isArray(p18InputCurve) ? p18InputCurve.length : 0,
          inputFirst10Entries: Array.isArray(p18InputCurve) ? p18InputCurve.slice(0, 10) : [],
          rspBassResponseReference: temporaryReferenceId(rspBassResponse),
          rspBassResponseLength: Array.isArray(rspBassResponse) ? rspBassResponse.length : 0,
          rspBassResponseNearestEntries: nearestRawEntries(rspBassResponse),
          finalRspBassCurveReference: temporaryReferenceId(finalRspBassCurve),
          finalRspBassCurveLength: Array.isArray(finalRspBassCurve) ? finalRspBassCurve.length : 0,
          finalRspBassCurveNearestEntries: nearestRawEntries(finalRspBassCurve),
          finalEqualsRspByReference: finalRspBassCurve === rspBassResponse,
          designEqEnabledAtP18Call: rp22BassComplianceUsesDesignEq,
          rspSeatId: rspSeatIdForBass,
          p14Value: bassP14?.value ?? null,
        };
        temporaryP18ExecutionCount += 1;
        bassP18 = computeParam18BassExtension(
          p18InputCurve,
          bassP14,
          designEqSystemLimits.activeSubs,
          designEqSystemLimits.usableLfHz,
        );
        temporaryTrace.p18ExecutionCount = temporaryP18ExecutionCount;
        temporaryTrace.p18 = { value: bassP18?.value ?? null, formatted: bassP18?.formatted ?? null, level: bassP18?.level ?? null };
        __p18DebugData.targets = bassP18?.targets ?? null;
        __p18DebugData.officialCoupledLevel = bassP18?.officialCoupledLevel ?? null;
        __p18DebugData.branch = bassP18 ? "envelope" : "null/no_data";
        __p18DebugData.returnedP18 = bassP18;
        if (transitionHz != null) {
          temporaryP19ExecutionCount += 1;
          temporaryTrace.p19ExecutionCount = temporaryP19ExecutionCount;
          temporaryTrace.p19InputCurveReference = temporaryReferenceId(finalRspBassCurve);
          temporaryTrace.transitionHz = transitionHz;
          // Resolve the P19 assessment band from the operating-point chain.
          // The band is [achieved P18 F3 → transition], valid only when P14
          // passes AND a legitimate sustained P18 F3 exists. This is the
          // SAME canonical authority (resolveBassAssessmentBand) used by the
          // canonical completed-bass metric path — production now delegates
          // to it instead of assessing [0 → transition] with a mismatched
          // 70–200 Hz reference.
          const p14Pass = bassP14?.level != null;
          const achievedP18Hz = isNum(bassP18?.value) ? Number(bassP18.value) : null;
          const p19AssessmentBand = resolveBassAssessmentBand({
            p14Pass,
            achievedP18Hz,
            transitionHz,
          });
          temporaryTrace.p19AssessmentBand = p19AssessmentBand;
          // Only grade P19 when the assessment band is valid. When P14 fails
          // or P18 is not achieved, preserve the not-calculated lifecycle
          // (bassP19 = null → status "no_data") rather than inventing a result.
          if (p19AssessmentBand.valid) {
            bassP19 = computeParam19Deviation(
              finalRspBassCurve,
              transitionHz,
              p19AssessmentBand.lowerHz,
            );
          } else {
            bassP19 = null;
          }
          temporaryTrace.p19 = { value: bassP19?.maxDevDb ?? null, formatted: bassP19?.formatted ?? null, level: bassP19?.level ?? null, status: bassP19 ? "ok" : "no_data" };
          bassP20 = computeParam20SeatConsistency({
            rspResponse: rspBassResponse,
            perSeatResponses: usableSeatResponses,
            transitionHz,
            rspSeatId: rspSeatIdForBass,
            lowerHz: achievedP18Hz,
          });
        }
      }
    } catch (e) {
      // Audits must NEVER crash the engine/UI
      temporaryTrace.mainTryCatchThrew = true;
      temporaryTrace.caughtErrorMessage = e?.message ?? String(e);
      temporaryTrace.caughtErrorStack = e?.stack ?? null;
      bassP14 = null; bassP18 = null; bassP19 = null; bassP20 = null;
    }
    temporaryLatestP18P19Trace = {
      ...temporaryTrace,
      p18: temporaryTrace.p18 ?? { value: null, formatted: null, level: null },
      p19: temporaryTrace.p19 ?? { value: null, formatted: null, level: null, status: "not_executed" },
    };

    const p14CatalogEntry = RP22_CATALOG["14"];
    gradedParameters.primary[14] = bassP14
      ? {
          title: p14CatalogEntry?.title || "LFE frequencies total SPL capability at RSP",
          level: bassP14.level,
          value: bassP14.value,
          formatted: bassP14.formatted,
          unit: p14CatalogEntry?.unit || "dB SPL (C)",
          status: "ok",
          designEqEnabled: true,
          note: bassP14.note,
        }
      : {
          title: p14CatalogEntry?.title || "LFE frequencies total SPL capability at RSP",
          level: null,
          value: null,
          unit: p14CatalogEntry?.unit || "dB SPL (C)",
          status: "no_data",
          designEqEnabled: true,
          note: "Post-EQ design estimate at RSP using selected subwoofer product data.",
        };

    const p18CatalogEntry = RP22_CATALOG["18"];
    gradedParameters.primary[18] = bassP18
      ? {
          title: p18CatalogEntry?.title || "In-room bass extension -3 dB cutoff frequency point",
          level: bassP18.level,
          value: bassP18.value,
          formatted: bassP18.formatted,
          unit: p18CatalogEntry?.unit || "Hz",
          status: "ok",
          note: bassP18.note,
          targets: bassP18.targets || [],
          officialCoupledLevel: bassP18.officialCoupledLevel || null,
        }
      : {
          title: p18CatalogEntry?.title || "In-room bass extension -3 dB cutoff frequency point",
          level: null,
          value: null,
          unit: p18CatalogEntry?.unit || "Hz",
          status: "no_data",
          note: "Predicted design-stage value from current bass engine.",
          targets: [],
          officialCoupledLevel: null,
        };

    if (__p18DebugData) __p18DebugData.gradedPrimary18 = gradedParameters.primary[18] ?? null;

    const p19CatalogEntry = RP22_CATALOG["19"];
    gradedParameters.primary[19] = bassP19
      ? {
          title: p19CatalogEntry?.title || "Frequency response below transition frequency at RSP",
          level: bassP19.level,
          value: bassP19.maxDevDb,
          formatted: bassP19.formatted,
          unit: p19CatalogEntry?.unit || "± dB",
          status: "ok",
          transitionHz: bassP19.transitionHz,
          note: bassP19.note,
        }
      : {
          title: p19CatalogEntry?.title || "Frequency response below transition frequency at RSP",
          level: null,
          value: null,
          unit: p19CatalogEntry?.unit || "± dB",
          status: "no_data",
          note: "Calculated from 1/3-octave smoothed predicted response.",
        };

    // Compute per-seat RP22 metrics (P9, P10, P16, P17, P20)
    const seatMetrics = new Map();
    const roomCenterX = (dimensions?.widthM || 0) / 2;

    // Synthetic RSP point for headline RP22 lookup (id="mlp").
    // This is analysis-only — it never enters seatingPositions or the UI seat grid.
    const syntheticMlpSeat = (() => {
      const pt = (mlpPointOverride && isNum(mlpPointOverride.x) && isNum(mlpPointOverride.y))
        ? mlpPointOverride
        : (mlp && isNum(mlp.x) && isNum(mlp.y) ? mlp : null);
      if (!pt) return null;
      return {
        id: "mlp",
        x: pt.x,
        y: pt.y,
        z: isNum(pt.z) ? pt.z : 1.2,
        isPrimary: true,
        __isSyntheticMLP: true,
      };
    })();

    // seatsToEvaluate = real seats + optional synthetic RSP point
    // seatsWithRoles is intentionally left unchanged for all other consumers
    const seatsToEvaluate = syntheticMlpSeat
      ? [...seatsWithRoles, syntheticMlpSeat]
      : seatsWithRoles;

    // IF visiblePlanSpeakers IS PROVIDED (EVEN EMPTY), IT IS THE SOURCE OF TRUTH.
    // DO NOT FALL BACK TO safeSpeakers, OR GHOST SPEAKERS RETURN.
    const speakersForP17 = Array.isArray(visiblePlanSpeakers)
      ? visiblePlanSpeakers
      : safeSpeakers;

    // ONLY RESOLVE OVERHEAD MODELS IF THE SPEAKER ALREADY HAS A REAL MODEL.
    // IF MODEL IS EMPTY/UNDEFINED, DO NOT INVENT ONE FOR ANALYSIS.
    const speakersWithResolvedOverheads = speakersForP17.map((speaker) => {
      const role = String(speaker.role || "").toUpperCase();
      if (!role.startsWith("T")) return speaker;

      if (!hasRealModel(speaker)) return speaker;

      const resolvedModel = resolveOverheadModel(speaker, overheadState);
      if (resolvedModel && resolvedModel !== speaker.model) {
        return { ...speaker, model: resolvedModel };
      }
      return speaker;
    });

    // Does this design have an overhead / height speaker layer at all? One
    // authority answers that (overheadLayerAuthority). Without a height layer
    // there is no vertical spread and no upper-level spread to assess, so the
    // overhead-only parameters P9 and P10 are N/A — never a missing assessment.
    const overheadLayerPresent = hasOverheadLayer(speakersWithResolvedOverheads);
    // P10 needs two or more overhead rows (four or six speakers in the standard
    // Dolby Atmos layouts). A single overhead row — normally two speakers — has
    // no upper-row level spread to assess, so P10 is N/A by design. The count is
    // taken from the actual installed overhead geometry (enabled, real model,
    // positioned), not the nominal channel count.
    const distinctOverheadRowCount = countDistinctOverheadRows(speakersWithResolvedOverheads);

    // RP22 Parameter 11 — Speaker Zone Compliance (canonical zonal geometry)
    // Uses the SAME zone authority as the Room Designer overlays:
    //   computeOverheadZones (computeRp22OverheadZoneExtents) for overheads,
    //   computeFrontWideZonesStrict for front wides,
    //   getBedPads for side/rear surrounds.
    // Grading: 0 outside → L4, >=1 outside → L1. No L2/L3/FAIL.
    const p11CatalogEntry = RP22_CATALOG["11"];
    const p11Mlp = (mlpPointOverride && isNum(mlpPointOverride.x) && isNum(mlpPointOverride.y))
      ? mlpPointOverride
      : (mlp && isNum(mlp.x) && isNum(mlp.y) ? mlp : null);
    const p11Result = computeP11Compliance({
      speakers: speakersWithResolvedOverheads.filter(hasRealModel),
      placedSpeakers: safeSpeakers,
      seatingPositions: safeSeats,
      dimensions,
      mlpPoint: p11Mlp,
      getSpeakerModelMeta,
    });
    // P11 assesses surround / wide / upper speaker placement. With none of those
    // speakers installed there is no placement to judge, so P11 is N/A instead of
    // a false "0 outside zones". When bed surrounds or wides ARE present, P11 is
    // assessed on exactly those speakers and never waits on an overhead layer.
    const p11ZonalLayerPresent = hasZonalSpeakerLayer(speakersWithResolvedOverheads);
    gradedParameters.primary[11] = !p11ZonalLayerPresent ? {
      title: p11CatalogEntry?.title || "Speaker zone compliance",
      level: "N/A",
      value: null,
      unit: p11CatalogEntry?.unit || "speakers",
      status: "not_applicable",
      note: NO_ZONAL_SPEAKER_LAYER_REASON,
      outsideSpeakers: [],
    } : {
      title: p11CatalogEntry?.title || "Speaker zone compliance",
      level: p11Result.level,
      value: p11Result.indeterminate ? null : p11Result.outsideCount,
      unit: p11CatalogEntry?.unit || "speakers",
      status: p11Result.indeterminate ? "indeterminate" : "ok",
      note: p11Result.indeterminate
        ? "Surround zone geometry unavailable — cannot evaluate speaker placement."
        : p11Result.outsideCount === 0
        ? "All surround, wide and upper speakers are within the recommended RP22 placement zones."
        : `${p11Result.outsideCount} speaker${p11Result.outsideCount > 1 ? "s" : ""} outside the recommended RP22 placement zones.`,
      outsideSpeakers: p11Result.outsideSpeakers,
    };

    // Parse bed count from layout string (5.1, 7.1, 9.1, etc.)
    const parseLayoutBedCount = (layoutStr) => {
      const m = String(layoutStr || "").match(/^(\d+)\./);
      return m ? Number(m[1]) : null;
    };

    // Authoritative layout selector — uses the SAME canonical Dolby layout
    // authority as the general speaker-analysis path (visibleRoles in
    // AppStateProvider): speakerSystem.dolbyLayout / .dolbyPreset, then the
    // standalone dolbyLayout parameter. The previous selector checked
    // .layout / .format / .layoutName, which the app never sets, so bedCount
    // was always null and SBL/SBR were silently dropped from P17 for 9.x
    // layouts. The legacy fields are kept as trailing fallbacks for safety.
    const layoutStr =
      aimState?.speakerSystem?.dolbyLayout ||
      overheadState?.speakerSystem?.dolbyLayout ||
      aimState?.speakerSystem?.dolbyPreset ||
      overheadState?.speakerSystem?.dolbyPreset ||
      dolbyLayout ||
      aimState?.speakerSystem?.layout ||
      overheadState?.speakerSystem?.layout ||
      aimState?.speakerSystem?.format ||
      overheadState?.speakerSystem?.format ||
      aimState?.speakerSystem?.layoutName ||
      overheadState?.speakerSystem?.layoutName ||
      "";

    const bedCount = parseLayoutBedCount(layoutStr);

    // Allowed roles for P17 based on bed count (non-LCR only)
    const allowedP17Roles = new Set();

    // Always allow side surrounds when any surround bed exists
    allowedP17Roles.add("SL");
    allowedP17Roles.add("SR");

    // 7.x and above: allow rear surrounds
    if (bedCount >= 7) {
      allowedP17Roles.add("SBL");
      allowedP17Roles.add("SBR");
    }

    // 9.x and above: allow wides
    if (bedCount >= 9) {
      allowedP17Roles.add("LW");
      allowedP17Roles.add("RW");
    }

    // Also include physically present front wides in the evaluated P17 speaker list,
    // even in layouts where bedCount is below 9 (e.g. 7.1 with wides instead of rears)
    for (const spk of speakersWithResolvedOverheads) {
      if (!hasRealModel(spk)) continue;
      if (!isNum(spk?.position?.x) || !isNum(spk?.position?.y)) continue;
      const r = getCanonicalRole(spk.role);
      if (r === "LW" || r === "RW") {
        allowedP17Roles.add(r);
      }
    }

    // Dynamically include any numbered side-surround roles that actually exist
    // in the drawing with real models (SL2, SR2, SL3, SR3, etc.)
    for (const spk of speakersWithResolvedOverheads) {
      if (!hasRealModel(spk)) continue;
      const r = String(spk.role || "").toUpperCase();
      if (/^SL\d+$/.test(r) || /^SR\d+$/.test(r)) {
        allowedP17Roles.add(r);
      }
    }

    // Overheads are always part of P17 (when present)
    allowedP17Roles.add("TFL");
    allowedP17Roles.add("TFR");
    allowedP17Roles.add("TML");
    allowedP17Roles.add("TMR");
    allowedP17Roles.add("TRL");
    allowedP17Roles.add("TRR");
    allowedP17Roles.add("TBL");
    allowedP17Roles.add("TBR");
    allowedP17Roles.add("TFC");
    allowedP17Roles.add("TBC");
    allowedP17Roles.add("TL");
    allowedP17Roles.add("TR");

    // Compute P17 for all seats (non-LCR HF variance) - PASS allowedP17Roles for layout-based filtering

    const p17Results = computeP17ForAllSeats({
      seats: seatsToEvaluate,
      speakers: speakersWithResolvedOverheads.filter(hasRealModel), // CRITICAL: NO MODEL = NO P17
      mlpPos: mlp,
      getSpeakerModelMeta,
      roomHeightM,
      appState: { ...(aimState || overheadState), getSpeakerVisibility: aimState?.getSpeakerVisibility || overheadState?.getSpeakerVisibility },
      getCanonicalRole,
      allowedP17Roles,
    });

    // ── TEMPORARY DIAGNOSTIC CAPTURE (read-only, no calculation change) ──
    const _diag = {
      projectId: _diagnosticProjectInfo?.id ?? null,
      projectName: _diagnosticProjectInfo?.name ?? null,
      isRspSettled: _diagnosticIsRspSettled,
      engineSpeakersLength: Array.isArray(_diagnosticEngineSpeakers) ? _diagnosticEngineSpeakers.length : null,
      placedSpeakersLength: safeSpeakers.length,
      settledPlacedSpeakersLength: _diagnosticSettledPlacedSpeakersLength,
      visiblePlanSpeakersLength: Array.isArray(visiblePlanSpeakers) ? visiblePlanSpeakers.length : null,
      analysisSpeakersLength: Array.isArray(_diagnosticAnalysisSpeakers) ? _diagnosticAnalysisSpeakers.length : null,
      seatsLength: safeSeats.length,
      rspId: null,
      rspX: null,
      rspY: null,
      rspZ: null,
      placedSpeakersRef: safeSpeakers,
      visiblePlanSpeakersRef: visiblePlanSpeakers,
      analysisSpeakersRef: _diagnosticAnalysisSpeakers,
      speakersWithResolvedOverheadsLength: speakersWithResolvedOverheads.length,
      p5: {},
      p9: {},
      p10: { seats: {} },
      p17: { seats: {} },
      publication: {},
      perSeatKeys: [],
    };
    if (mlp && isNum(mlp.x) && isNum(mlp.y)) {
      _diag.rspX = mlp.x;
      _diag.rspY = mlp.y;
      _diag.rspZ = isNum(mlp.z) ? mlp.z : null;
    }
    // Capture P5 eligible surrounds from speakersWithResolvedOverheads
    {
      const eligible = speakersWithResolvedOverheads
        .filter((s) => isEligibleP5Surround(String(s.role)))
        .filter((s) => isNum(s?.position?.x) && isNum(s?.position?.y));
      _diag.p5.eligibleCount = eligible.length;
      _diag.p5.eligibleRoles = eligible.map((s) => String(s.role));
    }
    // Capture P17 speaker info
    {
      const p17Real = speakersWithResolvedOverheads.filter(hasRealModel);
      _diag.p17.speakersWithResolvedOverheadsLength = speakersWithResolvedOverheads.length;
      _diag.p17.realModelCount = p17Real.length;
      const EXCLUDE_LCR_P17 = new Set(["FL","FC","FR","FCL","FCR"]);
      const p17Spk = p17Real
        .filter((s) => s && s.role && s.model)
        .filter((s) => !EXCLUDE_LCR_P17.has(String(s.role).toUpperCase()))
        .filter((s) => !allowedP17Roles || allowedP17Roles.has(getCanonicalRole(s.role)));
      _diag.p17.p17SpeakersLength = p17Spk.length;
      _diag.p17.p17SpeakerRoles = p17Spk.map((s) => String(s.role));
      // Capture excluded non-LCR speakers with reasons
      const excluded = [];
      for (const s of speakersWithResolvedOverheads) {
        if (!s || !s.role) continue;
        const role = String(s.role).toUpperCase();
        if (EXCLUDE_LCR_P17.has(role)) continue;
        if (role.includes("LFE") || role.includes("SUB")) continue;
        const canon = getCanonicalRole(s.role);
        const allowed = !allowedP17Roles || allowedP17Roles.has(canon);
        const hasModel = hasRealModel(s);
        const posValid = s?.position && isNum(s.position.x) && isNum(s.position.y);
        if (!allowed || !hasModel || !posValid) {
          excluded.push({
            role: String(s.role),
            model: s.model ?? null,
            positionValid: posValid,
            canonicalRole: canon,
            allowedRole: allowed,
            hasRealModel: hasModel,
            exclusionReason: !hasModel ? "no-real-model" : !posValid ? "invalid-position" : !allowed ? "role-not-in-allowedP17Roles" : "unknown",
          });
        }
      }
      _diag.p17.excludedSpeakers = excluded;
    }
    // ── END TEMPORARY DIAGNOSTIC INIT ──

    // Helper to get SPL at seat for a specific role
    const getSplAtSeat = (seatId, role) => {
      if (!seatSplMetrics) return null;
      const metrics = seatSplMetrics.get(seatId);
      if (!metrics || !metrics.spl) return null;
      
      // Check in all categories
      const allSpl = { ...metrics.spl.screen, ...metrics.spl.surrounds, ...metrics.spl.uppers };
      const splObj = allSpl[role];
      return splObj?.value ?? null;
    };

    // Find MLP seat for P16 reference
    const mlpSeat = mlp && isNum(mlp.x) && isNum(mlp.y) ? mlp : null;

    // Compute screenPlaneOffsetM once for all seats (same as seating generation)
    const screenPlaneOffsetM = screen?.mountMode === "floating" ? (Number(screen?.floatDepthM) || 0) : 0;

    for (const seat of seatsToEvaluate) {
      const seatId = seat.id || `seat-${seat.x}-${seat.y}`;
      const metrics = { p1: null, p4: null, p5: null, p6: null, p9: null, p10: null, p16: null, p17: null, p20: null };

      // P1 - Nearest boundary distance (physical walls, not screen plane)
      // Grading authority: gradeP1Distance (canonical P1 level helper).
      // Distance geometry is unchanged — only the inline thresholds are replaced.
      if (isNum(seat.x) && isNum(seat.y)) {
        const yPhysical = seat.y + screenPlaneOffsetM;

        const distLeft = seat.x;
        const distRight = (dimensions?.widthM || 0) - seat.x;
        const distFront = yPhysical;
        const distBack = (dimensions?.lengthM || 0) - yPhysical;

        const p1ValueM = Math.min(distLeft, distRight, distFront, distBack);

        if (isNum(p1ValueM) && p1ValueM >= 0) {
          const p1Graded = gradeP1Distance(p1ValueM);
          // Schema adaptation only — helper remains the grading authority.
          // Established engine contract uses numeric levels (4/3/2/1) + FAIL;
          // helper returns string levels (L4/L3/L2/L1/FAIL).
          const P1_LEVEL_MAP = { L4: 4, L3: 3, L2: 2, L1: 1, FAIL: "FAIL" };

          metrics.p1 = {
            valueM: p1ValueM,
            value: p1Graded.value,
            level: P1_LEVEL_MAP[p1Graded.level] ?? p1Graded.level,
            formatted: p1Graded.formatted,
            status: p1Graded.status,
            applicable: p1Graded.applicable,
            source: p1Graded.source,
          };
        }
      }

      // P4 - Max seat SPL difference between screen speakers
      if (seatSplMetrics) {
        const seatSpl = getSeatSplMetrics(seatSplMetrics, seatId);
        if (seatSpl?.screen) {
          // Shared P4 input authority: the three logical screen channels only, so a
          // dual-centre pair is ONE FC (never FCL/FCR as extra channels) and the
          // centre contributes its own SPL without the flat +4 dB pair allowance,
          // which is a capability allowance, not a propagation difference.
          const lcrSplValues = P4_SCREEN_CHANNELS
            .map(role => p4ChannelSplDb(seatSpl.screen[role]))
            .filter(isNum);
          
          if (lcrSplValues.length >= 2) {
            let maxDelta = 0;
            for (let i = 0; i < lcrSplValues.length; i++) {
              for (let j = i + 1; j < lcrSplValues.length; j++) {
                const delta = Math.abs(lcrSplValues[i] - lcrSplValues[j]);
                if (delta > maxDelta) maxDelta = delta;
              }
            }
            
            if (isNum(maxDelta)) {
              const p4DesignDb = resolveRp22DesignValue(4, maxDelta);
              let level4 = 1;
              if (p4DesignDb <= 2) level4 = 4;
              else if (p4DesignDb <= 4) level4 = 3;
              else if (p4DesignDb <= 6) level4 = 2;

              metrics.p4 = {
                valueDb: p4DesignDb,
                level: level4,
                formatted: `${p4DesignDb} dB`
              };
            }
          }
        }
      }

      // P5 - Max horizontal gap between adjacent surrounds (no wrap, RP22-correct)
      // Uses shared utility: computeSurroundRingGaps + rp22LevelForP5 (single source of truth)
      {
        const p5Result = computeSurroundRingGaps({
          seat,
          speakers: speakersWithResolvedOverheads,
          getCanonicalRole,
        });

        // ── TEMP DIAG: capture P5 for RSP/primary/secondary ──
        if (seat.__isSyntheticMLP || seat.isPrimary || seat.isSecondary) {
          if (!_diag.p5.ringGapsResult) {
            _diag.p5.ringGapsResult = p5Result;
            _diag.p5.worstGapDeg = Number.isFinite(p5Result.worstGapDeg) ? p5Result.worstGapDeg : null;
          }
        }
        // ── END TEMP DIAG ──

        if (Number.isFinite(p5Result.worstGapDeg)) {
          const rawGap = p5Result.worstGapDeg;

          // RP22 requirement: ALWAYS round DOWN (floor)
          const flooredGap = Math.floor(rawGap);

          // Use floored value for BOTH scoring and display
          const levelStr = rp22LevelForP5(flooredGap);
          const level5 = levelStr === '—' ? 1 : Number(levelStr.replace('L', ''));

          metrics.p5 = {
            valueDeg: flooredGap,
            level: level5,
            formatted: `${flooredGap}°`
          };
          // ── TEMP DIAG: capture P5 level ──
          if (!_diag.p5.level) _diag.p5.level = level5;
          // ── END TEMP DIAG ──
        }
      }

      // P6 - Surround SPL consistency, normalised to RSP (MLP seat)
      // Correct formula: max(abs((SPL_i_seat - SPL_i_rsp) - (SPL_j_seat - SPL_j_rsp)))
      if (seatSplMetrics) {
        const seatSpl = getSeatSplMetrics(seatSplMetrics, seatId);
        const rspSpl = getSeatSplMetrics(seatSplMetrics, "mlp") || (
          primarySeats.length > 0
            ? getSeatSplMetrics(
                seatSplMetrics,
                primarySeats[0].id || `seat-${primarySeats[0].x}-${primarySeats[0].y}`
              )
            : null
        );

        // P6 assesses EVERY explicitly installed listener-level surround speaker —
        // the bed-layer sides (including numbered additional pairs SL2/SR2…), the
        // rear pair and the front wides — never a fixed six-role list. Stored role
        // labels resolve through the established canonical role map, so aliases
        // (LS/RS, LR/RR, LRS/RRS, FWL/FWR) match, and two labels for ONE physical
        // position are counted once while genuinely distinct speakers (SL and SL2)
        // stay separate. A speaker contributes only with a finite SPL at BOTH the
        // seat and the RSP — the existing same-speaker RSP normalisation.
        // The P6 mathematics, quantisation and thresholds below are unchanged.
        const seatListeners = seatSpl?.listenerLevelSurrounds || seatSpl?.surrounds;
        const rspListeners  = rspSpl?.listenerLevelSurrounds  || rspSpl?.surrounds;

        if (seatListeners && rspListeners) {
          // ONE P6 authority (canonicalP6Authority): the RSP-normalised relative
          // level spread across the installed listener-level surrounds, computed
          // from the engine's UNCAPPED design levels so no speaker capability
          // limit (P12/P13) can bias this geometry result. The role set, the
          // same-speaker RSP normalisation, the whole-dB design value and the
          // RP22 thresholds are unchanged.
          const p6 = computeP6Authority({ seatListeners, rspListeners });

          if (p6) {
            if (globalThis.__B44_LOGS) {
              console.log('[RP22 P6 normalized]', {
                seatId,
                rolesUsed:        p6.rolesUsed,
                normalizedByRole: p6.normalizedByRole,
                maxDeltaRaw:      p6.maxDeltaRaw,
                p6DesignDb:       p6.valueDb,
                level:            p6.level,
              });
            }

            metrics.p6 = {
              valueDb:          p6.valueDb,
              level:            p6.level,
              formatted:        p6.formatted,
              // Debug payload — raw full-precision preserved for diagnostics
              rolesUsed:        p6.rolesUsed,
              normalizedByRole: p6.normalizedByRole,
              rspByRole:        p6.rspByRole,
              seatByRole:       p6.seatByRole,
              maxDeltaRaw:      p6.maxDeltaRaw,
            };
          }
        }
      }

      // P9 - Maximum vertical angle between adjacent upper speakers
      const upperSpeakers = getUpperSpeakersForSeat(seat, safeSpeakers, getCanonicalRole);

      // ── TEMP DIAG: capture P9 upper entries for RSP/primary/secondary ──
      if (seat.__isSyntheticMLP || seat.isPrimary || seat.isSecondary) {
        if (!_diag.p9.upperEntries) {
          const upperRoleSet = new Set(['TFL','TFR','TML','TMR','TBL','TBR','TRL','TRR','TL','TR']);
          _diag.p9.upperEntries = safeSpeakers
            .filter((spk) => upperRoleSet.has(getCanonicalRole(spk?.role)))
            .map((spk) => {
              const pos = spk?.position;
              const role = getCanonicalRole(spk?.role);
              const accepted = upperSpeakers.some((us) => us.role === role);
              return {
                role,
                x: pos?.x,
                y: pos?.y,
                z: pos?.z,
                accepted,
              };
            });
          _diag.p9.upperSpeakersLength = upperSpeakers.length;
        }
      }
      // ── END TEMP DIAG ──

      if (!overheadLayerPresent) {
        // No overhead / height speakers: P9 does not apply. Published as N/A so it
        // is excluded from the design rating, from the compliance counts and from
        // report readiness instead of reading as a missing assessment.
        metrics.p9 = buildOverheadNotApplicableMetric();
      } else if (upperSpeakers.length >= 2) {
        const result = computeUpperVerticalAnglesForSeat(seat, upperSpeakers, roomCenterX);
        const { maxVerticalGapDeg, gaps, worstGap, rowElevations } = result;
        
        if (new Set(rowElevations.map((row) => row.rowName)).size === 1) {
          // A single overhead row has no adjacent row spacing to assess.
          metrics.p9 = {
            ...buildOverheadNotApplicableMetric(),
            note: "Not applicable — one overhead row has no adjacent-row spacing to assess.",
          };
        } else if (isNum(maxVerticalGapDeg)) {
          let level9 = 1;
          if (maxVerticalGapDeg <= 50) level9 = 4;
          else if (maxVerticalGapDeg <= 60) level9 = 3;
          else if (maxVerticalGapDeg <= 80) level9 = 2;
          
          metrics.p9 = {
            value: maxVerticalGapDeg,
            formatted: `${maxVerticalGapDeg.toFixed(1)}°`,
            level: level9,
            details: {
              gaps,
              worst: worstGap,
              rowElevations,
            },
          };
          // ── TEMP DIAG: capture P9 result ──
          if (!_diag.p9.maxVerticalGapDeg) {
            _diag.p9.maxVerticalGapDeg = maxVerticalGapDeg;
            _diag.p9.level = level9;
          }
          // ── END TEMP DIAG ──
        }
      }

      // P10 – Maximum SPL difference between upper speakers, normalised to RSP
      // Canonical RP22: each upper channel is normalised against that same channel
      // at the effective RSP before computing the spread.
      // Upper channels: TFL, TFR, TML, TMR, TRL, TRR
      {
        let p10Result = null;
        let _diagSeatUppers = null;
        let _diagRspUppers = null;

        if (seatSplMetrics) {
          const seatSpl = getSeatSplMetrics(seatSplMetrics, seatId);
          // RSP resolution — same authority as P6 (synthetic "mlp" seat, then primary seat fallback)
          const rspSpl = getSeatSplMetrics(seatSplMetrics, "mlp") || (
            primarySeats.length > 0
              ? getSeatSplMetrics(
                  seatSplMetrics,
                  primarySeats[0].id || `seat-${primarySeats[0].x}-${primarySeats[0].y}`
                )
              : null
          );

          p10Result = computeP10RspNormalisedSpread(
            seatSpl?.uppers,
            rspSpl?.uppers
          );
          _diagSeatUppers = seatSpl?.uppers || null;
          _diagRspUppers = rspSpl?.uppers || null;
        }

        if (!overheadLayerPresent) {
          // No overhead / height speakers: P10 does not apply. This is N/A by
          // design, not "insufficient data" — the distinction matters, because an
          // absent layer must never read as an incomplete assessment.
          metrics.p10 = buildOverheadNotApplicableMetric();
        } else if (distinctOverheadRowCount < 2) {
          // One overhead row (normally two speakers): P10 has no upper-row level
          // spread to assess. N/A by design — distinct from "insufficient data",
          // which only applies when P10 is assessable (two or more rows) but the
          // SPL spread cannot be calculated.
          metrics.p10 = buildSingleOverheadRowNotApplicableMetric();
        } else if (p10Result) {
          metrics.p10 = {
            value: p10Result.deltaRounded,
            formatted: p10Result.formatted,
            level: p10Result.level,
          };
          // ── TEMP DIAG: capture P10 result ──
          _diag.p10.seats[seatId] = {
            seatUppersKeys: _diagSeatUppers ? Object.keys(_diagSeatUppers) : [],
            rspUppersKeys: _diagRspUppers ? Object.keys(_diagRspUppers) : [],
            seatUppers: _diagSeatUppers ? Object.fromEntries(
              Object.entries(_diagSeatUppers).map(([k, v]) => [k, v?.value ?? null])
            ) : {},
            rspUppers: _diagRspUppers ? Object.fromEntries(
              Object.entries(_diagRspUppers).map(([k, v]) => [k, v?.value ?? null])
            ) : {},
            normalisedDeltas: p10Result.normalisedDeltas,
            result: p10Result,
            level: p10Result.level,
          };
          if (!_diag.p10.level) _diag.p10.level = p10Result.level;
          // ── END TEMP DIAG ──
        } else {
          // Less than 2 valid normalised upper SPL values: P10 is applicable but
          // cannot be calculated. The display reads "N/A"; level "—" is retained
          // internally as the insufficient-data signal for validation/diagnostics.
          metrics.p10 = {
            value: null,
            formatted: 'N/A',
            level: '—',
          };
          // ── TEMP DIAG: capture P10 null result ──
          _diag.p10.seats[seatId] = {
            seatUppersKeys: _diagSeatUppers ? Object.keys(_diagSeatUppers) : [],
            rspUppersKeys: _diagRspUppers ? Object.keys(_diagRspUppers) : [],
            seatUppers: _diagSeatUppers ? Object.fromEntries(
              Object.entries(_diagSeatUppers).map(([k, v]) => [k, v?.value ?? null])
            ) : {},
            rspUppers: _diagRspUppers ? Object.fromEntries(
              Object.entries(_diagRspUppers).map(([k, v]) => [k, v?.value ?? null])
            ) : {},
            normalisedDeltas: null,
            result: null,
            level: '—',
            nullReason: 'computeP10RspNormalisedSpread returned null (< 2 valid channels)',
          };
          // ── END TEMP DIAG ──
        }
      }

      // P16 – LCR horizontal off-axis HF loss (RP22 Param 16)
      {
        const lcrAimMode = aimState?.lcrAimMode || overheadState?.lcrAimMode || 'flat';
        const p16 = computeP16ForSeat(seat, safeSpeakers.filter(hasRealModel), getSpeakerModelMeta, mlp, lcrAimMode);

        if (p16) {
          // Add note if any LCR is beyond 55°
          let hudLabel = p16.hudLabel;
          if (p16.p16BeyondLcrLimit) {
            hudLabel = `${p16.hudLabel} (>55° off-axis – fail)`;
          }

          metrics.p16 = {
            ...p16,
            hudLabel,
          };
        } else {
          metrics.p16 = {
            value: null,
            formatted: "—",
            hudLabel: null,
            level: "—",
          };
        }
      }

      // P17 – Non-LCR (surrounds/wides/overheads) HF off-axis variance
      {
        const seatId = seat.id || `seat-${seat.x}-${seat.y}`;
        const p17Data = p17Results[seatId];

        // ── TEMP DIAG: capture P17 result for RSP/primary/secondary ──
        if (seat.__isSyntheticMLP || seat.isPrimary || seat.isSecondary) {
          _diag.p17.seats[seatId] = p17Data;
        }
        // ── END TEMP DIAG ──

        // P17 DESIGN GUIDE: the seat's grade is the coverage-window result the
        // engine produced. Built in one place (buildP17SeatMetric.js) so the window
        // basis stays identical on every surface. No cap, no raw-deviation score.
        const p17Metric = buildP17SeatMetric(p17Data);
        // ── TEMP DIAG: capture P17 level ──
        if (!_diag.p17.level) _diag.p17.level = p17Metric.level;
        // ── END TEMP DIAG ──
        metrics.p17 = p17Metric;
      }

      // P20 — Seat-to-seat bass consistency below transition frequency
      //   Source: per-seat smoothed bass curves vs RSP from current bass engine.
      //   The locked RSP seat (and the synthetic "mlp") carry the worst-seat
      //   summary so the existing panel "Achieved (RSP):" line surfaces the
      //   room-level result. Other real seats carry their own per-seat deviation.
      if (bassP20) {
        const isRspSeat =
          (rspSeatIdForBass != null && String(seat.id) === String(rspSeatIdForBass)) ||
          !!seat.__isSyntheticMLP;
        if (isRspSeat) {
          const worstDev = bassP20.worstSeatDeviationDb;
          const worstLvl = bassP20.worstSeatLevel; // 4/3/2/1
          const worstDbTxt = `Worst: ${formatP20Deviation(worstDev)}${bassP20.isSingleSeat ? ' (single seat)' : (bassP20.worstSeatId ? ` (${bassP20.worstSeatId})` : '')}`;
          metrics.p20 = {
            valueDb: worstDev,
            level: worstLvl,
            formatted: worstDbTxt,
            worstSeatId: bassP20.worstSeatId,
            worstSeatDeviationDb: worstDev,
            worstSeatLevel: worstLvl,
            isSingleSeat: !!bassP20.isSingleSeat,
            transitionHz: bassP20.transitionHz,
            note: bassP20.note,
          };
        } else {
          const perSeat = bassP20.perSeat.find((s) => String(s.seatId) === String(seat.id));
          if (perSeat) {
            metrics.p20 = {
              valueDb: perSeat.deviationDb,
              level: perSeat.level,
              formatted: formatP20Deviation(perSeat.deviationDb),
              transitionHz: bassP20.transitionHz,
              note: bassP20.note,
            };
          }
        }
      }
      // else: metrics.p20 stays null → existing "Not Calculated" fallback
      
      seatMetrics.set(seatId, metrics);
    }

    // Build perSeatRp22 - reusable structure for all consumers
    // seatsToEvaluate includes real seats + synthetic "mlp" RSP point for headline lookup
    const perSeatRp22 = {};
    for (const seat of seatsToEvaluate) {
      const seatId = seat.id || `seat-${seat.x}-${seat.y}`;
      const metrics = seatMetrics.get(seatId) || {};
      
      perSeatRp22[seatId] = {
        seatId,
        isPrimary: seat.isPrimary || false,
        isSecondary: seat.isSecondary || false,
        rp22: {}
      };

      // Map p9 -> parameter 9, p10 -> parameter 10, etc.
      if (metrics.p1) perSeatRp22[seatId].rp22[1] = metrics.p1;
      if (metrics.p4) perSeatRp22[seatId].rp22[4] = metrics.p4;
      if (metrics.p5) perSeatRp22[seatId].rp22[5] = metrics.p5;
      if (metrics.p6) perSeatRp22[seatId].rp22[6] = metrics.p6;
      if (metrics.p9) perSeatRp22[seatId].rp22[9] = metrics.p9;
      if (metrics.p10) perSeatRp22[seatId].rp22[10] = metrics.p10;
      if (metrics.p16) perSeatRp22[seatId].rp22[16] = metrics.p16;
      if (metrics.p17) perSeatRp22[seatId].rp22[17] = metrics.p17;
      if (metrics.p20) perSeatRp22[seatId].rp22[20] = metrics.p20;
    }

    // ── TEMP DIAG: capture publication for RSP + one primary + one secondary ──
    {
      _diag.perSeatKeys = Object.keys(perSeatRp22);
      const captureSeat = (sid) => {
        if (sid && perSeatRp22[sid]) {
          _diag.publication[sid] = {
            perSeatRp22_p5: perSeatRp22[sid].rp22?.[5] ?? null,
            perSeatRp22_p9: perSeatRp22[sid].rp22?.[9] ?? null,
            perSeatRp22_p10: perSeatRp22[sid].rp22?.[10] ?? null,
            perSeatRp22_p17: perSeatRp22[sid].rp22?.[17] ?? null,
          };
        }
      };
      captureSeat("mlp");
      const firstPrimary = seatsWithRoles.find((s) => s.isPrimary);
      const firstSecondary = seatsWithRoles.find((s) => s.isSecondary);
      if (firstPrimary) captureSeat(firstPrimary.id || `seat-${firstPrimary.x}-${firstPrimary.y}`);
      if (firstSecondary) captureSeat(firstSecondary.id || `seat-${firstSecondary.x}-${firstSecondary.y}`);
    }
    // ── END TEMP DIAG ──

    // Build perSeatRp23 - RP23 horizontal viewing angle for each seat
    // Use the SAME calculation as buildSeatHudSnapshot to ensure consistency
    const perSeatRp23 = {};
    
    for (const seat of seatsWithRoles) {
      const seatId = seat.id || `seat-${seat.x}-${seat.y}`;
      
      // RP23 horizontal viewing angle — same authoritative inputs as ViewingAnglePanel:
      //   screen width  → resolveVisibleScreenWidthInches(screen) (TV-preset-aware)
      //   screen plane  → screenFrontPlaneM parameter (live, same as P3/LCR overlay)
      //   viewer Y      → seat.y (per-seat; engine remains per-seat, not RSP-only)
      const screenWidthInches = resolveVisibleScreenWidthInches(screen);
      const screenWidthM = Number.isFinite(Number(screenWidthInches)) && screenWidthInches > 0
        ? screenWidthInches * 0.0254
        : 0;
      const screenPlaneY = Number.isFinite(Number(screenFrontPlaneM)) ? Number(screenFrontPlaneM) : null;
      const seatY = Number.isFinite(Number(seat.y)) ? Number(seat.y) : null;

      if (screenPlaneY === null || seatY === null) {
        perSeatRp23[seatId] = { angleDeg: null, displayDeg: null, level: null, formatted: '—' };
        continue;
      }

      const distanceToScreenM = Math.abs(seatY - screenPlaneY);

      if (distanceToScreenM > 0.1 && screenWidthM > 0) {
        // Calculate horizontal viewing angle (RP23)
        const rp23AngleRad = 2 * Math.atan((screenWidthM / 2) / distanceToScreenM);
        
        // Convert radians to degrees (handle both cases)
        const rp23AngleDeg = rp23AngleRad < 6.5 ? (rp23AngleRad * 180 / Math.PI) : rp23AngleRad;
        const rp23DisplayDeg = Math.round(rp23AngleDeg);
        
        const displayDeg = rp23DisplayAngleDeg(rp23AngleDeg);
        const level = rp23LevelForAngleDeg(rp23AngleDeg);

        perSeatRp23[seatId] = {
          angleDeg: rp23AngleDeg,
          displayDeg,
          formatted: displayDeg != null ? `${displayDeg}°` : '—',
          level,
        };
      } else {
        perSeatRp23[seatId] = {
          angleDeg: null,
          displayDeg: null,
          level: null,
          formatted: '—'
        };
      }
    }



    // ── TEMP DIAG: emit the structured diagnostic snapshot (read-only) ──
    logRp22EngineDiagnostic(_diag);
    // ── END TEMP DIAG ──

    return {
      gradedParameters,
      __p18Debug: __p18DebugData,
      // p7Details carries this evaluation's per-side angles only. No geometry is
      // published with the result: the ideal median position has one authority —
      // computeFrontWideZonesStrict, the function the Room Designer's plan draws
      // from and P7 is graded against — and the Visual Report resolves it there, so
      // no second geometry path exists to disagree with it.
      p7Details: (p7Result || {}).perSide,
      param5,
      surroundGaps,
      seatMetrics,
      perSeatRp22, // New: structured per-seat RP22 data
      perSeatRp23, // New: structured per-seat RP23 data
      analysisDetails: {
        hasSecondarySeating: hasSecondarySeating,
        totalSpeakers: safeSpeakers.length,
        totalSeats: safeSeats.length,
        primarySeats: primarySeats.length,
        secondarySeats: secondarySeats.length,
      }
    };
  }, [
    placedSpeakers,
    visiblePlanSpeakers,
    seatingPositions,
    mlpBasis,
    mlpPointOverride?.x,
    mlpPointOverride?.y,
    dimensions?.heightM,
    dimensions?.height,
    dimensions?.lengthM,
    dimensions?.length,
    dimensions?.widthM,
    dimensions?.width,
    seatSplMetrics,
    overheadState?.globalModel,
    overheadState?.frontOverride,
    overheadState?.midOverride,
    overheadState?.rearOverride,
    overheadState?.useFrontGlobal,
    overheadState?.useMidGlobal,
    overheadState?.useRearGlobal,
    overheadState?.aimFrontWidesAtMLP,
    overheadState?.aimSideSurroundsAtMLP,
    overheadState?.aimRearSurroundsAtMLP,
    aimState?.aimFrontWidesAtMLP,
    aimState?.aimSideSurroundsAtMLP,
    aimState?.aimRearSurroundsAtMLP,
    aimState?.lcrAimMode,
    overheadState?.lcrAimMode,
    dolbyLayout,
    screen?.mountMode,
    screen?.floatDepthM,
    screen?.visibleWidthInches,
    screen?.frontPlaneM,
    screenFrontPlaneM,
    seatResponses,
    includeBassAnalysis,
    designEqUsableLfHz,
    designEqSystemLimits.activeSubs,
    bassAnalysisBlocked,
    p12Mode,
    p13Mode,
  ]);

  return { ...memoizedResult, evaluateOverheads };
};