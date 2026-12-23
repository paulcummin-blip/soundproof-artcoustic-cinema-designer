// placementAssessment.js
// ADI-POS-01B. Grades one speaker arrangement with the EXISTING RP22 authorities,
// in the same way useRP22AnalysisEngine calls them, for the parameters a surround
// or overhead position can change: P5, P6, P7, P9, P10, P11, P13 and P17.
//
// No formula, threshold or rounding rule is defined here. Parity with the live
// engine is protected by test/adi-pos01b-initial-placement.test.mjs.
// Pure: no React, no state, no writes, no bass work, no provider call.

import { getSpeakerModelMeta } from "@/components/models/speakers/registry";
import { evaluateFrontWideDeviation } from "@/components/hooks/useRP22AnalysisEngine";
import { canonicalSplRole } from "@/components/hooks/useAllSeatSplMetrics";
import { computeAllSeatSplMetrics } from "@/components/utils/spl/centralSplEngine";
import { resolveSpeakerSplMeta } from "@/components/utils/spl/speakerSplMeta";
import { computeSurroundRingGaps, rp22LevelForP5 } from "@/components/utils/p5SurroundGaps";
import { computeP6Authority } from "@/components/utils/rp22/canonicalP6Authority";
import { computeUpperVerticalAnglesForSeat, getUpperSpeakersForSeat } from "@/components/utils/rp22UpperSeatMetrics";
import { levelP9_forGapDeg } from "@/components/utils/rp22/seatMetrics";
import { computeP10RspNormalisedSpread } from "@/components/utils/rp22/p10RspNormalisation";
import { countDistinctOverheadRows } from "@/components/utils/rp22/overheadLayerAuthority";
import { computeP11Compliance } from "@/components/utils/rp22/computeP11Compliance";
import { computeP17ForAllSeats } from "@/components/utils/rp22HfOffAxis";
import { resolveRp22DesignValue } from "@/components/utils/rp22/resolveRp22DesignValue";
import { resolveParamThresholds } from "@/components/report/technical/roomParameterLevelAuthority";

const upper = (role) => String(role || "").toUpperCase();
const isScreen = (s) => /^(FL|FC|FR|FCL|FCR|L|C|R)$/.test(upper(s?.role));
const installed = (s) => !!s?.model && !/^(off|none)$/i.test(String(s.model).trim());
const levelNumber = (level) => {
  const n = typeof level === "number" ? level : Number(String(level ?? "").replace("L", ""));
  return Number.isFinite(n) && String(level ?? "") !== "" ? n : null;
};

function p13Level(rspSpl, mode) {
  const values = [...Object.values(rspSpl?.surrounds || {}), ...Object.values(rspSpl?.uppers || {})]
    .map((e) => e?.value).filter(Number.isFinite);
  if (!values.length) return null;
  const spl = resolveRp22DesignValue(13, Math.min(...values));
  const t = resolveParamThresholds({ id: 13 }, null, mode, null);
  return spl >= t.L4 ? 4 : spl >= t.L3 ? 3 : spl >= t.L2 ? 2 : spl >= t.L1 ? 1 : 0;
}

/**
 * @param {Array}  speakers full speaker list, including the screen speakers
 * @param {object} ctx { dims, rsp, seats, aimState, splConfig, getEffectiveSplInputs }
 * @returns {{ room: object, seats: Object<string, object>, outside: string[] }}
 *   Numeric levels. A parameter that does not apply is absent. Seat 'mlp' is the RSP.
 */
export function assessPlacement(speakers, ctx) {
  const { dims, rsp, seats, aimState, splConfig, getEffectiveSplInputs } = ctx;
  const active = speakers.filter((s) => installed(s) && upper(s.role) !== "LFE"
    && Number.isFinite(s.position?.x) && Number.isFinite(s.position?.y));
  const nonScreen = active.filter((s) => !isScreen(s));

  const spl = computeAllSeatSplMetrics({
    seats, placedSpeakers: nonScreen, mlpPoint: rsp,
    heightM: dims.heightM, widthM: dims.widthM, lengthM: dims.lengthM,
    getCanonicalRole: canonicalSplRole,
    getEffectiveSplInputs: getEffectiveSplInputs || (() => ({ powerW: 100, sensitivity_dB_1w1m: 87 })),
    getModelDimsM: resolveSpeakerSplMeta,
    screenLoss_dB: Number(splConfig?.screenLossDb) || 0,
    eqHeadroom_dB: Number(splConfig?.globalEqHeadroomDb) || 0,
  });
  const rspSpl = spl.get("mlp")?.spl;
  const points = [...seats, { id: "mlp", x: rsp.x, y: rsp.y, z: rsp.z ?? 1.2 }];
  const p17 = computeP17ForAllSeats({
    seats: points, speakers: nonScreen, mlpPos: rsp, getSpeakerModelMeta,
    roomHeightM: dims.heightM, appState: aimState, getCanonicalRole: upper,
  });
  const p11 = computeP11Compliance({
    speakers: active, placedSpeakers: speakers, seatingPositions: seats,
    dimensions: dims, mlpPoint: rsp, getSpeakerModelMeta,
  });
  const rows = countDistinctOverheadRows(active);

  const perSeat = {};
  for (const seat of points) {
    const r = {};
    const gap = computeSurroundRingGaps({ seat, speakers: active, getCanonicalRole: upper }).worstGapDeg;
    if (Number.isFinite(gap)) r.p5 = levelNumber(rp22LevelForP5(Math.floor(gap)));
    const seatSpl = spl.get(seat.id)?.spl;
    const p6 = computeP6Authority({ seatListeners: seatSpl?.listenerLevelSurrounds, rspListeners: rspSpl?.listenerLevelSurrounds });
    if (p6) r.p6 = levelNumber(p6.level);
    if (rows >= 2) {
      const vertical = computeUpperVerticalAnglesForSeat(seat, getUpperSpeakersForSeat(seat, active, upper), dims.widthM / 2).maxVerticalGapDeg;
      if (Number.isFinite(vertical)) r.p9 = levelNumber(levelP9_forGapDeg(vertical));
      const p10 = computeP10RspNormalisedSpread(seatSpl?.uppers, rspSpl?.uppers);
      if (p10) r.p10 = levelNumber(p10.level);
    }
    const coverage = levelNumber(p17[seat.id]?.windowLevel);
    if (coverage) r.p17 = coverage;
    perSeat[seat.id] = r;
  }

  const room = {};
  if (!p11.indeterminate && nonScreen.length) room.p11 = levelNumber(p11.level);
  if (active.some((s) => /^(LW|RW)$/.test(upper(s.role)))) {
    const p7 = levelNumber(evaluateFrontWideDeviation(speakers, seats, "front", rsp, dims, active).level);
    if (p7) room.p7 = p7;
  }
  const p13 = p13Level(rspSpl, splConfig?.p13Mode === "recommended" ? "recommended" : "minimum");
  if (p13 !== null) room.p13 = p13;
  return { room, seats: perSeat, outside: p11.outsideSpeakers.map((s) => upper(s.role)) };
}