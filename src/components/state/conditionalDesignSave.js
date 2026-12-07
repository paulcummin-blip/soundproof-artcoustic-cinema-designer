import { observeSaveEvidence } from './saveReliabilityEvidence.js';
import { base44 } from "@/api/base44Client";
import { markEngineeringPublicationIntent } from "@/components/engineering/engineeringPublicationIntentStore";
import { stableStringify } from "@/components/proposal/engineeringAuthority/engineeringFingerprint";

// Uses the existing records and permissions. No new revision field or lock.
// The SDK's single-id conditional update rechecks updated_date at write time.
export const DESIGN_CONFLICT = "DESIGN_SAVE_CONFLICT";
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
// ADI-ARCH-01 Gate 1: only a design write that actually reached storage is a
// genuine reason to republish engineering. A no-op save records nothing.
function markDesignWrite(baseline, kind, patch) {
  if (kind === "version" && patch && "design_state" in patch) {
    markEngineeringPublicationIntent(baseline?.project?.id, baseline?.version?.id, "design-saved");
  }
}
async function conditionalWrite(baseline, kind, patch, assertScope, client) {
  assertSaveBaseline(baseline, baseline?.project?.id, baseline?.version?.id);
  const entity = client.entities[kind === "version" ? "ProjectVersion" : "Project"];
  patch = wireCopy(patch);
  const original = baseline[kind];
  const keys = Object.keys(patch);
  const row = await latest(entity, original.id);
  assertScope();
  verifyIdentity(row, baseline, kind);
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
  let result, failure;
  try {
    observeSaveEvidence(baseline, "dispatched");
    result = await entity.updateMany(query, { $set: patch });
  } catch (error) { failure = error; }
  if (result?.updated === 1) {
    observeSaveEvidence(baseline, "acknowledged");
    markDesignWrite(baseline, kind, patch);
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
    markDesignWrite(baseline, kind, patch);
    baseline[kind] = observed;
    return observed;
  }
  if (!matches(observed, original, keys)) {
    throw conflict(baseline, "A newer saved change won the save conflict. It was not overwritten.");
  }
  if (failure) throw failure;
  throw new Error("The record changed while saving. Your edits remain open; retry the save.");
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