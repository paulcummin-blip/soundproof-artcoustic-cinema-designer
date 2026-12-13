export const PERSISTENCE_OUTCOME = Object.freeze({
  VERIFICATION_UNAVAILABLE: "verification_unavailable",
  ADMISSION_DENIED: "admission_denied",
  OUTCOME_UNVERIFIED: "outcome_unverified",
  FAILED: "persistence_failed",
});

const admissionCodes = new Set([
  "EDITING_DISABLED", "EDITING_CONTROL_REQUIRED", "EXPIRED", "IN_USE",
  "RECOVERY_REQUIRED", "EDITING_CONFLICT", "CONTROLLED_SAVE_NOT_READY",
  "EVIDENCE_CONFLICT", "DESIGN_CONFLICT", "CACHE_RECORD_QUARANTINED", "STALE_REVISION",
]);
const definitiveCodes = new Set(["CACHE_RATE_LIMITED", "RECORD_TOO_LARGE", "EVIDENCE_UPLOAD_FAILED", "EVIDENCE_VERIFY_FAILED", "EVIDENCE_STORAGE_UNAVAILABLE"]);

export function classifyPersistenceWrite(error) {
  if (error?.persistenceOutcome) return error.persistenceOutcome;
  const data = error?.response?.data ?? error?.data;
  const code = data?.error || data?.code || error?.code;
  const status = Number(error?.response?.status ?? error?.status);
  if (code === "ENGINEERING_PREREQUISITE_UNAVAILABLE" || code === "EVIDENCE_UNAVAILABLE") return PERSISTENCE_OUTCOME.VERIFICATION_UNAVAILABLE;
  if (admissionCodes.has(code) || status === 401 || status === 403) return PERSISTENCE_OUTCOME.ADMISSION_DENIED;
  if (definitiveCodes.has(code) || [400, 413, 422].includes(status)) return PERSISTENCE_OUTCOME.FAILED;
  return PERSISTENCE_OUTCOME.OUTCOME_UNVERIFIED;
}

export function persistenceError(persistenceOutcome, message, cause) {
  return Object.assign(new Error(message, { cause }), { persistenceOutcome, response: cause?.response });
}

// Editing authority is not held (another editor, an expired or unacquired session).
// Nothing was attempted and nothing failed: the completed work is retained and the
// save simply cannot be admitted yet. Never a calculation failure or a save failure.
export const EDITING_UNAVAILABLE_MESSAGE =
  "ADI completed its analysis. The result will be saved when editing control is available.";

export function editingUnavailableError(cause) {
  return Object.assign(persistenceError(PERSISTENCE_OUTCOME.ADMISSION_DENIED, EDITING_UNAVAILABLE_MESSAGE, cause), { editingUnavailable: true });
}

export const isEditingUnavailable = (error) => error?.editingUnavailable === true;

export function verificationError(message, cause) {
  return persistenceError(PERSISTENCE_OUTCOME.VERIFICATION_UNAVAILABLE, message, cause);
}


export async function verifyPersistencePrerequisite(work, message) {
  try { return await work(); }
  catch (error) { throw verificationError(message, error); }
}

export async function writePlacementCache(work, name) {
  try {
    const result = await work();
    // An unsettled shared acknowledgement leaves storage outcome unresolved.
    if (result?.editing_settled === false) throw new Error("Editing settlement was not verified.");
    return result;
  } catch (error) {
    const outcome = classifyPersistenceWrite(error);
    const message = {
      [PERSISTENCE_OUTCOME.VERIFICATION_UNAVAILABLE]: `${name} prerequisites could not be verified.`,
      [PERSISTENCE_OUTCOME.ADMISSION_DENIED]: `${name} save was blocked. Verify editing control and try again.`,
      [PERSISTENCE_OUTCOME.OUTCOME_UNVERIFIED]: `${name} save outcome could not be verified. Check the saved evidence before retrying.`,
      [PERSISTENCE_OUTCOME.FAILED]: `${name} could not be saved.`,
    }[outcome];
    throw persistenceError(outcome, message, error);
  }
}

export async function findPlacementWriteTarget(entity, query, name) {
  return verifyPersistencePrerequisite(async () => {
    const rows = await entity.filter(query, "-updated_date", 1);
    if (!Array.isArray(rows)) throw new Error("Invalid cache response.");
    return rows[0]?.id ?? null;
  }, `The saved ${name} evidence could not be read. Retry verification.`);
}