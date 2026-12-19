import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import {
  SPEC_FIELDS, applyPatch, clipText, diffRevisions, nextRevisionNumber, normaliseMeta,
  publishErrors, specValues, stampEntries, MAX_REASON_LENGTH, MAX_SOURCE_LENGTH,
} from '../../shared/speakerLibrary/specificationRules.js';

/**
 * LIBRARY-03A — Speaker Data Library management. Administrator only, server-controlled.
 *
 * Every write to a library specification, revision or dataset goes through here. The caller
 * must be the verified master administrator. A revision is an ordinary SpeakerSpecification
 * record; the SpeakerProduct.current_specification_id pointer selects the approved one. This
 * function never changes a Sound Proof engineering input: nothing here is read by a
 * calculation.
 *
 * Publication is ordered so it can be finished after an interruption:
 *   A. the draft becomes the new approved revision, marked 'publishing', with the id it replaces
 *   B. the replaced revision is superseded
 *   C. the product pointer moves to the new revision
 *   D. the revision is marked 'published', then read back and checked
 * Every step is safe to repeat, so 'recover' simply runs B to D again.
 */

const PAGE_SIZE = 200;
const MAX_PAGES = 20;
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_LOG_ENTRIES = 200;
const KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{1,80}$/;
const DATASET_KINDS = [
  'frequency_response', 'polar_horizontal', 'polar_vertical', 'spherical_directivity', 'phase_impulse',
  'impedance', 'max_spl_vs_frequency', 'driver_parameters', 'thermal_excursion', 'manufacturer_engineering_file',
  'supporting_document',
];
const SYSTEM_FIELDS = ['id', 'created_date', 'updated_date', 'created_by', 'created_by_id', 'is_sample', 'library',
  'rp22_published_competitor_id', 'rp22_published_at', 'approved_by', 'approved_date', 'reviewed_by', 'reviewed_date'];

class Refusal extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function readAll(run: any) {
  const rows: any[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await run(cursor);
    if (Array.isArray(result)) { rows.push(...result); break; }
    rows.push(...(result?.items || []));
    cursor = result?.next_cursor || undefined;
    if (!result?.has_more || !cursor) break;
  }
  return rows;
}

const today = () => new Date().toISOString().slice(0, 10);
const editorName = (user: any) => String(user?.full_name || user?.email || 'Administrator').slice(0, 120);
const first = async (promise: any) => { const r = await promise; return (Array.isArray(r) ? r : r?.items || [])[0] || null; };

async function specsOf(entities: any, productId: string) {
  return readAll((cursor: any) => entities.SpeakerSpecification.filter({ product_id: productId }, { limit: PAGE_SIZE, cursor }));
}

async function ensureProduct(entities: any, key: any, name: any, existingId?: any) {
  if (typeof key !== 'string' || !KEY_PATTERN.test(key)) throw new Refusal(400, 'bad_product', 'A valid product key is required.');
  const find = () => readAll((cursor: any) => entities.SpeakerProduct.filter({ library_product_key: key }, { limit: 10, cursor }));
  let found = await find();
  // A product already held in the Speaker Database is adopted, not duplicated: the library
  // page names it, and it is stamped with the library key on first use.
  if (!found.length && typeof existingId === 'string' && existingId) {
    const existing = await entities.SpeakerProduct.get(existingId).catch((e: any) => (e.status === 404 ? null : Promise.reject(e)));
    if (existing && /artcoustic/i.test(String(existing.manufacturer_name || '')) && !existing.library_product_key) {
      await entities.SpeakerProduct.update(existing.id, { library_product_key: key });
      found = await find();
    }
  }
  if (!found.length) {
    const label = clipText(String(name || key), 120) || key;
    let manufacturer = await first(entities.SpeakerManufacturer.filter({ name: 'Artcoustic' }, { limit: 1 }));
    if (!manufacturer) manufacturer = await entities.SpeakerManufacturer.create({ name: 'Artcoustic', status: 'Active', website: 'https://www.artcoustic.com' });
    await entities.SpeakerProduct.create({
      manufacturer_id: manufacturer.id, manufacturer_name: 'Artcoustic', model: label, full_product_name: `Artcoustic ${label}`,
      category: 'Other', role: 'Flexible', status: 'Unknown', import_status: 'Manual', library_product_key: key,
      notes: 'Created by the Speaker Data Library.',
    });
    found = await find();
  }
  found.sort((a: any, b: any) => String(a.created_date).localeCompare(String(b.created_date)) || String(a.id).localeCompare(String(b.id)));
  // A concurrent first edit can create two records: the earliest is kept, the rest removed.
  for (const extra of found.slice(1)) await entities.SpeakerProduct.delete(extra.id).catch(() => null);
  return found[0];
}

