import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { secrets, waitUntil } from 'base44:runtime';
import { handlePilot, parseSharedEditingFlag, SHARED_EDITING_ENV, CONTROLLED_SAVE_CUTOVER_ENV } from './handler.js';
import { readSharePilotEnabled } from '../../shared/pilotShareFlag.js';
import { notifyProjectShared } from '../../shared/shareNotification/notifyProjectShared.js';
import { sendPushover } from '../../shared/shareNotification/pushover.js';
import { recordNotificationFailure } from '../../shared/shareNotification/recordNotificationFailure.js';

export default async function (request: Request) {
  const client = createClientFromRequest(request);
  const entities = client.asServiceRole.entities;
  // Read the master switch from the protected SystemConfig singleton on every
  // request. Missing/false/unreadable resolves to disabled (fail closed). This
  // replaces the SOUND_PROOF_SHARE_PILOT_ENABLED environment variable.
  const enabled = await readSharePilotEnabled(entities);
  // Collaborative editing is a separate server-side switch. Missing, empty or
  // anything other than "true" resolves to disabled (fail closed).
  let sharedEditingEnabled = false;
  let controlledSaveCutoverEnabled = false;
  try {
    sharedEditingEnabled = parseSharedEditingFlag(Deno.env.get(SHARED_EDITING_ENV));
    controlledSaveCutoverEnabled = parseSharedEditingFlag(Deno.env.get(CONTROLLED_SAVE_CUTOVER_ENV));
  } catch {
    sharedEditingEnabled = false;
  }
  // NOTIFY-01: runs after the response is sent, after a grant became active.
  const notify = ({ pair, grantId, generation }) => {
    waitUntil(notifyProjectShared({
      entities, pair, grantId, generation,
      send: (message) => sendPushover({
        ...message,
        token: secrets.get('PUSHOVER_APP_TOKEN'),
        user: secrets.get('PUSHOVER_USER_KEY'),
      }),
      onFailure: (failure) => recordNotificationFailure(client, failure),
    }));
  };
  return handlePilot(request, {
    enabled,
    sharedEditingEnabled,
    controlledSaveCutoverEnabled,
    authenticate: () => client.auth.me(),
    service: () => entities,
    notify,
  });
}