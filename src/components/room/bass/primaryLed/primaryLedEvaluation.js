// primaryLedEvaluation.js
// ---------------------------------------------------------------------------
// Commission ONE physical layout, then assess it.
//
// Reuses the production engine end to end:
//   evaluateStage2Placement            actual product response, centres, power
//   attachCombinedIntegration          LCR + subwoofer complex transfers
//   evaluateStage2ConfirmationWithTuning   canonical EQ pool, selection and
//                                       authority (P14/P18/P19/P20)
// then reads the genuine post-EQ occupied-seat curves of that same combined
// confirmation. It invents no acoustics, runs no second EQ pass and never
// lets the occupied-seat target drive EQ.
//
// Runs in a worker or on the main thread: it is a pure function of its inputs.
// ---------------------------------------------------------------------------

import {
  evaluateStage2Placement,
  evaluateStage2ConfirmationWithTuning,
} from "@/components/room/bass/stage2/stage2CanonicalEvaluation";
import { attachCombinedIntegration } from "@/components/room/bass/improveBassV2/coordinatedCandidateEvaluation";
import { assessOccupiedSeats } from "./occupiedSeatAssessment";
import { summariseRow } from "./primaryLedSelector";
import { applyProbe, bindSavedVector } from "./primaryLedRecipes";

const formalOf = (conf) => ({
  p14Db: conf.p14AchievedDb ?? null,
  p14Level: conf.p14AchievedLevel ?? null,
  p18Hz: conf.achievedP18Hz ?? null,
  p18Level: conf.p18AchievedLevel ?? null,
  p19Db: conf.achievedP19VariationDb ?? null,
  p19Level: conf.achievedP19Level ?? null,
  p20Db: conf.achievedP20VariationDb ?? null,
  p20Level: conf.achievedP20Level ?? null,
});

/**
 * Resolve the tuning vector a recipe asks for.
 * @returns {{ ok:boolean, tuning?:Array|null }} tuning null requests a search
 */
function resolveTuning(recipe, raw, layout, run) {
  if (recipe.tuning === "search") return { ok: true, tuning: null };
  if (recipe.tuning === "auto") {
    return {
      ok: true,
      tuning: recipe.probe
        ? applyProbe(raw.autoAlignTuning, layout.sources, recipe.probe, run.probeDelayMs || 0)
        : raw.autoAlignTuning,
    };
  }
  const saved = bindSavedVector(run.savedEffectiveTuning, layout.sources);
  return saved ? { ok: true, tuning: saved } : { ok: false };
}

/**
 * @param {object} p
 * @param {object} p.layout  admitted layout (bound sources, wall references)
 * @param {object} p.run     frozen run context (see primaryLedCommissioning)
 * @param {Array}  p.recipes recipe specs to confirm for this layout
 * @param {boolean} [p.includeCurves]
 * @returns {{status:"assessed"|"rejected"|"incomplete", reason?:string, rows:Array}}
 */
export function evaluateLayoutRows({ layout, run, recipes, includeCurves = false }) {
  const first = layout.sources[0];
  let raw;
  try {
    raw = evaluateStage2Placement({
      finalist: { id: layout.key, familyId: layout.familyId, sources: layout.sources },
      roomDims: run.roomDims,
      rspPosition: run.rspPosition,
      seatingPositions: run.seatingPositions,
      selectedSubModel: first.model,
      amplifierPowerPerSubW: run.amplifierPowerPerSubW,
      subwooferBottomHeightM: first.bottomHeightM,
    });
  } catch (error) {
    return { status: "incomplete", reason: "placement-failed", rows: [] };
  }
  if (!raw) return { status: "incomplete", reason: "placement-unavailable", rows: [] };
  if (raw.physicalRejection) return { status: "rejected", reason: raw.physicalRejection.reason, rows: [] };

  const integrated = attachCombinedIntegration(raw, {
    roomDims: run.roomDims,
    seatingPositions: run.seatingPositions,
    rspPosition: run.rspPosition,
    speakerSources: run.integration.speakerSources,
    crossover: run.integration.crossover,
    physics: run.integration.physics,
  });
  if (!integrated) return { status: "incomplete", reason: "combined-evidence-unavailable", rows: [] };

  const centres = integrated.sources.map((s) => ({ x: s.x, y: s.y, z: s.z }));
  const rows = [];
  for (const recipe of recipes) {
    const resolved = resolveTuning(recipe, integrated, layout, run);
    if (!resolved.ok) continue;
    const crossover = recipe.crossover === "alternate" ? run.integration.alternateCrossover : run.integration.crossover;
    if (!crossover) continue;
    let conf = null;
    try {
      conf = evaluateStage2ConfirmationWithTuning(integrated, {
        tuning: resolved.tuning,
        tuningVariant: "level-delay",
        crossover,
        ...run.operating,
        correctabilityAssessment: run.correctabilityAssessment ?? null,
      });
    } catch (error) {
      return { status: "incomplete", reason: "confirmation-failed", rows };
    }
    const assessment = assessOccupiedSeats({ confirmation: conf, seats: run.seats, includeCurves });
    rows.push(summariseRow({
      layoutKey: layout.key,
      layoutId: layout.id,
      familyId: layout.familyId,
      recipeName: recipe.name,
      incumbent: layout.incumbent === true,
      refined: layout.refined === true,
      assessment,
      ineligibleReason: assessment.eligible ? null : assessment.reason,
      formal: conf ? formalOf(conf) : null,
      cabinetCentres: centres,
      sourceIds: layout.sources.map((s) => s.sourceId),
      appliedTuning: conf?.appliedTuning ?? null,
      crossover,
    }));
  }
  return { status: "assessed", rows };
}