import {retryCompletedBassAuthority} from '../completedBassResultStore';
import { readEngineeringPublishTrigger } from "@/components/engineering/engineeringPublishTrigger";
// BassPerformanceStrip — THE authoritative P14/P18/P19/P20 result band.
//
// The primary output of the Bass Design Assistant. Strong horizontal
// hierarchy: dark rules above and below, warm-neutral background, generous
// vertical padding, level pill visually dominant, numeric result adjacent.
//
// Layout per result (desktop, single row):
//   P14   [L2]   112 dBC
//   P18   [L2]   26 Hz
//   P19   [L4]   ±1.8 dB
//   P20   [L1]   ±5 dB
//
// Narrower widths: 2 × 2 grid, same hierarchy preserved.
//
// PRESENTATION ONLY. Reads the same canonical authority (formatOfficialBassResults)
// as every other surface. Does NOT change values, grading, lifecycle, maths,
// optimiser, or publication. Clicking a result focuses the graph on that
// RP22 parameter (preserved from GraphHeaderPills).
//
// Stale state: the strip remains visible with previous values — prominence is
// NOT reduced. The assessment status is stated ONCE, by the authority band
// below the four results, and is never repeated on each result.
import React, { useEffect, useState } from "react";
import RP22GradingPill from "@/components/ui/RP22GradingPill";
import BassResultDetailTooltip from "@/components/room/bass/BassResultDetailTooltip";
import { formatOfficialBassResults } from "@/components/room/bass/bassResultsPresentation";
import useSharedBassAuthorityState from "@/components/room/bass/useSharedBassAuthorityState";
import { resolveP14TargetSelectionState } from "@/components/room/bass/p14TargetSelectionState";
import { useGraphInteraction, setGraphInteraction, clearGraphInteraction } from "@/components/room/bass/bda/graphInteractionStore";
import { useEffectiveBassLifecycleState } from "@/components/room/bass/bda/useEffectiveBassLifecycle";
import { BASS_AUTHORITY_STATE } from "@/components/room/bass/bassAuthorityState";
import BassAuthorityStateBar from "@/components/room/bass/bda/BassAuthorityStateBar";
import useBassAuthorityAutoPublication from "@/components/room/bass/bda/useBassAuthorityAutoPublication";
import BassRecalculationBar from "@/components/room/bass/bda/BassRecalculationBar";
import { useEngineeringMode } from "@/components/state/useEngineeringMode";
import {
  resolveAssessmentActions, RETRY_ASSESSMENT_GRACE_MS, RETRY_ASSESSMENT_LABEL,
} from "@/components/room/bass/automaticAssessmentStatus";

const PARAM_KEYS = ["p14", "p18", "p19", "p20"];
const PARAM_LABELS = { p14: "P14", p18: "P18", p19: "P19", p20: "P20" };

function splitPillContent(resultText) {
  const text = String(resultText || "");
  const sepIndex = text.indexOf(" · ");
  if (sepIndex === -1) return { pillLabel: text, supportingText: null };
  return {
    pillLabel: text.slice(0, sepIndex),
    supportingText: text.slice(sepIndex + 3),
  };
}

