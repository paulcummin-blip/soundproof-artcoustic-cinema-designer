import { createRequestCoordinator } from "../../lib/rateLimitCoordination.js";

const requests = createRequestCoordinator({ scope: "project_share_reads" });

export const resetPilotRequests = requests.reset;
export const isPilotMonitoringDeferred = requests.isCoolingDown;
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

