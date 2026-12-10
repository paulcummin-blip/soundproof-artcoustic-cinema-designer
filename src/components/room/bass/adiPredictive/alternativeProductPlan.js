// alternativeProductPlan.js — ADI Stage C pure ordering of predictive work.
//
// Priority (the first two are the existing P14 family sweep and are not planned here):
//   1. current product, selected objective          (foreground)
//   2. current product, remaining objectives         (existing target bank)
//   3. other relevant Artcoustic subwoofers, selected objective
//   4. a bounded set of remaining product x objective combinations
//
// Nothing here calculates, selects a product or moves a subwoofer. It only says
// which (model, objective) results are worth preparing next and in what order.

import { orderBackgroundTargets } from "../p14TargetPriorityOrder";

export const MAX_EXTRA_OBJECTIVES_PER_MODEL = 2;
export const FOOTPRINT_TOLERANCE_MM = 1;

/**
 * Relevant alternatives: other subwoofer models whose cabinet fits inside the
 * footprint the current positions were validated for (an unchanged position can
 * then never violate wall or neighbour clearance). Larger cabinets are not
 * prepared in advance; they calculate on selection against their own clearance.
 * Nearest in rated continuous output first, so the most plausible swap leads.
 */
export function selectAlternativeModels({ currentModelKeys, candidates }) {
  const current = new Set((currentModelKeys || []).map((key) => String(key).toLowerCase()));
  if (current.size !== 1) return []; // mixed-model layouts have no single "other product" to compare
  const [currentKey] = [...current];
  const list = Array.isArray(candidates) ? candidates : [];
  const base = list.find((model) => String(model.key).toLowerCase() === currentKey);
  if (!base) return [];
  const fits = (model) => Number(model.widthMm) <= Number(base.widthMm) + FOOTPRINT_TOLERANCE_MM
    && Number(model.depthMm) <= Number(base.depthMm) + FOOTPRINT_TOLERANCE_MM;
  const baseOutput = Number(base.continuousSplDb);
  return list
    .filter((model) => String(model.key).toLowerCase() !== currentKey && fits(model))
    .sort((a, b) => Math.abs(Number(a.continuousSplDb) - baseOutput) - Math.abs(Number(b.continuousSplDb) - baseOutput)
      || String(a.key).localeCompare(String(b.key)))
    .map((model) => model.key);
}

/**
 * @returns {Array<{ id, modelKey, targetKey, phase }>} ordered jobs
 */
export function buildAlternativePlan({ alternativeModelKeys, foregroundTargetKey, allTargets, maxExtraObjectives = MAX_EXTRA_OBJECTIVES_PER_MODEL }) {
  const models = Array.isArray(alternativeModelKeys) ? alternativeModelKeys : [];
  if (!models.length || !foregroundTargetKey) return [];
  const jobs = [];
  const make = (modelKey, targetKey, phase) => ({ id: `${modelKey}::${targetKey}`, modelKey, targetKey, phase });
  // Phase 3 — every relevant model at the selected objective.
  models.forEach((modelKey) => jobs.push(make(modelKey, foregroundTargetKey, 3)));
  // Phase 4 — a bounded number of the next-most-useful objectives, interleaved by
  // rank so no single model monopolises the queue.
  const nextTargets = orderBackgroundTargets(allTargets, foregroundTargetKey).slice(0, Math.max(0, maxExtraObjectives));
  nextTargets.forEach((target) => models.forEach((modelKey) => jobs.push(make(modelKey, target.key, 4))));
  return jobs;
}

/** The designer picked (or is about to pick) a result: run it next. */
export function promoteAlternativeJob(queue, { modelKey, targetKey }) {
  const list = Array.isArray(queue) ? queue : [];
  const index = list.findIndex((job) => String(job.modelKey).toLowerCase() === String(modelKey).toLowerCase() && job.targetKey === targetKey);
  if (index <= 0) return list.slice();
  return [list[index], ...list.slice(0, index), ...list.slice(index + 1)];
}

/** Drop jobs whose result is already prepared or already in flight. */
export const pendingAlternativeJobs = (queue, isPrepared) => (Array.isArray(queue) ? queue : []).filter((job) => !isPrepared(job));