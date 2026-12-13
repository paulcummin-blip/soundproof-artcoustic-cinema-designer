// optimiserPlanConstants.js
// ---------------------------------------------------------------------------
// Shared constants for the persisted ADI Optimisation Plan.
//
// The plan is the evaluated optimiser result saved with the design/proposal so
// it can be restored on reopen WITHOUT recomputation. Nothing here changes the
// optimiser, its scoring, the bass maths, RP22 grading, or any calculation.
// ---------------------------------------------------------------------------

/**
 * Schema version of the persisted optimiser evidence object.
 *
 * Bump whenever the persisted shape changes. Evidence saved without a version,
 * or under an older one, is NEVER reinterpreted: the reader reports it as
 * unavailable and asks for a re-run. It never crashes and never fabricates a
 * lever from evidence it cannot read.
 */
export const OPTIMISER_PLAN_VERSION = 3;

/**
 * WHAT KIND of terminal failure a run recorded.
 *
 * PLAN_SAVE_FAILED: the run finished its analysis and the result could not be
 * saved for this design. That is the ONE failure the optimiser now owns — the
 * recommendation publication that follows a saved plan is secondary work and is
 * never reported as a failed run. It is shared vocabulary (this constant is read
 * by both the run and the card) so the recorded failure and the stated card can
 * never disagree.
 */
export const OPTIMISER_FAILURE_STATUS = Object.freeze({
  PLAN_SAVE_FAILED: "plan_save_failed",
  PLAN_VERIFICATION_UNAVAILABLE: "plan_verification_unavailable",
  PLAN_SAVE_BLOCKED: "plan_save_blocked",
  PLAN_OUTCOME_UNVERIFIED: "plan_outcome_unverified",
});

export function isPlanPersistenceFailure(status) {
  return Object.values(OPTIMISER_FAILURE_STATUS).includes(status);
}

export function planPersistenceTitle(status) {
  switch (status) {
    case OPTIMISER_FAILURE_STATUS.PLAN_VERIFICATION_UNAVAILABLE: return "ADI result verification unavailable";
    case OPTIMISER_FAILURE_STATUS.PLAN_SAVE_BLOCKED: return "ADI result awaiting save";
    case OPTIMISER_FAILURE_STATUS.PLAN_OUTCOME_UNVERIFIED: return "ADI save outcome unverified";
    default: return "ADI result not saved";
  }
}

/**
 * Evidence status of a single lever. This is the honest classification of what
 * the optimiser actually evaluated — it is persisted, not inferred on read.
 */
export const OPTIMISER_LEVER_EVIDENCE = Object.freeze({
  /** The lever has its own lever-only evaluation.
   */
  EVALUATED: "evaluated",
  /** The lever's values exist only inside the combined candidate — no lever-only effect.
   */
  COMBINED_ONLY: "combined-only",
  /** The lever was never evaluated in any form.
   */
  NOT_EVALUATED: "not-evaluated",
});

export const OPTIMISER_EVIDENCE_STATUS_LABEL = Object.freeze({
  [OPTIMISER_LEVER_EVIDENCE.EVALUATED]: "Evaluated on its own",
  [OPTIMISER_LEVER_EVIDENCE.COMBINED_ONLY]: "Combined candidate only — no individual evaluation",
  [OPTIMISER_LEVER_EVIDENCE.NOT_EVALUATED]: "Search did not run in this evaluation",
});

/** Recorded against polarity: its value comes from the combined candidate only. */
export const POLARITY_NOT_EVALUATED_REASON =
  "No polarity-only evaluation exists — the polarity value comes from the combined candidate. Re-run the optimiser with polarity isolated before applying it.";

/** Shown when this version has no evaluated optimiser evidence at all (prose only). */
export const NO_EVALUATED_OPTIMISER_CHANGES =
  "No evaluated optimiser changes were found. Re-run the optimiser.";

/** Shown when saved evidence is missing its schema version or predates the current one. */
export const OPTIMISER_EVIDENCE_UNAVAILABLE =
  "The saved optimiser evidence could not be read — re-run the optimiser.";

