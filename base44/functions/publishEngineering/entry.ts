import { PUBLICATION_CONTRACT_VERSION, buildAtomicParameterIndex, auditPublicationContract } from '../../shared/engineeringPublicationContract.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { assertCapability, resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import {
  PUBLICATION_SCHEMA_VERSION,
  loadOwnedProjectVersion,
  loadCacheRecord,
  createCacheRecord,
  findPublication,
  upsertPublication,
  retainPublications,
  PUBLICATION_RETENTION_RECENT,
  cleanPublicationForResponse,
  cleanCacheRecordForResponse,
  completeMissingBassResults,
} from '../../shared/publishedEngineeringAuthority.js';
import {
  auditEngineeringPublication,
  isPublishableEngineeringSummary,
} from '../../shared/publicationGateAuthority.js';
import {
  retainCompletedResults,
  collectPublicationBassFingerprints,
  loadReportCalculationFingerprints,
} from '../../shared/cacheRetentionAuthority.js';
import { resolveBassEvidenceForPublication } from '../../shared/bassEvidencePublication.js';
import { classifyCompatibilityWrite, verifyCompatibilityReadback, publicationIntent } from '../../shared/engineeringPublicationCompatibility.js';
import { authoriseSharedEngineeringRead } from '../../shared/sharedProjectAuthority.js';
import { readSharePilotEnabled } from '../../shared/pilotShareFlag.js';
import { cacheMatchesSharedIdentity } from '../../shared/sharedEngineeringEvidence.js';
import { admitSharedPublication, settleSharedPublication, parseEditingFlag } from '../../shared/sharedEngineeringPublication.js';

