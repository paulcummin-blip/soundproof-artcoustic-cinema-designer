/**
 * GUARDIAN-01A — the controlled Guardian service.
 *
 * Every Guardian action runs through this one module. The HTTP function is a
 * thin adapter around it and the tests drive it directly with an in-memory
 * entity layer, so the enforcement that is tested is the enforcement that runs.
 *
 * Rules this module keeps:
 *  - The decision to allow anything is made by oversight.evaluateRequest, from
 *    stored state and observed evidence, before any work begins.
 *  - Guardian never writes an assessment it did not first obtain permission for.
 *  - Findings, opinions and reviews are append-only: an original assessment is
 *    never overwritten, only linked to a later attempt or a review event.
 *  - A request that was already dispatched is recorded honestly, including when
 *    Guardian was paused while it was in flight.
 *  - Nothing here can resume Guardian except an explicit administrator call.
 */

import { aiActivity, evaluateRequest, isAbandoned, isInFlight, operationalStatus, readControlState } from './oversight.js';
import { aiEvidenceText, buildEvidence, evidenceReference, isGuardianOriginated } from './evidence.js';
import {
  attemptNumberFor,
  latestFor,
  newAssessmentId,
  newPermit,
  normaliseOpinion,
  normaliseUsage,
  sanitiseText,
  validClassification,
  validIdentifier,
  validReason,
} from './records.js';
import { summariseGuardian, validWindow } from './summary.js';
import {
  DIAGNOSTIC_RULES_VERSION,
  GUARDIAN_VERSION,
  LIMITS,
  PERMITTED_OPERATIONS,
  PROHIBITED_OPERATIONS,
  REVIEW_CLASSIFICATIONS,
} from './policy.js';

