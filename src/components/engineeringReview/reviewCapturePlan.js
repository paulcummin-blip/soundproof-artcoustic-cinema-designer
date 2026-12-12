// reviewCapturePlan.js
// ---------------------------------------------------------------------------
// Decides WHEN an engineering assessment is complete enough to archive. Pure and
// read-only: it looks at the statuses and fingerprints the recommendation hook
// already publishes and calculates nothing.
//
//   Stage 1 only   Stage 1 is complete and Stage 2 cannot run yet because no
//                  subwoofer model or design target is selected. A provisional,
//                  model-independent set.
//   Stage 1 + 2    Stage 2 is complete for the CURRENT inputs. The formal set.
//
// Anything in between (discovering, evaluating, error, a stale Stage 2 result) is
// not captured: no intermediate or incomplete assessment ever reaches the archive.
// ---------------------------------------------------------------------------

// Once the dealer recommendation has finished (or cannot run) the presented
// options are final, so a short pause is enough. If it has not reported, wait
// longer for the presented options to stop changing.
const SETTLED_DELAY_MS = 3000;
const UNSETTLED_DELAY_MS = 20000;

/**
 * @returns {null | { kind: "stage1" | "stage2", key: string, delayMs: number }}
 */
export function resolveCapturePlan({ projectId, versionId, rec, recommendationSettled = false }) {
  if (!projectId || !versionId || !rec) return null;
  if (rec.stage1Status !== "complete" || !rec.stage1Fingerprint) return null;
  if ((rec.stage1Options || []).length !== 3 || !rec.stage1Options.every((o) => o?.ready)) return null;

  let kind = null;
  if (rec.status === "complete" && rec.isCurrent && rec.stage2Fingerprint && rec.stage2Review) kind = "stage2";
  else if (rec.status === "awaiting-prerequisites") kind = "stage1";
  if (!kind) return null;

  return {
    kind,
    // The identity that makes an assessment distinct: the existing engineering fingerprints.
    key: [projectId, versionId, rec.stage1Fingerprint, kind === "stage2" ? rec.stage2Fingerprint : "-"].join("|"),
    delayMs: recommendationSettled ? SETTLED_DELAY_MS : UNSETTLED_DELAY_MS,
  };
}