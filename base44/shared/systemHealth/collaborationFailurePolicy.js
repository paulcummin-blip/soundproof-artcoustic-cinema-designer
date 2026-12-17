// System Health: failure policy for dealer collaboration.
//
// Pure decisions only (no SDK, no React, no I/O). Callers hand over evidence they
// have already verified on the server; this module decides whether it is a genuine
// failure, how severe it is, what the dealer's situation is, and what stays Unknown.
//
// Severity follows the existing notification pipeline: only 'high' and 'critical'
// email an administrator. Everything else is still recorded and visible in System
// Health but never alerts.
//
//   high    a genuine failure stops an authorised user finishing their work, or
//           authoritative persistence is left uncertain.
//   medium  a genuine failure that does not stop the user (lease expires on its own).
//   low     expected behaviour kept as bounded evidence only: access refusals,
//           deliberate revocation, editing contention, handled revision conflicts,
//           and replaceable cache failures that do not touch the dealer's work.

export const SHARED_PERSISTENCE_UNCERTAIN = 'SHARED_PERSISTENCE_UNCERTAIN';

const ID = /^[a-zA-Z0-9-]{8,100}$/;
export const safeId = (value) => (typeof value === 'string' && ID.test(value) ? value : null);

// ---------------------------------------------------------------------------
// Originating dealer versus acting account
// ---------------------------------------------------------------------------

/**
 * The originating dealer owns the project; the acting account is whoever performed
 * the operation. For an incident the originating account is the affected account
 * (the dealer whose work is at risk); the acting account and user are evidence.
 * Anything not verified is stated as Unknown, never inferred.
 */
export function actorEvidence({ originatingAccountId = null, actingAccountId = null, actingUserId = null } = {}) {
  const originating = safeId(originatingAccountId);
  const acting = safeId(actingAccountId);
  const user = safeId(actingUserId);
  let relationship = 'unknown';
  if (originating && acting) relationship = originating === acting ? 'originating_dealer' : 'authorised_collaborator';
  const label = {
    originating_dealer: 'originating dealer',
    authorised_collaborator: 'authorised collaborator',
    unknown: 'relationship Unknown',
  }[relationship];
  return {
    relationship,
    affectedAccountId: originating || acting || null,
    originatingAccountId: originating,
    actingAccountId: acting,
    actingUserId: user,
    summary: `Originating dealer account: ${originating || 'Unknown'}. Acting account: ${acting || 'Unknown'} (${label}). Acting user: ${user || 'Unknown'}.`,
  };
}

// ---------------------------------------------------------------------------
// 1. Sharing and editing authority
// ---------------------------------------------------------------------------

// Stages that only read dependencies. A failure there means no write was started.
const PRE_WRITE_STAGES = new Set([
  'authenticate', 'request_validation', 'pilot_configuration', 'list_scope', 'list_recipient_participant',
  'pair_resolution', 'project_scope', 'identity_check', 'session_role', 'acting_participant',
  'grant_lookup', 'owner_participant', 'version_scope', 'grant_generation_recheck', 'open_grant_state',
]);

// A refused request that a healthy system produces: contention, handled conflicts, an
// expired or revoked lease, a deliberate revocation, switched-off features.
const EXPECTED_REFUSALS = new Set([
  'IN_USE', 'STALE_REVISION', 'RECOVERY_REQUIRED', 'EDITING_CONFLICT', 'GRANT_CHANGED',
  'RECOVERY_CONFLICT', 'EXPIRED', 'PILOT_DENIED', 'PILOT_DISABLED', 'EDITING_DISABLED',
  'SIGN_IN_REQUIRED', 'CACHE_SUPERSEDED', 'INVALID_SHARED_FIELDS',
]);

const READ_ONLY_ACTIONS = new Set(['list', 'open', 'read_shared', 'read_project_report', 'holder', 'status', 'controlled_save_status']);
const UNCERTAIN_PERSISTENCE = new Set(['OUTCOME_UNCERTAIN', 'SETTLE_FAILED']);
const SERVICE_FAILURES = new Set(['PILOT_UNAVAILABLE', 'PILOT_CONFIG_UNAVAILABLE']);

