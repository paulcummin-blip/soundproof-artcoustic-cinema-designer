import { makeBrief } from '../../shared/clientBrief.js';
import {
  CORRESPONDENCE_LIMIT,
  INSTALLER_COMMENTS_LIMIT,
  attachCorrespondenceOutcome,
  normaliseCorrespondence,
} from '../../shared/projectCorrespondence.js';
import { isRsCommercialProjectBlocked, rsCommercialReleaseBlocked } from '../../shared/richerSoundsCommercialRelease.js';
import { hasPendingStoreCharge, readRsAllocations, rsCentralPosition } from '../../shared/rsAllocationLedger.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.71';
import { getAvailableCapacity, getCapacityLedgerEntries, findActivationEntry } from '../../shared/capacityAuthority.js';
import { findEffectivePromotion } from '../../shared/promotionAuthority.js';
import { assertCapability, resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { associateMemberDealerIdentityCore } from '../../shared/dealerIdentityAssociation.js';
import { acquireCreationLock, releaseCreationLock } from '../../shared/projectCreationLock.js';
import {
  findExistingReceipt,
  createPendingReceipt,
  completeReceipt,
  deleteReceipt,
  updateReceiptStage,
} from '../../shared/projectCreationIdempotency.js';
import { reconcilePendingReceipt } from '../../shared/projectCreationRecovery.js';
import { resolveRicherSoundsMasterAccount } from '../../shared/richerSoundsAdminAuthority.js';
import {
  isOrdinaryRicherSoundsStore,
  isRsDualApprovalSatisfied,
  rsDualApprovalDenialReason,
} from '../../shared/rsApprovalAuthority.js';

/**
 * Trusted backend authority for Professional Project creation.
 *
 * Safeguards (credit & promotion integrity):
 *   1. Fail-closed eligibility: a failed Account or Promotion lookup returns
 *      ELIGIBILITY_CHECK_FAILED and creates NO project, promotion usage or
 *      ledger deduction.
 *   2. Per-account serialized creation: a single-record conditional updateMany
 *      on the Account (creation_lock_holder: null -> token) serializes creation
 *      per account. There is NO time-based lock takeover: a lock held by a
 *      still-running or crashed request stays held until released or
 *      admin force-released, so two simultaneous requests with one remaining
 *      credit cannot both succeed. A crashed lock blocks creation (safe) until
 *      reconciled via the reconcileProjectCreation admin function.
 *   3. Request idempotency + crash recovery: a client request_id (UUID) makes a
 *      repeated request return its original result. The receipt records the
 *      creation stage and object ids as they are confirmed. An interrupted
 *      (non-COMPLETED) receipt is RECONCILED against the real
 *      Project/Ledger/Usage state on retry — never blindly replayed or deleted.
 *      A receipt is never deleted merely because a write returned an error
 *      (it may have committed); no automatic refund is ever issued without
 *      confirming the original transaction. The only confirmed no-write exit
 *      that deletes the receipt is OUT_OF_CAPACITY (read-only).
 *
 * This is per-account serialization with crash recovery, NOT a global
 * exactly-once guarantee. Exactly-once charging has not been demonstrated by
 * available platform operations and is not claimed.
 *
 * The client cannot supply an arbitrary account_id. Admins keep the existing
 * internal-project bypass (no lock, no capacity, no receipt).
 */

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ status: 'ACCOUNT_NOT_LINKED', error: 'Unauthorized' }, { status: 401 });

    const accessContext = await resolveAccountAccess(base44, user);
    try {
      assertCapability(accessContext, 'soundProof');
    } catch {
      return Response.json({
        status: 'FORBIDDEN',
        message: 'Sound Proof access is not enabled for this login.'
      }, { status: 403 });
    }

    // ── 1. Resolve authoritative account_id from the authenticated user ──
    const userRecords = await base44.asServiceRole.entities.User.filter({ id: user.id });
    const authoritativeUser = (Array.isArray(userRecords) && userRecords.length > 0) ? userRecords[0] : null;
    const accountId = authoritativeUser?.account_id || null;
    const userRole = authoritativeUser?.role || user?.role || 'user';
    const isAdmin = userRole === 'admin';

    if (!isAdmin && (!accountId || accountId !== accessContext.account?.id)) {
      return Response.json({
        status: 'ACCOUNT_NOT_LINKED',
        message: 'Your user account is not linked to an organisation. Contact your administrator.'
      }, { status: 403 });
    }

    // Resolve the full server-side Account record early to determine whether
    // this is an internal Sound Proof operational account. Internal accounts
    // are exempt from the Partner Portal dealer identity requirement: they
    // have no Portal dealer UUID or ExternalAccountLink by design. The
    // classification comes from the trusted server record, never from the
    // client request, email domain or frontend flag.
    let resolvedAccount = null;
    if (!isAdmin && accountId) {
      try {
        const accountRecords = await base44.asServiceRole.entities.Account.filter({ id: accountId });
        resolvedAccount = (Array.isArray(accountRecords) && accountRecords.length > 0)
          ? accountRecords[0] : null;
      } catch {
        return Response.json({
          status: 'ELIGIBILITY_CHECK_FAILED',
          message: 'Unable to verify account eligibility. Please try again.'
        }, { status: 503 });
      }
    }
    const isInternalAccount = !isAdmin && Boolean(
      resolvedAccount && (
        resolvedAccount.account_type === 'internal'
        || resolvedAccount.dealer_group === 'INTERNAL'
      )
    );

    // Accepted membership establishes the user's company relationship. The
    // existing server-owned company mapping supplies immutable dealer identity.
    // Internal Sound Proof operational accounts have no Partner Portal dealer
    // identity by design, so the dealer identity requirement is skipped for
    // server-resolved INTERNAL accounts only. External dealers retain all
    // existing dealer identity and association requirements.
    let dealerIdentity = null;
    if (!accessContext.isMasterAdmin && !isInternalAccount) {
      const association = await associateMemberDealerIdentityCore(base44, user.id, accessContext);
      if (association?.resolved !== true) {
        return Response.json({
          status: 'DEALER_NOT_LINKED',
          reason: association?.reason || 'DEALER_IDENTITY_UNRESOLVED',
          message: 'Your Sound Proof membership could not be matched to its verified dealer company. Contact Sound Proof support.'
        }, { status: 403 });
      }
      dealerIdentity = association.identity;
    }

    const dealerAccountId = dealerIdentity?.dealer_account_id || authoritativeUser?.dealer_account_id || null;
    const dealerName = dealerIdentity?.dealer_name || authoritativeUser?.dealer_name || null;

    if (!isAdmin && !isInternalAccount && (!dealerAccountId || dealerAccountId === '')) {
      return Response.json({
        status: 'DEALER_NOT_LINKED',
        message: 'Unable to determine your Dealer Account. Please launch Sound Proof from your ******.'
      }, { status: 403 });
    }

    // ── 2. Parse project creation payload ──
    let body = {};
    try {
      body = await req.json();
    } catch (_e) {
      body = {};
    }
    const projectName = (body.name && String(body.name).trim()) || 'Untitled Professional Project';

    // BRIEF-02. A room measurement is either a real positive number or genuinely
    // unknown. A missing measurement is never replaced by the standard starting
    // room and never stored as zero: it is left absent, and the project is marked
    // as awaiting its dimensions so the design asks for them before any
    // geometry-dependent work begins.
    const knownDimension = (value) => {
      const n = Number(value);
      return value != null && value !== '' && Number.isFinite(n) && n > 0 ? n : null;
    };
    const roomDims = {
      room_length: knownDimension(body.room_length),
      room_width: knownDimension(body.room_width),
      room_height: knownDimension(body.room_height),
    };
    const suppliedDims = Object.values(roomDims).some((v) => v !== null);
    const allDimsKnown = Object.values(roomDims).every((v) => v !== null);

    // Original correspondence is retained in its own record after the project exists;
    // Installer's Comments are stored on the project itself. Both are plain text and
    // are validated for length only: they are project information, not instructions.
    const correspondenceText = typeof body.original_correspondence === 'string'
      ? normaliseCorrespondence(body.original_correspondence) : '';
    if (correspondenceText.length > CORRESPONDENCE_LIMIT) {
      return Response.json({ status: 'INVALID_REQUEST', error: 'The original correspondence is too long to retain.' }, { status: 400 });
    }
    const installerComments = typeof body.installer_comments === 'string' ? body.installer_comments.trim() : '';
    if (installerComments.length > INSTALLER_COMMENTS_LIMIT) {
      return Response.json({ status: 'INVALID_REQUEST', error: "Installer's Comments are too long." }, { status: 400 });
    }

    // Prefer the verified membership display name (administrator-editable) over
  // the platform-managed User.full_name so an edited display name is stamped on
  // new project creator attribution.
  const creatorName = accessContext?.user?.display_name || authoritativeUser?.full_name || user?.full_name || null;
    const creatorEmail = authoritativeUser?.email || user?.email || '';

    let initialBrief = {};
    if (body.approved_summary) {
      try { initialBrief = makeBrief(body.approved_summary); }
      catch { return Response.json({error:'Review the client brief.'}, {status:400}); }
    }
    const projectFields = {
      ...initialBrief,
      name: projectName,
      client_name: body.client_name || '',
      project_reference: body.project_reference || '',
      project_status: body.project_status || 'Prospective',
      created_by_name: creatorName,
      // Only measurements the dealer (or the correspondence) actually established
      // are stored. Unknown ones stay absent: no starting room is invented.
      ...(roomDims.room_length !== null ? { room_length: roomDims.room_length } : {}),
      ...(roomDims.room_width !== null ? { room_width: roomDims.room_width } : {}),
      ...(roomDims.room_height !== null ? { room_height: roomDims.room_height } : {}),
      room_dimensions_pending: !allDimsKnown,
      ...(installerComments ? { installer_comments: installerComments } : {}),
      dolby_config: body.dolby_config || null,
      target_spl: body.target_spl ?? null,
      amplifier_power: body.amplifier_power ?? null,
      notes: body.notes || '',
      acoustic_treatment_enabled: body.acoustic_treatment_enabled ?? false,
      room_dimensions_edited: !!suppliedDims,
      document_workflow: 'v2',
      // Display preference only (mm | cm | m); anything else is ignored (legacy = metres).
      ...(['mm', 'cm', 'm'].includes(body.measurement_unit) ? { measurement_unit: body.measurement_unit } : {}),
    };

    // Record a NEW PROJECT STARTED activity event after a confirmed creation.
    // Idempotent on the capacity/promotion paths: a retried request replays the
    // COMPLETED receipt and returns before reaching here, so the event is never
    // duplicated. Non-blocking — activity recording is diagnostic, not
    // access-critical. Only recorded when the project belongs to a real account.
    const recordProjectCreatedAudit = async (createdProject, targetAccountId) => {
      const auditAccountId = targetAccountId || createdProject?.account_id || accountId;
      if (!auditAccountId) return;
      try {
        await base44.asServiceRole.entities.AccountUserAudit.create({
          account_id: auditAccountId,
          actor_user_id: String(user.id),
          actor_email: creatorEmail,
          action: 'PROJECT_CREATED',
          target_email: creatorEmail,
          occurred_at: new Date().toISOString(),
          details: {
            project_id: createdProject?.id || null,
            project_name: createdProject?.name || projectName,
            client_name: createdProject?.client_name || body.client_name || '',
            creator_name: creatorName,
          },
        });
      } catch { /* non-blocking: activity is diagnostic */ }
    };

    // BRIEF-02. Retain the original correspondence against the created project.
    // Idempotent per project, so a replayed or retried request completes a missing
    // record without creating a second project or charging a second credit. A failure
    // here never undoes the project: the response says the correspondence is still
    // to be stored and the dealer's retry completes it.
    const withCorrespondence = (payload, fallbackAccountId) => attachCorrespondenceOutcome(
      base44.asServiceRole.entities.ProjectCorrespondence,
      payload,
      { text: correspondenceText, fallbackAccountId, createdByName: creatorName },
    );

    // ── 3a. Admin bypass: unrestricted internal/support use ──
    if (isAdmin) {
      let isolatedAdmin = false;
      if (accountId) {
        const [adminAccount] = await base44.asServiceRole.entities.Account.filter({ id: accountId });
        // Test data can lack the account row. Keep the authenticated ownership ID
        // for version isolation, with no dealer attribution, ledger or account activity.
        isolatedAdmin = !adminAccount && user.role === 'admin' && accessContext.isMasterAdmin &&
          req.headers.get('X-Data-Env') === 'dev';
        if (!adminAccount && !isolatedAdmin) return Response.json({ status: 'ELIGIBILITY_CHECK_FAILED' }, { status: 403 });
        if (isRsCommercialProjectBlocked(adminAccount)) return rsCommercialReleaseBlocked();
      }
      let adminProject = null;
      try {
        adminProject = await base44.asServiceRole.entities.Project.create({
          ...projectFields,
          account_id: accountId || null,
          dealer_account_id: isolatedAdmin ? null : dealerAccountId || null,
          dealer_name: isolatedAdmin ? null : dealerName || null,
          commercial_tier: 'INTERNAL',
          lifecycle_status: 'Draft',
        });
      } catch (createErr) {
        return Response.json({
          status: 'CREATION_FAILED',
          message: 'Unable to create the project. Please try again.'
        }, { status: 500 });
      }
      if (!isolatedAdmin) await recordProjectCreatedAudit(adminProject, accountId);
      return Response.json(await withCorrespondence({
        status: 'SUCCESS',
        project: adminProject,
        capacity_before: null,
        capacity_after: null,
        ledger_entry: null
      }, accountId), { status: 201 });
    }

    // ── 3b. Eligibility: Account lookup — FAIL CLOSED ──
    // resolvedAccount was fetched earlier for the internal-account
    // classification. Reuse it when available to avoid a duplicate query;
    // otherwise fetch it here under the same fail-closed guard.
    let account = resolvedAccount || null;
    if (!account) {
      try {
        const accountRecords = await base44.asServiceRole.entities.Account.filter({ id: accountId });
        account = (Array.isArray(accountRecords) && accountRecords.length > 0) ? accountRecords[0] : null;
      } catch (acctErr) {
        return Response.json({
          status: 'ELIGIBILITY_CHECK_FAILED',
          message: 'Unable to verify account eligibility. Please try again.'
        }, { status: 503 });
      }
    }
    if (!account) {
      return Response.json({
        status: 'ELIGIBILITY_CHECK_FAILED',
        message: 'Account not found.'
      }, { status: 403 });
    }

    if (isRsCommercialProjectBlocked(account)) return rsCommercialReleaseBlocked();

    // RS-01 dual-approval gate. An ordinary Richer Sounds store can create and
    // use Sound Proof projects only when BOTH Sound Proof eligibility (Master
    // Admin approval) AND RS internal approval are present. Custom Install - 93
    // is exempt from RS approval; every other dealer group is unaffected. The
    // gate runs BEFORE the promotion and capacity paths, so an unlimited
    // promotion cannot bypass it. A failed master-account resolution fails
    // closed for RS stores (denied) and open for every other group (the store
    // is not an ordinary RS store when no master is resolved).
    let rsMasterAccountId = null;
    try {
      const rsMaster = await resolveRicherSoundsMasterAccount(base44.asServiceRole);
      rsMasterAccountId = rsMaster?.accountId || null;
    } catch (_rsErr) {
      rsMasterAccountId = null;
    }
    if (isOrdinaryRicherSoundsStore(account, rsMasterAccountId)
      && !isRsDualApprovalSatisfied(account, rsMasterAccountId)) {
      const reason = rsDualApprovalDenialReason(account, rsMasterAccountId);
      return Response.json({
        status: 'FORBIDDEN',
        reason: reason || 'RS_APPROVAL_REQUIRED',
        message: reason === 'RS_APPROVAL_SUSPENDED'
          ? 'RS internal approval is suspended. Contact your Richer Sounds administrator.'
          : reason === 'SOUNDPROOF_NOT_APPROVED'
            ? 'Sound Proof approval is required before creating projects.'
            : 'This Richer Sounds store requires both Sound Proof and RS internal approval before creating projects.',
      }, { status: 403 });
    }

    const accountIsActive = account.status === 'active';

    // ── 3c. Eligibility: Promotion lookup — FAIL CLOSED ──
    let effectivePromotion = null;
    if (accountIsActive) {
      try {
        effectivePromotion = await findEffectivePromotion(base44.asServiceRole, account);
      } catch (promoErr) {
        return Response.json({
          status: 'ELIGIBILITY_CHECK_FAILED',
          message: 'Unable to verify promotion eligibility. Please try again.'
        }, { status: 503 });
      }
    }

    // ── 3d. Request idempotency + per-account serialized creation ──
    const requestId = (typeof body.request_id === 'string' && body.request_id.trim())
      ? body.request_id.trim()
      : null;
    const service = base44.asServiceRole;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const creationPath = (effectivePromotion && effectivePromotion.promotion_type === 'UNLIMITED_PRO_PROJECTS')
      ? 'promotion'
      : 'capacity';

    const rsStore = isOrdinaryRicherSoundsStore(account, rsMasterAccountId);
    const rsCentral = !!rsMasterAccountId && accountId === rsMasterAccountId;
    const rsCapacity = (rsStore || rsCentral) && creationPath === 'capacity';
    if (account.dealer_group === 'RICHER_SOUNDS' && !rsMasterAccountId) return Response.json({ status: 'RS_CENTRAL_ACCOUNT_UNVERIFIED' }, { status: 409 });
    if ((rsStore || rsCapacity) && !requestId) return Response.json({ status: 'REQUEST_ID_REQUIRED' }, { status: 400 });

    const lock = await acquireCreationLock(service, accountId, { now: nowMs });
    if (!lock.acquired) {
      return Response.json({
        status: 'CREATION_BUSY',
        message: 'A project creation for this account is already in progress. Please retry shortly.'
      }, { status: 409 });
    }

    let releaseLock = true;
    try {
      if (rsCapacity && await hasPendingStoreCharge(service, accountId, requestId)) {
        return Response.json({ status: 'RS_STORE_CHARGE_PENDING' }, { status: 409 });
      }

      // Reconcile any interrupted prior request with the same id, against the
      // real Project/Ledger/Usage state. Never create a duplicate here.
      if (requestId) {
        const existing = await findExistingReceipt(service, accountId, requestId);
        if (existing) {
          if (existing.status === 'COMPLETED' && existing.response_payload) {
            return Response.json(await withCorrespondence(existing.response_payload, accountId), { status: 201 });
          }
          const recovered = await reconcilePendingReceipt(service, existing, { accountName: projectName });
          if (recovered.outcome === 'replay' || recovered.outcome === 'resumed_to_completion') {
            return Response.json(await withCorrespondence(recovered.responsePayload, accountId), { status: 201 });
          }
          if (recovered.outcome === 'restart') {
            // Confirmed no committed write for this request — safe to create fresh.
            await deleteReceipt(service, existing.id);
          } else {
            // reconciling — a write may have committed; do not duplicate.
            return Response.json({
              status: 'CREATION_RECONCILING',
              message: 'A previous creation for this request could not be confirmed. Recover the original request. Contact support if confirmation remains pending.',
              reason: recovered.reason || 'UNCERTAIN',
              project_id: existing.project_id || null,
            }, { status: 409 });
          }
        }
        // Reserve a PENDING receipt before any Project/Ledger write (crash-safe).
        await createPendingReceipt(service, accountId, requestId, nowIso, creationPath);
      }

      // Stage + object-id tracking on the receipt (crash recovery).
      const setStage = async (patch) => {
        if (!requestId) return;
        try {
          const r = await findExistingReceipt(service, accountId, requestId);
          if (r) await updateReceiptStage(service, r.id, patch);
        } catch { /* best-effort: stage is for recovery only */ }
      };
      const finishReceipt = async (payload, extras) => {
        if (!requestId) return;
        try {
          const r = await findExistingReceipt(service, accountId, requestId);
          if (r) {
            await completeReceipt(service, r.id, {
              project_id: extras?.project_id || null,
              promotion_id: extras?.promotion_id || null,
              ledger_entry_id: extras?.ledger_entry_id || null,
              response_payload: payload,
            }, new Date().toISOString());
          }
        } catch { /* best-effort */ }
      };
      const findUsage = async (pid) => {
        try {
          const rows = await service.entities.PromotionUsage.filter({ project_id: pid });
          return (Array.isArray(rows) && rows.length > 0) ? rows[0] : null;
        } catch { return null; }
      };

      // ── 4a. PROMOTIONAL PATH: free project, no capacity consumption ──
      if (creationPath === 'promotion') {
        const promoNowIso = new Date().toISOString();

        let promoProject = null;
        try {
          promoProject = await service.entities.Project.create({
            ...projectFields,
            account_id: accountId,
            dealer_account_id: dealerAccountId,
            dealer_name: dealerName,
            commercial_tier: 'PROFESSIONAL',
            commercial_source: 'PROMOTION',
            promotion_id: effectivePromotion.id,
            professional_activated_date: promoNowIso,
            activation_ledger_entry_id: null,
            lifecycle_status: 'Draft',
          });
        } catch (_createErr) {
          // Uncertain: the create may have committed without returning an id.
          // Retain the receipt as RECONCILING; never create a duplicate.
          await setStage({ stage: 'RECONCILING' });
          return Response.json({
            status: 'CREATION_RECONCILING',
            message: 'Project creation could not be confirmed. Recover the original request. Contact support if confirmation remains pending.',
            reason: 'PROJECT_CREATE_UNCERTAIN',
          }, { status: 409 });
        }
        await setStage({ stage: 'PROJECT_CREATED', project_id: promoProject.id, promotion_id: effectivePromotion.id });

        // PromotionUsage — idempotent by project_id.
        let usageEntry = await findUsage(promoProject.id);
        if (!usageEntry) {
          try {
            usageEntry = await service.entities.PromotionUsage.create({
              promotion_id: effectivePromotion.id,
              account_id: accountId,
              project_id: promoProject.id,
              promotion_type: 'UNLIMITED_PRO_PROJECTS',
              used_at: new Date().toISOString(),
            });
          } catch (_usageErr) {
            // Usage may have committed or not. The project exists (id known), so
            // a retry with the same request id reconciles and creates the usage
            // if missing. Do NOT delete the project or the receipt, and do NOT
            // issue an automatic refund.
            return Response.json({
              status: 'CREATION_FAILED',
              message: 'Project created but promotion tracking could not be confirmed. Retry the same request to complete it.',
              recoverable: true,
              project_id: promoProject.id,
            }, { status: 500 });
          }
        }
        await setStage({ stage: 'USAGE_CREATED' });

        const promoSuccessPayload = {
          status: 'SUCCESS',
          project: promoProject,
          promotion: { id: effectivePromotion.id, promotion_type: 'UNLIMITED_PRO_PROJECTS' },
          capacity_before: null,
          capacity_after: null,
          ledger_entry: null
        };
        await finishReceipt(promoSuccessPayload, { project_id: promoProject.id, promotion_id: effectivePromotion.id });
        await recordProjectCreatedAudit(promoProject, accountId);
        return Response.json(await withCorrespondence(promoSuccessPayload, accountId), { status: 201 });
      }

      // ── 4b. CAPACITY PATH: check available capacity from ledger SUM ──
      const allocations = rsStore ? await readRsAllocations(service, rsMasterAccountId, accountId) : null;
      const allocation = allocations?.find(row => row.available > 0);
      const capacity = async () => rsCentral
        ? rsCentralPosition(await getCapacityLedgerEntries(service, accountId)).spendable
        : getAvailableCapacity(service, accountId);
      const available = allocations
        ? allocations.reduce((sum, row) => sum + row.available, 0)
        : await capacity();
      if (available <= 0) {
        // Confirmed no-write failure: safe to discard the receipt and allow retry.
        if (requestId) {
          try {
            const r = await findExistingReceipt(service, accountId, requestId);
            if (r) await deleteReceipt(service, r.id);
          } catch { /* best-effort */ }
        }
        return Response.json({
          status: 'OUT_OF_CAPACITY',
          message: 'No Professional Project capacity available. Contact your distributor or administrator.',
          available_capacity: available
        }, { status: 403 });
      }

      // ── 5. Create the Professional Project ──
      let project = null;
      try {
        project = await service.entities.Project.create({
          ...projectFields,
          account_id: accountId,
          dealer_account_id: dealerAccountId,
          dealer_name: dealerName,
          commercial_tier: 'PROFESSIONAL',
          professional_activated_date: nowIso,
          commercial_source: 'PILOT',
          lifecycle_status: 'Draft',
        });
      } catch (_createErr) {
        // Uncertain: the create may have committed without returning an id.
        await setStage({ stage: 'RECONCILING' });
        return Response.json({
          status: 'CREATION_RECONCILING',
          message: 'Project creation could not be confirmed. Recover the original request. Contact support if confirmation remains pending.',
          reason: 'PROJECT_CREATE_UNCERTAIN',
        }, { status: 409 });
      }
      await setStage({ stage: 'PROJECT_CREATED', project_id: project.id });

      // ── 6. Append PROJECT_ACTIVATION -1 ledger entry (idempotent) ──
      let ledgerEntry = await findActivationEntry(service, project.id);
      if (!ledgerEntry) {
        try {
          ledgerEntry = await service.entities.CapacityLedger.create({
            account_id: accountId,
            transaction_type: 'PROJECT_ACTIVATION',
            delta: -1,
            idempotency_key: `activation:${project.id}`,
            source_system: 'SOUND_PROOF',
            source_ref: { project_id: project.id, ...(allocation ? { rs_allocation_id: allocation.id } : {}) },
            reason: `Project activation: ${projectName}`
          });
        } catch (_ledgerErr) {
          if (rsCapacity) {
            releaseLock = false;
            ledgerEntry = await findActivationEntry(service, project.id);
            releaseLock = !!ledgerEntry;
          }
          // The ledger may have committed or not. The project exists (id known),
          // so a retry with the same request id reconciles and creates the
          // ledger if missing. Do NOT delete the project or issue an automatic
          // refund without confirming the original transaction.
          if (!ledgerEntry) return Response.json({
            status: 'CREATION_FAILED',
            message: 'Project created but activation could not be confirmed. Retry the same request to complete it.',
            recoverable: true,
            project_id: project.id,
          }, { status: 500 });
        }
      }
      await setStage({ stage: 'LEDGER_CREATED', ledger_entry_id: ledgerEntry.id });

      // ── 7. Link activation_ledger_entry_id on the Project (non-fatal) ──
      try {
        await service.entities.Project.update(project.id, {
          activation_ledger_entry_id: ledgerEntry.id
        });
      } catch (_linkErr) {
        // Non-fatal: the ledger idempotency_key is the real authority.
      }

      // ── 8. Return SUCCESS ──
      const remaining = await capacity();
      const capacitySuccessPayload = {
        status: 'SUCCESS',
        project,
        capacity_before: available,
        capacity_after: remaining,
        ledger_entry: {
          id: ledgerEntry.id,
          transaction_type: ledgerEntry.transaction_type,
          delta: ledgerEntry.delta,
          idempotency_key: ledgerEntry.idempotency_key
        }
      };
      await finishReceipt(capacitySuccessPayload, { project_id: project.id, ledger_entry_id: ledgerEntry.id });
      await recordProjectCreatedAudit(project, accountId);
      return Response.json(await withCorrespondence(capacitySuccessPayload, accountId), { status: 201 });

    } finally {
      if (releaseLock) await releaseCreationLock(service, accountId, lock.token);
    }

  } catch (error) {
    return Response.json({
      status: 'CREATION_FAILED',
      message: 'An unexpected error occurred. Please try again.'
    }, { status: 500 });
  }
}