import { readSaveSummary } from '../../shared/systemHealth/saveReliability.js';
import { occurrenceFilter, queryOccurrences } from '../../shared/systemHealth/occurrenceQuery.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { summariseJourneys } from '../../shared/systemHealth/accessJourney.js';
import { readIncidentOccurrenceRows, summariseOccurrenceHistory, describeDiagnosticStatus } from '../../shared/systemHealth/incidentPresentation.js';
import { resolveIncidentIdentity } from '../../shared/systemHealth/incidentIdentityResolver.js';
import { sanitizeExportDiagnostics } from '../../shared/systemHealth/exportDiagnostics.js';

/**
 * Admin-only incident management for the Sound Proof System Health area.
 *
 * Actions:
 *   update_status — change an incident's lifecycle status (open, investigating,
 *                   resolved, dismissed). Recovery success is tracked separately
 *                   on the incident record and is not changed here.
 *   add_note      — append an admin investigation note to the incident.
 *   incident_history — read-only incident history and one occurrence (HEALTH-21A).
 *
 * Only master admins may call this function. The incident's diagnostic summary
 * and references are never modified — only the status and notes.
 */
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const accessContext = await resolveAccountAccess(base44, user);
    if (!accessContext?.isMasterAdmin) {
      return Response.json({ error: 'Master admin access required.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { action, incident_id } = body;

    if (action === 'save_reliability_summary') {
      const days = body.days ?? 7;
      if (![1, 7, 30].includes(days)) return Response.json({ error: 'Invalid reporting window' }, { status: 400 });
      const end = Date.now();
      try {
        return Response.json(await readSaveSummary(base44.asServiceRole.entities.MonitoredOperation,
          new Date(end - days * 86400000).toISOString(), new Date(end).toISOString()));
      } catch (error) {
        if (error instanceof RangeError) return Response.json({ error: error.message }, { status: 422 });
        throw error;
      }
    }

    if (action === 'access_journey_summary') {
      const days = body.days ?? 7;
      if (![1, 7, 30].includes(days)) return Response.json({ error: 'Invalid reporting window' }, { status: 400 });
      return Response.json(await summariseJourneys(base44, { days }));
    }

    if (action === 'list_occurrences') {
      const query = occurrenceFilter(body);
      const page = body.page ?? 1;
      if (!query || !Number.isSafeInteger(page) || page < 1 || page > 800) {
        return Response.json({ error: 'Invalid date range or occurrence filter.' }, { status: 400 });
      }
      try {
        return Response.json(await queryOccurrences(base44.asServiceRole.entities.IncidentOccurrence, base44.asServiceRole.entities.Account, query, page));
      } catch (error) {
        if (error instanceof RangeError) return Response.json({ error: error.message }, { status: 422 });
        throw error;
      }
    }

    if (!incident_id) {
      return Response.json({ error: 'incident_id required.' }, { status: 400 });
    }

    if (action === 'incident_history') {
      // HEALTH-21A: read-only. Incident history (cumulative) and one occurrence
      // (the selected one, else the latest), kept separate. Nothing is written.
      const incident = await base44.asServiceRole.entities.SystemHealthIncident.get(incident_id).catch(() => null);
      if (!incident?.id) return Response.json({ error: 'Incident not found.' }, { status: 404 });
      const entity = base44.asServiceRole.entities.IncidentOccurrence;
      const { rows, truncated } = await readIncidentOccurrenceRows(entity, { incident_id });
      let focus = null;
      const focusId = typeof body.occurrence_id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(body.occurrence_id) ? body.occurrence_id : null;
      const focusRow = (focusId && rows.find((r) => r.id === focusId)) || null;
      const target = focusRow ? focusRow.id : summariseOccurrenceHistory({ rows, counter: 0, truncated }).latestOccurrenceId;
      if (target) focus = await entity.get(target).catch(() => null);
      const history = summariseOccurrenceHistory({ rows, truncated, counter: incident.occurrence_count, currentProjectId: focus?.project_id || null });
      let current = null;
      if (focus) {
        const identity = await resolveIncidentIdentity(base44, { account_id: focus.account_id, project_id: focus.project_id, version_id: focus.version_id });
        current = {
          occurrence_id: focus.id, selected: Boolean(focusRow), timestamp: focus.timestamp,
          runtime_environment: focus.runtime_environment, component: focus.component, operation: focus.operation,
          error_code: focus.error_code, http_status: focus.http_status ?? null, severity: focus.severity,
          account_id: focus.account_id || null, account_name: focus.account_name || identity.accountName || null,
          dealer_name: focus.dealer_name || identity.dealerName || null,
          project_id: focus.project_id || null, project_name: focus.project_name || identity.projectName || null,
          client_name: focus.client_name || identity.clientName || null,
          version_id: focus.version_id || null, version_name: identity.versionName || null,
          page_path: focus.page_path || null, diagnostic_summary: focus.diagnostic_summary || '',
          error_detail: focus.error_detail || null, user_blocked: focus.user_blocked ?? null,
          workaround_available: focus.workaround_available ?? null,
          cause_classification: focus.cause_classification || null, cause_summary: focus.cause_summary || null,
          frontend_build_id: focus.frontend_build_id || null, backend_release_id: focus.backend_release_id || null,
          source_revision: focus.source_revision || null,
          // REPORT-04B: re-sanitised on read; only the fixed-whitelist timing summary can reach the screen.
          export_diagnostics: sanitizeExportDiagnostics(focus.export_diagnostics),
          // Older records carry no acting user; they stay readable and show as not recorded.
          acting_user: focus.acting_user && typeof focus.acting_user === 'object' ? {
            user_id: focus.acting_user.user_id || null, account_id: focus.acting_user.account_id || null,
            role: focus.acting_user.role || null, source: focus.acting_user.source || null,
          } : null,
        };
      }
      const diagnostics = describeDiagnosticStatus({
        error_code: current?.error_code || incident.error_code, http_status: current?.http_status ?? incident.http_status,
        stage_failed: current ? null : incident.stage_failed,
        cause_classification: current?.cause_classification ?? incident.cause_classification,
        cause_summary: current?.cause_summary ?? incident.cause_summary,
        workaround_available: current ? current.workaround_available : incident.workaround_available,
        recovery_attempted: incident.recovery_attempted === true, recovery_successful: incident.recovery_successful === true,
        recovery_summary: incident.recovery_summary || null,
      });
      return Response.json({ history, current, diagnostics });
    }

    if (action === 'update_status') {
      const { status } = body;
      if (!['open', 'investigating', 'resolved', 'dismissed'].includes(status)) {
        return Response.json({ error: 'status must be open, investigating, resolved or dismissed.' }, { status: 400 });
      }

      const incident = await base44.entities.SystemHealthIncident.get(incident_id).catch(() => null);
      if (!incident?.id) {
        return Response.json({ error: 'Incident not found.' }, { status: 404 });
      }

      // When an incident is resolved, stamp resolved_at and reset notification
      // claim flags so a genuine recurrence can trigger a new notification.
      // Recovery success is tracked separately and is not changed here.
      const updateFields = { incident_status: status };
      if (status === 'resolved') {
        updateFields.resolved_at = new Date().toISOString();
        updateFields.initial_notification_claimed = false;
        updateFields.initial_notification_claim_token = null;
        updateFields.initial_notification_claimed_at = null;
        updateFields.critical_notification_sent = false;
        updateFields.critical_escalation_claim_token = null;
        updateFields.recurrence_claimed = false;
        updateFields.recurrence_claim_token = null;
      }
      await base44.entities.SystemHealthIncident.update(incident_id, updateFields);

      return Response.json({ ok: true, incident_id, incident_status: status });
    }

    if (action === 'add_note') {
      const { note } = body;
      if (typeof note !== 'string' || note.trim().length === 0) {
        return Response.json({ error: 'note must be a non-empty string.' }, { status: 400 });
      }

      const incident = await base44.entities.SystemHealthIncident.get(incident_id).catch(() => null);
      if (!incident?.id) {
        return Response.json({ error: 'Incident not found.' }, { status: 404 });
      }

      const existingNotes = incident.admin_notes || '';
      const timestamp = new Date().toISOString();
      const adminName = user.full_name || user.email || 'admin';
      const newEntry = `[${timestamp}] ${adminName}: ${note.trim()}`;
      const updatedNotes = existingNotes ? `${existingNotes}\n\n${newEntry}` : newEntry;

      await base44.entities.SystemHealthIncident.update(incident_id, {
        admin_notes: updatedNotes,
      });

      return Response.json({ ok: true, incident_id, admin_notes: updatedNotes });
    }

    if (action === 'mark_dealer_contacted') {
      const incident = await base44.entities.SystemHealthIncident.get(incident_id).catch(() => null);
      if (!incident?.id) return Response.json({ error: 'Incident not found.' }, { status: 404 });
      await base44.entities.SystemHealthIncident.update(incident_id, {
        dealer_contacted: body.contacted !== false,
      });
      return Response.json({ ok: true, incident_id, dealer_contacted: body.contacted !== false });
    }

    if (action === 'set_user_blocked') {
      const incident = await base44.entities.SystemHealthIncident.get(incident_id).catch(() => null);
      if (!incident?.id) return Response.json({ error: 'Incident not found.' }, { status: 404 });
      await base44.entities.SystemHealthIncident.update(incident_id, {
        user_blocked: body.blocked === true ? true : (body.blocked === false ? false : null),
      });
      return Response.json({ ok: true, incident_id });
    }

    if (action === 'set_workaround') {
      const incident = await base44.entities.SystemHealthIncident.get(incident_id).catch(() => null);
      if (!incident?.id) return Response.json({ error: 'Incident not found.' }, { status: 404 });
      await base44.entities.SystemHealthIncident.update(incident_id, {
        workaround_available: body.available === true ? true : (body.available === false ? false : null),
      });
      return Response.json({ ok: true, incident_id });
    }

    return Response.json({ error: 'action must be update_status, add_note, mark_dealer_contacted, set_user_blocked or set_workaround.' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error?.message || 'Incident management failed.' }, { status: 500 });
  }
}