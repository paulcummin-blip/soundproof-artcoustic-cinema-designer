// The version's saved result is the presentation authority. History is
// diagnostic and cannot hide it or replace it with an unsuccessful run.
import { useEffect, useMemo } from "react";
import { useOptimiserPlanAuthority } from "./optimiserPlanStore.js";
import { restoreLatestRunIdentity } from "./optimiserRunAuthority.js";
import { hydrateOptimiserPlan, readPublishedOptimiserPlan } from "./optimiserPlanPersistence.js";
import { resolveOptimiserPlanStatus } from "./resolveOptimiserPlanStatus.js";

export function useOptimiserPlanView({
  projectId = null,
  versionId = null,
  completedBassAuthority = null,
  currentDesignFingerprint = null,
  instances = [],
  seatingPositions = [],
} = {}) {
  const storedPlan = useOptimiserPlanAuthority(projectId, versionId);

  useEffect(() => {
    if (!projectId || !versionId) return;
    if (!storedPlan) {
      const published = readPublishedOptimiserPlan(completedBassAuthority);
      if (published) hydrateOptimiserPlan(projectId, versionId, published);
      return;
    }
    if (storedPlan.run?.runId && storedPlan.projectId === projectId && storedPlan.versionId === versionId) {
      restoreLatestRunIdentity(projectId, versionId, storedPlan.run);
    }
  }, [storedPlan, projectId, versionId, completedBassAuthority]);

  return useMemo(() => ({
    ...resolveOptimiserPlanStatus({ plan: storedPlan, currentDesignFingerprint, instances, seatingPositions }),
    runIdentityStatus: "resolved",
    terminalTrace: storedPlan?.terminalTrace?.runId === storedPlan?.run?.runId
      ? storedPlan?.terminalTrace || null : null,
  }), [storedPlan, currentDesignFingerprint, instances, seatingPositions]);
}
