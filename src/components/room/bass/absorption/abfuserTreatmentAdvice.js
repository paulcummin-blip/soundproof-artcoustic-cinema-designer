// abfuserTreatmentAdvice.js
// ---------------------------------------------------------------------------
// Artcoustic Abfuser data within ADI's acoustic treatment advice (EP-14).
//
// Pure. Reuses, unchanged: the Abfuser product data (adiAbfuserProduct), the ADI
// strategic Abfuser recommendation (adiAbfuserRecommendation) and the included
// quantity authority (abfuserInclusionAuthority). Nothing here adds a product,
// touches pricing, or changes a saved value: the advice is a sentence.
//
// What the published product data supports, and what it does not:
//   - Absorption is published per octave band from 125 Hz (0.26) upward, strong
//     from 500 Hz (0.85+). Below 125 Hz there is NO data, so no bass absorption is
//     claimed or extrapolated, and Abfusers are never presented as bass treatment.
//   - The bass engine takes one average coefficient per room surface. Abfusers
//     cover part of a wall that already has that coefficient, so only the NET gain
//     on the covered area counts (panel area x (published 125 Hz coefficient minus
//     the surface's existing coefficient)); never added on top, never a reduction.
//   - Reverberation: the existing methodology derives no mid/high reverberation
//     time or RP22 level from treatment (P21 early reflections is the designer's
//     assumed level), so none is claimed. The only reverberation effect modelled is
//     the low-frequency one above, through the existing surface coefficients.
// ---------------------------------------------------------------------------

import { ABFUSER_PRODUCT, ABFUSER_BANDS_HZ } from "@/components/utils/adiAbfuserProduct";
import { ABFUSER_STATUS, ABFUSER_FULL_DESIGN_MESSAGE } from "@/components/utils/adiAbfuserRecommendation";

/** The lowest band the manufacturer publishes: the only product data in the bass engine's range. */
export const ABFUSER_LOWEST_PUBLISHED_BAND_HZ = ABFUSER_BANDS_HZ[0];

export const ABFUSER_BASS_CLARIFICATION =
  "Abfusers absorb strongly only from 500 Hz, so they do not replace dedicated bass absorption.";

const ZONES = ["left", "right", "rear"];
const whole = (v) => Math.max(0, Math.floor(Number(v) || 0));

/** Split the included panels over the left wall, right wall and rear wall in the ADI zone proportions. */
export function allocateIncludedByZone(includedQuantity, quantityByZone) {
  const included = whole(includedQuantity);
  const weights = ZONES.map((zone) => whole(quantityByZone?.[zone]));
  const total = weights.reduce((a, b) => a + b, 0);
  const out = { left: 0, right: 0, rear: 0 };
  if (!included || !total) return out;
  const raw = weights.map((w) => (included * w) / total);
  const base = raw.map(Math.floor);
  let remainder = included - base.reduce((a, b) => a + b, 0);
  raw.map((r, i) => ({ i, frac: r - base[i] }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i)
    .forEach(({ i }) => { if (remainder > 0) { base[i] += 1; remainder -= 1; } });
  ZONES.forEach((zone, i) => { out[zone] = base[i]; });
  return out;
}

/**
 * Net increase of each wall's average absorption coefficient caused by the included
 * Abfusers, at the lowest published band. Zero where the wall already absorbs at
 * least as much as the panel does, so existing room absorption is never counted twice.
 * @returns {{left?:number,right?:number,back?:number}}
 */
export function abfuserSurfaceUplift({ includedQuantity, quantityByZone, roomDims, surfaceAbsorption }) {
  const alpha = Number(ABFUSER_PRODUCT.absorption?.[ABFUSER_LOWEST_PUBLISHED_BAND_HZ]);
  const width = Number(roomDims?.widthM);
  const length = Number(roomDims?.lengthM);
  const height = Number(roomDims?.heightM);
  if (![alpha, width, length, height].every((v) => Number.isFinite(v) && v > 0)) return {};
  const panels = allocateIncludedByZone(includedQuantity, quantityByZone);
  const walls = [
    { key: "left", count: panels.left, wallAreaM2: length * height },
    { key: "right", count: panels.right, wallAreaM2: length * height },
    { key: "back", count: panels.rear, wallAreaM2: width * height },
  ];
  const uplift = {};
  for (const { key, count, wallAreaM2 } of walls) {
    const current = Number(surfaceAbsorption?.[key]);
    if (!count || !Number.isFinite(current)) continue;
    const net = Math.max(0, alpha - current);
    const delta = (count * ABFUSER_PRODUCT.areaM2 * net) / wallAreaM2;
    if (delta > 0) uplift[key] = delta;
  }
  return uplift;
}

/** The coefficients with the Abfuser uplift applied (same object when there is none). */
export function applyAbfuserUplift(surfaceAbsorption, uplift) {
  const keys = Object.keys(uplift || {});
  if (!keys.length) return surfaceAbsorption;
  const out = { ...surfaceAbsorption };
  keys.forEach((key) => { out[key] = Math.min(1, Number(out[key]) + uplift[key]); });
  return out;
}

/**
 * The Abfuser suggestion: the existing ADI strategic recommendation, less what the
 * design already includes. Null when nothing is outstanding. A suggestion only; it
 * never adds a product or changes a quantity.
 */
export function buildAbfuserSuggestion({ recommendation, includedQuantity }) {
  const recommended = whole(recommendation?.recommendedQuantity);
  const included = whole(includedQuantity);
  if (recommendation?.status === ABFUSER_STATUS.NOT_CALCULATED || recommended <= 0 || included >= recommended) return null;

  const count = recommended - included;
  const by = recommendation?.quantityByZone || {};
  const places = [];
  if (whole(by.left) + whole(by.right) > 0) places.push("the side-wall first reflections");
  if (whole(by.rear) > 0) places.push("the rear wall");
  const where = places.length ? places.join(" and ") : "the main reflection points";
  const noun = count === 1 ? "Abfuser" : "Abfusers";
  const amount = included > 0 ? `${count} additional ${noun}` : `${count} ${noun}`;
  const full = recommendation?.status === ABFUSER_STATUS.FULL_DESIGN_REQUIRED ? ` ${ABFUSER_FULL_DESIGN_MESSAGE}.` : "";
  return {
    count,
    message: `ADI suggests ${amount} on ${where} to control mid and high-frequency reflections.${full}`,
  };
}

/**
 * The advice shown beneath the Absorption Coefficients panel: the specialist
 * low-frequency absorption advice only. Abfuser quantity and positioning stay in
 * the acoustic treatment section in Options and the technical drawings, so no
 * Abfuser recommendation is shown here. The Abfuser frequency limitation is an
 * Engineering Mode note, shown only when Abfusers are involved in the design.
 */
export function composeTreatmentAdvice({
  lowFrequencyMessage = null, suggestion = null, includedQuantity = 0, engineeringMode = false,
}) {
  const parts = [];
  if (lowFrequencyMessage) parts.push(lowFrequencyMessage);
  if (engineeringMode && (whole(includedQuantity) > 0 || suggestion)) parts.push(ABFUSER_BASS_CLARIFICATION);
  return parts.length ? parts.join(" ") : null;
}