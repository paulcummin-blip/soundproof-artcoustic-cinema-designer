// sharedEditAuthority.js
// ----------------------
// SHARE-02M: one answer to "is this project read-only for the current viewer?".
// A shared project is read-only UNLESS the viewer currently holds server-granted
// editing control (editing-control status "editing"). Projects that are not
// shared are never read-only here. While control is being acquired, lost, in use
// elsewhere, expired or errored, a shared project stays read-only.

import { isSharedProject } from "@/components/state/sharedProjectStore";
import { getEditingControlState } from "@/components/state/editingControlStore";

export function holdsEditingControl(projectId, ecState = getEditingControlState()) {
  return !!projectId && ecState.status === "editing" && ecState.projectId === String(projectId);
}

export function isSharedReadOnly(projectId, ecState = getEditingControlState()) {
  if (!projectId || !isSharedProject(projectId)) return false;
  return !holdsEditingControl(projectId, ecState);
}