const stateOf = (s: any) => s?.library?.publication_state || null;
const draftOf = (specs: any[]) => specs.find((s) => stateOf(s) === 'draft') || null;
const currentOf = (product: any, specs: any[]) => specs.find((s) => s.id === product.current_specification_id) || null;
const revisionOf = (spec: any) => ({ values: specValues(spec), meta: normaliseMeta(spec?.library?.field_meta) });

function cloneBase(source: any) {
  const out: any = {};
  for (const [k, v] of Object.entries(source || {})) if (!SYSTEM_FIELDS.includes(k) && v !== null && v !== undefined) out[k] = v;
  for (const prop of Object.keys(SPEC_FIELDS)) delete out[prop];
  return out;
}

/** Steps B to D of a publication. Safe to run again until it reports verified. */
async function completePublication(entities: any, product: any, spec: any) {
  const all = await specsOf(entities, product.id);
  const replacedId = spec.library?.publish_intent?.previous_specification_id || null;
  for (const other of all) {
    if (other.id === spec.id || stateOf(other) === 'draft') continue;
    if (other.id === replacedId || other.is_current === true) {
      if (other.is_current !== false || other.approval_status !== 'Superseded') {
        await entities.SpeakerSpecification.update(other.id, { is_current: false, approval_status: 'Superseded' });
      }
    }
  }
  if (product.current_specification_id !== spec.id) await entities.SpeakerProduct.update(product.id, { current_specification_id: spec.id });
  if (stateOf(spec) !== 'published') {
    await entities.SpeakerSpecification.update(spec.id, { library: { ...spec.library, publication_state: 'published' } });
  }
  const problems: string[] = [];
  const reread = await entities.SpeakerProduct.get(product.id);
  const specs = await specsOf(entities, product.id);
  const published = specs.find((s: any) => s.id === spec.id);
  if (reread.current_specification_id !== spec.id) problems.push('The product still points at the previous revision.');
  if (stateOf(published) !== 'published') problems.push('The revision is not marked published.');
  const current = specs.filter((s: any) => s.is_current === true && stateOf(s) !== 'draft');
  if (current.length !== 1 || current[0].id !== spec.id) problems.push('More than one revision is marked current.');
  return { verified: problems.length === 0, problems };
}

async function recoverInterrupted(entities: any, productId: string) {
  const product = await entities.SpeakerProduct.get(productId);
  const specs = await specsOf(entities, productId);
  const pending = specs.filter((s: any) => stateOf(s) === 'publishing');
  const done: any[] = [];
  for (const spec of pending) done.push({ specification_id: spec.id, revision: spec.library?.revision_number, ...(await completePublication(entities, product, spec)) });
  return done;
}

