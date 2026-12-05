import { useEffect, useSyncExternalStore } from "react";
import { getSharedListState, loadSharedSummaries, subscribeSharedProjects } from "@/components/state/sharedProjectStore";

// Current shared-project list outcome: idle | ok | unavailable | denied, plus
// whether any projects still shown were only verified on an earlier retrieval.
export default function useSharedListState(enabled) {
  const state = useSyncExternalStore(subscribeSharedProjects, getSharedListState, getSharedListState);
  const { epoch } = state;
  // Revalidate on entry and whenever the authenticated scope is reset.
  useEffect(() => {
    if (enabled) void loadSharedSummaries();
  }, [enabled, epoch]);
  return state;
}