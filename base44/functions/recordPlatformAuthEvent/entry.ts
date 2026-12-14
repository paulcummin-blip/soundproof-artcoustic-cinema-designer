import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { recordPlatformAuthEvent } from '../../shared/systemHealth/accessJourney.js';

// Called only by the "Access Journey Sign-in Observed" workflow, which runs as an app administrator when
// Base44 reports a successful sign-in. The function URL is public, so it is administrator-only: anything
// else is refused. It stores the user id, method and time. No email, token or credential.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    return Response.json(await recordPlatformAuthEvent(base44, {
      userId: body.user_id, authMethod: body.auth_method, occurredAt: body.occurred_at,
    }));
  } catch {
    return Response.json({ recorded: false, fail_open: true });
  }
}