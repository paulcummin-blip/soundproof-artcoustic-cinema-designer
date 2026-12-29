import { reviewTestSpend, testSpendEnabled } from '../../shared/guardian/documentSpend.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { GuardianError, createGuardianService } from '../../shared/guardian/service.js';
import { createGuardianMonitor } from '../../shared/guardian/monitor.js';
import { createMonitorStore, createPreviewStore } from '../../shared/guardian/monitorStore.js';
import { buildGuardianBriefing } from '../../shared/guardian/briefing.js';

/**
 * GUARDIAN-01A — the single controlled backend mechanism for Guardian.
 *
 * This function is the only route through which a Guardian assessment can begin,
 * an AI opinion can be recorded, an administrator review can be appended, or the
 * pause state can change. It accepts a fixed action list and fixed scalar fields
 * only: no entity name, query, identifier list, URL or executable instruction is
 * ever taken from the request and passed to a privileged call.
 *
 * The Guardian agent has no access to this function and no tools of any kind.
 * Nothing here can modify a Project, a ProjectVersion, an engineering result, an
 * incident, an alert recipient or the Guardian history itself.
 */

const ACTIONS = new Set(['status', 'pause', 'resume', 'assess', 'complete_ai_opinion', 'review', 'summary', 'history', 'briefing', 'preview_monitoring', 'review_test_costs']);

const str = (value, max) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null);
const id = (value) => (typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value) ? value : null);

function items(page) {
  if (Array.isArray(page)) return page;
  return Array.isArray(page?.items) ? page.items : [];
}

function createAdapter(base44) {
  const E = base44.asServiceRole.entities;

  const findControl = async () => items(await E.GuardianControl.filter({ record_key: 'guardian' }, '-created_date', 1))[0] || null;

  const findAssessment = async (assessmentId) => {
    if (!id(assessmentId)) return null;
    return items(await E.GuardianAssessment.filter({ assessment_id: assessmentId }, '-created_date', 1))[0] || null;
  };

  const windowQuery = (sinceIso) => (sinceIso ? { requested_at: { $gte: sinceIso } } : {});

  return {
    async readControl() {
      return findControl();
    },

    async writeControl(patch) {
      const existing = await findControl();
      if (existing?.id) return E.GuardianControl.update(existing.id, patch);
      return E.GuardianControl.create({ record_key: 'guardian', ...patch });
    },

    async readIncident(incidentId) {
      if (!id(incidentId)) return null;
      return E.SystemHealthIncident.get(incidentId).catch(() => null);
    },

    async readOccurrence(occurrenceId) {
      if (!id(occurrenceId)) return null;
      return E.IncidentOccurrence.get(occurrenceId).catch(() => null);
    },

    async listAssessmentsForOccurrence(key) {
      if (!id(key)) return [];
      const page = await E.GuardianAssessment.filter(
        { $or: [{ occurrence_id: key }, { incident_id: key }] },
        '-requested_at', 20,
      );
      return items(page);
    },

    async listAssessmentsInWindow(sinceIso, limit) {
      return items(await E.GuardianAssessment.filter(windowQuery(sinceIso), '-requested_at', limit));
    },

    async getAssessment(assessmentId) {
      return findAssessment(assessmentId);
    },

    async createAssessment(data) {
      return E.GuardianAssessment.create(data);
    },

    async updateAssessment(assessmentId, patch) {
      const existing = await findAssessment(assessmentId);
      if (!existing?.id) return null;
      return E.GuardianAssessment.update(existing.id, patch);
    },

    async createAuditEvent(data) {
      return E.GuardianAuditEvent.create(data);
    },

    async listAuditEventsInWindow(sinceIso, limit) {
      const query = sinceIso ? { at: { $gte: sinceIso } } : {};
      return items(await E.GuardianAuditEvent.filter(query, '-at', limit));
    },
  };
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // Access is resolved server-side from the verified session. The browser is
    // never asked whether it is allowed.
    const accessContext = await resolveAccountAccess(base44, user);
    const isMasterAdmin = accessContext?.isMasterAdmin === true;
    if (!isMasterAdmin) {
      return Response.json({ error: 'Master administrator access is required.', code: 'not_authorised' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const action = typeof body?.action === 'string' ? body.action : null;
    if (!action || !ACTIONS.has(action)) {
      return Response.json({ error: 'Unsupported Guardian action.', code: 'invalid_request' }, { status: 400 });
    }

    const service = createGuardianService({ entities: createAdapter(base44) });
    const actor = {
      id: user.id || null,
      full_name: user.full_name || null,
      email: user.email || null,
      isMasterAdmin,
    };

    if (action === 'status') {
      const monitor = createGuardianMonitor({ store: createMonitorStore(base44) });
      const [status, monitoring] = await Promise.all([service.status(), monitor.describe().catch(() => null)]);
      return Response.json({ ...status, monitoring, testCostsAvailable:testSpendEnabled(req) });
    }

    if (action === 'review_test_costs') {
      if (!testSpendEnabled(req)) return Response.json({error:'Test Data required.'},{status:403});
      return Response.json(await reviewTestSpend(base44,req));
    }

    if (action === 'briefing') {
      return Response.json(await buildGuardianBriefing({ store: createMonitorStore(base44) }));
    }

    // The first monitoring run on current evidence, with nothing recorded.
    if (action === 'preview_monitoring') {
      const store = createPreviewStore(createMonitorStore(base44));
      const run = await createGuardianMonitor({ store }).run();
      return Response.json({ run, briefing: await buildGuardianBriefing({ store }) });
    }

    if (action === 'pause') {
      return Response.json(await service.pause({ user: actor, reason: str(body.reason, 300) }));
    }

    if (action === 'resume') {
      return Response.json(await service.resume({ user: actor, reason: str(body.reason, 300) }));
    }

    if (action === 'assess') {
      const result = await service.assess({
        user: actor,
        incidentId: id(body.incident_id),
        occurrenceId: id(body.occurrence_id),
        mode: body.mode === 'ai' ? 'ai' : 'recorded',
        finding: body.finding && typeof body.finding === 'object' ? body.finding : null,
        applicationRevision: str(body.application_revision, 80),
      });
      return Response.json(result);
    }

    if (action === 'complete_ai_opinion') {
      return Response.json(await service.completeAiOpinion({
        user: actor,
        assessmentId: id(body.assessment_id),
        permit: str(body.permit, 80),
        opinion: typeof body.opinion === 'string' ? body.opinion : null,
        provider: str(body.provider, 40),
        model: str(body.model, 60),
        usage: body.usage && typeof body.usage === 'object' ? body.usage : null,
        failed: body.failed === true,
        failureReason: str(body.failure_reason, 40),
        dispatched: body.dispatched !== false,
      }));
    }

    if (action === 'review') {
      return Response.json(await service.review({
        user: actor,
        assessmentId: id(body.assessment_id),
        classification: str(body.classification, 40),
        comment: str(body.comment, 1200),
        establishedCause: str(body.established_cause, 1200),
      }));
    }

    if (action === 'summary') {
      return Response.json(await service.summary({ days: Number(body.days ?? 7) }));
    }

    return Response.json(await service.history({ days: Number(body.days ?? 7) }));
  } catch (error) {
    if (error instanceof GuardianError) {
      return Response.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    return Response.json({ error: 'Guardian request failed.' }, { status: 500 });
  }
}