async function publishDraft(entities: any, user: any, product: any, specs: any[], draft: any, input: any) {
  const parent = currentOf(product, specs);
  if ((draft.library?.based_on_specification_id || null) !== (product.current_specification_id || null)) {
    throw new Refusal(409, 'stale_draft', 'The approved specification changed after this draft was started. Discard the draft and make the change again.');
  }
  const reason = clipText(input.reason ?? draft.library?.revision_reason ?? '', MAX_REASON_LENGTH);
  const defaultSource = clipText(draft.library?.default_source_reference || '', MAX_SOURCE_LENGTH);
  const entries = diffRevisions(revisionOf(parent), revisionOf(draft), { defaultSource });
  const errors = publishErrors(entries, { reason, confirmSensitive: input.confirm_sensitive });
  if (input.dry_run) return { ok: true, dry_run: true, can_publish: errors.length === 0, errors, changes: entries };
  if (errors.length) throw new Refusal(422, 'not_publishable', errors.join(' '));

  const who = editorName(user);
  const at = new Date().toISOString();
  const revisionNumber = nextRevisionNumber(specs);
  const log = stampEntries(entries, { editor: who, at, reason }).slice(0, MAX_LOG_ENTRIES);
  const verified = input.manufacturer_verified === true || (input.manufacturer_verified === undefined && draft.library?.verification_status === 'manufacturer_verified');
  await entities.SpeakerSpecification.update(draft.id, {
    approval_status: 'Approved', is_current: true, version_label: `Revision ${revisionNumber}`,
    approved_by: who, approved_date: today(), reviewed_by: who, reviewed_date: today(),
    ...(verified ? { last_verified: today() } : {}),
    library: {
      ...draft.library, publication_state: 'publishing', revision_number: revisionNumber, change_log: log, revision_reason: reason,
      verification_status: verified ? 'manufacturer_verified' : 'unverified', published_by: who, published_by_id: user.id, published_at: at,
      publish_intent: { previous_specification_id: parent?.id || null },
    },
  });
  const staged = (await specsOf(entities, product.id)).find((s: any) => s.id === draft.id);
  const result = await completePublication(entities, product, staged);
  return { ok: true, specification_id: draft.id, revision_number: revisionNumber, changes: log, ...result };
}

async function actionSaveDraft(entities: any, user: any, input: any) {
  const product = await ensureProduct(entities, input.product_key, input.product_name, input.existing_product_id);
  await recoverInterrupted(entities, product.id);
  const fresh = await entities.SpeakerProduct.get(product.id);
  const specs = await specsOf(entities, fresh.id);
  const parent = currentOf(fresh, specs);
  const draft = draftOf(specs);
  if (draft && (draft.library?.based_on_specification_id || null) !== (fresh.current_specification_id || null)) {
    throw new Refusal(409, 'stale_draft', 'The approved specification changed after this draft was started. Discard the draft and make the change again.');
  }
  const base = draft ? revisionOf(draft) : revisionOf(parent);
  const patchEmpty = !Object.keys(input.values || {}).length && !Object.keys(input.meta || {}).length;
  const textChanged = input.reason !== undefined || input.default_source_reference !== undefined;
  if (!draft && patchEmpty) throw new Refusal(400, 'nothing_to_save', 'There are no changes to save.');
  const who = editorName(user);
  const at = new Date().toISOString();
  const { values, meta, errors } = applyPatch(base, input, { editor: who, at });
  if (errors.length) throw new Refusal(400, 'invalid_value', errors.join(' '));
  const library = {
    ...(draft?.library || {}),
    publication_state: 'draft',
    based_on_specification_id: fresh.current_specification_id || null,
    field_meta: meta,
    revision_reason: clipText(input.reason ?? draft?.library?.revision_reason ?? '', MAX_REASON_LENGTH),
    default_source_reference: clipText(input.default_source_reference ?? draft?.library?.default_source_reference ?? '', MAX_SOURCE_LENGTH),
    edited_by: who, edited_at: at,
  };
  if (draft && patchEmpty && !textChanged) return { ok: true, draft };
  if (draft) {
    const unset: any = {};
    for (const prop of Object.keys(SPEC_FIELDS)) if (!(prop in values) && draft[prop] !== undefined && draft[prop] !== null) unset[prop] = '';
    await entities.SpeakerSpecification.updateMany({ id: draft.id }, {
      $set: { ...values, library }, ...(Object.keys(unset).length ? { $unset: unset } : {}),
    });
  } else {
    await entities.SpeakerSpecification.create({
      ...cloneBase(parent), ...values, product_id: fresh.id, is_current: false, approval_status: 'Draft', version_label: 'Draft', library,
    });
  }
  const drafts = (await specsOf(entities, fresh.id)).filter((s: any) => stateOf(s) === 'draft')
    .sort((a: any, b: any) => String(a.created_date).localeCompare(String(b.created_date)));
  for (const extra of drafts.slice(1)) await entities.SpeakerSpecification.delete(extra.id).catch(() => null);
  return { ok: true, product_id: fresh.id, draft: drafts[0] };
}

