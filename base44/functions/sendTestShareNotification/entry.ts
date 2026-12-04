import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { sendPushover } from '../../shared/shareNotification/pushover.js';
import { NOTIFY_RECIPIENT, APP_LINK } from '../../shared/shareNotification/notifyProjectShared.js';

// Sends a test Pushover notification. Only the intended Paul account may use it.
export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'SIGN_IN_REQUIRED' }, { status: 401 });
    if (user.id !== NOTIFY_RECIPIENT.userId || String(user.email || '').trim().toLowerCase() !== NOTIFY_RECIPIENT.email) {
      return Response.json({ error: 'NOT_AVAILABLE' }, { status: 403 });
    }
    const result = await sendPushover({
      token: secrets.get('PUSHOVER_APP_TOKEN'),
      user: secrets.get('PUSHOVER_USER_KEY'),
      title: 'Sound Proof test',
      message: 'Test notification. Project sharing notifications are working.',
      url: APP_LINK,
      urlTitle: 'Open Sound Proof',
    });
    return Response.json({ sent: result.ok === true }, { status: result.ok ? 200 : 502 });
  } catch (error) {
    return Response.json({ error: 'TEST_FAILED' }, { status: 500 });
  }
}