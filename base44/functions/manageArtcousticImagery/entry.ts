import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';

const CATEGORIES = ['cinema', 'media_room', 'product', 'detail', 'lifestyle'];

const validUrl = (value: unknown) => {
  const url = String(value || '').trim();
  return /^https:\/\//i.test(url) && url.length <= 2048 ? url : null;
};
const cleanText = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max);

/**
 * Master-admin-only management of the Artcoustic Image Library.
 *
 * Actions:
 *   create  — record an uploaded image (category, optional name and product model).
 *   update  — edit name, category, product model, or archive / restore it.
 *   replace — point the library image at a new file. Projects that already chose
 *             the image keep the file they chose.
 *   delete  — remove the library record. The stored file is never deleted, so a
 *             project or issued proposal that already uses it is unaffected.
 *
 * The ArtcousticImage entity accepts writes only from this function (service
 * role), and this function accepts them only from the verified master
 * administrator identity: a dealer, account administrator or other login can
 * neither add, change nor remove an image, whatever they send.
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
      const fileUrl = validUrl(body.file_url);
      const category = String(body.category || '').trim();
      if (!fileUrl) return Response.json({ error: 'A valid uploaded image is required.' }, { status: 400 });
      if (!CATEGORIES.includes(category)) {
        return Response.json({ error: 'Choose one of the five image categories.' }, { status: 400 });
      }
      const fileName = cleanText(body.file_name, 255);
      const created = await images.create({
        file_url: fileUrl,
        file_name: fileName,
        name: cleanText(body.name, 120) || fileName.replace(/\.[^.]+$/, ''),
        category,
        product_model: cleanText(body.product_model, 60) || null,
        archived: false,
        uploaded_by_name: user.full_name || user.email || 'Administrator',
      });
      return Response.json({ ok: true, image: created });
    }

    const id = String(body.id || '').trim();
    if (['update', 'replace', 'delete'].includes(action)) {
      if (!id) return Response.json({ error: 'id is required.' }, { status: 400 });
      const existing = await images.get(id).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
      if (!existing) return Response.json({ error: 'Image not found.' }, { status: 404 });

      if (action === 'delete') {
        await images.delete(id);
        return Response.json({ ok: true });
      }

      if (action === 'replace') {
        const fileUrl = validUrl(body.file_url);
        if (!fileUrl) return Response.json({ error: 'A valid uploaded image is required.' }, { status: 400 });
        const updated = await images.update(id, { file_url: fileUrl, file_name: cleanText(body.file_name, 255) });
        return Response.json({ ok: true, image: updated });
      }

      const patch: Record<string, unknown> = {};
      if (body.name !== undefined) patch.name = cleanText(body.name, 120);
      if (body.product_model !== undefined) patch.product_model = cleanText(body.product_model, 60) || null;
      if (body.archived !== undefined) patch.archived = body.archived === true;
      if (body.category !== undefined) {
        const category = String(body.category || '').trim();
        if (!CATEGORIES.includes(category)) {
          return Response.json({ error: 'Choose one of the five image categories.' }, { status: 400 });
        }
        patch.category = category;
      }
      const updated = await images.update(id, patch);
      return Response.json({ ok: true, image: updated });
    }

    return Response.json({ error: 'action must be one of: create, update, replace, delete.' }, { status: 400 });
  } catch (error) {
    console.error('[manageArtcousticImagery] error:', error?.message || error);
    return Response.json({ error: error?.message || 'Operation failed.' }, { status: 500 });
  }
}