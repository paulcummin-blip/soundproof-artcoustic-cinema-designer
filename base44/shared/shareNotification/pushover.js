// Pushover REST delivery (https://pushover.net/api). Credentials are passed in
// by the calling function from backend secrets; they are never logged, stored
// or returned. Failure details are limited to the HTTP status and Pushover's own
// validation messages, which never contain the token or user key.

const ENDPOINT = 'https://api.pushover.net/1/messages.json';

function clean(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export async function sendPushover({ token, user, title, message, url, urlTitle, fetchImpl = fetch }) {
  if (!token || !user) return { ok: false, detail: 'Pushover credentials are not configured.' };
  const body = new URLSearchParams({
    token,
    user,
    title: clean(title, 250),
    message: clean(message, 1000),
  });
  if (url) {
    body.set('url', url);
    body.set('url_title', clean(urlTitle || 'Open Sound Proof', 100));
  }
  try {
    const response = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data?.status === 1) return { ok: true };
    const errors = Array.isArray(data?.errors) ? data.errors.map((e) => clean(e, 120)).join('; ') : '';
    return { ok: false, detail: `Pushover HTTP ${response.status}${errors ? `: ${errors}` : ''}` };
  } catch (error) {
    return { ok: false, detail: `Pushover request failed: ${clean(error?.name || 'error', 60)}` };
  }
}