import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { recordJourneyArrival, recordJourneyFailure } from '../../shared/systemHealth/accessJourney.js';

// The signed-in browser reports the end of its own access journey: the landing page became usable
// ("arrived"), or it failed or timed out ("fail"). Authenticated only, always fail-open (HTTP 200), and
// it can only write rows for the verified session user. It never reads or changes access, membership,
// approval or account state, and it records no credentials or free text.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    if (body.action === 'arrived') return Response.json(await recordJourneyArrival(base44, { user, body }));
    if (body.action === 'fail') return Response.json(await recordJourneyFailure(base44, { user, body }));
    return Response.json({ recorded: false, reason: 'invalid_action' });
  } catch {
    return Response.json({ recorded: false, fail_open: true });
  }
}