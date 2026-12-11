// commissionedAuthority.js
// ---------------------------------------------------------------------------
// Makes the validated Primary-led (commissioned) selection the dealer-facing
// recommendation for the quantity it assessed. Pure and read-only.
//
// The dealer-facing option for each quantity is built from the Stage 1 result's
// pinned recommendation (`recommendationId`). This module changes only WHICH
// finalist is pinned, on a copy of the Stage 1 state, and only when the
// commissioned verdict is complete and current. Everything the card then shows
// (coordinates, response graph, qualification verdict, Apply) is still read from
// that finalist's own keyed Stage 1 evidence by the existing selection code, so
// badge, text, graph and Apply always agree. Nothing is recalculated, no Stage 1
// cache or saved evidence is written, and no RP22 grade or threshold changes.
//
// A commissioned layout is adopted only when its own evidence is presentable:
//   - the verdict is for this Stage 1 run (same fingerprint) and has a selection,
//   - it is a front/rear arrangement held among the retained finalists with
//     verified evidence,
//   - it never replaces an arrangement that qualifies with one that does not,
//     and is never adopted when its own qualification could not be assessed.
// Otherwise the existing recommendation stands and the reason is returned.
//
// The commissioned verdict is memory-only and is not retained for a restored
// design, so a restored design shows its saved recommendation until Stage 1 next
// recalculates; saved evidence restoration is unchanged.
// ---------------------------------------------------------------------------

import { PRIMARY_LED_STATUS } from "./primaryLedStore";
import { OUTCOME } from "./primaryLedConstants";
import { QUALIFICATION_STATUS } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { verifiedFinalist } from "@/components/room/bass/stage1/stage1FinalistEvidence";

const RESULT_FIELD = Object.freeze({ 1: "one_sub_result", 2: "two_sub_result", 4: "four_sub_result" });

export const COMMISSIONED_ADOPTION = Object.freeze({
  NONE: "none",
  AGREES: "agrees",
  ADOPTED: "adopted",
  NOT_ADOPTED: "not-adopted",
});

const isFrontRear = (finalist) => Array.isArray(finalist?.sources) && finalist.sources.length > 0
  && finalist.sources.every((s) => Number.isFinite(s?.yNorm) && (s.yNorm <= 0 || s.yNorm >= 1));

const none = (stage1State, reason = null) => ({ state: stage1State, adoption: { status: COMMISSIONED_ADOPTION.NONE, reason } });
const declined = (stage1State, reason, quantity) => ({
  state: stage1State, adoption: { status: COMMISSIONED_ADOPTION.NOT_ADOPTED, reason, quantity },
});

/**
 * @param {object} stage1State  Stage 1 placement store state for the design
 * @param {object} primaryLed   primaryLedStore entry ({ status, result })
 * @param {Array}  seatingPositions
 * @returns {{ state: object, adoption: { status: string, reason?: string, quantity?: number } }}
 */
export function applyCommissionedSelection(stage1State, primaryLed, seatingPositions) {
  if (!stage1State || stage1State.status !== "complete") return none(stage1State, "stage1-incomplete");
  if (!primaryLed || primaryLed.status !== PRIMARY_LED_STATUS.COMPLETE) return none(stage1State, "commissioned-not-complete");
  const result = primaryLed.result;
  if (!result?.selected || ![OUTCOME.PASSING, OUTCOME.LIMITED].includes(result.outcome)) return none(stage1State, "no-selection");
  const quantity = result.quantity;
  const field = RESULT_FIELD[quantity];
  const bucket = field ? stage1State[field] : null;
  if (!bucket) return none(stage1State, "quantity-not-presented");
  if (!result.stage1Fingerprint || result.stage1Fingerprint !== stage1State.fingerprint) return none(stage1State, "different-stage1-run");

  const selectedId = result.selected.layoutId;
  if (bucket.recommendationId === selectedId) {
    return { state: stage1State, adoption: { status: COMMISSIONED_ADOPTION.AGREES, quantity } };
  }

  const finalists = Array.isArray(bucket.finalists) ? bucket.finalists : [];
  const find = (id) => [bucket.recommendationFinalist, ...finalists].find((f) => f?.id && f.id === id) || null;
  const candidate = find(selectedId);
  if (!candidate) return declined(stage1State, "no-retained-evidence", quantity);
  if (!isFrontRear(candidate)) return declined(stage1State, "not-front-rear", quantity);
  if (!verifiedFinalist(candidate, quantity, stage1State.fingerprint, seatingPositions)) return declined(stage1State, "evidence-unverified", quantity);

  const candidateStatus = candidate.qualification?.status;
  if (candidateStatus === QUALIFICATION_STATUS.UNABLE || !candidateStatus) return declined(stage1State, "qualification-unassessed", quantity);
  const incumbent = find(bucket.recommendationId);
  if (incumbent?.qualification?.status === QUALIFICATION_STATUS.QUALIFIES && candidateStatus !== QUALIFICATION_STATUS.QUALIFIES) {
    return declined(stage1State, "would-replace-qualifying", quantity);
  }

  return {
    state: { ...stage1State, [field]: { ...bucket, recommendationId: selectedId } },
    adoption: { status: COMMISSIONED_ADOPTION.ADOPTED, quantity },
  };
}