export const PERSISTENCE_OUTCOME = Object.freeze({
  VERIFICATION_UNAVAILABLE: "verification_unavailable",
  ADMISSION_DENIED: "admission_denied",
  OUTCOME_UNVERIFIED: "outcome_unverified",
  FAILED: "persistence_failed",
});

const admissionCodes = new Set([
  "EDITING_DISABLED", "EDITING_CONTROL_REQUIRED", "EXPIRED", "IN_USE",
  "RECOVERY_REQUIRED", "EDITING_CONFLICT", "CONTROLLED_SAVE_NOT_READY",
  "EVIDENCE_CONFLICT", "DESIGN_CONFLICT",
]);
const definitiveCodes = new Set(["RECORD_TOO_LARGE", "EVIDENCE_UPLOAD_FAILED", "EVIDENCE_VERIFY_FAILED"]);

export function classifyPersistenceWrite(error) {
  if (error?.persistenceOutcome) return error.persistenceOutcome;
  const data = error?.response?.data;
  const code = data?.error || data?.code || error?.code;
  const status = Number(error?.response?.status ?? error?.status);
  if (admissionCodes.has(code) || status === 401 || status === 403) return PERSISTENCE_OUTCOME.ADMISSION_DENIED;
  if (definitiveCodes.has(code) || [400, 413, 422].includes(status)) return PERSISTENCE_OUTCOME.FAILED;
  return PERSISTENCE_OUTCOME.OUTCOME_UNVERIFIED;
}

export function persistenceError(persistenceOutcome, message, cause) {
  return Object.assign(new Error(message, { cause }), { persistenceOutcome, response: cause?.response });
}

export function verificationError(message, cause) {
  return persistenceError(PERSISTENCE_OUTCOME.VERIFICATION_UNAVAILABLE, message, cause);
}
