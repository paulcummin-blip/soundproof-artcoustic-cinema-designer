// LIBRARY-02 — candidate values. A candidate is one source's stated value for a field.
// Nothing here chooses between candidates: competing values are always preserved.

export const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export const mmFromM = (m) => (num(m) === null ? null : Math.round(m * 10000) / 10);

const isEmpty = (v) =>
  v === null || v === undefined || v === "" || (typeof v === "number" && !Number.isFinite(v));

const SOURCE_EVIDENCE = {
  registry: "application_stored",
  speakerData: "application_stored",
  subwooferData: "application_stored",
  bassCapability: "application_stored",
  crossover: "application_stored",
  dimensions: "application_stored",
  overrides: "application_stored",
};

/** One candidate value. Returns null when the source states nothing. */
export function cand(source, value, extra = {}) {
  if (isEmpty(value)) return null;
  return {
    source,
    value,
    evidence: extra.evidence || SOURCE_EVIDENCE[source] || "application_stored",
    role: extra.role || null,
    variant: extra.variant || null,
    note: extra.note || null,
  };
}

const stable = (v) => {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v).sort().map((k) => `${k}:${stable(v[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
};

export function canonicalValue(v) {
  if (typeof v === "number") return `n:${Math.round(v * 1e6) / 1e6}`;
  if (typeof v === "boolean") return `b:${v}`;
  if (typeof v === "string") return `s:${v.trim().toLowerCase()}`;
  return `o:${stable(v)}`;
}

/**
 * Field status from its candidates.
 *  missing       no source states a value
 *  single        one source states it
 *  consistent    two or more sources state the same value
 *  descriptive   free-text description, shown but not compared
 *  conflicting   different sources state different values
 *  role_specific the only differences are between role variants of one source
 */
export function resolveFieldStatus(candidates, { descriptive = false } = {}) {
  if (!candidates.length) return "missing";
  const sources = new Set(candidates.map((c) => c.source));
  if (descriptive) return "descriptive";
  const distinct = new Set(candidates.map((c) => canonicalValue(c.value)));
  if (distinct.size === 1) return sources.size > 1 ? "consistent" : "single";
  const differsAcrossSources = candidates.some((a) =>
    candidates.some((b) => a.source !== b.source && canonicalValue(a.value) !== canonicalValue(b.value)));
  return differsAcrossSources ? "conflicting" : "role_specific";
}

/** Strongest evidence class present among the candidates. */
export function fieldEvidence(candidates) {
  if (!candidates.length) return "unavailable";
  if (candidates.some((c) => c.evidence === "manufacturer")) return "manufacturer";
  if (candidates.some((c) => c.evidence === "database_unapproved")) return "database_unapproved";
  return candidates[0].evidence;
}