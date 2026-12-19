import { upstreamFailure } from '../../shared/sharePilotDiagnostics.js';
import { verifyEditingLease } from '../../shared/sharedEngineeringWriteAdmission.js';
import { resolveDesignContextAccess } from '../../shared/designContext/designContextAccess.js';
import { contextRevision, persistedContextContains, readContextRecord } from '../../shared/designContext/designContextPersistence.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import {
  normaliseContextItems,
  normaliseProjectContext,
  normaliseRemovedQuestionIds,
  applyContextEdits,
  removalsApplied,
  buildContextRecord,
} from '../../shared/designContext/designContextModel.js';

/**
 * Save the designer's design context for a project version.
 *
 * Only answered items and explicit no-reason confirmations are persisted.
 * Skipped questions are never stored, so they may be asked again on a future
 * generation. New items are merged with existing items: an item with the same
 * question_id replaces the old one, and items not re-asked are preserved.
 *
 * Deletion is explicit: question ids named in `removed_question_ids` are removed
 * from the stored record entirely (never blanked) and the read-back confirms they
 * are gone. When the request carries no `project_context` the saved design note is
 * preserved; sending null or empty text clears it.
 *
 * The record is upserted: one DesignContext record per project_id + version_id.
 */
export default async function(req) {
  let stage = "authentication";
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { project_id, version_id, context_items, project_context } = body || {};
    if (!project_id || !version_id) {
      return Response.json({ error: 'project_id and version_id are required.' }, { status: 400 });
    }

    stage = "account";
    const accessContext = await resolveAccountAccess(base44, user);
    if (accessContext?.allowed !== true || accessContext?.capabilities?.soundProof !== true) {
      return Response.json({ error: 'Sound Proof access is required.' }, { status: 403 });
    }

    stage = "authority";
    const scope = await resolveDesignContextAccess(base44, user, {
      projectId: project_id, versionId: version_id, write: true, distinguishReadFailure: true, editingEnabled: globalThis.Deno?.env.get('SOUND_PROOF_SHARED_EDITING_ENABLED'),
      editSession: body.editing_session, fence: body.editing_fence,
    });
    if (scope.status) {
      if (scope.status === 503) console.warn(JSON.stringify({ event: 'context_access_unavailable', stage, upstream: scope.upstream_status }));
      return Response.json({ error: scope.error, stage, retry_after: scope.retry_after, rate_limited: scope.upstream_status === 429 }, { status: scope.status });
    }
    const { project, entities, viaShared } = scope;

    const accountId = project.account_id || accessContext.user?.account_id || accessContext.account?.id || null;
    if (!accountId) {
      return Response.json({ error: 'The project has no account and its context cannot be saved.' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const incomingItems = normaliseContextItems(context_items, { user, now });
    const removedIds = normaliseRemovedQuestionIds(body.removed_question_ids);
    if (incomingItems.some((item) => removedIds.includes(item.question_id))) {
      return Response.json({ error: 'An answer cannot be saved and removed in the same request.' }, { status: 400 });
    }

    // Read the existing record, if any.
    stage = "answers";
    const existing = await readContextRecord(entities, project_id, version_id, viaShared ? accountId : null);
    // The optional free-text Project Context is normalised once and persisted
    // alongside the items. It never overwrites or discards existing answers, and a
    // request that does not mention it leaves the saved design note as it is.
    const incomingProjectContext = Object.prototype.hasOwnProperty.call(body || {}, 'project_context')
      ? normaliseProjectContext(project_context)
      : normaliseProjectContext(existing?.project_context);
    if (body.design_revision != null && body.design_revision !== scope.version.updated_date) {
      return Response.json({ error: "The design has changed. Review it before continuing." }, { status: 409 });
    }
    if (body.expected_context_revision != null && body.expected_context_revision !== contextRevision(existing)) {
      // A prior acknowledgement or its read-back may have been lost. Confirm only an
      // exact, already persisted submission. Never overwrite a newer answer here.
      if (viaShared && existing && body.design_revision && incomingItems.length === (context_items || []).length &&
          persistedContextContains(existing, incomingItems) && removalsApplied(existing, removedIds) &&
          normaliseProjectContext(existing.project_context) === incomingProjectContext) {
        return Response.json({ok:true, saved:true, verified:true, context_revision:contextRevision(existing)});
      }
      return Response.json({ error: "The design or answers have changed. Review them before continuing." }, { status: 409 });
    }
    const existingItems = Array.isArray(existing?.context_items) ? existing.context_items : [];

    // Merge: named items are removed, new items replace existing ones with the
    // same question_id, and every other saved item is preserved.
    const mergedItems = applyContextEdits(existingItems, incomingItems, removedIds);

    const recordBody = buildContextRecord({
      projectId: project_id,
      versionId: version_id,
      accountId,
      items: mergedItems,
      projectContext: incomingProjectContext,
      now,
      user,
    });

    if (viaShared) {
      stage = "before_write";
      const live = await verifyEditingLease(entities, { shared: scope.shared, actor: user.id,
        editSession: body.editing_session, fence: body.editing_fence });
      if (live.status !== 'ok' || live.grant.pending) {
        return Response.json({ error: "Please check your editing access before saving." }, { status: 409 });
      }
    }
    stage = "write";
    let saved;
    if (viaShared && existing?.id) {
      if (!existing.updated_date) return Response.json({ error: "Check the latest answers before saving." }, { status: 409 });
      const result = await entities.DesignContext.updateMany({ id: existing.id, account_id: accountId,
        project_id, version_id, updated_date: existing.updated_date }, { $set: {
        context_items: mergedItems, project_context: incomingProjectContext, updated_at: now,
        updated_by: user?.full_name || user?.email || null,
      } });
      if (result?.updated !== 1) return Response.json({ error: "The saved answers have changed." }, { status: 409 });
      saved = { id: existing.id };
    } else if (existing?.id) {
      saved = await entities.DesignContext.update(existing.id, {
        context_items: mergedItems,
        project_context: incomingProjectContext,
        updated_at: now,
        updated_by: user?.full_name || user?.email || null,
      });
    } else {
      saved = await entities.DesignContext.create(recordBody);
    }

    if (!saved?.id || saved?.ok === false || saved?.success === false) {
      return Response.json({ ok:false, saved:false, error:'Saving your answers was unsuccessful. Please retry saving.' }, { status:409 });
    }
    stage = "readback";
    const confirmed = await readContextRecord(entities, project_id, version_id, viaShared ? accountId : null);
    const confirmedProjectContext = normaliseProjectContext(confirmed?.project_context);
    if (!confirmed || confirmed.updated_at !== now || !persistedContextContains(confirmed, mergedItems)
      || !removalsApplied(confirmed, removedIds) || confirmedProjectContext !== incomingProjectContext) {
      return Response.json({ ok: false, saved: false, error: 'Your answers could not be verified after saving. Please retry saving.' }, { status: 409 });
    }
    return Response.json({
      ok: true,
      saved: true,
      verified: true,
      context_revision: contextRevision(confirmed),
      record_id: saved?.id || existing?.id || null,
      item_count: mergedItems.length,
      removed_count: removedIds.length,
      project_context: confirmedProjectContext,
    });
  } catch (error) {
    // No designer text, project notes, user identifiers or raw SDK messages.
    const response = error?.originalError?.response ?? error?.response;
    const upstream = Number(response?.status ?? error?.status) || null;
    const retry = upstreamFailure(error).retry_after;
    console.warn(JSON.stringify({ event: 'context_operation_failed', stage, upstream, retry }));
    const status = upstream === 429 || upstream >= 500 ? 503 : 500;
    return Response.json({ error: "We couldn’t confirm the latest answers.", stage,
      rate_limited: upstream === 429, retry_after: retry }, { status });
  }
}