// action -> [stable incident code, work is blocked while it fails]
const SHARE_ACTIONS = {
  grant: ['SHARE_GRANT_FAILED', true],
  revoke: ['SHARE_REVOKE_FAILED', true],
  list: ['SHARED_PROJECT_DISCOVERY_FAILED', true],
  open: ['SHARED_PROJECT_OPEN_FAILED', true],
  read_shared: ['SHARED_PROJECT_OPEN_FAILED', true],
  read_project_report: ['SHARED_PROJECT_OPEN_FAILED', true],
  acquire: ['EDITING_ACQUIRE_FAILED', true],
  save: ['SHARED_SAVE_FAILED', true],
  recover: ['EDITING_RECOVERY_FAILED', true],
  settle: ['EDITING_RECOVERY_FAILED', true],
  // The lease expires on its own, so these never stop the user finishing work.
  renew: ['EDITING_RENEW_FAILED', false],
  release: ['EDITING_RELEASE_FAILED', false],
  holder: ['EDITING_STATUS_FAILED', false],
  status: ['EDITING_STATUS_FAILED', false],
  controlled_save_status: ['EDITING_STATUS_FAILED', false],
  activate_controlled_save: ['EDITING_STATUS_FAILED', false],
};

const WORKAROUND = {
  release: 'Editing control hands over automatically when the current lease expires.',
  renew: 'Editing continues until the lease expires; reopening the project reacquires control.',
};

// ---------------------------------------------------------------------------
// Editing lease renewal and release: severity follows functional impact
// ---------------------------------------------------------------------------

const NO_IMPACT = { user_blocked: null, workaround_available: null, data_committed: null, cause_classification: 'unknown', cause_summary: null };

/**
 * Evidence of who holds editing control AFTER a failed renew or release, read once from
 * the stored grant (see readLeaseEvidence). `holder` is 'acting_user', 'other_user',
 * 'none' or 'unreadable'; `live` says whether the recorded lease has not yet expired.
 */
export function leaseEvidenceFromGrant(grant, actingUserId, now = Date.now()) {
  if (grant === undefined) return { checked: true, holder: 'unreadable', live: null };
  if (!grant || !grant.holder) return { checked: true, holder: 'none', live: false };
  const holder = grant.holder;
  return {
    checked: true,
    holder: actingUserId && holder.actor === actingUserId ? 'acting_user' : 'other_user',
    live: Number(holder.expiresAt) > now,
  };
}

/**
 * Decide the impact of a failed renew or release. The operation name never decides
 * severity; what it did to the dealer's ability to work does:
 *
 *   - Normal lease expiry, a deliberate or concurrent handover, or a holder that has
 *     already been cleared: no impact, never alerts.
 *   - A renewal that cost the active editor their control (a live, matching holder was
 *     refused, or renewal failed and control is no longer theirs): saving is blocked. High.
 *   - A release that left the holder in place, blocking the other authorised user: High.
 *   - A renewal that failed while control is still held, or an outcome that could not be
 *     read back: recorded accurately as uncertain, medium, no alert.
 *
 * Returns null when the diagnostic is not a lease transition outcome.
 */
