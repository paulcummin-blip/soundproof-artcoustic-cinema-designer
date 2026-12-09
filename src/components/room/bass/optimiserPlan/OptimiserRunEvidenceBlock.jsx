// OptimiserRunEvidenceBlock.jsx
// ---------------------------------------------------------------------------
// The evidence a completed optimiser run left behind when it produced no
// actionable plan: how many candidates were confirmed, which families were
// tested, the best attempt per family and the current result they are compared
// with, why no candidate was accepted, and the fact that the design was not
// changed.
//
// Read-only. It offers no Apply control, and it never presents a rejected
// candidate as an available change. A metric the run did not publish is shown
// as unavailable — never as 0.00 dB.
// ---------------------------------------------------------------------------

import React from "react";
import { countActiveSources, resultSentence } from "./optimiserCalculationEstimate.js";
import { OPTIMISER_FAMILY_STATUS, OPTIMISER_RUN_FAMILY } from "./optimiserRunFamilies.js";
import { LEAST_INTRUSIVE_NOTE, leverTitle } from "./optimiserLeverOrder.js";
import { OPTIMISER_LEVER_VERDICT, resolveLeverVerdict } from "./optimiserLeverVerdict.js";
import { deltaText, deviationText, frequencyText, levelText } from "./optimiserWholeNumberDb.js";
import CrossoverRegionPhaseEvidence from "./CrossoverRegionPhaseEvidence.jsx";
import CalculatedImprovementOptions from "./CalculatedImprovementOptions.jsx";
import RoomLimitationGuidance from "./RoomLimitationGuidance.jsx";

/**
 * What a family's counter actually counts. Polarity is explored inside the
 * per-candidate proxy search, so its number is proxy searches — never presented
 * as confirmed candidates.
 */
const FAMILY_COUNT_UNIT = Object.freeze({
  [OPTIMISER_RUN_FAMILY.POLARITY]: "proxy searches",
});

const familyCountUnit = (familyKey) => FAMILY_COUNT_UNIT[familyKey] || "confirmed";

const UNAVAILABLE = "Not published for this design";

/** Verdicts worth a pill — the reason this lever is not being offered. */
const PILL_VERDICTS = new Set([
  OPTIMISER_LEVER_VERDICT.RECOMMENDED,
  OPTIMISER_LEVER_VERDICT.TRADE_OFF,
  OPTIMISER_LEVER_VERDICT.REJECTED,
  OPTIMISER_LEVER_VERDICT.NO_IMPROVEMENT,
]);

function verdictPillStyle(verdict) {
  if (verdict === OPTIMISER_LEVER_VERDICT.RECOMMENDED) return { background: "#E7F0E9", border: "#9DB8A4", color: "#213428" };
  if (verdict === OPTIMISER_LEVER_VERDICT.TRADE_OFF) return { background: "#F1F0EE", border: "#C1B6AD", color: "#4A230F" };
  if (verdict === OPTIMISER_LEVER_VERDICT.REJECTED) return { background: "#F1F0EE", border: "#C1B6AD", color: "#4A230F" };
  return { background: "#FFFFFF", border: "#DCDBD6", color: "#3E4349" };
}

const COUNTER_LABEL = Object.freeze({
  generated: "generated",
  screened: "screened",
  promotedToV2: "promoted",
  confirmed: "confirmed",
  coarse: "coarse",
  fine: "fine",
  retained: "retained",
  valid: "valid",
  tested: "tested",
  optionCount: "options",
  proxySearches: "proxy searches",
  currentRecalculations: "current recalculations",
});

const statusColor = (status) => {
  if (status === OPTIMISER_FAMILY_STATUS.REJECTED
    || status === OPTIMISER_FAMILY_STATUS.EVALUATED) return "#213428";
  if (status === OPTIMISER_FAMILY_STATUS.FAILED) return "#4A230F";
  if (status === OPTIMISER_FAMILY_STATUS.NOT_TESTED_SEPARATELY) return "#4A230F";
  return "#8B7F76";
};

