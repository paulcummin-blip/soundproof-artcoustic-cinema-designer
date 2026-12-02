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
  clearEditingControl,
  getEditingControlState,
  subscribeEditingControl,
} from "@/components/state/editingControlStore";
import { isPilotProject } from "@/components/state/sharedProjectStore";

const RENEW_INTERVAL_MS = 20_000;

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
  const projectIdRef = useRef(null);
  const reloadRef = useRef(reloadLatest);
  reloadRef.current = reloadLatest;

  // Acquire / release on project change.
  useEffect(() => {
    const pid = projectId ? String(projectId) : null;
    projectIdRef.current = pid;

    if (!pid || !isPilotProject(pid)) {
      clearEditingControl();
      return undefined;
    }

    let cancelled = false;

    acquireEditingControl(pid, {
      beforeEditing: () => (cancelled ? null : reloadRef.current?.()),
    });

    const renewTimer = setInterval(() => {
      if (!cancelled) renewEditingControl(pid);
    }, RENEW_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(renewTimer);
      // Release best-effort. Use the ref in case projectId changed.
      const releasePid = projectIdRef.current;
      if (releasePid) releaseEditingControl(releasePid);
    };
  }, [projectId]);

  return ecState;
}