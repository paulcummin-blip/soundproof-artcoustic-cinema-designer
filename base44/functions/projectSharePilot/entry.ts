import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { handlePilot } from './handler.js';

export default async function (request: Request) {
  return handlePilot(request, {
    enabled: Deno.env.get('SOUND_PROOF_SHARE_PILOT_ENABLED') === 'true',
    authenticate: () => createClientFromRequest(request).auth.me(),
    service: () => createClientFromRequest(request).asServiceRole.entities,
  });
}