function FamilyRow({ family, current }) {
  const best = family.bestAttempt || null;
  const title = leverTitle(family.family) || family.label;
  const p20 = deviationText(best?.p20VariationDb);
  const p20Level = levelText(best?.p20Level);
  const p19 = deviationText(best?.p19VariationDb);
  const delta = deltaText(best?.p20DeltaDb);
  const verdict = resolveLeverVerdict({
    effect: best
      ? { p19DeltaDb: best.p19DeltaDb, p20DeltaDb: best.p20DeltaDb, p14DeltaDb: best.p14DeltaDb }
      : null,
    baseline: current,
    tested: family.tested === true,
    notTestedReason: family.reason || null,
  });

  return (
    <div className="border-t border-[#EFEDE8] pt-1 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline gap-1.5">
        <span className="font-semibold text-[#1B1A1A]">{title}</span>
        <span style={{ color: statusColor(family.status) }}>— {family.statusLabel}</span>
        {family.candidatesEvaluated != null && (
          <span className="text-[#8B7F76]">
            · {family.candidatesEvaluated} {familyCountUnit(family.family)}
          </span>
        )}
      </div>

      {best && (
        <div className="text-[#1B1A1A]">
          <span className="text-[#8B7F76]">
            {family.bestAttemptScope === "subwoofer_phase_only"
              ? "Subwoofer phase only — best attempt: "
              : "Best attempt: "}
          </span>
          P20 {p20 || UNAVAILABLE}
          {p20Level ? ` · ${p20Level}` : ""}
          {p19 ? ` · P19 ${p19}` : ""}
          {delta ? <span className="text-[#8B7F76]"> ({delta} vs current)</span> : null}
        </div>
      )}

      {/* The verdict is what the dealer acts on: recommended, trade-off,
          rejected, or no useful improvement. */}
      {PILL_VERDICTS.has(verdict.verdict) ? (
        <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
          <span
            className="text-[10px] px-2 py-0.5 rounded-full border whitespace-nowrap"
            style={verdictPillStyle(verdict.verdict)}
          >
            {verdict.label}
          </span>
          <span className="text-[#625143]">{verdict.summary}</span>
        </div>
      ) : (
        family.reason && <div className="text-[#625143]">{family.reason}</div>
      )}

      {/* Phase / crossover-region alignment states its band, its purpose and
          whether the region is evaluated at all. */}
      <CrossoverRegionPhaseEvidence region={family.crossoverRegion} />

      {family.reason && best && (
        <details className="mt-0.5">
          <summary className="cursor-pointer text-[10px] text-[#8B7F76]">Technical details</summary>
          <div className="mt-0.5 text-[10px] text-[#8B7F76] leading-relaxed">
            {family.reason}
            {best.candidateId ? ` · candidate ${best.candidateId}` : ""}
          </div>
        </details>
      )}

      {!family.applicable && family.tested !== true && (
        <div className="text-[#8B7F76]">Nothing from this family can be applied.</div>
      )}
    </div>
  );
}