/** The lever set in scope for the Optimisation Plan. */
export const OPTIMISER_LEVER = Object.freeze({
  PLACEMENT: "placement",
  DELAY: "delay",
  POLARITY: "polarity",
  GAIN: "gain",
  /**
   * Combined crossover + electronic tuning. A canonically confirmed joint
   * change (crossover frequency/slopes + per-source delay/gain/phase/polarity)
   * evaluated on the installed geometry. Actionable when identity proof passes
   * (same geometry, current fingerprint, complete payload, no physical change):
   * the combined electronic apply path writes both crossover and tuning in one
   * coherent update. When identity proof fails, actionable is false and the
   * lever is retained for diagnostics only — never offered for automatic Apply.
   */
  COMBINED_ELECTRONIC: "combined_electronic",
  /**
   * Listener movement. A real lever with its own evaluated result, its own
   * Apply/Undo path (it writes the seat positions, not the subwoofers) and the
   * strictest gate of all: nothing is offered unless the movement itself was
   * canonically evaluated and every destination seat position is valid.
   */
  SEATING: "seating",
});

/**
 * Stable display order — the least-intrusive-first sequence ADI presents:
 * delay, gain, then polarity, then physical placement. Electronic alignment is
 * exhausted before moving subwoofers.
 *
 * Phase/crossover-region alignment is a real lever in the engine's search
 * (grouped all-pass), but it has no independent evaluation or apply path, so it
 * is presented as a stated family rather than a plan lever. See
 * optimiserLeverOrder.js for the full eight-family presentation order.
 */
export const OPTIMISER_LEVER_ORDER = Object.freeze([
  OPTIMISER_LEVER.DELAY,
  OPTIMISER_LEVER.GAIN,
  OPTIMISER_LEVER.POLARITY,
  OPTIMISER_LEVER.COMBINED_ELECTRONIC,
  OPTIMISER_LEVER.PLACEMENT,
  OPTIMISER_LEVER.SEATING,
]);

export const OPTIMISER_LEVER_LABEL = Object.freeze({
  [OPTIMISER_LEVER.PLACEMENT]: "PLACEMENT",
  [OPTIMISER_LEVER.DELAY]: "DELAY",
  [OPTIMISER_LEVER.POLARITY]: "POLARITY",
  [OPTIMISER_LEVER.GAIN]: "GAIN",
  [OPTIMISER_LEVER.COMBINED_ELECTRONIC]: "COMBINED ELECTRONIC",
  [OPTIMISER_LEVER.SEATING]: "SEATING",
});

/** Plan-level status. STALE = the saved plan no longer belongs to this design. */
export const OPTIMISER_PLAN_STATUS = Object.freeze({
  CURRENT: "current",
  STALE: "stale",
  ABSENT: "absent",
  /** Saved evidence exists but is unreadable (missing / older schema version). */
  UNSUPPORTED: "unsupported",
  /**
   * A completed run whose every credible candidate was rejected: the evidence
   * is complete and trustworthy, but there is nothing worth applying.
   */
  NO_USEFUL_IMPROVEMENT: "no_useful_improvement",
  /**
   * A ranking winner was confirmed but its placement is not practical. The
   * improvement is real but not actionable as a default placement. Distinct from
   * NO_USEFUL_IMPROVEMENT so the panel never states "no improvement found" for a
   * run that DID find a better-performing option.
   */
  NON_ACTIONABLE_WINNER: "non_actionable_winner",
  /** The run itself failed. A technical failure, never a design statement. */
  FAILED: "failed",
  /**
   * The run finished without a usable comparison — most often because the
   * current baseline itself could not be validated. The evidence is kept and
   * stated as incomplete; nothing is offered for application.
   */
  INCOMPLETE: "incomplete",
});

/**
 * What a completed run ended as. Stored with the run evidence so a reopened
 * project states the same terminal outcome without re-running anything.
 */
export const OPTIMISER_TERMINAL_OUTCOME = Object.freeze({
  NO_USEFUL_IMPROVEMENT: "no_useful_improvement",
  /**
   * A ranking winner WAS confirmed but its placement is not a practical, wall-based
   * installation. Distinct from NO_USEFUL_IMPROVEMENT: the improvement is real, the
   * movement is not buildable. The panel must state "improvement found but not
   * actionable", never "no improvement found".
   */
  NON_ACTIONABLE_WINNER: "non_actionable_winner",
  /**
   * A combined crossover + electronic tuning winner WAS canonically confirmed,
   * but its identity could not be proven against the current design (stale
   * fingerprint, geometry mismatch, incomplete payload, or a physical change
   * marker). The improvement is real and the evidence is retained for
   * diagnostics and manual application. Distinct from NO_USEFUL_IMPROVEMENT (no
   * improvement found) and EVALUATION_INCOMPLETE (the run failed): a valid
   * completed search found a non-actionable electronic result. When identity
   * proof DOES pass, the lever is actionable and this outcome does not apply.
   */
  NON_ACTIONABLE_ELECTRONIC: "non_actionable_electronic",
  EVALUATION_INCOMPLETE: "evaluation_incomplete",
  FAILED: "failed",
});

