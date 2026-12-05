// useEditingControl.js
// ---------------------
// React hook that manages the SHARE-02 collaborative editing control lifecycle.
//
// On mount (or when the project changes):
//   - If the project is a pilot project, acquires editing control from the server.
//   - Sets up a renew timer (every 20s) to maintain the 30s lease.
//   - On unmount or project switch, releases editing control.
//
// Returns the current editing control state from the store, which components
// use to show messaging and gate edits/saves.

import { useEffect, useRef, useState } from "react";
import {
  acquireEditingControl,
  renewEditingControl,
  releaseEditingControl,
  getEditingControlState,
  subscribeEditingControl,
} from "@/components/state/editingControlStore";
import { isPilotProject } from "@/components/state/sharedProjectStore";

const RENEW_INTERVAL_MS = 20_000;
// Route remounts share the same client store. Finish cleanup before another
// mount can replace the departing session's identity or fencing token.
let transition = Promise.resolve();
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
    if (!pid || !isPilotProject(pid)) return undefined;

    let cancelled = false;
    let session = null;
    let renewTimer = null;
    const stopRenewal = () => {
      if (renewTimer !== null) clearInterval(renewTimer);
      renewTimer = null;
    };
    const canRenew = () => {
      const current = getEditingControlState();
      return !cancelled && current.projectId === pid && current.session === session &&
        (current.status === "editing" || current.status === "verifying");
    };
    const unsubscribe = subscribeEditingControl(() => {
      if (!canRenew()) stopRenewal();
    });

    queueTransition(async () => {
      if (cancelled) return;
      const acquisition = acquireEditingControl(pid, {
        beforeEditing: () => (cancelled ? null : reloadRef.current?.()),
      });
      session = getEditingControlState().session;
      await acquisition;
      if (canRenew()) {
        renewTimer = setInterval(() => {
          if (canRenew()) void renewEditingControl(pid, session);
        }, RENEW_INTERVAL_MS);
      }
    });

    return () => {
      cancelled = true;
      stopRenewal();
      unsubscribe();
      queueTransition(() => session && releaseEditingControl(pid, session));
    };
  }, [projectId]);

  return ecState;
}