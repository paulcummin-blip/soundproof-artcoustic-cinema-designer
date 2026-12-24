// ADI-INT-01C. Recording and administering local-pricing requests.
// It is given only the two record types it needs, so it cannot reach a product, a price,
// an account setting or a credit. Storage and email are passed in, so tests send nothing.
import { normaliseTerritory } from '../international/territoryMeasurement.js';
import { checkAttachment, cleanRequest, RequestError, sha256, STATUSES, TERRITORIES } from './requestRules.js';

const first = (rows) => (Array.isArray(rows) ? rows : rows?.items || [])[0] || null;
const oldestFirst = (a, b) => String(a.created_date).localeCompare(String(b.created_date)) || String(a.id).localeCompare(String(b.id));

export function createLocalPricing({ requests, accounts, readFile, signFile, notify, now = () => new Date().toISOString() }) {
  const senderAccount = async (access) => (access.account?.id ? first(await accounts.filter({ id: access.account.id }, '-created_date', 1)) : null);

  async function get(id) {
    const row = typeof id === 'string' && id ? first(await requests.filter({ id }, '-created_date', 1)) : null;
    if (!row) throw new RequestError('Request not found.', 404);
    return row;
  }

  /** The request is already saved. Whatever happens here, it stays saved. */
  async function sendNotification(row) {
    const attempt = (row.notification_attempts || 0) + 1;
    try {
      // One conditional write, so the same attempt can never send two emails.
      const claim = await requests.updateMany({ id: row.id, notification_attempts: row.notification_attempts || 0 }, { $set: { notification_attempts: attempt, notification_status: 'sending' } });
      if (claim?.updated !== 1) return;
      const outcome = await notify(row).catch(() => 'failed');
      await requests.updateMany({ id: row.id, notification_attempts: attempt }, { $set: { notification_status: outcome, ...(outcome === 'sent' ? { notified_at: now() } : {}) } });
    } catch (error) { console.error('Local pricing notification', error?.message); }
  }

  const publicView = ({ fingerprint, attachment, ...row }) => ({ ...row, attachment: attachment ? { file_name: attachment.file_name, size: attachment.size } : null });

  return {
    /** What the form starts with. The sender's own details only. */
    async options(access, user) {
      const account = await senderAccount(access);
      const territory = TERRITORIES.find((t) => t.code === normaliseTerritory(account?.territory));
      return {
        prefill: {
          company_name: account?.name || '', territory: territory?.code || '', currency: territory?.currency || '',
          contact_name: access.user?.display_name || access.user?.full_name || user.full_name || '', email: user.email || '',
        },
        territories: TERRITORIES,
      };
    },

    async submit(access, user, input) {
      const clean = cleanRequest(input);
      const account = await senderAccount(access);
      if (!account && access.isMasterAdmin !== true) throw new RequestError('Your account could not be confirmed.', 403);
      let attachment = null;
      if (input.attachment) {
        const bytes = await readFile(input.attachment.file_uri);
        attachment = { file_uri: input.attachment.file_uri, file_name: checkAttachment(input.attachment.file_name, bytes), size: bytes.length, sha256: await sha256(bytes) };
      }
      const fingerprint = await sha256(JSON.stringify([user.id, account?.id || null, clean, attachment?.sha256 || null]));
      // The same request sent again while it is open is the same request.
      const same = async () => (await requests.filter({ fingerprint, status: { $ne: 'completed' } }, 'created_date', 20)).sort(oldestFirst);
      let row = (await same())[0];
      if (!row) {
        const created = await requests.create({
          ...clean, account_id: account?.id || null, account_name: account?.name || null, submitted_by_user_id: user.id, attachment, fingerprint,
          status: 'received', status_history: [], notification_status: 'pending', notification_attempts: 0, notified_at: null,
        });
        row = (await same())[0] || created;
        // Two identical requests at the same moment: the later one steps back.
        if (row.id !== created.id) await requests.delete(created.id);
      }
      if (row.notification_status === 'pending') await sendNotification(row);
      return { ok: true };
    },

    async list({ status, cursor } = {}) {
      const query = STATUSES.includes(status) ? { status } : {};
      const page = await requests.filter(query, { sort: '-created_date', limit: 50, ...(typeof cursor === 'string' && cursor ? { cursor } : {}) });
      return { items: page.items.map(publicView), next_cursor: page.has_more ? page.next_cursor : null };
    },

    async attachment({ id }) {
      const row = await get(id);
      if (!row.attachment?.file_uri) throw new RequestError('That request has no attachment.', 404);
      return { url: await signFile(row.attachment.file_uri) };
    },

    async set_status({ id, from, to }, user) {
      if (!STATUSES.includes(from) || !STATUSES.includes(to)) throw new RequestError('Choose a status.');
      const row = await get(id);
      const entry = { from, to, by_id: user.id, by_name: user.full_name || user.email || 'Administrator', at: now() };
      const changed = from === to ? { updated: 1 } : await requests.updateMany({ id: row.id, status: from }, { $set: { status: to, status_history: [...(row.status_history || []), entry] } });
      if (changed?.updated !== 1) throw new RequestError('This request was changed by someone else. The latest status is shown.', 409);
      return publicView(await get(id));
    },

    /** An administrator's deliberate second try. A sent notification is never repeated. */
    async notify_again({ id }) {
      const row = await get(id);
      if (row.notification_status !== 'sent') await sendNotification(row);
      return publicView(await get(id));
    },
  };
}

export const ADMIN_ACTIONS = ['list', 'attachment', 'set_status', 'notify_again'];