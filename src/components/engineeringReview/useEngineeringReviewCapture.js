// useEngineeringReviewCapture.js
// ---------------------------------------------------------------------------
// Connects the normal engineering workflow to the private Engineering Review
// archive. Mounted once, beside the always-mounted recommendation runner, it
// archives each DISTINCT, COMPLETED assessment the designer was shown:
//
//   * Stage 1 placement recommendations (provisional), or Stage 1 + Stage 2
//     product selection with its formal RP22 evidence (once a model and design
//     target exist), and
//   * a completed ADI electronic optimisation result, attached to its set.
//
// It reuses buildReviewSetPayload / buildElectronicSummary and the existing
// engineeringReview endpoint, and recalculates nothing: it copies the options
// already on screen. Capture is asynchronous (a debounced timer, then a fire-and-
// forget request) and can never throw into the workflow: a failure leaves the
// design, its saves, navigation and collaboration untouched.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import { useOptimiserPlanAuthority } from "@/components/room/bass/optimiserPlan/optimiserPlanStore";
import { QUALIFICATION_CRITERIA_VERSION } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { buildReviewSetPayload } from "./buildReviewSetPayload";
import { buildElectronicSummary } from "./buildElectronicSummary";
import { resolveCapturePlan } from "./reviewCapturePlan";
import { ledgerGet, ledgerHas, ledgerKey, ledgerRemember } from "./reviewCaptureLedger";
import { sendReviewCapture, sendElectronicResult } from "./reviewCaptureClient";

const ELECTRONIC_DELAY_MS = 2000;
const RETRY_DELAY_MS = 60000;
const MAX_ATTEMPTS = 3;

function buildPayload({ projectId, versionId, rec, design }) {
  const stage2Review = rec.stage2Review;
  return buildReviewSetPayload({
    projectId,
    versionId,
    stage1: {
      fingerprint: rec.stage1Fingerprint,
      candidateCount: rec.stage1CandidateCount,
      criteriaVersion: QUALIFICATION_CRITERIA_VERSION,
      options: rec.stage1Options,
    },
    stage2: rec.status === "complete" && stage2Review
      ? {
        fingerprint: rec.stage2Fingerprint,
        model: stage2Review.model,
        p14TargetKey: stage2Review.p14TargetKey,
        options: rec.options,
        state: stage2Review.state,
      }
      : null,
    design: {
      ...design,
      subModel: stage2Review?.model ?? null,
      p14TargetKey: stage2Review?.p14TargetKey ?? null,
      amplifierPowerPerSubW: stage2Review?.amplifierPowerPerSubW ?? null,
    },
  });
}

export function useEngineeringReviewCapture({
  projectId, versionId, rec, roomDims, rspPosition, seatingPositions, recommendationSettled = false,
}) {
  const plan = useMemo(() => {
    try { return resolveCapturePlan({ projectId, versionId, rec, recommendationSettled }); } catch { return null; }
  }, [projectId, versionId, rec, recommendationSettled]);
  const planKey = plan ? ledgerKey(plan.key) : null;
  const [tick, bump] = useState(0);
  const inFlight = useRef(new Set());
  const attempts = useRef(new Map());
  const sessionStart = useRef(Date.now());
  // Always the latest inputs, read only when the timer fires.
  const latest = useRef(null);
  latest.current = { rec, roomDims, rspPosition, seatingPositions, recommendationSettled };
  const delayMs = plan?.delayMs ?? null;

  // ── Recommendation set ───────────────────────────────────────────────────
  // Depends on the assessment identity and the settle delay only (never on the
  // per-render `rec` object), so the timer is not restarted by unrelated renders.
  useEffect(() => {
    if (!planKey || delayMs === null || ledgerHas(planKey) || inFlight.current.has(planKey)) return undefined;
    const used = attempts.current.get(planKey) || 0;
    if (used >= MAX_ATTEMPTS) return undefined;
    const timer = setTimeout(() => {
      const current = latest.current;
      let payload = null;
      try {
        // Capture only if the same completed assessment is still the one on screen.
        const still = resolveCapturePlan({ projectId, versionId, rec: current.rec, recommendationSettled: current.recommendationSettled });
        if (!still || ledgerKey(still.key) !== planKey) return;
        payload = buildPayload({
          projectId, versionId, rec: current.rec,
          design: { roomDims: current.roomDims, rspPosition: current.rspPosition, seatingPositions: current.seatingPositions },
        });
      } catch { payload = null; }
      if (!payload) return;
      inFlight.current.add(planKey);
      attempts.current.set(planKey, used + 1);
      sendReviewCapture(payload).then((outcome) => {
        inFlight.current.delete(planKey);
        if (outcome.done) {
          ledgerRemember(planKey, outcome.setKey || true);
          bump((n) => n + 1);
        } else if (used + 1 < MAX_ATTEMPTS) {
          setTimeout(() => bump((n) => n + 1), RETRY_DELAY_MS);
        }
      }).catch(() => { inFlight.current.delete(planKey); });
    }, delayMs);
    return () => clearTimeout(timer);
  }, [planKey, delayMs, projectId, versionId, tick]);

  // ── Electronic optimisation result ───────────────────────────────────────
  const optimiserPlan = useOptimiserPlanAuthority(projectId, versionId);
  const electronic = useMemo(() => {
    try { return buildElectronicSummary(optimiserPlan); } catch { return null; }
  }, [optimiserPlan]);
  const setKey = planKey ? ledgerGet(planKey) : null;
  const electronicKey = typeof setKey === "string" && electronic ? ledgerKey("e", setKey, electronic.plan_key) : null;
  useEffect(() => {
    if (!electronicKey || ledgerHas(electronicKey) || inFlight.current.has(electronicKey)) return undefined;
    // Only a result completed in this session: a reopened design's older result
    // was archived (or not) when it was produced.
    if (!(Date.parse(electronic.saved_at) >= sessionStart.current)) return undefined;
    if ((attempts.current.get(electronicKey) || 0) >= MAX_ATTEMPTS) return undefined;
    const timer = setTimeout(() => {
      inFlight.current.add(electronicKey);
      attempts.current.set(electronicKey, (attempts.current.get(electronicKey) || 0) + 1);
      sendElectronicResult(setKey, electronic).then((outcome) => {
        inFlight.current.delete(electronicKey);
        if (outcome.done) { ledgerRemember(electronicKey); bump((n) => n + 1); }
      }).catch(() => { inFlight.current.delete(electronicKey); });
    }, ELECTRONIC_DELAY_MS);
    return () => clearTimeout(timer);
  }, [electronicKey, electronic, setKey]);
}