export class GuardianError extends Error {
  constructor(code, message, httpStatus = 400) {
    super(message);
    this.name = 'GuardianError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

const RULE_ID = /^[a-z0-9_]{1,40}$/;

/** A deterministic finding supplied by the authorised session. Bounded and
 *  labelled with its source, never treated as a server-computed result. */
function normaliseFinding(finding) {
  if (!finding || typeof finding !== 'object') return null;
  const rule = typeof finding.rule === 'string' && RULE_ID.test(finding.rule) ? finding.rule : 'unknown';
  return {
    rule,
    finding: sanitiseText(finding.finding, LIMITS.maxFindingChars),
    evidence: sanitiseText(finding.evidence, LIMITS.maxFindingChars),
    unknown: sanitiseText(finding.unknown, LIMITS.maxFindingChars),
    next: sanitiseText(finding.next, LIMITS.maxFindingChars),
    correction: sanitiseText(finding.correction, 80),
    source: 'client_rules_v1',
  };
}

export function createGuardianService({
  entities,
  now = () => Date.now(),
  random = () => Math.random().toString(36).slice(2),
}) {
  const iso = () => new Date(now()).toISOString();

  const aiWindow = () => entities.listAssessmentsInWindow(new Date(now() - 3600000).toISOString(), LIMITS.summaryMaxRows);

  async function readControl() {
    try {
      return { control: await entities.readControl(), available: true };
    } catch {
      return { control: null, available: false };
    }
  }

  async function audit(event) {
    return entities.createAuditEvent({ at: iso(), ...event });
  }

  async function recordBlocked({ user, code, intent, incidentId, occurrenceId }) {
    try {
      await audit({
        event_type: 'blocked_operation',
        detail_code: code,
        intent,
        incident_id: incidentId || null,
        occurrence_id: occurrenceId || null,
        actor_user_id: user?.id || null,
        actor_name: user?.full_name || user?.email || null,
      });
    } catch {
      // A refused request stays refused. The refusal is also returned to the
      // caller and shown in the interface, so nothing is hidden by this.
    }
  }

  async function refuse({ user, decision, intent, incidentId, occurrenceId }) {
    await recordBlocked({ user, code: decision.code, intent, incidentId, occurrenceId });
    throw new GuardianError(decision.code, decision.reason, decision.httpStatus);
  }

  /** Current operational status, authority, policy and AI activity. */
  const status = async () => {
    const { control, available } = await readControl();
    const operational = operationalStatus(control);
    let rows = [];
    try {
      rows = await aiWindow();
    } catch {
      rows = [];
    }
    return {
      ...operational,
      controlAvailable: available,
      configurationValid: available && operational.configurationValid,
      versions: { guardian: GUARDIAN_VERSION, diagnosticRules: DIAGNOSTIC_RULES_VERSION },
      limits: LIMITS,
      permitted: PERMITTED_OPERATIONS,
      prohibited: PROHIBITED_OPERATIONS,
      // Sent so the interface can only ever offer the classifications the
      // server accepts, from one definition.
      classifications: REVIEW_CLASSIFICATIONS,
      ai: aiActivity(rows, now()),
    };
  };

  return {
    status,

    /** Pause. Available even when Guardian is misconfigured or failing. */
    async pause({ user, reason }) {
      const { control } = await readControl();
      const decision = evaluateRequest({ isMasterAdmin: user?.isMasterAdmin === true, control, intent: 'pause' });
      if (!decision.allowed) await refuse({ user, decision, intent: 'pause' });

      const state = readControlState(control);
      const at = iso();
      const patch = {
        enabled: false,
        authority_level: state.authorityLevel,
        paused_at: at,
        paused_by_id: user?.id || null,
        paused_by_name: sanitiseText(user?.full_name || user?.email, 120),
        pause_reason: sanitiseText(reason, 300),
        resumed_at: null,
        resumed_by_id: null,
        resumed_by_name: null,
      };
      await entities.writeControl(patch);
      await audit({ event_type: 'pause', reason: patch.pause_reason, actor_user_id: user?.id || null, actor_name: patch.paused_by_name, authority_level: state.authorityLevel });
      return status();
    },

    /** Resume. Only ever reached from an explicit administrator action. */
    async resume({ user, reason }) {
      const { control } = await readControl();
      const decision = evaluateRequest({ isMasterAdmin: user?.isMasterAdmin === true, control, intent: 'resume' });
      if (!decision.allowed) await refuse({ user, decision, intent: 'resume' });

      const state = readControlState(control);
      if (state.authorityLevel < 1) {
        throw new GuardianError('guardian_authority_insufficient', 'Guardian cannot be resumed while it is at Level 0.', 409);
      }

      const at = iso();
      const patch = {
        enabled: true,
        authority_level: state.authorityLevel,
        resumed_at: at,
        resumed_by_id: user?.id || null,
        resumed_by_name: sanitiseText(user?.full_name || user?.email, 120),
        pause_reason: null,
      };
      await entities.writeControl(patch);
      await audit({ event_type: 'resume', reason: sanitiseText(reason, 300), actor_user_id: user?.id || null, actor_name: patch.resumed_by_name, authority_level: state.authorityLevel });
      return status();
    },

    /**
     * Begin an assessment.
     *   mode 'recorded' — the deterministic assessment is recorded. No provider
     *                     request, no charge, works with no AI available.
     *   mode 'ai'       — the deterministic assessment is recorded and a single
     *                     use permit is issued for one provider request.
     */
    async assess({ user, incidentId, occurrenceId, mode = 'recorded', finding, applicationRevision }) {
      if (!validIdentifier(incidentId)) throw new GuardianError('invalid_request', 'A valid incident identifier is required.', 400);
      if (occurrenceId != null && !validIdentifier(occurrenceId)) throw new GuardianError('invalid_request', 'A valid occurrence identifier is required.', 400);
      if (!['recorded', 'ai'].includes(mode)) throw new GuardianError('invalid_request', 'Unsupported assessment mode.', 400);

      const { control, available } = await readControl();
      const intent = mode === 'ai' ? 'begin_ai_opinion' : 'begin_assessment';

      if (!available) {
        throw new GuardianError('guardian_control_unavailable', 'The Guardian control record could not be read, so no processing may begin.', 503);
      }

      let incident = null;
      let occurrence = null;
      try {
        incident = await entities.readIncident(incidentId);
        if (occurrenceId) occurrence = await entities.readOccurrence(occurrenceId);
      } catch {
        incident = null;
      }
      if (!incident) throw new GuardianError('guardian_evidence_unavailable', 'The incident could not be read.', 404);
      if (occurrence?.incident_id && incident.id && occurrence.incident_id !== incident.id) {
        throw new GuardianError('invalid_request', 'The occurrence does not belong to this incident.', 400);
      }

      const resolvedOccurrenceId = occurrence?.id || null;
      let rows = [];
      try {
        rows = await entities.listAssessmentsForOccurrence(resolvedOccurrenceId || incidentId);
      } catch {
        rows = [];
      }

      // An attempt that outlived its permit is abandoned, never counted as assessed.
      const nowMs = now();
      for (const row of rows.filter((r) => isAbandoned(r, nowMs))) {
        try {
          await entities.updateAssessment(row.assessment_id, {
            status: 'incomplete',
            completed_at: iso(),
            failure_reason: 'request_abandoned',
          });
        } catch {
          // If the abandonment cannot be recorded the attempt stays in flight and
          // the duplicate check below still refuses a second attempt.
        }
      }
      const liveRows = await entities.listAssessmentsForOccurrence(resolvedOccurrenceId || incidentId).catch(() => rows);
      const inFlight = liveRows.some((r) => isInFlight(r, nowMs));

      // The hourly ceiling and the failure breaker cover every AI request, not only
      // those for this occurrence. If they cannot be counted, no AI request begins.
      let activity = { requestsLastHour: 0, breakerOpen: false };
      if (mode === 'ai') {
        try {
          activity = aiActivity(await aiWindow(), nowMs);
        } catch {
          throw new GuardianError('guardian_audit_unavailable', 'Recent Guardian AI requests could not be counted, so no new request may begin.', 503);
        }
      }
      const decision = evaluateRequest({
        isMasterAdmin: user?.isMasterAdmin === true,
        control,
        intent,
        context: {
          inFlight,
          selfInvestigation: isGuardianOriginated(incident, occurrence),
          auditAvailable: true,
          aiRequestsLastHour: activity.requestsLastHour,
          breakerOpen: activity.breakerOpen,
        },
      });
      if (!decision.allowed) await refuse({ user, decision, intent, incidentId, occurrenceId: resolvedOccurrenceId });

      const evidence = buildEvidence({ incident, occurrence });
      const reference = evidenceReference(evidence);
      const previous = latestFor(liveRows, resolvedOccurrenceId || incidentId);
      const assessmentId = newAssessmentId(nowMs, random);
      const normalisedFinding = normaliseFinding(finding);
      const permit = mode === 'ai' ? newPermit(nowMs, random) : null;
      const at = iso();

      const record = {
        assessment_id: assessmentId,
        incident_id: incidentId,
        occurrence_id: resolvedOccurrenceId,
        incident_reference: evidence.incident_reference,
        requested_at: at,
        completed_at: mode === 'recorded' ? at : null,
        trigger_type: mode === 'ai' ? 'administrator_ai_request' : 'administrator_recorded',
        invoked_by_id: user?.id || null,
        invoked_by_name: sanitiseText(user?.full_name || user?.email, 120),
        authority_level: decision.state?.authorityLevel ?? readControlState(control).authorityLevel,
        guardian_version: GUARDIAN_VERSION,
        diagnostic_rules_version: DIAGNOSTIC_RULES_VERSION,
        application_revision: sanitiseText(applicationRevision, 80),
        evidence_reference: reference,
        evidence,
        deterministic_rule: normalisedFinding?.rule || null,
        deterministic_finding: normalisedFinding?.finding || null,
        deterministic_evidence: normalisedFinding?.evidence || null,
        deterministic_unknown: normalisedFinding?.unknown || null,
        deterministic_next: normalisedFinding?.next || null,
        deterministic_correction: normalisedFinding?.correction || null,
        findings_source: normalisedFinding?.source || null,
        status: mode === 'ai' ? 'running' : 'completed',
        failure_reason: null,
        attempt_number: attemptNumberFor(liveRows, resolvedOccurrenceId || incidentId),
        supersedes_assessment_id: previous?.assessment_id || null,
        permit,
        permit_expires_at: permit ? new Date(nowMs + LIMITS.permitTtlMs).toISOString() : null,
        paused_during_request: false,
        ai_state: mode === 'ai' ? 'dispatched' : 'not_requested',
        ai_text: null,
        provider: null,
        model: null,
        provider_usage: null,
        duration_ms: null,
        review_state: 'unreviewed',
      };

      let created;
      try {
        created = await entities.createAssessment(record);
      } catch {
        throw new GuardianError('guardian_audit_unavailable', 'The assessment could not be recorded, so no processing may begin.', 503);
      }

      return {
        assessment: created,
        evidence,
        evidenceReference: reference,
        aiEvidenceText: permit ? aiEvidenceText(evidence) : null,
        permit,
        permitExpiresAt: record.permit_expires_at,
      };
    },

    /** Record the outcome of a dispatched request. Honest about a pause that
     *  happened while the request was already in the air. */
    async completeAiOpinion({ user, assessmentId, permit, opinion, provider, model, usage, failed, failureReason, dispatched }) {
      if (!validIdentifier(assessmentId)) throw new GuardianError('invalid_request', 'A valid assessment identifier is required.', 400);
      if (typeof permit !== 'string' || !permit) throw new GuardianError('guardian_permit_invalid', 'A valid permit is required.', 403);

      const { control } = await readControl();
      const decision = evaluateRequest({ isMasterAdmin: user?.isMasterAdmin === true, control, intent: 'complete_ai_opinion' });
      if (!decision.allowed) await refuse({ user, decision, intent: 'complete_ai_opinion' });

      const row = await entities.getAssessment(assessmentId).catch(() => null);
      if (!row) throw new GuardianError('guardian_assessment_not_found', 'Assessment not found.', 404);
      if (row.status !== 'running') throw new GuardianError('guardian_assessment_closed', 'This assessment is already closed.', 409);
      if (row.permit !== permit) throw new GuardianError('guardian_permit_invalid', 'The permit does not match this assessment.', 403);

      const state = readControlState(control);
      const at = iso();
      const startedMs = Date.parse(row.requested_at || '');
      const duration = Number.isFinite(startedMs) ? Math.max(0, now() - startedMs) : null;

      const patch = {
        completed_at: at,
        duration_ms: duration,
        provider: sanitiseText(provider, 40),
        model: sanitiseText(model, 60),
        provider_usage: normaliseUsage(usage),
        paused_during_request: state.configurationValid ? !state.enabled : false,
        ai_state: dispatched === false ? 'not_dispatched' : 'returned',
      };

      if (failed === true) {
        patch.status = 'failed';
        patch.failure_reason = validReason(failureReason) || 'provider_unavailable';
        patch.ai_text = null;
      } else {
        const text = normaliseOpinion(opinion);
        if (!text) {
          patch.status = 'failed';
          patch.failure_reason = 'invalid_ai_response';
          patch.ai_text = null;
        } else {
          patch.status = 'completed';
          patch.ai_text = text;
        }
      }

      const updated = await entities.updateAssessment(assessmentId, patch).catch(() => null);
      if (!updated) throw new GuardianError('guardian_audit_unavailable', 'The outcome could not be recorded.', 503);
      return { assessment: updated };
    },

    /** Administrator review. Appends an event; never touches the assessment. */
    async review({ user, assessmentId, classification, comment, establishedCause }) {
      const { control } = await readControl();
      const decision = evaluateRequest({ isMasterAdmin: user?.isMasterAdmin === true, control, intent: 'review' });
      if (!decision.allowed) await refuse({ user, decision, intent: 'review' });

      if (!validIdentifier(assessmentId)) throw new GuardianError('invalid_request', 'A valid assessment identifier is required.', 400);
      const cls = validClassification(classification);
      if (!cls) throw new GuardianError('invalid_request', 'A valid review classification is required.', 400);

      const row = await entities.getAssessment(assessmentId).catch(() => null);
      if (!row) throw new GuardianError('guardian_assessment_not_found', 'Assessment not found.', 404);
      if (row.status === 'running') throw new GuardianError('guardian_assessment_open', 'A running assessment cannot be reviewed.', 409);

      const event = await entities.createAuditEvent({
        event_type: 'review',
        assessment_id: assessmentId,
        incident_id: row.incident_id || null,
        occurrence_id: row.occurrence_id || null,
        classification: cls,
        comment: sanitiseText(comment, LIMITS.maxCommentChars),
        established_cause: sanitiseText(establishedCause, LIMITS.maxCommentChars),
        actor_user_id: user?.id || null,
        actor_name: sanitiseText(user?.full_name || user?.email, 120),
        at: iso(),
      }).catch(() => null);
      if (!event) throw new GuardianError('guardian_audit_unavailable', 'The review could not be recorded.', 503);
      return { review: event };
    },

    /** The operational summary for a window. */
    async summary({ days = 7 }) {
      const window = validWindow(days);
      if (window === null) throw new GuardianError('invalid_request', 'Unsupported reporting window.', 400);
      const sinceIso = window === 0 ? null : new Date(now() - window * 86400000).toISOString();
      const limit = LIMITS.summaryMaxRows + 1;
      const assessments = await entities.listAssessmentsInWindow(sinceIso, limit).catch(() => []);
      const auditEvents = await entities.listAuditEventsInWindow(sinceIso, limit).catch(() => []);
      const truncated = assessments.length > LIMITS.summaryMaxRows || auditEvents.length > LIMITS.summaryMaxRows;
      return summariseGuardian({
        assessments: assessments.slice(0, LIMITS.summaryMaxRows),
        auditEvents: auditEvents.slice(0, LIMITS.summaryMaxRows),
        days: window,
        nowMs: now(),
        truncated,
      });
    },

    /** Assessment history with the administrator reviews joined on. */
    async history({ days = 7 }) {
      const window = validWindow(days);
      if (window === null) throw new GuardianError('invalid_request', 'Unsupported reporting window.', 400);
      const sinceIso = window === 0 ? null : new Date(now() - window * 86400000).toISOString();
      const assessments = await entities.listAssessmentsInWindow(sinceIso, LIMITS.summaryMaxRows).catch(() => []);
      const auditEvents = await entities.listAuditEventsInWindow(sinceIso, LIMITS.summaryMaxRows).catch(() => []);
      const reviews = {};
      for (const event of auditEvents) {
        if (event.event_type !== 'review' || !event.assessment_id) continue;
        const existing = reviews[event.assessment_id];
        if (!existing || Date.parse(event.at) > Date.parse(existing.at)) reviews[event.assessment_id] = event;
      }
      return { assessments, reviews, days: window, truncated: assessments.length >= LIMITS.summaryMaxRows };
    },
  };
}