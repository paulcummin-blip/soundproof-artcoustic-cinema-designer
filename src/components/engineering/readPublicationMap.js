// SHARE-02Q4B: status and readiness views need the frozen publications for the
// fingerprints they compare. They read them through the authorised
// readPublishedEngineering operation (owner, or authorised collaborator), the
// same authority the reports use, never the cache entity directly.

import { fetchDurablePublication } from "@/components/engineering/versionedEngineeringAuthority";

/** @returns {Promise<Object|null>} fingerprint -> publication, null when none are readable */
export async function readPublicationMap(projectId, versionId, fingerprints) {
  const unique = [...new Set((fingerprints || []).filter(Boolean))];
  if (!projectId || !versionId || unique.length === 0) return null;
  const reads = await Promise.all(unique.map(async (fingerprint) => {
    const result = await fetchDurablePublication(projectId, versionId, { engineeringFingerprint: fingerprint });
    if (result?.readState === "error") throw new Error(result.error || "Saved engineering evidence could not be read.");
    return [fingerprint, result?.publication || null];
  }));
  const found = reads.filter(([, publication]) => publication);
  return found.length ? Object.fromEntries(found) : null;
}