import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { performEngineeringReviewOperation } from '../../shared/engineeringReview/reviewService.js';

/**
 * engineeringReview — Private Engineering Review (Phase 1).
 *
 * Dealer sessions (Sound Proof access, own project only) may append a completed
 * recommendation set and attach an electronic optimisation result to it. Listing,
 * reading and annotating sets is restricted to the verified platform
 * administrator. All access decisions and all validation live in
 * shared/engineeringReview/reviewService.js; this file only authenticates.
 */
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const sessionUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!sessionUser) return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return Response.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }

    const access = await resolveAccountAccess(base44, sessionUser);
    const result = await performEngineeringReviewOperation(base44.asServiceRole, { access, session: sessionUser, body });
    return Response.json(result.body, { status: result.status });
  } catch (error) {
    return Response.json({ error: 'ENGINEERING_REVIEW_FAILED', message: error?.message || 'Unable to complete the request.' }, { status: 500 });
  }
}