// Shared Seat HUD snapshot builder - single source of truth for per-seat metrics
// Used by both Seat HUD (hover) and RP22 Report (all seats)
// 
// CRITICAL: This file is a PURE COPY of RoomVisualisation's tooltipData builder
// Any changes to the HUD must be reflected here to keep both in sync

import { getSeatSplMetrics } from '@/components/utils/spl/centralSplEngine';
import { computeP6Authority } from '@/components/utils/rp22/canonicalP6Authority';
import { p4ScreenChannelDeltaDb } from '@/components/utils/rp22/p4ScreenChannelAuthority';
import { getSpeakerModelMeta } from '@/components/models/speakers/registry';
import { 
  metricP1_nearestWallM, 
  rp22LevelForP1, 
  rp22LevelForP4,
} from '@/components/utils/seatMetrics';
import { safeYawToMLP } from '@/components/room/rv/RenderPrimitives';
import { computeSurroundRingGaps, rp22LevelForP5 } from '@/components/utils/p5SurroundGaps';
import { getSpeakerVisibilityFor } from '@/components/AppStateProvider';
import { rp23DisplayAngleDeg, rp23LevelForAngleDeg } from '@/components/utils/viewingAngleUtils';
import { RP22_SEAT_PARAMETERS, createEmptySeatRp22Metrics } from '@/components/utils/rp22ParameterPresentation';
import { attachAuthoritativeP19ToSeatSnapshot, attachAuthoritativeP20ToSeatSnapshot } from '@/components/room/seatHudPresentation';
import { countDistinctOverheadRows, SINGLE_OVERHEAD_ROW_REASON } from '@/components/utils/rp22/overheadLayerAuthority';
import { applyLiveGeometryToSnapshot } from '@/components/utils/liveSeatGeometry';

// Helper for safe number extraction
const finite = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const hasXY = (s) =>
  s?.position &&
  Number.isFinite(s.position.x) &&
  Number.isFinite(s.position.y);

const hasRealModel = (s) => {
  const ms = String(s?.model ?? "").trim().toLowerCase();
  return !!ms && ms !== "off" && ms !== "none";
};

const notCalculatedHud = () => ({
  value: null,
  formatted: "Not Calculated",
  hudLabel: "Not Calculated",
  level: "—",
});

// Angle display helpers - whole degrees only (floor), no decimals
const floorDeg = (deg) => {
  if (deg === null || deg === undefined) return null;
  const n = Number(deg);
  return Number.isFinite(n) ? Math.floor(n) : null;
};

const fmtDeg = (deg) => {
  const n = floorDeg(deg);
  return n !== null ? `${n}°` : '—';
};

// Safe role canonicalization
const getCanonicalRole = (role) => {
  const map = { SL:'SL',LS:'SL', SR:'SR',RS:'SR', SBL:'SBL',SBR:'SBR', LW:'LW',RW:'RW', FL:'FL',L:'FL', FC:'FC',C:'FC', FR:'FR',R:'FR' };
  const r = String(role || '').toUpperCase();
  return map[r] || r;
};

// Helper: convert full included angle to half-angle (±off-axis), rounded up
const halfDispersionDeg = (fullDeg) => {
  if (!Number.isFinite(fullDeg)) return null;
  return Math.ceil(fullDeg / 2);
};

// 3D vector helpers for overhead aim-at-MLP logic
const rad2deg = (r) => (r * 180) / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const v3 = (x, y, z) => ({ x, y, z });
const v3sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const v3len = (a) => Math.sqrt(a.x*a.x + a.y*a.y + a.z*a.z);
const v3norm = (a) => {
  const L = v3len(a);
  return L > 1e-9 ? v3(a.x / L, a.y / L, a.z / L) : v3(0, 0, 0);
};
const v3dot = (a, b) => a.x*b.x + a.y*b.y + a.z*b.z;
// angle between vectors in degrees (0..180)
const angleBetweenDeg = (a, b) => {
  const na = v3norm(a);
  const nb = v3norm(b);
  const d = clamp(v3dot(na, nb), -1, 1);
  return rad2deg(Math.acos(d));
};

