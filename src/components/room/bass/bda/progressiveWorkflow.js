// progressiveWorkflow.js
// ---------------------------------------------------------------------------
// Presentation rules for the three sequential Subwoofer Design sections:
//
//   1. Subwoofer Layout     — choose the arrangement (ADI Stage 1)
//   2. Subwoofer Selection  — products, output target and configuration
//   3. Bass Performance     — the achievable RP22 result, optimised by ADI
//
// ADI optimisation is not a fourth step: it runs inside Bass Performance.
//
// Pure and display-only. It reads the installed subwoofers and the saved
// optimisation evidence and arranges a one-line summary for each section. It
// calculates nothing, changes no recommendation, ranking, threshold, grading,
// saved selection or optimiser behaviour, and never triggers an assessment.
// ---------------------------------------------------------------------------

import { OPTIMISER_PLAN_STATUS } from "../optimiserPlan/optimiserPlanConstants.js";

// Subwoofer model labels are their uppercase keys (SUB3-12), which is also the
// canonical display helper's fallback for a model outside the registry. Kept
// local so this presentation module stays dependency-free and directly testable.
function modelLabel(model) {
  return String(model || "").trim().toUpperCase();
}

export const SECTION = Object.freeze({
  LAYOUT: "layout",
  SELECTION: "selection",
  PERFORMANCE: "performance",
});

export const SECTION_STATE = Object.freeze({
  /** Waiting for the input the section depends on. */
  LOCKED: "locked",
  /** Available, not yet complete. */
  ACTIVE: "active",
  /** Complete: the section's own outcome exists and can be reopened. */
  COMPLETE: "complete",
});

export function enabledInstances(instances) {
  return (Array.isArray(instances) ? instances : []).filter((instance) => instance && instance.enabled !== false);
}

/** A layout exists once at least one subwoofer is installed (ADI or manual). */
export function hasInstalledLayout(instances) {
  return enabledInstances(instances).length > 0;
}

/**
 * Products are selected when every installed subwoofer has a model. A layout
 * applied before a model is chosen is a valid, incomplete design — not an error.
 */
export function productsSelected(instances) {
  const enabled = enabledInstances(instances);
  return enabled.length > 0 && enabled.every((instance) => String(instance?.model || "").trim().length > 0);
}

/**
 * The state of each section for the installed design. Dependent sections are
 * locked until the input they need exists, so a designer is never invited into
 * a step that cannot yet do anything. A manually established layout unlocks the
 * dependent sections exactly like an applied ADI layout.
 */
export function resolveSectionStates({ instances } = {}) {
  const installed = hasInstalledLayout(instances);
  const products = productsSelected(instances);
  return {
    [SECTION.LAYOUT]: installed ? SECTION_STATE.COMPLETE : SECTION_STATE.ACTIVE,
    [SECTION.SELECTION]: !installed
      ? SECTION_STATE.LOCKED
      : products ? SECTION_STATE.COMPLETE : SECTION_STATE.ACTIVE,
    // The live room response depends on geometry alone, so Bass Performance
    // opens as soon as valid subwoofer locations exist — independently of
    // product selection or a completed RP22 calculation.
    [SECTION.PERFORMANCE]: installed ? SECTION_STATE.ACTIVE : SECTION_STATE.LOCKED,
  };
}

const plural = (count) => `${count} subwoofer${count === 1 ? "" : "s"}`;

/** "2 subwoofers · Front and rear placement" — null when nothing is installed. */
export function describeLayout(instances) {
  const enabled = enabledInstances(instances);
  if (!enabled.length) return null;
  const groupOf = (instance) => instance?.group || instance?.legacyGroup;
  const rear = enabled.filter((instance) => groupOf(instance) === "rear").length;
  const side = enabled.filter((instance) => ["left", "right"].includes(groupOf(instance))).length;
  const front = enabled.length - rear - side;
  let placement;
  if (side > 0 && front === 0 && rear === 0) placement = "Side wall placement";
  else if (side > 0) placement = "Wall placement";
  else if (rear === 0) placement = "Front wall placement";
  else if (front === 0) placement = "Rear wall placement";
  else placement = "Front and rear placement";
  return `${plural(enabled.length)} · ${placement}`;
}

/** "2 × SUB3-12", or "2 × SUB3-12 + 1 × SUB2-12" for a mixed system. */
export function describeSelection(instances) {
  const modelled = enabledInstances(instances).filter((instance) => String(instance?.model || "").trim());
  if (!modelled.length) return null;
  const counts = new Map();
  for (const instance of modelled) {
    const label = modelLabel(instance.model);
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .map(([label, count]) => `${count} × ${label}`)
    .join(" + ");
}

/** Whether the saved optimisation's recommended calibration is applied to the design. */
export function isOptimisationApplied(planView) {
  return planView?.decisionApplied === true
    || planView?.appliedVerified === true
    || (Array.isArray(planView?.appliedLeverKeys) && planView.appliedLeverKeys.length > 0);
}

/**
 * The one-line statement of what ADI has done, and whether what is shown is
 * predicted performance or settings already applied to the design.
 *
 * @returns {{ headline: string, detail: string, applied: boolean }}
 */
export function describeOptimisation({ planStatus = null, applied = false, running = false } = {}) {
  if (running) {
    return { headline: "ADI is optimising this design", detail: "The optimised prediction is being calculated.", applied: false };
  }
  switch (planStatus) {
    case OPTIMISER_PLAN_STATUS.CURRENT:
      return applied
        ? { headline: "Optimised by ADI", detail: "Calibration settings applied to this design.", applied: true }
        : {
          headline: "Optimised by ADI",
          detail: "Predicted optimised performance. The recommended calibration is not applied to this design.",
          applied: false,
        };
    case OPTIMISER_PLAN_STATUS.NO_USEFUL_IMPROVEMENT:
      return { headline: "Optimised by ADI", detail: "No calibration change improved this design.", applied: false };
    case OPTIMISER_PLAN_STATUS.NON_ACTIONABLE_WINNER:
      return {
        headline: "Optimised by ADI",
        detail: "The best acoustic result needs a different subwoofer position.",
        applied: false,
      };
    case OPTIMISER_PLAN_STATUS.FAILED:
    case OPTIMISER_PLAN_STATUS.INCOMPLETE:
      return {
        headline: "ADI optimisation incomplete",
        detail: "The assessment did not complete. ADI retries automatically.",
        applied: false,
      };
    default:
      return {
        headline: "ADI optimises this design automatically",
        detail: "The optimised prediction appears here once the subwoofers are selected.",
        applied: false,
      };
  }
}