export default function OptimiserRunEvidenceBlock({
  evidence = null,
  seatCount = null,
  instances = [],
  className = "",
}) {
  if (!evidence) return null;
  const best = evidence.bestAttempted || null;
  const current = evidence.current || null;
  const families = Array.isArray(evidence.families) ? evidence.families : [];
  const stageOperations = Array.isArray(evidence.stageOperations) ? evidence.stageOperations : [];
  const nonAssessableCandidates = Array.isArray(evidence.nonAssessableCandidates)
    ? evidence.nonAssessableCandidates
    : [];
  const baselineFailed = evidence.baselineValidation?.valid === false;
  const calculatedOptions = Array.isArray(evidence.calculatedImprovementOptions)
    ? evidence.calculatedImprovementOptions
    : [];

  const currentP20 = deviationText(current?.p20VariationDb);
  const bestP20 = deviationText(best?.p20VariationDb);
  const bestLevel = levelText(best?.p20Level);
  const delta = deltaText(best?.p20DeltaDb);
  // The design option count the run confirmed. The engine job count is a
  // separate figure and stays in Engineer details.
  const resultCopy = resultSentence(evidence.candidatesEvaluated, {
    seatCount,
    activeSubwooferCount: countActiveSources(instances),
  });

  // A winning plan already renders its evaluated lever, reason and predicted
  // effect below. Keep its run evidence compact and never reuse the no-winner
  // wording for a confirmed recommendation.
  if (evidence.actionablePlanProduced === true) {
    return (
      <div className={`rounded-md border border-[#E7E5E0] bg-[#FAFAF9] px-2.5 py-2 ${className}`}>
        <div className="text-[11px] text-[#3E4349] leading-relaxed">
          {resultCopy
            ? `${resultCopy} This recommendation was confirmed from that search.`
            : "ADI completed the optimisation search before confirming this recommendation."}
        </div>
        <div className="mt-0.5 text-[10px] text-[#8B7F76]">
          No change has been applied.
        </div>
      </div>
    );
  }

  const headlineRows = [];
  if (evidence.canonicalJobsRun != null) headlineRows.push(["Optimiser jobs run", `${evidence.canonicalJobsRun}`]);
  if (evidence.candidatesEvaluated != null) headlineRows.push(["Candidates confirmed", `${evidence.candidatesEvaluated}`]);
  if (evidence.resultsRetained != null) headlineRows.push(["Result records retained", `${evidence.resultsRetained}`]);
  headlineRows.push([
    "Run outcome",
    evidence.outcome === "evaluation_incomplete"
      ? "Incomplete — no usable comparison"
      : "Complete — no useful improvement confirmed",
  ]);

  return (
    <div className={`rounded-md border border-[#E7E5E0] bg-[#FAFAF9] p-2.5 ${className}`}>
      <div className="text-[10px] font-semibold tracking-wide text-[#3E4349]">BASS OPTIMISATION RESULT</div>

      <div className="mt-1 text-[12px] font-semibold text-[#1B1A1A] leading-relaxed">
        {resultCopy || "ADI completed the optimisation search."}
      </div>
      <div className="mt-0.5 text-[11px] text-[#3E4349] leading-relaxed">
        {baselineFailed || evidence.outcome === "evaluation_incomplete"
          ? "No usable recommendation was confirmed because the evaluation did not complete."
          : calculatedOptions.length > 0
            ? "No improvement is recommended for application. Safe calculated improvements are shown below for information."
            : "No safe improvement was confirmed for this design."}
      </div>
      {best && (
        <div className="mt-1 text-[11px] text-[#1B1A1A] leading-relaxed">
          <span className="text-[#8B7F76]">Best attempt (not applied): </span>
          P20 {bestP20 || UNAVAILABLE}
          {bestLevel ? ` · ${bestLevel}` : ""}
          {delta ? <span className="text-[#8B7F76]"> ({delta} vs current)</span> : null}
        </div>
      )}

      <CalculatedImprovementOptions options={calculatedOptions} className="mt-2" />
      <RoomLimitationGuidance evidence={evidence} className="mt-2" />

      <details className="mt-2">
        <summary className="cursor-pointer text-[11px] font-semibold text-[#625143]">Engineer details</summary>
        <div className="mt-1 space-y-0.5 text-[11px] text-[#625143]">
        {headlineRows.map(([label, value]) => (
          <div key={label}>
            <span className="text-[#8B7F76]">{label}: </span>
            <span className="text-[#1B1A1A]">{value}</span>
          </div>
        ))}
        {evidence.completedAt && (
          <div>
            <span className="text-[#8B7F76]">Run completed: </span>
            <span className="text-[#1B1A1A]">{new Date(evidence.completedAt).toLocaleString()}</span>
          </div>
        )}
      </div>

      {evidence.candidatesEvaluated > 0 && (
        <div className="mt-1.5 text-[12px] font-semibold text-[#1B1A1A] leading-relaxed">
          ADI completed {evidence.candidatesEvaluated} confirmed design calculations
          {evidence.candidatesEvaluatedBasis === "stage-confirmed-max"
            ? " across the searched stages"
            : ""}
          .
        </div>
      )}

      {baselineFailed && (
        <div className="mt-1.5 text-[11px] text-[#4A230F] leading-relaxed">
          The current design could not be validated, so no candidate could be compared against it.
        </div>
      )}

      <div className="mt-1.5 space-y-0.5 text-[11px]">
        <div className="text-[#1B1A1A]">
          {/* The aggregate P20 variation IS the worst-seat figure, so it is stated
              with that scope. The per-seat breakdown below it carries each seat's
              own scope. */}
          <span className="text-[#8B7F76]">Worst-seat P20 (all seats): </span>
          {currentP20 || UNAVAILABLE}
          {current?.worstSeatId ? ` · worst seat ${current.worstSeatId}` : ""}
          {frequencyText(current?.worstFrequencyHz) ? ` at ${frequencyText(current.worstFrequencyHz)}` : ""}
        </div>
        {best && (
          <div className="text-[#1B1A1A]">
            <span className="text-[#8B7F76]">Best attempted (not applied): </span>
            P20 {bestP20 || UNAVAILABLE}
            {bestLevel ? ` · ${bestLevel}` : ""}
            {delta ? <span className="text-[#8B7F76]"> ({delta} vs current)</span> : null}
          </div>
        )}
      </div>

      {families.length > 0 && (
        <div className="mt-2">
          <div className="text-[10px] font-semibold tracking-wide text-[#3E4349]">
            EVERY LEVER THE OPTIMISER CAN SEARCH — LEAST INTRUSIVE FIRST
          </div>
          <div className="mt-0.5 text-[10px] text-[#8B7F76] leading-relaxed">{LEAST_INTRUSIVE_NOTE}</div>
          <div className="mt-1 space-y-1 text-[11px] leading-relaxed">
            {families.map((family) => <FamilyRow key={family.family} family={family} current={current} />)}
          </div>
        </div>
      )}

      {stageOperations.length > 0 && (
        <div className="mt-2">
          <div className="text-[10px] font-semibold tracking-wide text-[#3E4349]">STAGE OPERATIONS</div>
          <div className="mt-0.5 space-y-0.5 text-[11px] text-[#625143]">
            {stageOperations.map((entry) => (
              <div key={entry.stage}>
                <span className="text-[#1B1A1A]">{entry.stage}: </span>
                {entry.counters
                  .map((counter) => `${COUNTER_LABEL[counter.key] || counter.key} ${counter.value}`)
                  .join(" · ")}
              </div>
            ))}
          </div>
          {evidence.stageOperationsNote && (
            <div className="mt-0.5 text-[10px] text-[#8B7F76] leading-relaxed">
              {evidence.stageOperationsNote}
            </div>
          )}
        </div>
      )}

        {evidence.rejectionReasons?.length > 0 && (
          <div className="mt-1.5 text-[11px] text-[#4A230F] leading-relaxed">
            {evidence.rejectionReasons.map((reason) => <div key={reason}>{reason}</div>)}
          </div>
        )}

        {nonAssessableCandidates.length > 0 && (
          <div className="mt-1.5">
            <div className="text-[10px] font-semibold tracking-wide text-[#3E4349]">
              NON-ASSESSABLE CANDIDATES (DIAGNOSTIC ONLY)
            </div>
            <div className="mt-0.5 text-[10px] text-[#8B7F76] leading-relaxed">
              These options could not be assessed for seat-to-seat bass consistency because
              their bass extension leaves no valid assessment band. They are terminal
              rejections, not run failures.
            </div>
            <div className="mt-0.5 space-y-0.5 text-[11px] text-[#625143]">
              {nonAssessableCandidates.map((entry) => {
                const isP14Rejection = entry.reason === "P14_OPERATING_POINT_NOT_ACHIEVED";
                return (
                  <div key={entry.candidateId || entry.stage}>
                    <span className="text-[#1B1A1A]">
                      {entry.candidateId || "candidate"}
                      {entry.candidateKind ? ` · ${entry.candidateKind}` : ""}
                      {entry.stage ? ` · ${entry.stage}` : ""}
                    </span>
                    {" — "}
                    {isP14Rejection
                      ? <>P14 target {entry.p14TargetDb != null ? `${entry.p14TargetDb} dB` : "unavailable"}
                          {" · "}achieved {entry.p14AchievedDb != null ? `${entry.p14AchievedDb} dB` : "unavailable"}
                          {" · "}{entry.p14NotAchievedReason || entry.reason || "p14-operating-point-not-achieved"}</>
                      : <>P18 {entry.achievedP18Hz != null ? `${entry.achievedP18Hz} Hz` : "unavailable"}
                          {" · "}transition {entry.transitionHz != null ? `${entry.transitionHz} Hz` : "unavailable"}
                          {" · "}{entry.reason || "no valid P19/P20 assessment band"}</>}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </details>

      <div className="mt-1.5 text-[10px] text-[#8B7F76] leading-relaxed">
        {evidence.designUnchanged
          ? "The current design was not changed — nothing was applied."
          : "The design was changed during the run."}
        {best && !best.validationPassed ? " The rejected candidate is shown as evidence only and cannot be applied." : ""}
        {families.some((family) => family.status === OPTIMISER_FAMILY_STATUS.NOT_TESTED_SEPARATELY)
          ? " A family with no standalone search was evaluated inside the combined candidate — its value comes from there."
          : ""}
      </div>
    </div>
  );
}