/**
 * publishEngineering
 * ------------------
 * Publishes an immutable Engineering result to the database-backed Published
 * Engineering Authority.
 *
 * Idempotent: if a publication already exists for the given engineering_fingerprint,
 * no duplicate is created. The ProjectVersion publication pointer is updated to
 * point at the fingerprint (this is the only mutable part — the pointer, not the
 * publication itself).
 *
 * ATOMICITY (Phase 1A.5):
 *   True database transactions are unavailable on the Base44 platform. To
 *   eliminate orphaned publications (publication exists but no pointer
 *   references it), the write order is POINTER-FIRST:
 *
 *     Step 1: Write the ProjectVersion publication pointer.
 *     Step 2: Write the publication to the cache map.
 *
 *   Failure modes:
 *     - Step 1 fails → nothing was written. Clean state. The next publish
 *       call retries from scratch.
 *     - Step 2 fails → the pointer references a publication that does not
 *       yet exist in the cache map. readPublishedEngineering returns
 *       status='stale' (safe, recoverable). The next publish call with the
 *       same fingerprint will create the publication and the pointer is
 *       already correct.
 *
 *   This is the safe failure mode: a "stale pointer" is always recoverable
 *   on the next publish, whereas an "orphaned publication" is permanently
 *   unreachable. Pointer-first makes the orphan case impossible.
 *
 *   Additionally, a reconciliation step runs before each publish: if the
 *   current version pointer references a publication that does not exist
 *   in the cache (a stale pointer from a previous failed Step 2), the new
 *   publish naturally overwrites it. No explicit cleanup is needed — the
 *   pointer is always replaced.
 *
 * Input:
 *   { project_id, version_id, engineering_summary, engineering_fingerprint,
 *     engine_version, rp22_version, algorithm_version, publication_reason,
 *     provenance? }
 *
 * Response:
 *   { publication, created, version: { published_fingerprint, published_at, ... } }
 */
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const sessionUser = await base44.auth.me();
    if (!sessionUser) {
      return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
    }

    const access = await resolveAccountAccess(base44, sessionUser);
    try {
      assertCapability(access, 'soundProof');
    } catch {
      return Response.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    let body = {};
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }

    const projectId = String(body?.project_id || '').trim();
    const versionId = String(body?.version_id || '').trim();
    const fingerprint = String(body?.engineering_fingerprint || '').trim();
    const engineeringSummary = body?.engineering_summary;
    // Optional presentation payload (analysisResult, priceData, seats,
    // speakers, showAsdr). Stored alongside the immutable engineering summary so
    // cold report/proposal loads can assemble from the durable authority
    // instead of depending on a browser-only handoff. It carries no identity or
    // metric authority — the engineering summary remains the sole metric source.
    const reportSnapshot = (body?.report_snapshot && typeof body.report_snapshot === 'object')
      ? body.report_snapshot
      : null;

    if (!projectId || !versionId || !fingerprint) {
      return Response.json({ error: 'INVALID_REQUEST', message: 'project_id, version_id, and engineering_fingerprint are required.' }, { status: 400 });
    }
    if (!engineeringSummary || typeof engineeringSummary !== 'object') {
      return Response.json({ error: 'INVALID_REQUEST', message: 'engineering_summary object is required.' }, { status: 400 });
    }

    // ── FAIL CLOSED AT THE SOURCE ──────────────────────────────────────────
    // A summary that does not carry the complete RP22 parameter authority is not
    // an engineering publication. Nothing is written — no pointer, no publication
    // — so a partial summary can never become the authority a report reads from.
    const publishability = isPublishableEngineeringSummary(engineeringSummary);
    if (!publishability.usable) {
      return Response.json({
        error: 'INCOMPLETE_ENGINEERING_SUMMARY',
        missing: publishability.missing,
        message: `This assessment is incomplete (${publishability.missing.join(', ')}). Nothing was saved — complete the assessment and try again.`,
      }, { status: 422 });
    }

    const service = base44.asServiceRole;

    // Load + verify ownership
    let project, version, projectAccountId;
    // SHARE-02Q2: set when the actor is a collaborator on an actively shared
    // project rather than the owning account. Such a publication must be admitted
    // through the editing authority before anything is written.
    let sharedAccess = null;
    try {
      ({ project, version, projectAccountId } = await loadOwnedProjectVersion(
        service, projectId, versionId, access,
      ));
    } catch (err) {
      const code = err?.code || 'OWNERSHIP_FAILED';
      if (code === 'FORBIDDEN' && (await readSharePilotEnabled(service.entities))) {
        sharedAccess = await authoriseSharedEngineeringRead(service.entities, sessionUser, projectId, versionId);
        if (sharedAccess) {
          project = sharedAccess.project;
          version = sharedAccess.version;
          projectAccountId = String(project.account_id || '').trim();
        }
      }
      if (!sharedAccess) {
        const status = code === 'FORBIDDEN' ? 403 : code === 'PROJECT_NOT_FOUND' || code === 'VERSION_NOT_FOUND' ? 404 : 500;
        return Response.json({ error: code }, { status });
      }
    }

    // An owner publishing into a controlled-save version must not write while
    // the other participant holds live editing control.
    if (!sharedAccess && version?.controlled_save === true && (await readSharePilotEnabled(service.entities))) {
      const ownerShare = await authoriseSharedEngineeringRead(service.entities, sessionUser, projectId, versionId);
      const holder = ownerShare?.grant?.holder;
      if (holder && holder.expiresAt > Date.now() && holder.actor !== sessionUser.id) {
        return Response.json({ error: 'IN_USE', message: 'Another participant is currently editing this design.' }, { status: 409 });
      }
    }

    // Read only until the strict producer contract passes. No defaults/backfill.
    let cacheRecord = await loadCacheRecord(service, projectId, versionId);

    // The completed bass results a SAVED report still reads must survive the
    // bounded retention below, so they are read here and protected explicitly:
    // the fingerprint each saved report states, and the bass contract every stored
    // publication in this row is backed by.
    const reportCalculationFingerprints = await loadReportCalculationFingerprints(
      service, projectId, versionId,
    );
    const protectedBassFingerprints = [
      ...reportCalculationFingerprints,
      ...collectPublicationBassFingerprints(cacheRecord),
    ];


    // Idempotency check — if the fingerprint already exists, no duplicate.
    const existing = findPublication(cacheRecord, fingerprint);

    // The immutable publication entry for a new fingerprint.
    const incomingPublication = {
      engineering_summary: engineeringSummary,
      ...(reportSnapshot ? { report_snapshot: reportSnapshot } : {}),
      engineering_fingerprint: fingerprint,
      published_at: new Date().toISOString(),
      engine_version: String(body?.engine_version ?? 'unknown'),
      rp22_version: String(body?.rp22_version ?? 'unknown'),
      algorithm_version: String(body?.algorithm_version ?? 'unknown'),
      publication_reason: String(body?.publication_reason ?? 'auto-settled'),
      provenance: (body?.provenance && typeof body.provenance === 'object') ? body.provenance : null,
      schema_version: PUBLICATION_SCHEMA_VERSION,
      publication_contract_version: body?.publication_contract_version,
    };

    // ── RETAIN BASS GRAPH PAYLOAD WITH THE PUBLICATION ─────────────────────
    // The immutable publication must be self-contained for frozen report
    // rendering: copy the authoritative bass graphPayload (the SAME payload the
    // live bass result uses) into the publication at publish time. The bounded
    // completed_by_fingerprint map can later evict the matching contract; the
    // retained copy keeps the frozen report's P19 graph alive without
    // recalculation. Only attached when the contract's result fingerprint
    // matches the publication's own bass fingerprint — never an unrelated graph.
    // Attached to NEW publications only: an existing (idempotent) publication is
    // immutable and never enriched, so legacy publications keep no embedded graph.
    const bassFingerprintForEvidence = incomingPublication.provenance?.bass_fingerprint || null;
    if (bassFingerprintForEvidence) {
      const bassEvidence = resolveBassEvidenceForPublication(cacheRecord, bassFingerprintForEvidence);
      if (bassEvidence) incomingPublication.bass_evidence = bassEvidence;
    }

    incomingPublication.parameter_index = buildAtomicParameterIndex(incomingPublication);
    const contract = auditPublicationContract(incomingPublication);
    if (reportSnapshot?.report_project?.project_id !== projectId || reportSnapshot?.report_project?.version_id !== versionId || reportSnapshot?.report_project?.version_name !== version.version_name) contract.missing.push('report_project version identity conflicts with selected version');
    if (cacheRecord?.current_fingerprint && incomingPublication.provenance?.bass_fingerprint !== cacheRecord.current_fingerprint) contract.missing.push('bass fingerprint conflicts with current selected-version authority');
    const existingAudit = existing ? auditPublicationContract(existing) : null;
    if (contract.missing.length || (existingAudit && !existingAudit.allowed)) {
      const missing = contract.missing.length ? contract.missing : existingAudit.missing;
      return Response.json({ error:'PUBLICATION_CONTRACT_FAILED', missing, message:missing.join('; ') }, { status:422 });
    }
    // ── ADI-ARCH-01 BLOCKER 2: PRE-ADMISSION COMPATIBILITY CLASSIFICATION ─
    // The same-key compatibility classification is DETERMINISTIC and pure: it
    // depends only on the existing and incoming publications. It MUST run before
    // any shared admission or cache creation so a rejected authority_conflict
    // never leaves a pending admitted save with no mutation. Computed once here
    // and consumed by the existing-key write branch below.
    const compatibility = existing ? classifyCompatibilityWrite(existing, incomingPublication) : { kind: 'none' };
    if (compatibility.kind === 'authority_conflict') {
      return Response.json({
        error: 'PUBLICATION_CONTRACT_FAILED',
        missing: ['report_snapshot authority-bound facts conflict with the immutable publication; a new engineering fingerprint is required for this change'],
        message: 'The saved design changed in a way that requires a new engineering publication. Reopen the version and publish the settled assessment.',
        acknowledgement: { status: 'not_published', durably_published: false, complete: false, fingerprint_matches: false, missing: ['authority_conflict'] },
      }, { status: 422 });
    }
    // ── SHARE-02Q2: ADMISSION FOR COLLABORATOR PUBLICATION ─────────────────
    // Before any write (including cache creation), a collaborator must hold
    // current editing control (session + fence + live lease) on the controlled-
    // save version. The publication is admitted as a pending save so an
    // interruption blocks editing until the outcome is verified. Admission runs
    // only after the deterministic compatibility classification has passed, so a
    // rejected same-key write never creates a pending save.
    let admission: { saveId: string } | null = null;
    if (sharedAccess) {
      if (!cacheMatchesSharedIdentity(cacheRecord, project, version)) {
        return Response.json({ error: 'EVIDENCE_CONFLICT' }, { status: 409 });
      }
      const admitted = await admitSharedPublication(service.entities, {
        shared: sharedAccess,
        actor: sessionUser.id,
        editSession: body?.editing_session,
        fence: body?.editing_fence,
        fingerprint,
        // The publication that will be stored: compatibility-merged, untouched
        // existing, or the new incoming entry.
        intent: publicationIntent(existing ? (compatibility.kind === 'compatibility' ? compatibility.publication : existing) : incomingPublication),
        sharedEditingEnabled: parseEditingFlag(Deno.env.get('SOUND_PROOF_SHARED_EDITING_ENABLED')),
        newSaveId: crypto.randomUUID(),
      });
      if (admitted.status !== 'ok') {
        const code = admitted.code;
        const http = code === 'EDITING_DISABLED' || code === 'EDITING_CONTROL_REQUIRED' ? 403 : 409;
        return Response.json({
          error: code,
          acknowledgement: { status: 'not_published', durably_published: false, complete: false, fingerprint_matches: false, missing: [] },
        }, { status: http });
      }
      admission = { saveId: admitted.saveId };
    }
    if (!cacheRecord) cacheRecord = await createCacheRecord(service, projectId, versionId, projectAccountId);
    let publication = existing || incomingPublication;
    let created = false;
    // ── ADI-ARCH-01 BLOCKER 2: SAME-KEY COMPATIBILITY WRITE ───────────────
    // Consume the pre-admission compatibility classification. A 'compatibility'
    // result refreshes ONLY provenance and report_snapshot (priceData, identity,
    // roomElements/projector) on the existing immutable entry, once, durably
    // acknowledged. It never touches engineering_summary, parameter_index,
    // published_at or the fingerprint. authority_conflict was already refused
    // before admission above; a 'none' result leaves the existing publication
    // untouched (idempotent). Previously issued artifacts read their own frozen
    // snapshot, so amending this entry's report_snapshot never retroactively
    // changes a report or proposal already generated from it.
    let compatibilityWrite = false;
    if (existing && compatibility.kind === 'compatibility') {
      publication = compatibility.publication;
      compatibilityWrite = true;
    } else if (existing) {
      publication = existing;
    }

    // ── ATOMICITY: Pointer-first write order ──────────────────────────
    //
    // Step 1: Write the ProjectVersion publication pointer FIRST.
    // If this fails, nothing was written — clean state, safe retry.
    // If it succeeds but Step 2 fails, the pointer references a
    // non-existent publication → readPublishedEngineering returns 'stale'
    // (recoverable on next publish). No orphan is possible.
    const versionPatch = {
      published_fingerprint: fingerprint,
      published_at: publication.published_at,
      published_engine_version: publication.engine_version,
      published_rp22_version: publication.rp22_version,
      published_algorithm_version: publication.algorithm_version,
      publication_reason: publication.publication_reason,
    };
    let updatedVersion;
    if (sharedAccess) {
      // Fenced to the saved revision and controlled-save boundary. A pointer that
      // already names this fingerprint (an interrupted publication being resumed)
      // is left as it is.
      if (version.published_fingerprint !== fingerprint) {
        const res = await service.entities.ProjectVersion.updateMany(
          { id: version.id, project_id: projectId, account_id: projectAccountId, updated_date: version.updated_date, controlled_save: true },
          { $set: versionPatch },
        );
        if (res?.updated !== 1) {
          return Response.json({
            error: 'STALE_REVISION',
            acknowledgement: { status: 'not_published', durably_published: false, complete: false, fingerprint_matches: false, missing: [] },
          }, { status: 409 });
        }
      }
      updatedVersion = await service.entities.ProjectVersion.get(version.id);
    } else {
      updatedVersion = await service.entities.ProjectVersion.update(version.id, versionPatch);
    }

    // Step 2: Write the publication to the cache map (only if new).
    // If this fails, the pointer already references this fingerprint —
    // readPublishedEngineering returns 'stale' until the next publish
    // creates the publication. The next publish with the same fingerprint
    // will find no existing publication (Step 2 never completed) and
    // create it, at which point the pointer is already correct.
    if (created === false && !existing) {
      // We entered the else branch above but `created` was initialized to
      // false — this means we're about to create a new publication.
      created = true;
    }

    // ── BOUNDED RETENTION ──────────────────────────────────────────────
    // This map is rewritten, read back and returned on every publish. Left
    // unbounded it grew by a full publication (~0.5 MB) on every publish, so once
    // a version had published many times the request moved tens of megabytes and
    // the platform refused it — which the designer saw as a failed, unsaved
    // assessment. The map is therefore kept bounded: the publication this pointer
    // references is ALWAYS retained (it is the authority every report reads) plus
    // the most recent few. Anything removed is reported in the response as
    // `retention.pruned` and logged — never dropped silently.
    let retentionPruned: string[] = [];
    let completedPruned: string[] = [];

    if (existing) {
      // Immutable valid new-contract idempotency hit. Never enrich old acoustic
      // authority. The map is still bounded here, so a record bloated by earlier
      // publishes heals on the next publish instead of staying too large to write.
      // A compatibility write replaces ONLY the existing entry's provenance and
      // report_snapshot (same fingerprint key); every immutable field is kept.
      const { publications: retained, pruned } = retainPublications(cacheRecord, fingerprint);
      const completed = retainCompletedResults(cacheRecord, {
        keepFingerprint: cacheRecord.current_fingerprint,
        protectedFingerprints: protectedBassFingerprints,
      });
      const updatePayload = {};
      if (compatibilityWrite) {
        updatePayload.engineering_publications = { ...retained, [fingerprint]: publication };
      } else if (pruned.length) {
        updatePayload.engineering_publications = retained;
      }
      if (completed.changed) {
        updatePayload.completed_by_fingerprint = completed.completed;
        completedPruned = completed.pruned;
      }
      if (Object.keys(updatePayload).length) {
        cacheRecord = await service.entities.ProjectAnalysisCache.update(
          cacheRecord.id, updatePayload,
        );
      }
      retentionPruned = pruned;
    } else {
      const { publications } = upsertPublication(cacheRecord, fingerprint, publication);
      const { publications: retained, pruned } = retainPublications(
        { engineering_publications: publications }, fingerprint,
      );
      const updatePayload = {
        engineering_publications: retained,
      };
      // The completed results are bounded in this same write. This is the row that
      // grows past the entity write limit, and a publish that cannot write the row
      // is a publish whose pointer ends up referencing a publication that was
      // never stored — an unsaved assessment the designer cannot explain.
      const completed = retainCompletedResults(cacheRecord, {
        keepFingerprint: cacheRecord.current_fingerprint,
        protectedFingerprints: protectedBassFingerprints,
      });
      if (completed.changed) {
        updatePayload.completed_by_fingerprint = completed.completed;
        completedPruned = completed.pruned;
      }
      // Stamp account_id if missing (legacy records)
      if (!cacheRecord.account_id && projectAccountId) {
        updatePayload.account_id = projectAccountId;
      }
      cacheRecord = await service.entities.ProjectAnalysisCache.update(
        cacheRecord.id, updatePayload,
      );
      retentionPruned = pruned;
    }
    if (retentionPruned.length) {
      console.warn(
        `[publishEngineering] pruned ${retentionPruned.length} superseded publication(s) to keep the stored publication map bounded.`,
      );
    }
    if (completedPruned.length) {
      console.warn(
        `[publishEngineering] pruned ${completedPruned.length} superseded completed bass result(s) to keep the stored row writable. The current result and every result a saved report reads are retained.`,
      );
    }

    // ── EXPLICIT ACKNOWLEDGEMENT ───────────────────────────────────────────
    // The caller confirms the durable write from the audit of the STORED
    // publication (read back by fingerprint) plus the version pointer — never
    // from the fact that this request returned. A report is only allowed to be
    // generated when this acknowledgement says durably_published.
    // STEP-4: the records the platform returned for THIS request's writes (the version
    // after its pointer write, the cache row after its update, or the cache row this
    // request already read when nothing needed writing) are audited first. When they
    // already show the complete intended publication, no further read is made. Only
    // when they cannot establish it is the stored state read fresh and audited again.
    //
    // ADI-ARCH-01 BLOCKER 2: a same-key compatibility write must show the EXACT
    // intended provenance stamp and the intended report_snapshot. Finding the
    // publication by the (unchanged) fingerprint is not enough — the old publication
    // can satisfy the standard audit while the intended stamp or report refresh never
    // persisted. An unestablished compatibility write is uncertain: never reported
    // durable, and a shared admitted save is left pending for recovery.
    const evaluatePublication = (storedVersion: any, storedCache: any) => {
      const storedPublication = findPublication(storedCache, fingerprint);
      const audit = auditEngineeringPublication(storedPublication, {
        expectedFingerprint: fingerprint,
        project,
        bassAuthorityAvailable: Object.keys(storedCache?.completed_by_fingerprint || {}).length > 0,
      });
      const compatibilityReadbackOk = compatibilityWrite
        ? verifyCompatibilityReadback(publication, storedPublication)
        : true;
      const durablyPublished = audit.durablyPublished === true
        && storedVersion?.published_fingerprint === fingerprint
        && !!storedVersion?.published_at
        && compatibilityReadbackOk;
      return { audit, compatibilityReadbackOk, durablyPublished };
    };
    let evaluated = evaluatePublication(updatedVersion, cacheRecord);
    if (!evaluated.durablyPublished) {
      const [storedVersion, storedCache] = await Promise.all([
        service.entities.ProjectVersion.get(versionId),
        service.entities.ProjectAnalysisCache.get(cacheRecord.id),
      ]);
      updatedVersion = storedVersion;
      cacheRecord = storedCache;
      evaluated = evaluatePublication(storedVersion, storedCache);
    }
    const { audit, compatibilityReadbackOk, durablyPublished } = evaluated;

    // Non-shared compatibility write whose intended stamp/report refresh did not
    // persist: an uncertain write. Never claim the old publication proves a fresh
    // same-key write. Report the blocker; the existing immutable entry is
    // unchanged and the caller retries.
    if (compatibilityWrite && !compatibilityReadbackOk && !admission) {
      return Response.json({
        error: 'PUBLICATION_UNVERIFIED',
        message: 'The compatibility write could not be verified as stored. The existing publication is unchanged; retry the publish.',
        acknowledgement: {
          status: audit.status, durably_published: false, complete: audit.complete === true,
          fingerprint_matches: audit.fingerprintMatches === true, missing: audit.missing, publication_key: fingerprint,
        },
      }, { status: 409 });
    }
    // SHARE-02Q2: settle the admitted publication only from verified fresh reads.
    // Unverified evidence leaves the save pending and is never reported current.
    let editingSettled: boolean | null = null;
    if (admission) {
      if (!durablyPublished) {
        return Response.json({
          error: 'PUBLICATION_UNVERIFIED',
          message: 'The engineering evidence could not be verified as stored. It is not published; editing stays protected until it is verified.',
          acknowledgement: {
            status: audit.status, durably_published: false, complete: audit.complete === true,
            fingerprint_matches: audit.fingerprintMatches === true, missing: audit.missing, publication_key: fingerprint,
          },
        }, { status: 409 });
      }
      const settled = await settleSharedPublication(service.entities, {
        grantId: sharedAccess.grant.id,
        actor: sessionUser.id,
        editSession: body?.editing_session,
        fence: body?.editing_fence,
        saveId: admission.saveId,
      });
      editingSettled = settled.status === 'settled';
    }

    return Response.json({
      publication: cleanPublicationForResponse(publication),
      created,
      compatibility_write: compatibilityWrite,
      editing_settled: editingSettled,
      version: {
        id: updatedVersion.id,
        version_name: version.version_name || null,
        published_fingerprint: updatedVersion.published_fingerprint,
        published_at: updatedVersion.published_at,
        published_engine_version: updatedVersion.published_engine_version,
        published_rp22_version: updatedVersion.published_rp22_version,
        published_algorithm_version: updatedVersion.published_algorithm_version,
        publication_reason: updatedVersion.publication_reason,
        revision: updatedVersion.updated_date ?? null,
      },
      cache: cleanCacheRecordForResponse(cacheRecord),
      // Superseded publications removed to keep the stored map bounded. Reported
      // rather than silent: a version holds its current publication plus the most
      // recent few.
      retention: {
        recent_kept: PUBLICATION_RETENTION_RECENT,
        pruned: retentionPruned,
        pruned_count: retentionPruned.length,
        // Superseded completed bass results removed from the row, reported rather
        // than dropped silently. The current result and every result a saved
        // report still reads are always retained.
        pruned_completed: completedPruned,
        pruned_completed_count: completedPruned.length,
      },
      acknowledgement: {
        status: audit.status,
        durably_published: durablyPublished,
        complete: audit.complete === true,
        fingerprint_matches: audit.fingerprintMatches === true,
        missing: audit.missing,
        publication_key: fingerprint,
      },
    });
  } catch (error) {
    return Response.json({
      error: 'PUBLISH_ENGINEERING_FAILED',
      message: error?.message || 'Unable to publish engineering result.',
      acknowledgement: { status: 'not_published', durably_published: false, complete: false, fingerprint_matches: false, missing: [] },
    }, { status: 500 });
  }
}