function classifyEditingLeaseFailure(d, evidence) {
  const action = String(d.action);
  const status = Number(d.http_status) || 0;
  const backend = String(d.error_code || '');
  const holderMatches = d.actor_outcome === 'match' && d.session_outcome === 'match' && d.fence_outcome === 'match';
  const ownLive = holderMatches && d.lease_outcome === 'live';
  const conflicted = d.grant_transition === 'conflicted';
  const freshOwnLive = d.fresh_session_outcome === 'match' && d.fresh_fence_outcome === 'match' && d.fresh_lease_outcome === 'live';
  const expected = (category) => ({ genuine: false, category, severity: 'low', error_code: backend || 'NO_BACKEND_CODE', ...NO_IMPACT });
  const lost = (summary, committed = false) => ({
    genuine: true, category: 'editing_control_lost', severity: 'high', error_code: 'EDITING_CONTROL_LOST',
    user_blocked: true, workaround_available: true, data_committed: committed, cause_classification: 'confirmed',
    cause_summary: summary,
    workaround_text: 'Reopen the project to reacquire editing control. The last saved design is unchanged.',
  });
  const holdBlocking = (summary, confirmed) => ({
    genuine: true, category: 'release_blocking_editor', severity: 'high', error_code: 'EDITING_RELEASE_FAILED',
    user_blocked: true, workaround_available: true, data_committed: false,
    cause_classification: confirmed ? 'confirmed' : 'suspected',
    cause_summary: summary,
    workaround_text: 'Editing control hands over automatically when the current lease expires.',
  });

  if (action === 'renew') {
    if (backend === 'EXPIRED' || d.lease_outcome === 'expired') return expected('lease_expired');
    if (status === 503) {
      const holder = evidence?.holder;
      if (holder === 'none') return expected('holder_cleared');
      if (holder === 'acting_user' && evidence.live === true) {
        return {
          genuine: true, category: 'renew_failed_control_held', severity: 'medium', error_code: 'EDITING_RENEW_FAILED',
          user_blocked: false, workaround_available: true, data_committed: false, cause_classification: 'confirmed',
          cause_summary: 'A lease renewal failed, but the editor still holds a live lease. Control is lost only if renewal keeps failing until the lease expires.',
          workaround_text: 'Editing continues until the lease expires; reopening the project reacquires control.',
        };
      }
      if (holder === 'acting_user' || holder === 'other_user') {
        return lost('A lease renewal failed and the editor no longer holds a live lease, so further saves are refused until control is reacquired.');
      }
      return {
        genuine: true, category: 'renew_outcome_uncertain', severity: 'medium', error_code: 'EDITING_RENEW_FAILED',
        user_blocked: null, workaround_available: true, data_committed: false, cause_classification: 'suspected',
        cause_summary: 'A lease renewal failed and the current editing authority could not be read back, so whether control was lost is Unknown.',
        workaround_text: 'Editing continues until the lease expires; reopening the project reacquires control.',
      };
    }
    if (d.stage !== 'renew_transition') return null;
    if (conflicted) return expected(freshOwnLive ? 'contention_resolved' : 'handover');
    if (ownLive) return lost('A live editor was refused a lease renewal although their session, fence and actor matched the stored holder. Further saves will be refused.');
    return expected('handover');
  }

  if (action === 'release') {
    if (status === 503) {
      const holder = evidence?.holder;
      if (holder === 'acting_user' && evidence.live === true) {
        return holdBlocking('A release failed and the releasing editor still holds a live lease, so the other authorised user cannot edit until it expires.', true);
      }
      if (holder === 'acting_user' || holder === 'other_user' || holder === 'none') return expected('no_blocking_holder');
      return {
        genuine: true, category: 'release_outcome_uncertain', severity: 'medium', error_code: 'EDITING_RELEASE_FAILED',
        user_blocked: null, workaround_available: true, data_committed: false, cause_classification: 'suspected',
        cause_summary: 'A release failed and the current editing authority could not be read back, so whether another user is blocked is Unknown.',
        workaround_text: 'Editing control hands over automatically when the current lease expires.',
      };
    }
    if (d.stage !== 'release_transition') return null;
    if (conflicted) {
      return freshOwnLive
        ? holdBlocking('A release lost a concurrent write and the releasing editor still holds a live lease, blocking the other authorised user.', true)
        : expected('handover');
    }
    if (ownLive) return holdBlocking('A release was refused to the live holder, so the lease remains in place and blocks the other authorised user until it expires.', true);
    return expected('handover');
  }
  return null;
}

/**
 * Classify one bounded projectSharePilot diagnostic (see buildPilotDiagnostic).
 * `evidence` is the optional post-failure lease read for renew and release.
 * Never throws; an unrecognised failure is kept as low evidence, as before.
 */
