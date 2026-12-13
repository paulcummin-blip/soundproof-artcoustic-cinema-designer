import { PERSISTENCE_OUTCOME as OUTCOME, classifyPersistenceWrite, persistenceError, verificationError, isEditingUnavailable } from "../persistenceOutcome.js";
import { OPTIMISER_FAILURE_STATUS as STATUS } from "./optimiserPlanConstants.js";

export function completedPlanFailure(error) {
  const kind = error?.persistenceOutcome || classifyPersistenceWrite(error);
  const status = {
    [OUTCOME.VERIFICATION_UNAVAILABLE]: STATUS.PLAN_VERIFICATION_UNAVAILABLE,
    [OUTCOME.ADMISSION_DENIED]: STATUS.PLAN_SAVE_BLOCKED,
    [OUTCOME.OUTCOME_UNVERIFIED]: STATUS.PLAN_OUTCOME_UNVERIFIED,
    [OUTCOME.FAILED]: STATUS.PLAN_SAVE_FAILED,
  }[kind];
  return {
    status, category: status, message: error?.message || "The ADI save outcome could not be verified.",
    ...(isEditingUnavailable(error) ? { editingUnavailable: true } : {}),
  };
}

// Completed-plan persistence only. No search, calculation, apply or publication.
const stable = value => JSON.stringify(sort(value));
function sort(value) {
  if (Array.isArray(value)) return value.map(sort);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(k => [k, sort(value[k])]));
  return value;
}
export function sameCompletedPlan(a, b) {
  return !!a?.run?.runId && a.run.runId === b?.run?.runId && stable(a) === stable(b);
}
export function planSaveDeadline(stage, work, deadlineMs = 20000) {
  let timer;
  return Promise.race([Promise.resolve().then(work), new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(stage + " timed out; persistence is not yet verified.")), deadlineMs);
  })]).finally(() => clearTimeout(timer));
}
// Take part in the autosave already running for this version rather than
// returning early and treating its in-flight lock as a changed design.
export function joinDesignAutosave(bucket, save) {
  if (bucket.autosaveTask) return bucket.autosaveTask;
  const task = save();
  bucket.autosaveTask = task;
  const clear = () => { if (bucket.autosaveTask === task) bucket.autosaveTask = null; };
  task.then(clear, clear);
  return task;
}

export async function saveCompletedPlan({projectId, versionId, plan, readVersion, writePlan, current, deadlineMs = 20000, onStage = () => {}}) {
  if (!plan?.run?.runId || plan.projectId !== projectId || plan.versionId !== versionId ||
      !plan.designFingerprint) throw persistenceError(OUTCOME.ADMISSION_DENIED, "The completed plan has no matching project, version or design identity.");
  const bounded = (stage, work) => {
    onStage(stage);
    return planSaveDeadline(stage, work, deadlineMs);
  };
  const read = async stage => {
    if (!current()) throw new Error("The design changed before plan persistence could be verified.");
    const row = await bounded(stage, readVersion);
    if (row?.id !== versionId || row?.project_id !== projectId) throw new Error("The saved version identity does not match the completed plan.");
    if (!current()) throw new Error("The design changed during plan persistence.");
    return row.design_state?.optimiser_plan || null;
  };
  let existing;
  try { existing = await read("plan-read-before-save"); }
  catch (error) { throw verificationError("The saved version could not be verified. " + error.message, error); }
  if (sameCompletedPlan(existing, plan)) return {at: Date.now(), reused: true};
  if (existing?.run?.runId !== plan.run.runId &&
      Date.parse(existing?.run?.startedAt) > Date.parse(plan.run.startedAt)) {
    throw persistenceError(OUTCOME.ADMISSION_DENIED,
      "A newer optimisation is saved for this version; the older plan was retained without overwriting it.");
  }
  let writeError;
  try { await bounded("plan-version-update", () => writePlan(plan)); }
  catch (error) { writeError = error; }
  // STEP-4: writePlan resolves only after the version write itself was acknowledged
  // as committed (a conditional update that matched exactly one row, or the server's
  // admitted save). That acknowledgement establishes the outcome; no second read.
  if (!writeError) return {at: Date.now(), reused: false};
  // A failed or lost acknowledgement may still have been a successful write. Read the
  // stored version: a Retry must reuse an exact stored result rather than create another run.
  let saved;
  try { saved = await read("plan-readback-verification"); }
  catch (error) {
    const kind = writeError ? classifyPersistenceWrite(writeError) : OUTCOME.OUTCOME_UNVERIFIED;
    throw persistenceError(kind, [writeError?.message, error.message].filter(Boolean).join(" / "), writeError || error);
  }
  if (!sameCompletedPlan(saved, plan)) {
    throw persistenceError(writeError ? classifyPersistenceWrite(writeError) : OUTCOME.FAILED,
      writeError?.message || "The version update returned, but readback did not contain the exact completed plan.", writeError);
  }
  return {at: Date.now(), reused: false, acknowledgementRecovered: !!writeError};
}