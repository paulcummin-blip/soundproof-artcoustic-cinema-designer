// stage1RefinedRetention.js
// ---------------------------------------------------------------------------
// The completed Stage 1 refinement set, retained for the commissioned
// (Primary-led) recommendation. Pure.
//
// The set lives in MEMORY only. It rides on the Stage 1 result so the
// background owner can read it, but it is removed from every persisted Stage 1
// cache record, so saved designs and their engineering evidence keep exactly
// the shape and size they had before this input existed.
//
// Each retained entry is compact: identity, ordered wall references and the
// four provisional-qualification fields the existing practical ranking reads
// (selectQualifiedCandidate / bestAvailableScore). No curves, no failure text.
// ---------------------------------------------------------------------------

export const RUNTIME_ONLY_STAGE1_FIELDS = Object.freeze(["refinedCandidates"]);

/** Exactly the qualification fields the incumbent selection reads. */
export function compactQualification(q) {
  if (!q) return null;
  const group = (g) => (g ? { worstDb: g.worstDb } : null);
  return {
    version: q.version,
    key: q.key ?? null,
    status: q.status,
    p19: q.p19 ? { deviationDb: q.p19.deviationDb } : null,
    p20: q.p20 ? { primary: group(q.p20.primary), secondary: group(q.p20.secondary) } : null,
  };
}

/** Practical refinements in their existing rank order, before any finalist cut. */
export function compactRefinedCandidates(practical) {
  return (Array.isArray(practical) ? practical : []).map((f) => ({
    id: f.id,
    familyId: f.familyId,
    sources: f.sources.map((s) => ({ xNorm: s.xNorm, yNorm: s.yNorm })),
    qualification: compactQualification(f.qualification),
  }));
}

/**
 * A copy of a per-quantity results map without the runtime-only fields. Used by
 * the persistence builder; the in-memory results are not modified.
 */
export function stripRuntimeOnlyStage1Fields(results) {
  if (!results || typeof results !== "object") return results;
  const out = {};
  for (const [field, result] of Object.entries(results)) {
    if (result && typeof result === "object" && RUNTIME_ONLY_STAGE1_FIELDS.some((name) => name in result)) {
      const copy = { ...result };
      RUNTIME_ONLY_STAGE1_FIELDS.forEach((name) => { delete copy[name]; });
      out[field] = copy;
    } else {
      out[field] = result;
    }
  }
  return out;
}