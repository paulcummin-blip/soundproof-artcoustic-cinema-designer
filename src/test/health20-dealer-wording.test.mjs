// HEALTH-20 final wording: no dealer-facing instruction to re-run ADI manually, and the four
// completion outcomes are worded distinctly. Wording only: no completion logic is exercised here.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ADI_COPY } from "@/components/room/bass/optimiseWorkflow/adiDealerCopy";
import { ADI_ROW_ACTION, ADI_ROW_OUTCOME } from "@/components/room/bass/optimiserPlan/optimiserFamilyLedgerRows";
import { ADI_STALE_COPY } from "@/components/room/bass/optimiserPlan/adiDesignerSummary";
import {
  PLACEMENT_MOVE_NOT_RETAINED, PLACEMENT_PREVIOUS_FOUND_STALE, PLACEMENT_BASELINE_MISMATCH,
} from "@/components/room/bass/optimiserPlan/placementMoveAuthority";
import {
  POLARITY_NOT_EVALUATED_REASON, NO_EVALUATED_OPTIMISER_CHANGES, OPTIMISER_EVIDENCE_UNAVAILABLE,
} from "@/components/room/bass/optimiserPlan/optimiserPlanConstants";
import { CALIBRATION_EVIDENCE_MISSING_MESSAGE } from "@/components/room/bass/optimiserPlan/optimiserCalibrationEvidence";

const MANUAL_RERUN = /re-?run|run adi|run the (bass )?optimi[sz]er|run the optimisation plan|run (it )?again/i;
const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("dealer-facing optimiser wording never tells the dealer to re-run ADI", () => {
  const strings = [
    ...Object.values(ADI_ROW_OUTCOME), ...Object.values(ADI_STALE_COPY),
    PLACEMENT_MOVE_NOT_RETAINED, PLACEMENT_PREVIOUS_FOUND_STALE, PLACEMENT_BASELINE_MISMATCH,
    POLARITY_NOT_EVALUATED_REASON, NO_EVALUATED_OPTIMISER_CHANGES, OPTIMISER_EVIDENCE_UNAVAILABLE,
    CALIBRATION_EVIDENCE_MISSING_MESSAGE, ADI_ROW_ACTION.RERUN_ADI,
  ].filter((s) => typeof s === "string");
  for (const s of strings) assert.doesNotMatch(s, MANUAL_RERUN, s);
  assert.equal(ADI_ROW_ACTION.RERUN_ADI, null, "the action column carries no manual run");

  const sources = [
    "src/components/room/bass/optimiserPlan/adiDesignerSummary.js",
    "src/components/room/bass/optimiserPlan/optimiserFamilyLedgerRows.js",
    "src/components/room/bass/optimiserPlan/combinedElectronicApply.js",
    "src/components/room/bass/optimiserPlan/optimiserPlanLeverApply.js",
    "src/components/room/bass/optimiserPlan/resolveOptimiserPlanStatus.js",
    "src/components/room/bass/optimiseWorkflow/useRunOptimisationPlan.js",
  ];
  for (const f of sources) {
    const literals = read(f).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
      .filter((l) => /["'`][^"'`]*(re-run|run ADI|Re-run)[^"'`]*["'`]/i.test(l));
    assert.deepEqual(literals, [], f);
  }
});

test("the four completion outcomes are worded distinctly and honestly", () => {
  // 1. Beneficial adjustments applied.
  assert.match(ADI_COPY.OPTIMISATION_COMPLETED, /^Electronic optimisation completed\.$/);
  // 2. Nothing meaningful found: settings retained for that reason.
  assert.match(ADI_COPY.NO_FURTHER_IMPROVEMENTS, /no meaningful .*improvement.*existing settings retained/i);
  // 3. A proposed adjustment could not be verified: settings retained for that reason.
  assert.match(ADI_COPY.CANDIDATE_NOT_APPLIED, /could not be verified.*not applied.*existing settings retained/i);
  assert.doesNotMatch(ADI_COPY.CANDIDATE_NOT_APPLIED, /no (meaningful|further)|improvement/i, "never claims nothing was found");
  assert.doesNotMatch(ADI_COPY.NO_FURTHER_IMPROVEMENTS, /verif/i, "never claims a verification problem");
  // 4. A genuine failure keeps its own wording.
  assert.equal(ADI_COPY.ASSESSMENT_FAILED, "Bass assessment could not be completed.");
  const all = [ADI_COPY.OPTIMISATION_COMPLETED, ADI_COPY.NO_FURTHER_IMPROVEMENTS, ADI_COPY.CANDIDATE_NOT_APPLIED, ADI_COPY.ASSESSMENT_FAILED];
  assert.equal(new Set(all).size, 4);
  // No internal diagnostic vocabulary and no success claim for the retained outcomes.
  for (const s of all) assert.doesNotMatch(s, /fingerprint|canonical|rollback|candidate|receipt|reason code/i, s);
  assert.doesNotMatch(ADI_COPY.CANDIDATE_NOT_APPLIED, /success|optimisation completed|applied and/i);
});

test("manual run controls stay in Engineering Mode only", () => {
  const src = read("src/components/room/bass/optimiseWorkflow/OptimiseAndCalculate.jsx");
  assert.match(src, /engineeringMode \? \(\s*<button/);
  assert.match(src, /Engineering Mode: \{planStale/);
  assert.match(read("src/components/room/bass/optimiseWorkflow/AdiOptimiserResults.jsx"), /onRunAgain && runAgainLabel/);
});