/**
 * liveSeatGeometry.js
 *
 * LIVE GEOMETRIC FEEDBACK FOR THE SEAT HUD WHILE A LOUDSPEAKER IS BEING DRAGGED.
 *
 * Three seat parameters are pure geometry — the angle between loudspeakers as
 * the seat sees them — so they can be read directly from the temporary drag
 * position without running the acoustic engine:
 *
 *   P5   widest horizontal gap between adjacent surrounds / wides
 *   P9   widest vertical gap between adjacent overhead rows
 *   P16  LCR off-axis angle and its high-frequency step
 *
 * These use the very same primitives, thresholds and rounding as the engine
 * (useRP22AnalysisEngine), so the figure shown while moving is the figure the
 * engine publishes for the same geometry once the speaker is released.
 *
 * Everything else (levels, SPL, P4, P6, P10, P17 …) depends on the full
 * acoustic calculation. While a drag is in progress those are NOT shown from
 * the previous saved geometry: they read "On release" and the engine
 * re-assesses them from the committed position.
 *
 * Pure: no React, no state, no persistence, no calculation scheduling.
 */

import { computeSurroundRingGaps, rp22LevelForP5 } from "@/components/utils/p5SurroundGaps";
import { getUpperSpeakersForSeat, computeUpperVerticalAnglesForSeat } from "@/components/utils/rp22UpperSeatMetrics";
import { computeP16ForSeat } from "@/components/utils/rp22HfOffAxis";
import { buildOverheadNotApplicableMetric, hasOverheadLayer } from "@/components/utils/rp22/overheadLayerAuthority";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

const hasRealModel = (s) => {
  const ms = String(s?.model ?? "").trim().toLowerCase();
  return !!ms && ms !== "off" && ms !== "none";
};

/** The parameters whose value is read from the live geometry. */
export const LIVE_GEOMETRY_PARAMETERS = Object.freeze(["p5", "p9", "p16"]);

/** Parameters that never depend on where a loudspeaker is, so the drag cannot make them stale. */
export const GEOMETRY_INDEPENDENT_PARAMETERS = Object.freeze(["p1", "p19", "p20"]);

/** P5 — identical to the engine: worst adjacent gap, floored, graded on the floored value. */
export function liveP5(seat, speakers, getCanonicalRole) {
  const result = computeSurroundRingGaps({ seat, speakers, getCanonicalRole });
  if (!isNum(result?.worstGapDeg)) return null;
  const flooredGap = Math.floor(result.worstGapDeg);
  const levelStr = rp22LevelForP5(flooredGap);
  const level = levelStr === "—" ? 1 : Number(levelStr.replace("L", ""));
  return { valueDeg: flooredGap, level, formatted: `${flooredGap}°` };
}

/** P9 — identical to the engine, including the not-applicable cases. */
export function liveP9(seat, speakers, getCanonicalRole, roomCenterX) {
  if (!hasOverheadLayer(speakers)) return buildOverheadNotApplicableMetric();
  const upper = getUpperSpeakersForSeat(seat, speakers, getCanonicalRole);
  if (upper.length < 2) return null;

  const { maxVerticalGapDeg, gaps, worstGap, rowElevations } = computeUpperVerticalAnglesForSeat(seat, upper, roomCenterX);
  if (new Set(rowElevations.map((row) => row.rowName)).size === 1) {
    return {
      ...buildOverheadNotApplicableMetric(),
      note: "Not applicable — one overhead row has no adjacent-row spacing to assess.",
    };
  }
  if (!isNum(maxVerticalGapDeg)) return null;

  let level = 1;
  if (maxVerticalGapDeg <= 50) level = 4;
  else if (maxVerticalGapDeg <= 60) level = 3;
  else if (maxVerticalGapDeg <= 80) level = 2;
  return {
    value: maxVerticalGapDeg,
    formatted: `${maxVerticalGapDeg.toFixed(1)}°`,
    level,
    details: { gaps, worst: worstGap, rowElevations },
  };
}

/** P16 — identical to the engine: LCR off-axis angle against the RSP reference. */
export function liveP16(seat, speakers, getSpeakerModelMeta, mlp, lcrAimMode) {
  const p16 = computeP16ForSeat(seat, speakers.filter(hasRealModel), getSpeakerModelMeta, mlp, lcrAimMode);
  if (!p16) return null;
  const hudLabel = p16.p16BeyondLcrLimit ? `${p16.hudLabel} (>55° off-axis – fail)` : p16.hudLabel;
  return { ...p16, hudLabel };
}

/**
 * The live geometric metrics for one seat.
 *
 * @param {Object} input
 * @param {Object} input.seat — the pinned or hovered seat (the angle reference)
 * @param {Object} input.live — { speakers, getCanonicalRole, getSpeakerModelMeta, mlp, lcrAimMode, roomCenterX }
 * @returns {{p5: Object|null, p9: Object|null, p16: Object|null}}
 */
export function computeLiveGeometryMetrics({ seat, live }) {
  const speakers = Array.isArray(live?.speakers) ? live.speakers : [];
  if (!seat || speakers.length === 0) return { p5: null, p9: null, p16: null };
  const { getCanonicalRole, getSpeakerModelMeta, mlp = null, lcrAimMode = "flat", roomCenterX = 0 } = live;
  return {
    p5: liveP5(seat, speakers, getCanonicalRole),
    p9: liveP9(seat, speakers, getCanonicalRole, roomCenterX),
    p16: liveP16(seat, speakers, getSpeakerModelMeta, mlp, lcrAimMode),
  };
}

const ON_RELEASE = Object.freeze({ value: null, formatted: "On release", hudLabel: "On release", level: "—", status: "live_preview" });
const NOT_AVAILABLE = Object.freeze({ value: null, formatted: "—", level: "—" });

/**
 * Apply the live geometry to a seat HUD snapshot, in place on the copy given.
 * Geometric parameters show the live value; seat-boundary and bass parameters
 * are unchanged; every other parameter is withheld until the engine has
 * assessed the released position.
 */
export function applyLiveGeometryToSnapshot(data, { seat, live }) {
  const metrics = computeLiveGeometryMetrics({ seat, live });
  const rp22 = { ...(data.rp22 || {}) };

  for (const key of new Set([...Object.keys(rp22), ...LIVE_GEOMETRY_PARAMETERS])) {
    if (GEOMETRY_INDEPENDENT_PARAMETERS.includes(key)) continue;
    rp22[key] = LIVE_GEOMETRY_PARAMETERS.includes(key) ? (metrics[key] || { ...NOT_AVAILABLE }) : { ...ON_RELEASE };
  }

  data.rp22 = rp22;
  data.splAtSeat = { lcr: {}, surrounds: {}, overheads: {} };
  data.liveGeometryPreview = true;
  return data;
}