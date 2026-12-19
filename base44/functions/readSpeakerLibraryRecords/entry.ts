import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';

const MAX_PAGES = 30;
const PAGE_SIZE = 200;
const ID_CHUNK = 40;

// Reads every record of a query, page by page. Read-only.
async function readAll(run: (cursor?: string) => Promise<any>) {
  const rows: any[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await run(cursor);
    if (Array.isArray(result)) {
      rows.push(...result);
      break;
    }
    rows.push(...(result?.items || []));
    cursor = result?.next_cursor || undefined;
    if (!result?.has_more || !cursor) break;
  }
  return rows;
}

const isArtcoustic = (product: any) => /artcoustic/i.test(String(product?.manufacturer_name || ''));

/**
 * LIBRARY-02 — Speaker Data Library: administrator-only, read-only access to the
 * existing SpeakerProduct / SpeakerSpecification records for Artcoustic products.
 *
 * Authorisation is verified here, independently of any frontend navigation: only
 * the verified master administrator identity receives data. A dealer, account
 * administrator or any other login receives 403 whatever it sends. The function
 * reads only; it never writes, republishes or reconciles any record.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const access = await resolveAccountAccess(base44, user);
    if (access?.isMasterAdmin !== true) {
      return Response.json({ error: 'Administrator access required.' }, { status: 403 });
    }

    const entities = base44.asServiceRole.entities;
    const allProducts = await readAll((cursor) => entities.SpeakerProduct.list({ limit: PAGE_SIZE, cursor }));
    const products = allProducts.filter(isArtcoustic);

    const specifications: any[] = [];
    const documents: any[] = [];
    const ids = products.map((p) => p.id).filter(Boolean);
    for (let i = 0; i < ids.length; i += ID_CHUNK) {
      const chunk = ids.slice(i, i + ID_CHUNK);
      const rows = await readAll((cursor) =>
        entities.SpeakerSpecification.filter({ product_id: { $in: chunk } }, { limit: PAGE_SIZE, cursor }));
      specifications.push(...rows);
      // LIBRARY-03A: uploaded acoustic datasets. The private storage reference stays on the
      // server; the file is retrieved through manageSpeakerLibrary (datasetFileUrl).
      const docs = await readAll((cursor) =>
        entities.SpeakerDocument.filter({ product_id: { $in: chunk }, document_type: 'Acoustic Dataset' }, { limit: PAGE_SIZE, cursor }));
      for (const doc of docs) {
        const { file_uri: _private, ...dataset } = doc.dataset || {};
        documents.push({ ...doc, dataset });
      }
    }

    return Response.json({
      ok: true,
      generated_at: new Date().toISOString(),
      counts: {
        products_scanned: allProducts.length,
        artcoustic_products: products.length,
        specifications: specifications.length,
        datasets: documents.length,
      },
      products,
      specifications,
      documents,
    });
  } catch (error) {
    return Response.json({ error: error?.message || 'Speaker library records could not be read.' }, { status: 500 });
  }
}