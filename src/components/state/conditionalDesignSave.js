import { observeSaveEvidence } from './saveReliabilityEvidence.js';
import { base44 } from "@/api/base44Client";
import { stableStringify } from "@/components/proposal/engineeringAuthority/engineeringFingerprint";

// Uses the existing records and permissions. No new revision field or lock.
// The SDK's single-id conditional update rechecks updated_date at write time.
export const DESIGN_CONFLICT = "DESIGN_SAVE_CONFLICT";
// A protected (controlled-save) project is written only by the server's authorised
// editing-session save. A direct write is never attempted for it from here.
export const PROTECTED_SAVE_BLOCKED = "PROTECTED_SAVE_BLOCKED";
// The write was dispatched and the server updated no records while the record stayed unchanged.
export const SAVE_NOT_ACCEPTED = "SAVE_NOT_ACCEPTED";
export const PROTECTED_SAVE_MESSAGE = "This is a protected project and no authorised editing session is active, so saving is paused. Nothing was written. Your changes are kept in this browser.";
export const isProtectedRecord = record => record?.controlled_save === true;
export const isProtectedBaseline = baseline => isProtectedRecord(baseline?.project) || isProtectedRecord(baseline?.version);
export const protectedSaveError = () => Object.assign(new Error(PROTECTED_SAVE_MESSAGE), { code: PROTECTED_SAVE_BLOCKED });
// Compare the JSON actually sent to storage, not omitted undefined properties.
const wireCopy = value => JSON.parse(JSON.stringify(value ?? null));
const same = (a, b) => stableStringify(wireCopy(a)) === stableStringify(wireCopy(b));
export const createSaveBaseline = (project, version) => ({ project: wireCopy(project), version: wireCopy(version) });

// Revision-only metadata can advance without changing the design applied in
// the editor. Still install the new baseline before enabling any mutation.
export function sameHydratedDesign(previous, fresh) {
  if (!previous?.project?.id || !previous?.version?.id || !fresh?.version?.id) return false;
  if (previous.version.id !== fresh.version.id || previous.version.project_id !== fresh.version.project_id
      || previous.version.account_id !== fresh.version.account_id) return false;
  const { updated_date: oldRevision, ...oldProject } = previous.project;
  const { updated_date: newRevision, ...newProject } = fresh.project || {};
  return same(oldProject, newProject) && same(previous.version.design_state, fresh.version.design_state);
}