/** What the design version's optimiser slot holds. */
export const OPTIMISER_RECORD_KIND = Object.freeze({
  PLAN: "plan",
  RUN_EVIDENCE: "run_evidence",
});

/**
 * Why a run can finish with no winner. Stated with the evidence rather than
 * presented as an available recommendation. This is the NO RANKING WINNER
 * case: no candidate was confirmed, so there is nothing to offer.
 */
export const OPTIMISER_NO_WINNER_REASON =
  "No candidate was confirmed as a winner: every evaluated candidate was rejected before a winner could be established.";

/**
 * RANKING WINNER EXISTS BUT NOT PRACTICAL. A better-performing candidate WAS
 * confirmed by the ranking, but its placement is not a practical, wall-based
 * installation and cannot be offered as a default. This is distinct from
 * OPTIMISER_NO_WINNER_REASON: a winner exists, the improvement is real, the
 * movement is not buildable. Stated with the evidence instead of the generic
 * no-winner wording so the designer understands the distinction.
 */
export const OPTIMISER_WINNER_NON_PRACTICAL_REASON =
  "A better-performing option was found, but the placement is not practical and is not offered as a default.";

/** Stated with every terminal no-winner record. */
export const OPTIMISER_DESIGN_UNCHANGED =
  "The current design has not been changed — no placement, delay, gain or polarity value was applied.";

/** Per-lever state, resolved against the CURRENT design on every read. */
export const OPTIMISER_LEVER_STATE = Object.freeze({
  NOT_APPLIED: "not_applied",
  PREVIEWED: "previewed",
  APPLIED: "applied",
  NEEDS_REEVALUATION: "needs_reevaluation",
  NO_LONGER_APPLICABLE: "no_longer_applicable",
  DISABLED: "disabled",
  /**
   * The recommendation was applied historically (a verified Apply record exists
   * for this run's lever with no recorded Undo), but the current design
   * coordinates match the recommendation's original (fromY) values. This is a
   * design-coordinate match, NOT proof of a verified Undo: undoneAt and
   * undoVerification are not populated, and no Apply/Undo is offered. The
   * historical analysis and verified Apply result are retained for reference.
   */
  RESTORED: "restored",
  /**
   * A verified Undo record exists for this run's lever: undoneAt is set and
   * undoVerification.status === "verified", and the restored fingerprint
   * (sourceDesignFingerprint) matches the current design. This is the ONLY
   * state that proves a verified Undo — it is distinct from RESTORED, which is
   * a design-coordinate match alone. No Apply/Undo is offered; the original
   * recommendation and Apply result are retained as historical evidence.
   */
  UNDONE_VERIFIED: "undone_verified",
});

export const OPTIMISER_LEVER_STATE_LABEL = Object.freeze({
  [OPTIMISER_LEVER_STATE.NOT_APPLIED]: "Not applied",
  [OPTIMISER_LEVER_STATE.PREVIEWED]: "Previewed",
  [OPTIMISER_LEVER_STATE.APPLIED]: "Applied",
  [OPTIMISER_LEVER_STATE.NEEDS_REEVALUATION]: "Needs re-evaluation",
  [OPTIMISER_LEVER_STATE.NO_LONGER_APPLICABLE]: "No longer applicable",
  [OPTIMISER_LEVER_STATE.DISABLED]: "Disabled",
  [OPTIMISER_LEVER_STATE.RESTORED]: "Original seating restored",
  [OPTIMISER_LEVER_STATE.UNDONE_VERIFIED]: "Undone and verified",
});

/** Shown whenever a lever's own effect was never evaluated on its own. */
export const INDIVIDUAL_EFFECT_NOT_EVALUATED =
  "This lever has no individually evaluated result.";

/**
 * Match tolerances. These mirror the tolerances already used by the optimiser's
 * applied-state matching (improveBassV2Apply / improveBassV2ApplyCalibration).
 */
export const PLAN_MATCH_TOLERANCE = Object.freeze({
  POSITION_M: 0.01,
  DELAY_MS: 0.1,
  GAIN_DB: 0.1,
});