async function actionPublish(entities: any, user: any, input: any) {
  const product = await ensureProduct(entities, input.product_key, input.product_name, input.existing_product_id);
  await recoverInterrupted(entities, product.id);
  const fresh = await entities.SpeakerProduct.get(product.id);
  const specs = await specsOf(entities, fresh.id);
  const draft = draftOf(specs);
  if (!draft) throw new Refusal(404, 'no_draft', 'There is no draft to publish.');
  return publishDraft(entities, user, fresh, specs, draft, input);
}

async function actionRestore(entities: any, user: any, input: any) {
  const product = await ensureProduct(entities, input.product_key, input.product_name, input.existing_product_id);
  await recoverInterrupted(entities, product.id);
  const fresh = await entities.SpeakerProduct.get(product.id);
  const specs = await specsOf(entities, fresh.id);
  if (draftOf(specs)) throw new Refusal(409, 'draft_open', 'Publish or discard the current draft before restoring a previous revision.');
  const target = specs.find((s: any) => s.id === input.revision_id);
  if (!target || target.id === fresh.current_specification_id || stateOf(target) === 'draft' || stateOf(target) === 'publishing') {
    throw new Refusal(400, 'bad_revision', 'That revision cannot be restored.');
  }
  const reason = clipText(input.reason, MAX_REASON_LENGTH);
  if (!reason) throw new Refusal(422, 'not_publishable', 'Enter the reason for restoring this revision.');
  const label = target.library?.revision_number ? `revision ${target.library.revision_number}` : String(target.version_label || 'the earlier record');
  const base = revisionOf(target);
  const created = await entities.SpeakerSpecification.create({
    ...cloneBase(target), ...base.values, product_id: fresh.id, is_current: false, approval_status: 'Draft', version_label: 'Draft',
    library: {
      publication_state: 'draft', based_on_specification_id: fresh.current_specification_id || null, field_meta: base.meta,
      revision_reason: reason, default_source_reference: `Restored from ${label}`, restored_from_revision: target.library?.revision_number ?? null,
      verification_status: target.library?.verification_status || 'unverified', edited_by: editorName(user), edited_at: new Date().toISOString(),
    },
  });
  try {
    return await publishDraft(entities, user, fresh, [...specs, created], created, { ...input, reason, manufacturer_verified: target.library?.verification_status === 'manufacturer_verified' });
  } finally {
    // A restore that did not start publishing (a preview, or one refused for missing evidence)
    // leaves nothing behind. One that did start stays, so recovery can finish it.
    const left = await entities.SpeakerSpecification.get(created.id).catch(() => null);
    if (left && stateOf(left) === 'draft') await entities.SpeakerSpecification.delete(created.id).catch(() => null);
  }
}

async function actionDiscard(entities: any, input: any) {
  const product = await ensureProduct(entities, input.product_key, input.product_name, input.existing_product_id);
  const draft = draftOf(await specsOf(entities, product.id));
  if (!draft) return { ok: true, discarded: false };
  await entities.SpeakerSpecification.delete(draft.id);
  return { ok: true, discarded: true };
}

async function signedUrl(service: any, fileUri: string, seconds: number) {
  const { signed_url } = await service.integrations.Core.CreateFileSignedUrl({ file_uri: fileUri, expires_in: seconds });
  if (!signed_url) throw new Refusal(502, 'file_unreachable', 'The stored file could not be reached.');
  return signed_url;
}

