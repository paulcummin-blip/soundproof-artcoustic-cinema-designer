import { createRequestCoordinator, retryAfterMs } from "../../lib/rateLimitCoordination.js";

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

// Only this non-mutating preflight may retry, under the same lease.
// Publication itself must never be replayed on an ambiguous response.
export async function readPublicationHolder(client, payload, options) {
  if (payload.action !== "holder") throw new Error("A holder read is required.");
  try { return await invokePilotRequest(client, payload, options); }
  catch (error) {
    const reason = error?.response?.data ?? error?.data;
    const delay = retryAfterMs(error);
    if (reason?.rate_limit_scope !== "project_share_reads" || reason.rate_limited !== true ||
        delay == null || !options.isCurrent() || !(Date.now() + delay < options.deadline)) throw error;
    return invokePilotRequest(client, payload, options);
  }
}
