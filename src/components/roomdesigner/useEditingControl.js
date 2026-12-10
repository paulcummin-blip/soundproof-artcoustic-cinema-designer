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
import {
  acquireEditingControl,
  canRenewEditingControl,
  renewEditingControl,
  releaseEditingControl,
  getEditingControlState,
  subscribeEditingControl,
} from "@/components/state/editingControlStore";
import { isSharedEditingProject, confirmOwnerGrant } from "@/components/state/sharedProjectStore";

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

export function useEditingControl(projectId, { reloadLatest } = {}) {
  const ecState = useEditingControlState();
  const reloadRef = useRef(reloadLatest);
  reloadRef.current = reloadLatest;

  // Acquire / release on project change.
  useEffect(() => {
    const pid = projectId ? String(projectId) : null;
    if (!pid) return undefined;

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

    const acquire = () => {
      if (cancelled) return undefined;
      const acquisition = acquireEditingControl(pid, {
        beforeEditing: () => (cancelled ? null : reloadRef.current?.()),
      });
      session = getEditingControlState().session;
      return acquisition;
    };
    // A project is under the editing lease only when it is a shared project or the
    // owner's server-confirmed grant. Anything else is edited normally.
    queueTransition(() => (isSharedEditingProject(pid)
      ? acquire()
      : confirmOwnerGrant(pid).then((active) => (active ? acquire() : undefined))));

    return () => {
      cancelled = true;
      stopRenewal();
      unsubscribe();
      queueTransition(() => session && releaseEditingControl(pid, session));
      departingRelease = transition;
    };
  }, [projectId]);

  return ecState;
}