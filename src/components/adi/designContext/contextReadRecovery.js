import { hasRateLimit, retryAfterMs } from '@/lib/rateLimitCoordination';

// Only the idempotent read can be repeated. A started save is reconciled
// separately, never replayed by this helper.
export async function readWithRecovery(read, current, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  try { return await read(); }
  catch (error) {
    const code = error?.response?.status ?? error?.status;
    const hint = retryAfterMs(error);
    if (!current() || (code && ![429,500,502,503,504].includes(code)) ||
        (!code && !['ERR_NETWORK','ETIMEDOUT','ECONNABORTED'].includes(error?.code)) ||
        (hasRateLimit(error) && hint == null) || hint > 25000) throw error;
    await wait(Math.max(900, hint || 0));
    if (!current()) throw error;
    return read();
  }
}
