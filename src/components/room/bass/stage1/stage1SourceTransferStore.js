// stage1SourceTransferStore.js
// ---------------------------------------------------------------------------
// Calculates each distinct source position's acoustic transfer ONCE per search and
// hands it to every candidate that contains it.
//
// A candidate's response is the complex sum of its sources' transfers, and one
// source's transfer does not depend on the others, so the same wall position
// appears in many candidates (and in the one-, two- and four-source searches)
// without ever changing. Calculating it once and summing it where it is used gives
// the identical response, calculated in less time. Resolution is never reduced: a
// transfer is keyed by its frequency resolution, so a 32 PPO refinement uses a
// 32 PPO transfer.
//
// If the pool cannot calculate a source (a test pool, a failed job) the candidate
// simply calculates it itself, exactly as before.
// ---------------------------------------------------------------------------

import { stage1SourceTransferKey } from "./stage1CandidateEvaluation";

export function createSourceTransferStore(pool) {
  const calculated = new Map();
  const enabled = typeof pool?.computeSource === "function";

  const sourcesOf = (candidate) => (Array.isArray(candidate?.sources) ? candidate.sources : []);

  return {
    enabled,
    /** Calculate every source position the candidates need that has not been calculated yet. */
    async ensure(candidates, pointsPerOctave) {
      if (!enabled) return { requested: 0 };
      const missing = new Map();
      for (const candidate of candidates) {
        for (const source of sourcesOf(candidate)) {
          const key = stage1SourceTransferKey(source, pointsPerOctave);
          if (!calculated.has(key) && !missing.has(key)) missing.set(key, source);
        }
      }
      await Promise.all([...missing].map(async ([key, source]) => {
        try {
          calculated.set(key, await pool.computeSource({ xNorm: source.xNorm, yNorm: source.yNorm }, { pointsPerOctave }));
        } catch {
          // Not calculated: the candidate calculates this source itself.
        }
      }));
      return { requested: missing.size };
    },
    /** The calculated transfers for one candidate's sources, or undefined when none are available. */
    forCandidate(candidate, pointsPerOctave) {
      if (!enabled) return undefined;
      const found = {};
      let any = false;
      for (const source of sourcesOf(candidate)) {
        const key = stage1SourceTransferKey(source, pointsPerOctave);
        if (calculated.has(key)) { found[key] = calculated.get(key); any = true; }
      }
      return any ? found : undefined;
    },
  };
}