export function classifyShareFailure(diagnostic = {}, evidence = null) {
  const status = Number(diagnostic.http_status) || 0;
  const backend = String(diagnostic.error_code || '');
  const action = String(diagnostic.action || 'unknown');
  const stage = String(diagnostic.stage || 'unknown');
  const upstream = Number(diagnostic.upstream_status) || 0;
  const preWrite = PRE_WRITE_STAGES.has(stage);
  const unknown = { user_blocked: null, workaround_available: null, data_committed: null, cause_classification: 'unknown', cause_summary: null };

  // A throttle is neither a refusal nor a defect, and is handled before reporting.
  if (status === 429 || upstream === 429) {
    return { genuine: false, category: 'rate_limited', severity: 'low', error_code: backend, ...unknown };
  }

  if (action === 'renew' || action === 'release') {
    const lease = classifyEditingLeaseFailure(diagnostic, evidence);
    if (lease) return lease;
  }

  if (UNCERTAIN_PERSISTENCE.has(backend)) {
    const landed = backend === 'SETTLE_FAILED';
    return {
      genuine: true, category: 'uncertain_persistence', severity: 'high', error_code: SHARED_PERSISTENCE_UNCERTAIN,
      // An admitted save stays pending until it is settled or recovered, which stops the next save.
      user_blocked: true, workaround_available: true, data_committed: landed ? true : null,
      cause_classification: 'confirmed',
      cause_summary: landed
        ? 'The admitted write landed but its editing admission could not be settled. Further saves stay blocked until it is settled or recovered.'
        : 'The admitted write could not be shown to have landed. Recovery needs independent proof of the stored outcome, so it stays blocked until that is available.',
      workaround_text: 'Reopen the project to run recovery, which settles the pending write once its outcome can be proven.',
    };
  }

  if (status === 503 && SERVICE_FAILURES.has(backend)) {
    const [code, blocking] = SHARE_ACTIONS[action] || ['COLLABORATION_SERVICE_FAILED', false];
    const transport = diagnostic.upstream_kind === 'transport';
    return {
      genuine: true, category: 'service_failure', severity: blocking ? 'high' : 'medium', error_code: code,
      user_blocked: blocking, workaround_available: WORKAROUND[action] ? true : (blocking ? true : null),
      // Reads never change data. A write that failed before its first write stage changed nothing.
      data_committed: READ_ONLY_ACTIONS.has(action) || preWrite ? false : null,
      cause_classification: upstream || transport || String(diagnostic.dependency || '').startsWith('exception_') ? 'confirmed' : 'suspected',
      cause_summary: `Collaboration service failure at stage ${stage}${upstream ? ` (upstream HTTP ${upstream})` : transport ? ' (transport failure)' : ''}.`,
      workaround_text: WORKAROUND[action] || (blocking ? 'Retry shortly; the shared project is unchanged.' : null),
    };
  }

  const expected = status === 401 || status === 403 || status === 404 || EXPECTED_REFUSALS.has(backend);
  return {
    genuine: false, category: expected ? 'expected' : 'other', severity: 'low', error_code: backend || 'NO_BACKEND_CODE', ...unknown,
  };
}

// ---------------------------------------------------------------------------
// 2. Shared engineering persistence
// ---------------------------------------------------------------------------

const UNCERTAIN_WRITE_CODES = new Set(['WRITE_UNCERTAIN', 'OUTCOME_UNCERTAIN', 'SETTLEMENT_UNCERTAIN']);

/**
 * Classify a failed engineering write. A replaceable placement cache is rebuilt on
 * the next run and never touches the dealer's design or authoritative results, so
 * it never alerts. An authoritative write left uncertain does.
 */