export function assertSaveBaseline(baseline, projectId, versionId) {
  if (baseline?.conflict) throw Object.assign(new Error(baseline.conflict), { code: DESIGN_CONFLICT });
  if (!baseline?.project?.id || !baseline?.version?.id || baseline.project.id !== projectId || baseline.version.id !== versionId ||
      baseline.version.project_id !== projectId) {
    throw new Error("The saved design baseline is unavailable. Keep your changes open and reopen the saved design in another tab before retrying.");
  }
}
function conflict(baseline, detail) {
  const partial = baseline.sharedCommitPending ? " Shared room changes from this save already completed; the design save did not complete." : "";
  const message = detail + partial + " Your unsaved edits are kept in this tab. Review them before reloading the saved version.";
  baseline.conflict = message;
  return Object.assign(new Error(message), { code: DESIGN_CONFLICT });
}
function matches(row, expected, keys) {
  return keys.every(key => same(row?.[key], expected?.[key]));
}
async function latest(entity, id) {
  const rows = await entity.filter({ id }, "-updated_date", 1);
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].id !== id) {
    throw new Error("The saved record could not be verified. Your edits remain open; retry when the connection is available.");
  }
  return rows[0];
}
function verifyIdentity(row, baseline, kind) {
  const expected = baseline[kind];
  if (row.id !== expected.id || row.account_id !== expected.account_id ||
      (kind === "version" && row.project_id !== baseline.project.id)) {
    throw conflict(baseline, "The saved project or version identity changed. Saving was stopped.");
  }
}
export async function assertDesignUnchanged(baseline, projectId, versionId, client = base44) {
  assertSaveBaseline(baseline, projectId, versionId);
  const row = await latest(client.entities.ProjectVersion, versionId);
  verifyIdentity(row, baseline, "version");
  if (!same(row.design_state, baseline.version.design_state)) {
    throw conflict(baseline, "Another tab or session changed this design. Saving was stopped.");
  }
  return row;
}
async function conditionalWrite(baseline, kind, patch, assertScope, client, strictVersion = false) {
  assertSaveBaseline(baseline, baseline?.project?.id, baseline?.version?.id);
  const entity = client.entities[kind === "version" ? "ProjectVersion" : "Project"];
  patch = wireCopy(patch);
  const original = baseline[kind];
  const keys = Object.keys(patch);
  // A version-only flush can perform its required baseline comparison on
  // the same fresh read that supplies the conditional revision. No shared
  // write intervenes. Keep the stricter preflight even for identical patches.
  const row = strictVersion
    ? await assertDesignUnchanged(baseline, baseline.project.id, original.id, client)
    : await latest(entity, original.id);
  assertScope();
  verifyIdentity(row, baseline, kind);
  // Protected record: refuse before any write is dispatched.
  if (isProtectedRecord(row)) throw protectedSaveError();
  // A lost response may already have saved exactly this payload.
  if (matches(row, patch, keys)) {
    if (!matches(original, patch, keys)) {
      observeSaveEvidence(baseline, "acknowledged");
      observeSaveEvidence(baseline, "alreadyPresent");
      observeSaveEvidence(baseline, "recovered");
    }
    baseline[kind] = row;
    return row;
  }
  if (!matches(row, original, keys)) {
    throw conflict(baseline, kind === "version"
      ? "Another tab or session changed this design. Saving was stopped."
      : "Another tab or session changed the shared room details. Saving was stopped.");
  }
  if (!row.updated_date) throw new Error("The saved record has no revision timestamp. Saving was stopped; your edits remain open.");
  const query = { id: row.id, updated_date: row.updated_date };
  if (kind === "version") query.project_id = baseline.project.id;
  // Keep the full baseline and conflict comparison. Only a large, direct
  // version save can use a smaller atomic update. A removed field, unsafe
  // path, or unknown shape retains the ordinary full replacement.
  let mutation = { $set: patch };
  if (kind==='version' && patch.design_state && row.design_state &&
      !Array.isArray(row.design_state) && !Array.isArray(patch.design_state) &&
      typeof row.design_state==='object' && typeof patch.design_state==='object' &&
      JSON.stringify(patch).length > 65536 &&
      Object.keys(row.design_state).every(k=>Object.hasOwn(patch.design_state,k))) {
    const set = {};
    for(const [k,v] of Object.entries(patch.design_state)){
      if(!Object.hasOwn(row.design_state,k) || JSON.stringify(row.design_state[k])!==JSON.stringify(v))
        set['design_state.'+k]=v;
    }
    if(Object.keys(set).length && Object.keys(set).every(k=>/^design_state[.][a-zA-Z][a-zA-Z0-9_]*$/.test(k)
        && !['design_state.constructor','design_state.prototype'].includes(k)) &&
        JSON.stringify(set).length < JSON.stringify(patch).length/2) mutation = { $set:set };
  }
  let result, failure;
  try {
    observeSaveEvidence(baseline, "dispatched");
    result = await entity.updateMany(query, mutation);
  } catch (error) { failure = error; }
  if (result?.updated === 1 && mutation.$set !== patch) {
    const saved = await latest(entity, original.id);
    assertScope();
    verifyIdentity(saved,baseline,kind);
    if (!matches(saved,patch,keys)) throw conflict(baseline,'The saved design changed during verification. Your edits remain open.');
    observeSaveEvidence(baseline, "acknowledged");
    baseline[kind]=saved;
    return saved;
  }
  if (result?.updated === 1) {
    observeSaveEvidence(baseline, "acknowledged");
    baseline[kind] = wireCopy({ ...row, ...patch });
    return baseline[kind];
  }
  // Neither a rejected request nor zero matches is permission to overwrite.
  // Reconcile the existing record, including a successful write with lost reply.
  const status = Number(failure?.response?.status || failure?.status);
  const definitiveRejection = result?.updated === 0 || [400, 401, 403, 404, 409, 422].includes(status);
  if (definitiveRejection) observeSaveEvidence(baseline, "rejected");
  observeSaveEvidence(baseline, "reconciled");
  const observed = await latest(entity, row.id);
  assertScope();
  verifyIdentity(observed, baseline, kind);
  if (matches(observed, patch, keys)) {
    if (definitiveRejection) observeSaveEvidence(baseline, "alreadyPresent");
    observeSaveEvidence(baseline, "acknowledged");
    observeSaveEvidence(baseline, "recovered");
    baseline[kind] = observed;
    return observed;
  }
  if (!matches(observed, original, keys)) {
    throw conflict(baseline, "A newer saved change won the save conflict. It was not overwritten.");
  }
  if (failure) throw failure;
  // Zero records updated while the record is exactly as it was read: nothing changed
  // underneath the save, so the write itself was refused. Not a concurrent change.
  if (result?.updated === 0 && observed.updated_date === row.updated_date) {
    throw Object.assign(new Error("The save was not accepted: no records were updated and the saved design is unchanged. Your edits remain open."), { code: SAVE_NOT_ACCEPTED });
  }
  throw new Error("The record changed while saving. Your edits remain open; retry the save.");
}
export async function saveVersionOnlyConditionally(baseline, designState, assertScope = () => {}, client = base44) {
  const row = await conditionalWrite(baseline, "version", { design_state: designState }, assertScope, client, true);
  baseline.sharedCommitPending = false;
  return row;
}
export async function saveDesignConditionally(baseline, designState, assertScope = () => {}, client = base44) {
  const row = await conditionalWrite(baseline, "version", { design_state: designState }, assertScope, client);
  baseline.sharedCommitPending = false;
  return row;
}
export async function saveSharedConditionally(baseline, patch, assertScope = () => {}, client = base44) {
  const changed = !matches(baseline?.project, patch, Object.keys(patch));
  const row = await conditionalWrite(baseline, "project", patch, assertScope, client);
  if (changed) baseline.sharedCommitPending = true;
  return row;
}