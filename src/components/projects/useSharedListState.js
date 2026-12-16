import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { getSharedListState, loadSharedSummaries, subscribeSharedProjects } from "@/components/state/sharedProjectStore";

import { waitForDepartingEditingRelease } from "@/components/roomdesigner/useEditingControl";

// Current shared-project list outcome: idle | ok | unavailable | denied, plus
// whether any projects still shown were only verified on an earlier retrieval.
export default function useSharedListState(enabled) {
  const state = useSyncExternalStore(subscribeSharedProjects, getSharedListState, getSharedListState);
  const { epoch } = state;
  const [checkedEpoch, setCheckedEpoch] = useState(null);
  // Revalidate on entry and whenever the authenticated scope is reset.
  useEffect(() => {
    if (!enabled) { setCheckedEpoch(null); return undefined; }
    let active = true;
    void waitForDepartingEditingRelease().then(() => {
      if (active && getSharedListState().epoch === epoch) return loadSharedSummaries();
    }).finally(() => {
      if (active && getSharedListState().epoch === epoch) setCheckedEpoch(epoch);
    });
    return () => { active = false; };
  }, [enabled, epoch]);
  // Poll once for each completed list, then on focus or the normal timer.
  // A holder response re-renders Projects and must not restart that effect.
  const checking = enabled && checkedEpoch !== epoch;
  return useMemo(() => ({ ...state, checking }), [state, checking]);
}