import { createRequestCoordinator } from "../../lib/rateLimitCoordination.js";

const requests = createRequestCoordinator({ scope: "project_share_reads" });

export const resetPilotRequests = requests.reset;
export const isPilotMonitoringDeferred = requests.isCoolingDown;
// The server assigns this scope only to verified service entity-read limits.
// Wait outside editing transitions. The lease deadline remains authoritative.
export const coordinateEvidenceRead = (read, isCurrent) =>
  requests.run("engineering_read", read, { priority: 2, isCurrent });
let retryOpening;
export function runPilotReopenRetry(reopen, isCurrent) {
  if (!retryOpening) {
    retryOpening = requests.run("read_shared", reopen, { isCurrent }).finally(() => { retryOpening = null; });
  }
  return retryOpening;
}

export function invokePilotRequest(client, payload, options) {
  return requests.run(payload.action, () => client.functions.invoke("projectSharePilot", payload), options);
}
