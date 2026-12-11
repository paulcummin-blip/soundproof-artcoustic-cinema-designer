// primaryLedRecipes.js
// ---------------------------------------------------------------------------
// The commissioning recipes confirmed for every layout of the comparison set.
//
// Normal set (applies across the whole comparison set):
//   baseline      the verified effective vector (`saved`), bound by source id,
//                 otherwise the engine's auto-align vector (`auto`)
//   auto          additionally, only where a saved vector was the baseline
//   level-delay   the existing production level/delay search (tuning null) at
//                 the nominal crossover
//   alternate     the baseline vector at the linked alternate crossover, only
//                 when that crossover is legal for the actual speakers
//
// Bank probes are diagnostic constructive trials used by the historical wider
// investigation in two rooms. They are never default DSP settings and are only
// produced when a caller explicitly enables them.
// ---------------------------------------------------------------------------

import { isCrossoverFrequencyAllowed } from "@/components/room/bass/crossoverAuthority";
import { RECIPE_NAME } from "./primaryLedConstants";

/** 100 Hz when the nominal crossover is 80 Hz, otherwise 80 Hz; slopes retained. */
export function alternateCrossover(nominal, limits) {
  if (!nominal || !Number.isFinite(nominal.frequencyHz)) return null;
  const frequencyHz = nominal.frequencyHz === 80 ? 100 : 80;
  if (!isCrossoverFrequencyAllowed(frequencyHz, limits)) return null;
  return { ...nominal, frequencyHz, subwooferFrequencyHz: frequencyHz, linkFrequencies: true };
}

/**
 * @param {object} p
 * @param {boolean} p.hasSavedVector a verified effective vector can be bound
 * @param {boolean} p.alternateAvailable the linked alternate crossover is legal
 * @returns {Array<{name:string, tuning:"saved"|"auto"|"search", crossover:"nominal"|"alternate"}>}
 */
export function buildNormalRecipes({ hasSavedVector, alternateAvailable }) {
  const baseline = hasSavedVector ? RECIPE_NAME.SAVED : RECIPE_NAME.AUTO;
  const recipes = [{ name: baseline, tuning: baseline, crossover: "nominal" }];
  if (hasSavedVector) recipes.push({ name: RECIPE_NAME.AUTO, tuning: "auto", crossover: "nominal" });
  recipes.push({ name: RECIPE_NAME.LEVEL_DELAY, tuning: "search", crossover: "nominal" });
  if (alternateAvailable) recipes.push({ name: RECIPE_NAME.ALTERNATE_CROSSOVER, tuning: baseline, crossover: "alternate" });
  return recipes;
}

/** The four recorded bank probes, each on top of the auto-align vector. */
export function buildProbeRecipes() {
  return [
    { name: RECIPE_NAME.REAR_POLARITY, tuning: "auto", crossover: "nominal", probe: "rear-polarity" },
    { name: RECIPE_NAME.REAR_DELAY, tuning: "auto", crossover: "nominal", probe: "rear-delay" },
    { name: RECIPE_NAME.FRONT_DELAY, tuning: "auto", crossover: "nominal", probe: "front-delay" },
    { name: RECIPE_NAME.REAR_GAIN, tuning: "auto", crossover: "nominal", probe: "rear-gain" },
  ];
}

/**
 * Apply one probe to a copy of the auto vector. Only sources on the affected
 * mounting wall are modified; the real delays start from the auto vector.
 */
export function applyProbe(autoVector, sources, probe, probeDelayMs) {
  return autoVector.map((entry, index) => {
    const rear = Number(sources[index]?.yNorm) >= 0.5;
    const next = { ...entry };
    if (probe === "rear-polarity" && rear) next.polarity = 180;
    else if (probe === "rear-delay" && rear) next.delayMs = (entry.delayMs || 0) + probeDelayMs;
    else if (probe === "front-delay" && !rear) next.delayMs = (entry.delayMs || 0) + probeDelayMs;
    else if (probe === "rear-gain" && rear) next.gainDb = (entry.gainDb || 0) - 3;
    return next;
  });
}

/**
 * Bind a verified effective vector by source id, in candidate source order.
 * @returns {Array|null} null when any source has no saved entry
 */
export function bindSavedVector(saved, sources) {
  if (!Array.isArray(saved) || !saved.length) return null;
  const bound = sources.map((source) => saved.find((entry) => entry?.sourceId === source.sourceId));
  if (!bound.every(Boolean)) return null;
  return bound.map(({ delayMs, gainDb, polarity, phaseControlDeg }) => ({
    delayMs: delayMs || 0,
    gainDb: gainDb || 0,
    polarity: polarity || 0,
    ...(Number.isFinite(phaseControlDeg) ? { phaseControlDeg } : {}),
  }));
}