/**
 * Build complete Seat HUD snapshot (matches RoomVisualisation tooltipData exactly)
 * 
 * @param {Object} params
 * @param {Object} params.seat - Seat object { id, x, y, z, isPrimary }
 * @param {Array} params.placedSpeakers - All speakers in the room
 * @param {number} params.widthM - Room width in meters
 * @param {number} params.lengthM - Room length in meters
 * @param {number} params.heightM - Room height in meters
 * @param {number} params.screenFrontPlaneM - Screen front plane Y coordinate
 * @param {Object} params.screen - Screen config { visibleWidthInches, ... }
 * @param {Object} params.mlp - MLP point { x, y, z }
 * @param {Map} params.allSeatSplMetrics - Pre-computed SPL metrics for all seats
 * @param {boolean} params.aimAtMLP - LCR aiming toggle
 * @param {boolean} params.aimFrontWidesAtMLP - Front wide aiming toggle
 * @param {boolean} params.aimSideSurroundsAtMLP - Side surround aiming toggle
 * @param {boolean} params.aimRearSurroundsAtMLP - Rear surround aiming toggle
 * @param {Object} params.lcrAngleInfo - Pre-computed LCR angles { L, R }
 * @param {Object} params.analysisResult - Global RP22 analysis result
 * @param {Array} params.seatingPositions - All seats (for P1 centerline check)
 * @param {Object} params.splConfig - SPL config { globalPowerW, radiationMode, ... }
 * @returns {Object} Complete HUD snapshot matching tooltipData structure
 */