async function sha256Hex(buffer: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function actionRegisterDataset(entities: any, service: any, user: any, input: any) {
  const product = await ensureProduct(entities, input.product_key, input.product_name, input.existing_product_id);
  if (!DATASET_KINDS.includes(input.dataset_kind)) throw new Refusal(400, 'bad_kind', 'Choose what kind of data this file holds.');
  if (typeof input.file_uri !== 'string' || !input.file_uri || typeof input.sha256 !== 'string') throw new Refusal(400, 'bad_file', 'The uploaded file is missing.');
  const fileName = clipText(input.file_name, 200);
  if (!fileName) throw new Refusal(400, 'bad_file', 'The file name is missing.');
  // The stored bytes are fetched back and compared with what the browser sent, so the file is
  // known to be retrievable and unmodified before the record exists.
  const response = await fetch(await signedUrl(service, input.file_uri, 120), { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Refusal(502, 'file_unreachable', 'The uploaded file could not be read back. Upload it again.');
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > MAX_FILE_BYTES) throw new Refusal(413, 'file_too_large', 'Files up to 50 MB can be stored.');
  const digest = await sha256Hex(buffer);
  if (digest !== String(input.sha256).toLowerCase()) throw new Refusal(422, 'file_mismatch', 'The stored file does not match the file you uploaded. Upload it again.');
  const doc = await entities.SpeakerDocument.create({
    product_id: product.id, document_type: 'Acoustic Dataset', title: clipText(input.title, 200) || fileName,
    notes: clipText(input.notes, 1000), date_checked: today(),
    dataset: {
      kind: input.dataset_kind, file_uri: input.file_uri, file_name: fileName, file_size: buffer.byteLength, sha256: digest,
      content_type: clipText(input.content_type, 120) || 'application/octet-stream',
      measurement_conditions: clipText(input.measurement_conditions, 1000), units: clipText(input.units, 200),
      reference_axes: clipText(input.reference_axes, 300), data_source: clipText(input.data_source, 500),
      dataset_revision: clipText(input.dataset_revision, 100), engineering_input: false, status: 'active',
      uploaded_by: editorName(user), uploaded_at: new Date().toISOString(),
    },
  });
  return { ok: true, product_id: product.id, document: doc };
}

async function loadDataset(entities: any, id: any) {
  const doc = typeof id === 'string' && id ? await entities.SpeakerDocument.get(id).catch((e: any) => (e.status === 404 ? null : Promise.reject(e))) : null;
  if (!doc?.dataset?.file_uri) throw new Refusal(404, 'no_dataset', 'That file was not found.');
  return doc;
}

async function route(base44: any, user: any, input: any) {
  const entities = base44.asServiceRole.entities;
  switch (input.action) {
    case 'saveDraft': return actionSaveDraft(entities, user, input);
    case 'publish': return actionPublish(entities, user, input);
    case 'previewPublish': return actionPublish(entities, user, { ...input, dry_run: true });
    case 'restore': return actionRestore(entities, user, input);
    case 'previewRestore': return actionRestore(entities, user, { ...input, dry_run: true });
    case 'discardDraft': return actionDiscard(entities, input);
    case 'recover': {
      const product = await ensureProduct(entities, input.product_key, input.product_name, input.existing_product_id);
      return { ok: true, recovered: await recoverInterrupted(entities, product.id) };
    }
    case 'registerDataset': return actionRegisterDataset(entities, base44.asServiceRole, user, input);
    case 'datasetFileUrl': {
      const doc = await loadDataset(entities, input.document_id);
      return { ok: true, signed_url: await signedUrl(base44.asServiceRole, doc.dataset.file_uri, 300), file_name: doc.dataset.file_name, sha256: doc.dataset.sha256, size: doc.dataset.file_size };
    }
    case 'withdrawDataset': {
      const doc = await loadDataset(entities, input.document_id);
      const reason = clipText(input.reason, 500);
      if (!reason) throw new Refusal(422, 'reason_required', 'Enter the reason for withdrawing this file.');
      await entities.SpeakerDocument.update(doc.id, { dataset: { ...doc.dataset, status: 'withdrawn', withdrawn_by: editorName(user), withdrawn_at: new Date().toISOString(), withdrawn_reason: reason } });
      return { ok: true };
    }
    default: throw new Refusal(400, 'bad_action', 'Unknown action.');
  }
}

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const access = await resolveAccountAccess(base44, user);
    if (access?.isMasterAdmin !== true) return Response.json({ error: 'Administrator access required.' }, { status: 403 });
    const input = await req.json().catch(() => ({}));
    return Response.json(await route(base44, user, input || {}));
  } catch (error: any) {
    if (error instanceof Refusal) return Response.json({ ok: false, code: error.code, error: error.message }, { status: error.status });
    return Response.json({ error: error?.message || 'The Speaker Data Library could not complete that action.' }, { status: 500 });
  }
}