export function classifyEngineeringWriteFailure({ replaceable = false, errorCode = null, committed = null } = {}) {
  const code = String(errorCode || 'UNKNOWN');
  if (replaceable) {
    return {
      genuine: true, category: 'replaceable_cache_failure', severity: 'low', error_code: 'ENGINEERING_CACHE_WRITE_FAILED',
      user_blocked: false, workaround_available: true, data_committed: committed ?? null,
      cause_classification: 'confirmed',
      cause_summary: `A replaceable placement cache write failed (${code}). It is rebuilt on the next run; the design and authoritative results are unaffected.`,
      workaround_text: 'No action needed. The cache is reconstructed automatically.',
    };
  }
  if (UNCERTAIN_WRITE_CODES.has(code)) {
    const landed = code === 'SETTLEMENT_UNCERTAIN';
    return {
      genuine: true, category: 'uncertain_persistence', severity: 'high', error_code: SHARED_PERSISTENCE_UNCERTAIN,
      user_blocked: true, workaround_available: true, data_committed: landed ? true : (committed ?? null),
      cause_classification: 'confirmed',
      cause_summary: landed
        ? 'The authoritative engineering write landed but its editing admission was not settled.'
        : 'The authoritative engineering write returned no confirmed outcome and has not been verified from stored records.',
      workaround_text: 'Reopen the project to run recovery, which settles the write once its stored outcome can be proven.',
    };
  }
  return {
    genuine: true, category: 'write_failed', severity: 'medium', error_code: 'ENGINEERING_WRITE_FAILED',
    user_blocked: null, workaround_available: null, data_committed: committed ?? null,
    cause_classification: 'suspected',
    cause_summary: `An authoritative engineering write failed (${code}).`,
    workaround_text: null,
  };
}

// ---------------------------------------------------------------------------
// 3. Document issuance and retrieval
// ---------------------------------------------------------------------------

export const DOCUMENT_KINDS = ['technical_report', 'speaker_design', 'client_proposal'];
// 'illustration_preparation' is the step BEFORE the PDF export begins: the report's 3D
// illustration could not be prepared. It is neither PDF capture, upload nor storage.
export const DOCUMENT_FAILURE_STAGES = ['generation', 'illustration_preparation', 'upload', 'storage_uncertain', 'library_registration'];
const KIND_LABEL = { technical_report: 'Technical Report', speaker_design: 'Speaker Design', client_proposal: 'Client Proposal' };

export const safeDocumentKind = (value) => (DOCUMENT_KINDS.includes(value) ? value : null);
export const safeDocumentStage = (value) => (DOCUMENT_FAILURE_STAGES.includes(value) ? value : null);

/** A document whose file and Library record are both stored is issued and retrievable. */
export function isDocumentIssued(operation) {
  return operation?.report_upload?.state === 'stored' && operation?.report_record?.state === 'stored';
}

/**
 * Read the failing stage from the durable report receipts when the browser did not
 * name one. Uncertain receipts are never read as failure or as success.
 */
export function deriveDocumentStage(operation, errorCode) {
  const upload = operation?.report_upload?.state;
  const record = operation?.report_record?.state;
  if (['unknown', 'uploading'].includes(upload) || ['unknown', 'writing'].includes(record)) return 'storage_uncertain';
  if (upload === 'stored' && record !== 'stored') return 'library_registration';
  if (['PRINT_PREPARATION_FAILED', 'EXPORT_FAILED'].includes(errorCode)) return 'generation';
  return 'upload';
}

/**
 * Classify a failed document issuance. `issued` (file and Library record both stored)
 * means the document is retrievable: nothing failed, nothing is reported.
 */
