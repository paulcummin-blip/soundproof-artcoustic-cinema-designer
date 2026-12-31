// stage1SelectionPresentation.js
// ---------------------------------------------------------------------------
// Presentation rules for the completed subwoofer-layout selection. Pure and
// display-only: it reads which Stage 1 arrangement is installed and arranges a
// compact summary. It calculates nothing, changes no recommendation, ranking,
// threshold or saved selection, and never triggers an assessment.
//
//   valid        the installed layout matches a current Stage 1 arrangement
//   reassessing  ADI is recalculating after a room or seating change
//   reassess     the installed layout is unchanged, but the current assessment no
//                longer contains it (room or seating changed): reassessment needed
//
// A layout that no longer matches the retained selection (the designer moved or
// changed the subwoofers) is not a Stage 1 selection at all: no summary is shown.
// ---------------------------------------------------------------------------

import { presentationStateOf, PRESENTATION_LABEL } from "./stage1PresentationState";

export const SELECTION_STATE = { VALID: "valid", REASSESSING: "reassessing", REASSESS: "reassess" };

/** A stable signature of the enabled subwoofer positions (metres, mm precision). */
export function instancesSignature(instances) {
  return (Array.isArray(instances) ? instances : [])
    .filter((i) => i?.enabled !== false)
    .map((i) => {
      const group = i?.group || i?.legacyGroup || "front";
      return `${group}:${Number(i?.position?.x).toFixed(3)},${Number(i?.position?.y).toFixed(3)}`;
    })
    .sort()
    .join("|");
}

/** What the compact summary retains about the installed, assessed arrangement. */
export function buildSelectionSnapshot(option, candidateCount, signature) {
  if (!option) return null;
  const state = presentationStateOf(option);
  return {
    option,
    quantity: Number(option.quantity),
    familyLabel: option.familyLabel || "",
    assessmentLabel: PRESENTATION_LABEL[state],
    assessmentState: state,
    candidateCount: Number.isFinite(candidateCount) && candidateCount > 0 ? candidateCount : null,
    signature,
  };
}

/**
 * @param {object|null} live      snapshot of the installed arrangement in the current assessment
 * @param {object|null} kept      the last snapshot seen for this design
 * @param {string} signature      signature of the installed subwoofers now
 * @param {boolean} discovering   ADI is currently searching
 * @returns {{state:string, snapshot:object}|null}
 */
export function resolveSelectionSummary({ live, kept, signature, discovering }) {
  if (live && !discovering) return { state: SELECTION_STATE.VALID, snapshot: live };
  const retained = live || (kept && kept.signature === signature ? kept : null);
  if (!retained) return null;
  return { state: discovering ? SELECTION_STATE.REASSESSING : SELECTION_STATE.REASSESS, snapshot: retained };
}

/** The outline is view state, not confirmation or acoustic rank. A planned
 * starting layout is just as eligible for the default highlight as an installed
 * one. Never mark an arbitrary recommendation as selected. */
export function resolveHighlightedLayoutKey(options, selectedKey, isApplied) {
  const ready = (options || []).filter(option => option?.ready && option.evidenceKey);
  return (ready.find(option => option.evidenceKey === selectedKey)
    || ready.find(option => option.isCurrent)
    || ready.find(isApplied))?.evidenceKey ?? null;
}