export default function BassPerformanceStrip({ placementPreviewActive = false, readOnly = false }) {
  const { shared, authorityState, displayState: assessmentState } = useSharedBassAuthorityState();
  const interaction = useGraphInteraction();
  const [clock, setClock] = useState(Date.now());

  // The state of the band, from the shared authority: preview only, needs
  // calculation, saving, or current. A completed result needs no action at all —
  // it saves and publishes itself (useBassAuthorityAutoPublication) — so the
  // band only ever asks for a calculation, or, after a save that genuinely did
  // not land, for that save to be tried again or the result to be recalculated.
  const autoPublication = useBassAuthorityAutoPublication({
    projectId: shared?.scopeId,
    versionId: shared?.versionId,
    stateCode: readOnly ? null : authorityState.code,
    resultFingerprint: shared?.completedBassAuthority?.currentFingerprint || null,
  });
  const saveFailed = authorityState.code === BASS_AUTHORITY_STATE.SAVE_FAILED;
  const calculating = shared?.calculationInProgress === true;
  // The permanent manual control. It is available whenever the design is
  // calculable — including when the result is already current, and when nothing
  // has changed at all — and every click goes straight into the existing
  // authoritative calculation, saving and publication workflow.
  // The control is always present; it is only disabled while the design is not
  // calculable (no subs, no seats) or a calculation is already running.
  const canCalculate = !readOnly && shared?.canCalculate === true;
  const hasResult = !!shared?.completedBassAuthority?.contract?.job?.resultFingerprint;
  const calculate = typeof shared?.onCalculate === "function" ? shared.onCalculate : null;
  // The band keeps only the action that is NOT a calculation: retrying a save
  // that did not land. Calculate / Recalculate lives in the permanent button
  // below, so the two are never shown as duplicate controls.
  const stateAction = authorityState.retryStoredRead && shared?.scopeId && shared?.versionId
    ? () => retryCompletedBassAuthority(shared.scopeId,shared.versionId)
    : readOnly ? null : authorityState.retryAssessment
    ? (canCalculate && calculate ? () => calculate() : null)
    : authorityState.retryPublicationOnly
    ? readEngineeringPublishTrigger(shared?.scopeId, shared?.versionId)
    : (saveFailed || authorityState.retryPersistence) ? autoPublication.retrySave : null;
  // ADI Stage E: the assessment is automatic. The band never asks the designer
  // to calculate. Only when the automatic path has genuinely stopped short (a
  // failed attempt, or a restored design whose stored result is outdated) does
  // it offer one discreet Retry Assessment, after a short grace so a normal
  // hand-over between automatic steps never flashes it.
  const { engineeringMode } = useEngineeringMode();
  const stalled = shared?.assessmentStalled === true && !calculating && canCalculate;
  const [stalledForMs, setStalledForMs] = useState(0);
  useEffect(() => {
    if (!stalled) { setStalledForMs(0); return undefined; }
    const timer = setTimeout(() => setStalledForMs(RETRY_ASSESSMENT_GRACE_MS), RETRY_ASSESSMENT_GRACE_MS);
    return () => clearTimeout(timer);
  }, [stalled, shared?.scopeId, shared?.versionId, shared?.baseDesignFingerprint, shared?.targetKey]);
  const actions = resolveAssessmentActions({
    stateCode: authorityState.code, stalled, canCalculate, calculating, readOnly, engineeringMode, stalledForMs,
  });
  const waitingForControl = (readOnly || shared?.editingBlocked) && !calculating &&
    [BASS_AUTHORITY_STATE.UPDATE_REQUIRED, BASS_AUTHORITY_STATE.NEEDS_CALCULATION, BASS_AUTHORITY_STATE.PREVIEW_ONLY].includes(authorityState.code);
  const displayState = waitingForControl
    ? { ...authorityState, quietVerification:true, label: readOnly ? "Ask the project editor to update bass performance." : "Take editing control to update bass performance.", actionLabel:null }
    : actions.showRetry && !authorityState.quietVerification && !authorityState.retryPublicationOnly
    ? { ...authorityState, label: "We couldn’t restore the saved bass results.", message:null, quietVerification:true,
        retryAssessment:true, actionLabel:'Update bass performance', attention:true }
    : assessmentState;

  const active = shared.calculationInProgress;
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active, shared.lifecycle?.startedAtMs, shared.lifecycle?.queuedAtMs]);

  const p14Selection = resolveP14TargetSelectionState(shared.authoritative?.requested);
  // ── Global restore display override ──────────────────────────────────
  // Subscribe to restoreStateStore so the strip sees RESTORING on the same
  // synchronous tick as the restore click — before shared.bassLifecycleState
  // catches up. Suppresses "Performance is current" during the restore window.
  const effectiveLifecycle = useEffectiveBassLifecycleState(
    shared.scopeId, shared.versionId, shared.bassLifecycleState,
  );
  const formatted = formatOfficialBassResults(
    shared.completedBassAuthority,
    shared.lifecycle,
    shared.seatingPositions,
    clock,
    p14Selection.noP14TargetSelected,
    {
      p14TargetBasis: shared.authoritative?.requested?.p14TargetBasis,
      p18TargetBasis: shared.authoritative?.requested?.p18TargetBasis,
    },
    shared.p19SeatAuthority,
    effectiveLifecycle,
  );

  const handlePillClick = (key) => {
    if (interaction.selectedMetric === key) {
      clearGraphInteraction();
    } else {
      setGraphInteraction({ selectedMetric: key });
    }
  };

  return (
    <div style={{containerType:"inline-size"}}>
    <div
      className="grid bass-performance-metrics transition-opacity duration-300"
      style={{
        borderTop: "2px solid #213428",
        borderBottom: "2px solid #213428",
        background: "#FAF8F4",
        padding: "14px 20px",
        gap: "4px 8px",
      }}
    >
      {PARAM_KEYS.map((key) => {
        const pill = formatted.pills[key];
        if (!pill) return null;
        const { pillLabel, supportingText } = splitPillContent(pill.resultText);
        const isActive = interaction.selectedMetric === key;

        return (
          <BassResultDetailTooltip key={key} parameterKey={key}>
            <button
              type="button"
              onClick={() => handlePillClick(key)}
              className={`flex flex-wrap items-center gap-2.5 justify-center rounded-md transition-all duration-150 cursor-pointer select-none
                ${isActive
                  ? "bg-[#213428]/8 ring-1 ring-[#213428]/25"
                  : "hover:bg-[#213428]/4"
                }`}
              style={{
                padding: "8px 10px",
                minHeight: "46px",
                opacity: placementPreviewActive ? 0.45 : 1,
                transition: "opacity 300ms ease",
              }}
              aria-label={pill.text}
              title={`Click to focus the graph on ${PARAM_LABELS[key]}`}
            >
              {/* Parameter identifier — smaller bold */}
              <span
                className="font-bold shrink-0"
                style={{ fontSize: "12px", color: "#213428", letterSpacing: "0.02em" }}
              >
                {PARAM_LABELS[key]}
              </span>

              {/* Level badge — visually dominant */}
              <RP22GradingPill level={pill.level}>
                {pillLabel}
              </RP22GradingPill>

              {/* Numeric result — strong, readable */}
              {supportingText && (
                <span
                  className="font-semibold shrink-0"
                  style={{ fontSize: "14px", color: "#1B1A1A", letterSpacing: "0.01em" }}
                >
                  {supportingText}
                </span>
              )}

            </button>
          </BassResultDetailTooltip>
        );
      })}

      <BassAuthorityStateBar
        state={displayState}
        onPrimaryAction={displayState.retryAssessment && actions.showRetry && calculate ? () => calculate({ assessmentOnly: true }) : stateAction}
        primaryDisabled={calculating}
        retry={actions.showRetry && !authorityState.retryPublicationOnly && calculate ? { label: RETRY_ASSESSMENT_LABEL, onClick: calculate } : null}
      />

      {/* Manual diagnostic control: Engineering Mode only. */}
      {actions.showManualCalculate && (
        <BassRecalculationBar
          hasResult={hasResult}
          calculating={calculating}
          canCalculate={canCalculate}
          warning={false}
          onCalculate={calculate}
        />
      )}
    </div>
    </div>
  );
}