// Optional Dealer Page link lookup. It only decides whether a convenience link is shown, so it
// must never delay or disturb the dealer's work: bounded lifetime, cancellable by its owner,
// and a single terminal outcome. Uses the app's existing request and monitoring mechanism.
import { base44 } from '@/api/base44Client';

export const DEALER_NAVIGATION_TIMEOUT_MS = 20000;

// Resolves { status, url }. status: completed | cancelled | timed_out | failed. Never rejects.
// url is non-null only for a completed lookup that returned an eligible dealer page.
export async function requestDealerNavigationUrl({ signal, timeoutMs = DEALER_NAVIGATION_TIMEOUT_MS, invoke } = {}) {
  const run = invoke || ((...args) => base44.functions.invokeOptional(...args));
  const outcome = await run('resolveDealerAccountNavigation', {}, { signal, timeoutMs });
  if (outcome.status !== 'completed') return { status: outcome.status, url: null };
  const data = outcome.response?.data || {};
  const url = data.eligible === true && typeof data.url === 'string' ? data.url : null;
  return { status: 'completed', url };
}