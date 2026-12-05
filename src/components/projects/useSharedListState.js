import { useSyncExternalStore } from "react";
import { getSharedListState, subscribeSharedProjects } from "@/components/state/sharedProjectStore";

// Current shared-project list outcome: idle | ok | unavailable | denied, plus
// whether any projects still shown were only verified on an earlier retrieval.
export default function useSharedListState() {
  return useSyncExternalStore(subscribeSharedProjects, getSharedListState, getSharedListState);
}