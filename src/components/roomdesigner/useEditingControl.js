// useEditingControl.js
// ---------------------
// React hook that manages the SHARE-02 collaborative editing control lifecycle.
//
// On mount (or when the project changes):
//   - If the project is a pilot project, acquires editing control from the server.
//   - Schedules renewal against the last verified expiry.
//   - On unmount or project switch, releases editing control.
//
// Returns the current editing control state from the store, which components
// use to show messaging and gate edits/saves.

import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/use-toast";
import {
  acquireEditingControl,
  canRenewEditingControl,
  renewEditingControl,
  releaseEditingControl,
  getEditingControlState,
  subscribeEditingControl,
} from "@/components/state/editingControlStore";
import { isSharedEditingProject, isSharedProject, confirmOwnerGrant, pilotProjectIdsForOwner, isPilotProject, isPilotRecipient } from "@/components/state/sharedProjectStore";

const RENEW_LEAD_MS = 25_000;
// Route remounts share the same client store. Finish cleanup before another
// mount can replace the departing session's identity or fencing token.
let transition = Promise.resolve();
let departingRelease = Promise.resolve();

export function waitForDepartingEditingRelease() {
  return departingRelease;
}
function queueTransition(run) {
  transition = transition.then(run).catch(() => {});
}

// Read-only subscription. Display components use this; only the System
// Designer page owns the lifecycle via useEditingControl.
export function useEditingControlState() {
  const [ecState, setEcState] = useState(getEditingControlState());
  useEffect(() => {
    setEcState(getEditingControlState());
    return subscribeEditingControl(() => setEcState(getEditingControlState()));
  }, []);
  return ecState;
}

export function useEditingControl(projectId, { reloadLatest, designerUser, beforeRelease } = {}) {
  const designerIdentity = designerUser === undefined ? undefined : designerUser?.id
    ? JSON.stringify([designerUser.id, designerUser.account_id, designerUser.access_context?.capabilities?.commercial]) : null;
  const [entry, setEntry] = useState(null);
  const ecState = useEditingControlState();
  const reloadRef = useRef(reloadLatest);
  reloadRef.current = reloadLatest;

  // Acquire / release on project change.
  useEffect(() => {
    const pid = projectId ? String(projectId) : null;
    if (!pid || designerIdentity === null) return undefined;

    const opening = new AbortController();
    let cancelled = false;
    let session = null;
    let renewTimer = null;
    let scheduledExpiry = null;
    const stopRenewal = () => {
      if (renewTimer !== null) clearTimeout(renewTimer);
      renewTimer = null;
    };
    const canRenew = () => !cancelled && canRenewEditingControl(pid, session);
    const unsubscribe = subscribeEditingControl(() => {
      if (!canRenew()) {
        stopRenewal();
        return;
      }
      const expiry = getEditingControlState().expiresAt;
      if (!Number.isFinite(expiry) || expiry === scheduledExpiry) return;
      stopRenewal();
      scheduledExpiry = expiry;
      renewTimer = setTimeout(() => {
        renewTimer = null;
        if (canRenew()) void renewEditingControl(pid, session);
      }, Math.max(0, expiry - Date.now() - RENEW_LEAD_MS));
    });

    const acquire = (ownerEntry, controlledEntry) => {
      if (cancelled) return undefined;
      const acquisition = acquireEditingControl(pid, {
        ownerEntry, controlledEntry,
        beforeEditing: () => (cancelled ? null : reloadRef.current?.()),
      });
      session = getEditingControlState().session;
      return acquisition;
    };
    // Eligible owners occupy the same session even before granting access.
    queueTransition(async () => {
      const record = (kind) => {
        if (!cancelled && designerIdentity !== undefined) setEntry({ pid, designerIdentity, kind });
      };
      try {
        const designer = designerIdentity !== undefined;
        const shared = designer
          ? isSharedProject(pid) || (isPilotRecipient(designerUser) && isPilotProject(pid)) ||
            await confirmOwnerGrant(pid, { requireAnswer: true, signal: opening.signal, ownerAccountId: designerUser.account_id, ownerUser: designerUser,
              registeredOwner: pilotProjectIdsForOwner(designerUser).includes(pid) })
          : isSharedEditingProject(pid) || await confirmOwnerGrant(pid);
        if (cancelled) return;
        if (!shared) { record("ordinary"); return; }
        record("controlled");
        await acquire(shared === "owner", shared === "controlled");
      } catch {
        record("unavailable");
      }
    });

    return () => {
      cancelled = true;
      opening.abort();
      stopRenewal();
      unsubscribe();
      queueTransition(async () => {
        if (!session) return;
        if (await beforeRelease?.(pid, session) === false) {
          toast({ title: "The last design change could not be confirmed", description: "Reopen the project to check the saved design.", variant: "destructive" });
          return;
        }
        await releaseEditingControl(pid, session);
      });
      departingRelease = transition;
    };
  }, [projectId, designerIdentity, beforeRelease]);

  const paused = ecState.projectId === String(projectId) && ecState.status === "verifying" &&
    !!ecState.session && Number.isInteger(ecState.fence) && ecState.expiresAt > Date.now();
  if (designerIdentity === undefined) return { ...ecState, paused };
  const currentEntry = entry?.pid === String(projectId) && entry.designerIdentity === designerIdentity;
  return { ...ecState, paused, designerEntry: currentEntry ? entry.kind : "checking" };
}