export function buildSeatHudSnapshot({
  seat,
  placedSpeakers = [],
  widthM,
  lengthM,
  heightM,
  screenFrontPlaneM,
  screen = {},
  mlp,
  allSeatSplMetrics,
  aimAtMLP = false,
  aimFrontWidesAtMLP = false,
  aimSideSurroundsAtMLP = false,
  aimRearSurroundsAtMLP = false,
  lcrAngleInfo = { L: 0, R: 0 },
  analysisResult = {},
  seatingPositions = [],
  splConfig = {},
  sevenBedMode = '',
  dolbyLayout = '5.1',
  overlaysForRendering = {},
  officialP19Result = null,
  perSeatP19Results = [],
  perSeatP20Results = [],
  // Live drag preview: { speakers, getCanonicalRole, getSpeakerModelMeta, mlp, lcrAimMode, roomCenterX }.
  // Null when no loudspeaker is being dragged.
  liveGeometry = null,
}) {
  if (!seat) return null;

  // Extract seat coordinates
  const seatX = finite(seat?.x ?? seat?.position?.x, 0);
  const seatY = finite(seat?.y ?? seat?.position?.y, 0);
  const seatZ = finite(seat?.z, 1.2);

  // Room dimensions with fallbacks
  const roomWidth = finite(widthM, 4.5);
  const roomLength = finite(lengthM, 6.0);
  const roomHeight = finite(heightM, 2.4);
  const halfW = roomWidth / 2;

  // Distance to screen (from screen plane)
  const distanceToScreen = Math.abs(seatY - screenFrontPlaneM);

  // Distance to MLP
  let distanceToMLP = null;
  if (mlp && Number.isFinite(mlp.x) && Number.isFinite(mlp.y)) {
    const dx = seatX - mlp.x;
    const dy = seatY - mlp.y;
    distanceToMLP = Math.hypot(dx, dy);
  }

  // RP23 horizontal viewing angle
  let rp23AngleDeg = null;
  let rp23Level = null;
  let rp23DisplayDeg = null;
  if (screen?.visibleWidthInches && distanceToScreen > 0.1) {
    const screenWidthM = (screen.visibleWidthInches * 0.0254) || 0;
    if (screenWidthM > 0) {
      rp23AngleDeg = 2 * Math.atan((screenWidthM / 2) / distanceToScreen) * (180 / Math.PI);
      rp23DisplayDeg = rp23DisplayAngleDeg(rp23AngleDeg);
      rp23Level = rp23LevelForAngleDeg(rp23AngleDeg) || 'FAIL';
    }
  }

  // Compute directional arrows and distance to nearest wall
  const distLeft = seatX;
  const distRight = roomWidth - seatX;
  const xNearest = Math.min(distLeft, distRight);
  // Plain text-presentation arrows (no emoji), so they render thin and monochrome in the HUD text colour.
  const xArrow = distLeft <= distRight ? '\u2190' : '\u2192';
  const yArrow = '\u2191';
  
  // Build base tooltip data
  const data = {
    seatId: seat.id || 'Seat',
    isPrimary: seat.isPrimary || false,
    position: `(${xArrow} ${xNearest.toFixed(2)} m, ${yArrow} ${seatY.toFixed(2)} m)`,
    distanceToScreen: Number.isFinite(distanceToScreen) ? `${distanceToScreen.toFixed(2)}m` : '—',
    distanceToMLP: Number.isFinite(distanceToMLP) ? `${distanceToMLP.toFixed(2)}m` : '—',
    // Canonical metres for presentation in the project's measurement unit. The
    // text fields above stay as-is (cached/consumed elsewhere); display code
    // formats these numbers instead so the unit is never baked into a cache.
    positionM: { sideWallM: xNearest, sideArrow: xArrow, frontWallM: seatY, frontArrow: yArrow },
    distanceToScreenM: Number.isFinite(distanceToScreen) ? distanceToScreen : null,
    distanceToMLPM: Number.isFinite(distanceToMLP) ? distanceToMLP : null,
    rp23: {
      angleDeg: rp23AngleDeg,
      displayDeg: rp23DisplayDeg, // Floored integer
      level: rp23Level,
      formatted: Number.isFinite(rp23DisplayDeg) ? `${rp23DisplayDeg}°` : '—',
    }
  };

  // Initialise every canonical seat-scoped parameter so missing values are never omitted.
  data.rp22 = createEmptySeatRp22Metrics();

  const engineSeatId = seat.id || `seat-${seatX}-${seatY}`;
  const engineSeatRp22 = analysisResult?.perSeatRp22?.[engineSeatId]?.rp22 || null;

  if (engineSeatRp22) {
    RP22_SEAT_PARAMETERS.forEach(({ number }) => {
      const metric = engineSeatRp22?.[number];
      if (metric) data.rp22[`p${number}`] = metric;
    });
  }

  // RP23 — prefer settled engine authority (analysisResult.perSeatRp23) to avoid
  // transient publication during RSP geometry settling. Falls back to the inline
  // calculation above when the engine result is unavailable.
  const engineRp23 = analysisResult?.perSeatRp23?.[engineSeatId];
  if (engineRp23 && (engineRp23.angleDeg != null || engineRp23.formatted != null)) {
    data.rp23 = {
      angleDeg: engineRp23.angleDeg,
      displayDeg: engineRp23.displayDeg,
      level: engineRp23.level,
      formatted: engineRp23.formatted,
    };
  }

  // Detect if overheads exist (for P9/P10 applicability)
  const hasOverheads = placedSpeakers.some(s => {
    const r = getCanonicalRole(s.role);
    return r.startsWith('T'); // TFL, TFR, TML, etc
  });

  if (data.rp22.p9?.details?.gaps?.length) {
    const lines = data.rp22.p9.details.gaps.map(
      g => `${g.pair} ${g.deg.toFixed(0)}°`
    );

    const worst = data.rp22.p9.details.worst;
    const rowElevations = Array.isArray(data.rp22.p9.details.rowElevations)
      ? data.rp22.p9.details.rowElevations
      : [];
    const frontRow = rowElevations.find(r => r?.rowName === 'front');
    const midRow = rowElevations.find(r => r?.rowName === 'mid');
    const rearRow = rowElevations.find(r => r?.rowName === 'rear');
    const rspY = Number.isFinite(mlp?.y) ? mlp.y.toFixed(2) : '—';
    const geometryText = [
      `seatY=${Number.isFinite(seatY) ? seatY.toFixed(2) : '—'}`,
      `rspY=${rspY}`,
      `F=${Number.isFinite(frontRow?.avgY) ? frontRow.avgY.toFixed(2) : '—'}`,
      `M=${Number.isFinite(midRow?.avgY) ? midRow.avgY.toFixed(2) : '—'}`,
      `R=${Number.isFinite(rearRow?.avgY) ? rearRow.avgY.toFixed(2) : '—'}`
    ].join(' | ');

    data.rp22.p9.debugText = worst
      ? `${lines.join(', ')} (worst: ${worst.deg.toFixed(0)}°) | ${geometryText}`
      : `${lines.join(', ')} | ${geometryText}`;
  }

  // P9: Set N/A if no overheads
  if (!engineSeatRp22?.[9] && !hasOverheads && !data.rp22.p9.value) {
    data.rp22.p9 = {
      value: null,
      formatted: 'N/A',
      level: 'N/A',
      status: 'not_applicable',
    };
  }

  // ALWAYS compute P16 locally using LIVE plan-view yaw logic (matches icon rotation)
  if (!engineSeatRp22?.[16]) {
    const lcrRoles = new Set(['FL', 'FC', 'FR', 'L', 'C', 'R']);

    const lcrSpeakers = (placedSpeakers || []).filter(sp => {
      const canon = getCanonicalRole(sp.role);
      return lcrRoles.has(canon) && sp.position;
    });

    if (lcrSpeakers.length > 0) {
      const perSpeaker = [];
      let worstLossLabel = null;
      let worstLevel = 'L4';
      let worstRole = null;
      let worstAngleDeg = null;

      for (const sp of lcrSpeakers) {
        const canon = getCanonicalRole(sp.role);
        const pos = sp.position;

        // Direction from speaker to THIS seat (use SAME convention as icon yaw)
        const dirDeg = safeYawToMLP(pos, { x: seatX, y: seatY });

        // Aim calculation (match renderSpeakers exactly)
        let aimDeg = 0;
        if (aimAtMLP) {
          if (canon === 'FL') aimDeg = lcrAngleInfo.L || 0;
          else if (canon === 'FR') aimDeg = lcrAngleInfo.R || 0;
          else aimDeg = 0; // FC is always 0
        } else {
          aimDeg = 0;
        }

        // Off-axis = shortest arc between aim direction and seat direction
        let offAxisRaw = dirDeg - aimDeg;
        while (offAxisRaw > 180) offAxisRaw -= 360;
        while (offAxisRaw < -180) offAxisRaw += 360;
        const offAxisDeg = Math.abs(offAxisRaw);
        const offAxisFloor = Math.floor(offAxisDeg);

        // Dispersion windows (HALF the stored values, rounded up)
        const meta = getSpeakerModelMeta(sp.model);
        const disp = meta?.dispersion?.horizontal;

        const w1 = Number.isFinite(disp?.minus1p5dB) ? Math.ceil(disp.minus1p5dB / 2) : null;
        const w3 = Number.isFinite(disp?.minus3dB) ? Math.ceil(disp.minus3dB / 2) : null;
        const w5 = Number.isFinite(disp?.minus5dB) ? Math.ceil(disp.minus5dB / 2) : null;

        // Threshold-based step classification: L4/L2/L1/FAIL only (NO L3)
        let lossLabel = 'FAIL';
        let levelStr = 'FAIL';

        if (Number.isFinite(w1) && Number.isFinite(w3) && Number.isFinite(w5)) {
          if (offAxisFloor <= w1) {
            lossLabel = '≤1.5 dB';
            levelStr = 'L4';
          } else if (offAxisFloor <= w3) {
            lossLabel = '≤3.0 dB';
            levelStr = 'L2';
          } else if (offAxisFloor <= w5) {
            lossLabel = '≤5.0 dB';
            levelStr = 'L1';
          } else {
            lossLabel = 'FAIL';
            levelStr = 'FAIL';
          }
        } else {
          // Fallback to generic thresholds
          if (offAxisFloor <= 28) {
            lossLabel = '≤1.5 dB';
            levelStr = 'L4';
          } else if (offAxisFloor <= 41) {
            lossLabel = '≤3.0 dB';
            levelStr = 'L2';
          } else if (offAxisFloor <= 55) {
            lossLabel = '≤5.0 dB';
            levelStr = 'L1';
          } else {
            lossLabel = 'FAIL';
            levelStr = 'FAIL';
          }
        }

        perSpeaker.push({
          role: canon,
          angleDeg: offAxisFloor,
          rawAngleDeg: offAxisDeg,
          lossLabel,
          level: levelStr,
        });

        // Worst = FAIL worst, then L1 > L2 > L4, then highest angle
        const levelRank = { 'FAIL': 0, 'L1': 1, 'L2': 2, 'L4': 4 };
        const currRank = (levelRank[levelStr] != null) ? levelRank[levelStr] : 0;
        const worstRank = (levelRank[worstLevel] != null) ? levelRank[worstLevel] : 4;

        const currentWorstAngle = Number.isFinite(worstAngleDeg) ? worstAngleDeg : -Infinity;

        if (currRank < worstRank || (currRank === worstRank && offAxisFloor > currentWorstAngle)) {
          worstLevel = levelStr;
          worstLossLabel = lossLabel;
          worstRole = canon;
          worstAngleDeg = offAxisFloor;
        }
      }

      // P16 MUST BE N/A UNTIL REAL FL/FC/FR SPEAKERS EXIST (NO GHOSTS)
      const _p16Candidates = (placedSpeakers || [])
        .filter(hasXY)
        .filter(hasRealModel);

      const _p16HasFL = _p16Candidates.some(s => getCanonicalRole(s.role) === "FL");
      const _p16HasFC = _p16Candidates.some(s => getCanonicalRole(s.role) === "FC");
      const _p16HasFR = _p16Candidates.some(s => getCanonicalRole(s.role) === "FR");

      if (!(_p16HasFL && _p16HasFC && _p16HasFR)) {
        data.rp22.p16 = {
          ...notCalculatedHud(),
          perSpeaker: [],
          worstRole: null,
          worstAngleDeg: null,
          worstLossLabel: null,
        };
      } else {
        data.rp22.p16 = {
          value: null, // No numeric value, only step labels
          formatted: worstRole && Number.isFinite(worstAngleDeg) ? `${worstRole} ${worstAngleDeg}°` : '—',
          hudLabel: worstRole && Number.isFinite(worstAngleDeg) ? `${worstRole} ${worstAngleDeg}°` : '—',
          level: worstLevel || '—', // "FAIL" or "L4"/"L2"/"L1"
          perSpeaker,
          worstRole,
          worstAngleDeg,
          worstLossLabel,
        };
      }
    }
  }

  // P17 — engine (computeP17ForAllSeats) is the SOLE P17 authority.
  // No local fallback: an absolute off-axis bucket is a different metric and must
  // not coexist as an alternative scoring authority. When the engine has not
  // published P17, show a neutral unavailable state with no achieved level.
  if (!engineSeatRp22?.[17]) {
    data.rp22.p17 = {
      ...notCalculatedHud(),
      windows: null,
      evidenceType: "missing",
      cause: "missing_evidence",
      perSpeaker: [],
      worstRole: null,
      worstAngleDeg: null,
      worstLossDb: null,
      worstGroup: null,
      p17HasNaAngles: false,
    };
  }

  // NEW: Use centralized SPL calculation (single source of truth)
  const seatSplData = getSeatSplMetrics(allSeatSplMetrics, seat.id);
  
  data.splAtSeat = {
    lcr: seatSplData?.screen || {},
    surrounds: seatSplData?.surrounds || {},
    overheads: seatSplData?.uppers || {},
  };

  // P10 — engine (computeP10RspNormalisedSpread) is the SOLE P10 authority.
  // No local fallback: a raw max-min spread is a different metric (not
  // RSP-normalised) and must not coexist as an alternative scoring authority.
  // When the engine has not published P10, show a neutral uncalculated state
  // with no achieved level. P10 is genuinely not applicable when no overhead
  // speakers exist.
  if (!engineSeatRp22?.[10]) {
    if (!hasOverheads) {
      data.rp22.p10 = {
        value: null,
        formatted: 'N/A',
        level: 'N/A',
        status: 'not_applicable',
      };
    } else if (countDistinctOverheadRows(placedSpeakers) < 2) {
      // One overhead row (normally two speakers): P10 is N/A — no upper-row
      // level spread to assess. Displays as "N/A"; the reason is kept on
      // `note` for diagnostics only. Matches the engine's single-row rule so
      // the HUD never shows "not calculated" for a genuinely N/A case.
      data.rp22.p10 = {
        value: null,
        formatted: 'N/A',
        level: 'N/A',
        status: 'not_applicable',
        applicable: false,
        note: SINGLE_OVERHEAD_ROW_REASON,
      };
    } else {
      data.rp22.p10 = {
        ...notCalculatedHud(),
      };
    }
  }

  // SPL meta: power + radiation mode for HUD caption
  data.splAtSeatMeta = {
    powerW: splConfig?.globalPowerW ?? 100,
    radiationMode: splConfig?.radiationMode ?? 'half-space',
  };

  // Helper: check if speaker has valid position
  const hasPos = s => s?.position && Number.isFinite(s.position.x) && Number.isFinite(s.position.y);

  // Role sets
  const screenRoles = new Set(['FL','FC','FR']);
  const surroundRoles = new Set(['SL','SR','SBL','SBR','LW','RW']);

  // Filter placed speakers by category (only those with valid positions)
  const placed = Array.isArray(placedSpeakers) ? placedSpeakers.filter(hasPos) : [];
  const placedLCR = placed.filter(s => screenRoles.has(getCanonicalRole(s.role)));
  const placedSur = placed.filter(s => surroundRoles.has(getCanonicalRole(s.role)));

  const seatPos = { x: seatX, y: seatY, z: seatZ };

  // --- Compute P1: Nearest boundary distance ---
  if (!engineSeatRp22?.[1] && Number.isFinite(seatX) && Number.isFinite(seatY)) {
    const isCenterlineX = seatX < 0 || (
      Array.isArray(seatingPositions) && 
      seatingPositions.some(s => Number(s?.x) < 0)
    );

    const xLeftWall = isCenterlineX 
      ? Math.max(0, Math.min(roomWidth, halfW + seatX))
      : Math.max(0, Math.min(roomWidth, seatX));

    const yFromScreenPlane = Math.max(0, seatY);

    const p1ValueM = metricP1_nearestWallM({
      xLeftWall,
      yFromScreenPlane,
      widthM: roomWidth,
      lengthM: roomLength,
      screenFrontPlaneM,
    });

    if (Number.isFinite(p1ValueM)) {
      data.rp22.p1 = {
        valueM: p1ValueM,
        level: rp22LevelForP1(p1ValueM),
        formatted: `${p1ValueM.toFixed(2)}m`
      };
    }
  }

  // --- Compute P4: Max SPL difference between screen speakers ---
  // Shared P4 input authority: the three logical screen channels only (a
  // dual-centre pair is ONE FC, never FCL/FCR as extra channels), and the centre
  // contributes its own SPL without the flat dual-centre arrangement allowance,
  // which is a capability allowance and not a seat-to-seat propagation difference.
  if (!engineSeatRp22?.[4]) {
    const valueDb = p4ScreenChannelDeltaDb(seatSplData?.screen);

    if (Number.isFinite(valueDb)) {
      data.rp22.p4 = {
        valueDb,
        level: rp22LevelForP4(valueDb),
        formatted: `${floorDeg(valueDb) || 0} dB`
      };
    } else {
      data.rp22.p4 = {
        ...notCalculatedHud(),
      };
    }
  }

  // --- P5: engine is the single source of truth ---
  if (!engineSeatRp22?.[5]) {
    data.rp22.p5 = {
      ...notCalculatedHud(),
    };
  }

  // --- P6: Surround SPL delta (requires ≥2 surrounds) ---
  const engineP6 = engineSeatRp22?.[6];

  if (engineP6 && Number.isFinite(engineP6.valueDb)) {
    // Use engine result only if it contains a real numeric value
    data.rp22.p6 = engineP6;
  } else {
    // Fallback when the engine has not published P6 for this seat: the SAME
    // canonical P6 authority the engine uses — the RSP-normalised relative level
    // spread across the installed listener-level surrounds, from uncapped design
    // levels. This was previously an absolute seat-only spread over the six-role
    // `surrounds` category, which was a second P6 semantic that disagreed with
    // the published result (and omitted numbered additional pairs such as SL2).
    const rspSeatSpl = getSeatSplMetrics(allSeatSplMetrics, 'mlp');
    const canonicalP6 = computeP6Authority({
      seatListeners: seatSplData?.listenerLevelSurrounds || seatSplData?.surrounds || null,
      rspListeners: rspSeatSpl?.listenerLevelSurrounds || rspSeatSpl?.surrounds || null,
    });

    if (canonicalP6) {
      data.rp22.p6 = {
        valueDb: canonicalP6.valueDb,
        valueDbFloor: canonicalP6.valueDb,
        level: canonicalP6.levelLabel,
        formatted: canonicalP6.formatted,
      };
    } else {
      data.rp22.p6 = {
        ...notCalculatedHud(),
      };
    }
  }

  // Legacy bridge
  data.p1NearestM = data.rp22.p1.valueM;

  // A loudspeaker is being dragged: the geometric angles are read from the live
  // position and every other acoustic result waits for the released position.
  if (liveGeometry) applyLiveGeometryToSnapshot(data, { seat: { ...seat, x: seatX, y: seatY, z: seatZ }, live: liveGeometry });

  const isRspPosition = Number.isFinite(mlp?.x) && Number.isFinite(mlp?.y)
    && Math.hypot(seatX - mlp.x, seatY - mlp.y) <= 0.05;
  const withP19 = attachAuthoritativeP19ToSeatSnapshot(data, engineSeatId, isRspPosition, officialP19Result, perSeatP19Results);
  return attachAuthoritativeP20ToSeatSnapshot(withP19, engineSeatId, perSeatP20Results);
}