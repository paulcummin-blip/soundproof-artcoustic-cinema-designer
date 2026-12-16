import { createRequestCoordinator, retryAfterMs } from '../../../lib/rateLimitCoordination.js';

// A document list and a private URL both require fresh checks. Join only an
// identical outstanding read in the same account/navigation. Never store a URL.
export function issuedReadRecovery(invoke, context) {
  const reads = createRequestCoordinator();
  const pending = new Map();
  return function read(body) {
    const original = context();
    const key = JSON.stringify([original,body.project_id,body.version_id,body.record_id,body.purpose]);
    if (pending.has(key)) return pending.get(key);
    const current = () => context() === original;
    const send = () => reads.run('document', () => invoke('readIssuedProjectDocuments',body), {isCurrent:current});
    const promise = send().catch(async error => {
      const data = error?.response?.data ?? error?.data;
      const status = error?.response?.status ?? error?.status;
      if (![429,503].includes(status) || data?.upstream_status !== 429 ||
          data.rate_limited !== true || retryAfterMs(error) == null || !current()) throw error;
      return send();
    }).then(response => {
      if (!current()) throw new Error('Document access changed.');
      return response;
    }).finally(() => { if (pending.get(key) === promise) pending.delete(key); });
    pending.set(key, promise);
    return promise;
  };
}
