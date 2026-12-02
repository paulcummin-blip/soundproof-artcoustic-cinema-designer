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

export function useEditingControl(projectId, user) {
  const [ecState, setEcState] = useState(getEditingControlState());
  const projectIdRef = useRef(null);

  // Subscribe to store changes.
  useEffect(() => {
    return subscribeEditingControl(() => setEcState(getEditingControlState()));
  }, []);

  // Acquire / release on project change.
  useEffect(() => {
    const pid = projectId ? String(projectId) : null;
    projectIdRef.current = pid;

    if (!pid || !isPilotProject(pid)) {
      clearEditingControl();
      return undefined;
    }

    let cancelled = false;

    acquireEditingControl(pid).then(() => {
      if (cancelled) return;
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