export function classifyDocumentFailure({ kind = null, stage = 'upload', issued = false, permissionRefused = false, reason = null } = {}) {
  if (issued) return { genuine: false, category: 'already_issued', record: false, severity: 'low' };
  const label = KIND_LABEL[kind] || 'Document';
  const common = { genuine: true, record: true, document_label: label };
  switch (stage) {
    case 'illustration_preparation': {
      // A browser without hardware-accelerated 3D graphics is a dealer-side limitation, not a
      // Sound Proof fault: it is recorded for the administrator but does not alert by email.
      const unsupported = reason === 'webgl_unavailable';
      return { ...common, category: 'illustration_preparation_failed', severity: unsupported ? 'medium' : 'high',
        error_code: 'DOCUMENT_ILLUSTRATION_FAILED',
        user_blocked: true, workaround_available: true, data_committed: false, cause_classification: 'confirmed',
        cause_summary: unsupported
          ? `The ${label} 3D illustration could not be prepared because the browser has no hardware-accelerated 3D graphics (WebGL). No export was started and nothing was stored.`
          : `The ${label} 3D illustration could not be prepared (${String(reason || 'unspecified').replace(/[^a-z_]/g, '').slice(0, 40) || 'unspecified'}). No export was started and nothing was stored.`,
        workaround_text: unsupported
          ? 'Open the report in a browser with hardware-accelerated 3D graphics, then retry the image.'
          : 'Retry the image. The saved report, engineering and Speaker Design are unchanged.' };
    }
    case 'generation':
      return { ...common, category: 'generation_failed', severity: 'high', error_code: 'DOCUMENT_GENERATION_FAILED',
        user_blocked: true, workaround_available: true, data_committed: false, cause_classification: 'confirmed',
        cause_summary: `The ${label} could not be generated. Nothing was stored.`,
        workaround_text: 'Retry the export. The saved design is unchanged.' };
    case 'storage_uncertain':
      return { ...common, category: 'storage_uncertain', severity: 'high', error_code: 'DOCUMENT_STORAGE_UNCERTAIN',
        user_blocked: true, workaround_available: true, data_committed: null, cause_classification: 'suspected',
        cause_summary: `Storage of the ${label} could not be confirmed. The same receipt is checked on retry; no second upload is made.`,
        workaround_text: 'Retry storage. It checks the original receipt before anything is written again.' };
    case 'library_registration':
      return { ...common, category: 'registration_failed', severity: 'high', error_code: 'LIBRARY_REGISTRATION_FAILED',
        user_blocked: true, workaround_available: true, data_committed: true, cause_classification: 'confirmed',
        cause_summary: `The ${label} file was stored but its Project Library record was not created, so it cannot be retrieved from the Library yet.`,
        workaround_text: 'Retry storing in the Project Library. The stored file is reused.' };
    default:
      return { ...common, category: 'upload_failed', severity: permissionRefused ? 'medium' : 'high', error_code: 'DOCUMENT_UPLOAD_FAILED',
        user_blocked: !permissionRefused, workaround_available: true, data_committed: false, cause_classification: 'confirmed',
        cause_summary: `The ${label} could not be uploaded to private storage.`,
        workaround_text: 'Retry storage. The generated document is held for the retry.' };
  }
}

/**
 * Classify a server-observed retrieval failure.
 *
 *   - A refusal (401, 403) or a rejected request (400) is expected, never reported.
 *   - A missing document (404) is expected, because documents can be deleted on purpose,
 *     UNLESS authoritative evidence shows the document should exist (`documentExists`
 *     true: its record is stored but cannot be served).
 *   - A service failure (5xx) is genuine.
 *   - A stored document whose upload could not be verified (409) is genuine, but only
 *     once the caller was authorised to read it (`authorised`); a 409 before access was
 *     resolved describes someone else's state, not a retrieval fault.
 */
export function classifyDocumentRetrievalFailure({ status = 0, documentExists = null, authorised = true } = {}) {
  const code = Number(status) || 0;
  const genuine = code >= 500 || (code === 409 && authorised === true) || (code === 404 && authorised === true && documentExists === true);
  if (!genuine) return { genuine: false, record: false, category: 'expected', severity: 'low' };
  return {
    genuine: true, record: true, category: 'retrieval_failed', severity: 'high', error_code: 'DOCUMENT_RETRIEVAL_FAILED',
    user_blocked: true, workaround_available: true, data_committed: code >= 500 ? (documentExists ?? null) : true,
    cause_classification: code >= 500 ? 'suspected' : 'confirmed',
    cause_summary: code === 409
      ? 'The issued document is stored but its private upload could not be verified for retrieval.'
      : code === 404
        ? 'The issued document record is stored but its file could not be served, so the authorised user cannot retrieve it.'
        : `The document service failed while retrieving an issued document (HTTP ${code}).`,
    workaround_text: 'Retry shortly. The issued document is not modified by a failed retrieval.',
  };
}