import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';

const CATEGORIES = ['cinema', 'media_room', 'product', 'detail', 'lifestyle'];

/**
 * Master-admin-only management of the approved Artcoustic proposal imagery.
 *
 * Actions:
 *   create — record an uploaded image under one of the five categories.
 *   delete — remove an image.
 *
 * The ArtcousticImage entity accepts writes only from this function (service
 * role), and this function accepts them only from the verified master
 * administrator identity — a dealer, account administrator or other login can
 * neither add nor remove an image, whatever they send.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const accessContext = await resolveAccountAccess(base44, user);
    if (accessContext?.isMasterAdmin !== true) {
      return Response.json({ error: 'Administrator access required.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { action } = body || {};
    const images = base44.asServiceRole.entities.ArtcousticImage;

    if (action === 'create') {
      const fileUrl = String(body.file_url || '').trim();
      const category = String(body.category || '').trim();
      if (!/^https:\/\//i.test(fileUrl) || fileUrl.length > 2048) {
        return Response.json({ error: 'A valid uploaded image is required.' }, { status: 400 });
      }
      if (!CATEGORIES.includes(category)) {
        return Response.json({ error: 'Choose one of the five image categories.' }, { status: 400 });
      }
      const created = await images.create({
        file_url: fileUrl,
        file_name: String(body.file_name || '').trim().slice(0, 255),
        category,
        uploaded_by_name: user.full_name || user.email || 'Administrator',
      });
      return Response.json({ ok: true, image: created });
    }

    if (action === 'delete') {
      const id = String(body.id || '').trim();
      if (!id) return Response.json({ error: 'id is required.' }, { status: 400 });
      const existing = await images.get(id).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
      if (!existing) return Response.json({ error: 'Image not found.' }, { status: 404 });
      await images.delete(id);
      return Response.json({ ok: true });
    }

    return Response.json({ error: 'action must be one of: create, delete.' }, { status: 400 });
  } catch (error) {
    console.error('[manageArtcousticImagery] error:', error?.message || error);
    return Response.json({ error: error?.message || 'Operation failed.' }, { status: 500 });
  }
}