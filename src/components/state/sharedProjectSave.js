import { observeSaveEvidence } from './saveReliabilityEvidence.js';
// sharedProjectSave.js
// ---------------------
// Routes shared-project design persistence through the server's authorised
// save operation (SHARE-02B). For pilot projects with active editing control,
// saves go through projectSharePilot's "save" action instead of direct
// conditional writes. For non-pilot projects or when the grant is inactive,
// the existing conditional save path is used unchanged.
//
// This preserves existing design payloads, engineering behaviour and
// conditional-save protection. The server's saveWithEditingControl module
// admits, writes conditionally (fenced against updated_date + scope), and
// settles. The client does NOT assertDesignUnchanged — the server handles
// fencing internally.

import { base44 } from "@/api/base44Client";
import { isSharedEditingProject, isSharedProject, rememberSharedSaveRevision } from "@/components/state/sharedProjectStore";
import { invalidateProjectRead } from "@/components/state/projectReadCache";
import { getEditingControlState, saveSharedProject, formatSaveError, getEditingControlMessage } from "@/components/state/editingControlStore";

// Compare the JSON actually sent to storage (same rule as conditionalDesignSave).

/**
 * Human-readable message for why a save is blocked. Uses the current editing
 * control state to provide a specific explanation.
 */
export function getSaveBlockedMessage(projectId) {
  const ecState = getEditingControlState();
  if (ecState.projectId === String(projectId)) {
    return getEditingControlMessage(ecState);
  }
  return "This project cannot be saved in the current state.";
}
import { saveDesignConditionally, saveSharedConditionally } from "@/components/state/conditionalDesignSave";

/**
 * Determine whether a project's saves must route through the server.
 *
 * Returns 'server' if the project is a pilot project with active editing
 * control, 'blocked' if another editor holds control, or 'direct' for
 * normal (non-pilot or grant-inactive) projects.
 */
export function getSaveMode(projectId, ecState = getEditingControlState()) {
  if (!projectId) return "direct";
  if (ecState.projectId === String(projectId) && (ecState.status === "verifying" ||
      (ecState.status === "editing" && ecState.expiresAt != null && ecState.expiresAt <= Date.now()))) return "blocked";
  if (ecState.projectId === String(projectId) && ecState.ordinaryOwner) {
    return ecState.status === "editing" ? "direct" : "blocked";
  }
  if (!isSharedEditingProject(projectId)) return "direct";
  if (ecState.status === "editing" && ecState.projectId === String(projectId)) return "server";
  // Any other state for this project (acquiring, syncing the latest design,
  // in_use, expired, error) means control is not held: block for owner and
  // collaborator alike so neither can write around the editing authority.
  if (ecState.projectId === String(projectId) && ecState.status !== "idle") return "blocked";
  // idle: a recipient never holds control; block.
  if (isSharedProject(projectId)) return "blocked";
  // Owner of a pilot project with grant inactive: normal direct save.
  return "direct";
}

/**
 * Save design state + shared fields, routing through the server for pilot
 * projects with editing control. For non-pilot or grant-inactive projects,
 * uses the existing conditional save path.
 *
 * @param {string} projectId
 * @param {object} baseline  — save baseline (from conditionalDesignSave)
 * @param {object} designState — the design_state to persist
 * @param {object|null} sharedData — shared project fields, or null
 * @param {function} assertScope — scope guard callback
 * @returns {Promise<object>} — the updated version row (or baseline version)
 * @throws {Error} if the save fails or is blocked
 */
export async function saveDesignStateRouted(projectId, baseline, designState, sharedData, assertScope) {
  const mode = getSaveMode(projectId);

  if (mode === "blocked") {
    const ecState = getEditingControlState();
    throw new Error(getEditingControlMessage(ecState));
  }

  if (mode === "server") {
    // Route through the server's authorised save operation.
    const changes = { design_state: designState };
    if (sharedData) changes.shared_fields = sharedData;
    // Submit the exact revision loaded by this session. The server rejects
    // saves whose baseline is missing or no longer current.
    const revision = baseline?.version?.updated_date || null;
    observeSaveEvidence(baseline, "dispatched");
    const versionId = baseline?.version?.id;
    // read_shared is recipient-only. An owner verifies a missing reply through
    // the same account-scoped reads as opening the design, without cached rows.
    const readOwnedDesign = isSharedProject(projectId) ? null : async () => {
      const [project] = await base44.entities.Project.filter({ id: projectId }, "-updated_date", 1);
      if (!project || project.active_version_id !== versionId) return {};
      const [version] = await base44.entities.ProjectVersion.filter({ id: versionId, project_id: projectId }, "-updated_date", 1);
      return { project, version };
    };
    const result = await saveSharedProject(projectId, changes, revision, versionId, readOwnedDesign);
    if (!result.saved) {
      if (result.staleRevision || result.conflict || result.inUse) observeSaveEvidence(baseline, "rejected");
      const error = new Error(formatSaveError(result));
      // Keep the existing UI error classification and annotate telemetry only.
      if (result.staleRevision || result.conflict || result.inUse) error.saveReliabilityConflict = true;
      if (result.rateLimited) error.code = "RATE_LIMIT_WAIT";
      if (result.accountCheckPending) error.code = "ACCOUNT_CHECK_PENDING";
      throw error;
    }
    // Evict the pre-save read pair only after an authoritative acknowledgement.
    rememberSharedSaveRevision(projectId, baseline?.version?.id, result.revision);
    invalidateProjectRead(projectId, baseline?.version?.id);
    observeSaveEvidence(baseline, "acknowledged");
    // Update the baseline locally so subsequent saves don't conflict.
    if (baseline?.version) {
      baseline.version = { ...baseline.version, design_state: designState, updated_date: result.revision ?? null };
    }
    if (sharedData && baseline?.project) {
      baseline.project = { ...baseline.project, ...sharedData };
    }
    return baseline?.version;
  }

  // Direct (non-pilot or grant-inactive): existing conditional save path.
  if (sharedData) {
    await saveSharedConditionally(baseline, sharedData, assertScope);
  }
  await saveDesignConditionally(baseline, designState, assertScope);
  return baseline?.version;
}