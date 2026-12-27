/**
 * incidentEmailBuilder.js (shared)
 * ---------------------------------
 * Email subject and HTML body builder for System Health alert notifications.
 *
 * HEALTH-21A: the body separates three things that were previously blended:
 *   1. Incident history     - cumulative for the whole incident group.
 *   2. Current occurrence   - only the event that triggered this email.
 *   3. Diagnostic status    - failure recorded, root cause, recovery action
 *                             offered, recovery demonstrated (kept apart).
 * The group's total occurrences are never shown as the current project's.
 *
 * Pure: no React, no SDK, no runtime-specific APIs (except Date).
 */

import { describeDiagnosticStatus, notificationHeading, notificationIntro } from './incidentPresentation.js';

const AMP = '\x26amp;';
const LT = '\x26lt;';
const GT = '\x26gt;';
const QUOT = '\x26quot;';
const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': AMP, '<': LT, '>': GT, '"': QUOT, "'": '&#39;' }[c]));

const LABEL_STYLE = 'padding:4px 12px 4px 0;color:#625143;width:150px;font-weight:600;vertical-align:top;';
const VALUE_STYLE = 'padding:4px 0;color:#1B1A1A;';

function fmtUtc(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
}

function row(key, label, value, style = VALUE_STYLE) {
  const text = value == null || value === '' ? 'Not recorded' : String(value);
  return `<tr data-field="${key}"><td style="${LABEL_STYLE}">${escapeHtml(label)}:</td><td style="${style}">${escapeHtml(text)}</td></tr>`;
}

function section(title, note, rows) {
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin:0 0 18px;">
                      <tr>
                        <td style="background-color:#F3F0EB;border-radius:8px;padding:16px 20px;border:1px solid #DCDBD6;">
                          <div style="font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:13px;font-weight:700;color:#213428;margin:0 0 2px;">${escapeHtml(title)}</div>
                          <div style="font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:12px;color:#625143;margin:0 0 8px;">${escapeHtml(note)}</div>
                          <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:14px;color:#1B1A1A;">
                            ${rows.join('\n                            ')}
                          </table>
                        </td>
                      </tr>
                    </table>`;
}

/**
 * Build a human-readable description for the email subject line.
 */
export function buildEmailDescription({ failure_mechanism, error_code, component }) {
  if (/^DATA_REQUEST_FAILED:data:ReportSnapshot\.update:network$/.test(failure_mechanism))
    return 'Technical report save response lost · verification needed';
  if (/^DRAFT_REJECTED:.*invented_benefit/.test(failure_mechanism))
    return 'Proposal validation · unsupported benefit';
  if (/^UNHANDLED_(ERROR|REJECTION):Projects$/.test(failure_mechanism))
    return failure_mechanism.includes('REJECTION') ? 'Projects · unhandled request' : 'Projects · browser error';
  const descriptions = {
    // DATA_/AUTH_RATE_LIMIT_429 are the current mechanism identifiers. The previous
    // ENTITY_RATE_LIMIT_429 name stays so historical incident records keep their label.
    DATA_RATE_LIMIT_429: 'API rate limit exceeded',
    AUTH_RATE_LIMIT_429: 'Authentication API rate limit exceeded',
    ENTITY_RATE_LIMIT_429: 'API rate limit exceeded',
    AUTHENTICATION_CONTEXT_FAILED: 'Authentication failure',
    DATA_REQUEST_FAILED: 'Data request failed',
    PROJECT_LOAD_FAILED: 'Project load failed',
    RENDER_FAILED: 'Application render failure',
    RENDER_VALUE_REJECTED: 'Application render error',
    UNHANDLED_ERROR: 'Unexpected browser error',
    UNHANDLED_REJECTION: 'Unhandled async error',
    UI_UNRESPONSIVE: 'Application unresponsive',
    DATA_REQUEST_STALLED: 'Data request stalled',
    PROJECT_LOAD_STALLED: 'Project load stalled',
    DRAFT_REJECTED: 'Proposal draft rejected',
    PROVIDER_FAILED: 'AI provider failure',
    SECTION_MAPPING_FAILED: 'Proposal section mapping failed',
    WRITER_REFUSAL: 'Proposal writer refused',
    OPERATION_STALLED: 'Operation stalled',
  };
  return (
    descriptions[failure_mechanism] ||
    descriptions[error_code] ||
    `${component || 'System'} failure`
  );
}

/**
 * Build the email subject line with environment, severity, account and
 * description. Clearly identifies PREVIEW or PRODUCTION.
 *
 * Examples:
 *   Sound Proof | PREVIEW | HIGH | API rate limit exceeded
 *   Sound Proof | PRODUCTION | CRITICAL | Custom Install 93 | Authentication failure
 */
export function buildEmailSubject({ environment, severity, accountName, failure_mechanism, error_code, component, action }) {
  const env = environment === 'preview' ? 'PREVIEW' : 'PRODUCTION';
  const sev = (severity || 'medium').toUpperCase();
  const description = buildEmailDescription({ failure_mechanism, error_code, component });
  const parts = ['Sound Proof', env, sev];
  if (accountName) parts.push(accountName);
  parts.push(description);
  const base = parts.join(' | ');

  if (action === 'send_reminder') return `${base} (recurring incident, new occurrence)`;
  if (action === 'send_escalation') return `${base} (escalated to critical)`;
  if (action === 'send_new_account') return `${base} (new account affected)`;
  if (action === 'send_recurrence') return `${base} (recurrence)`;
  return base;
}

function historyRows({ reference, firstDetectedAt, current, history, occurrenceCount }) {
  const projects = history
    ? `${history.affectedProjects}${history.complete ? '' : ' or more'}`
    : 'Not available';
  const unattributed = history && history.unattributed != null ? String(history.unattributed) : 'Not available';
  return [
    row('incident_reference', 'Incident reference', reference),
    row('first_detected', 'First detected', fmtUtc(firstDetectedAt)),
    row('latest_occurrence', 'Latest occurrence', fmtUtc(current?.occurredAt)),
    row('total_occurrences', 'Total occurrences', history ? history.total : occurrenceCount),
    row('affected_projects', 'Affected projects', projects),
    row('unattributed_occurrences', 'No project attribution', unattributed),
  ];
}

function currentRows({ environment, operation, component, identity, current, history, isTest }) {
  const accountName = identity?.accountName || (isTest ? 'Administrator test' : null);
  const account = current?.accountId
    ? `${accountName || 'Name not resolved'} (${current.accountId})`
    : accountName;
  const projectName = identity?.projectName || (isTest ? 'No project selected for this test' : null);
  const project = current?.projectId
    ? `${projectName || 'Name not resolved'}${identity?.clientName ? ` (${identity.clientName})` : ''} [${current.projectId}]`
    : (projectName || 'No project attributed to this occurrence');
  const version = current?.versionId
    ? `${identity?.versionName || 'Name not resolved'} [${current.versionId}]`
    : 'No design version attributed to this occurrence';
  let projectOccurrences;
  if (!current?.projectId) projectOccurrences = 'Not applicable (no project attributed)';
  else if (history) projectOccurrences = `${history.currentProjectOccurrences ?? 0} of ${history.total} in this incident`;
  else projectOccurrences = 'Not available';
  const envLabel = environment === 'preview' ? 'PREVIEW' : 'PRODUCTION';
  return [
    row('occurred_at', 'Occurred', fmtUtc(current?.occurredAt)),
    row('environment', 'Environment', envLabel),
    row('account', 'Account', account),
    row('acting_user', 'Acting user', 'Not recorded (occurrence records hold no user)'),
    row('dealer', 'Dealer', identity?.dealerName),
    row('project', 'Project', project),
    row('project_reference', 'Reference', identity?.projectReference || 'Not applicable'),
    row('version', 'Version', version),
    row('project_occurrences', 'This project', projectOccurrences),
    row('component', 'Component', component),
    row('operation', 'Operation', operation),
    row('error_code', 'Error code', current?.errorCode),
    row('frontend_build', 'Frontend build', current?.frontendBuildId),
    row('backend_release', 'Backend release', current?.backendReleaseId),
  ];
}

function diagnosticRows(diagnostics, user_blocked) {
  const blocked = user_blocked === true ? 'Yes, the user cannot proceed without a fix' : user_blocked === false ? 'No, the user can retry' : 'Unknown';
  return [
    row('failure_recorded', 'Failure', `${diagnostics.failure.label}. ${diagnostics.failure.text}`),
    row('root_cause', 'Root cause', `${diagnostics.rootCause.label}. ${diagnostics.rootCause.text}`),
    row('recovery_action', 'Recovery action', `${diagnostics.recoveryAction.label}. ${diagnostics.recoveryAction.text}`),
    row('recovery_demonstrated', 'Recovery', `${diagnostics.recoveryDemonstrated.label}. ${diagnostics.recoveryDemonstrated.text}`),
    row('user_blocked', 'User blocked', blocked),
  ];
}

/**
 * Build the HTML body for the alert email. Uses the Sound Proof brand colors.
 * Never includes proposal text, client names or credentials.
 *
 * New optional inputs (HEALTH-21A): firstDetectedAt, history (from
 * summariseOccurrenceHistory), current (this occurrence), diagnostics (from
 * describeDiagnosticStatus). Without them the email states what is unavailable.
 */
export function buildAlertEmailHtml({
  reference,
  component,
  operation,
  severity,
  diagnosticSummary,
  identity,
  user_blocked,
  workaround_available,
  cause_classification,
  environment,
  occurrenceCount,
  action,
  firstDetectedAt = null,
  history = null,
  current = null,
  diagnostics = null,
}) {
  const refText = escapeHtml(reference);
  const summaryText = escapeHtml(diagnosticSummary);
  const isTest = operation === 'controlled_alert_test';
  const severityLabel = severity.charAt(0).toUpperCase() + severity.slice(1);
  const severityColor = severity === 'critical' ? '#B23A3A' : severity === 'high' ? '#625143' : '#3E4349';
  const envLabel = environment === 'preview' ? 'PREVIEW' : 'PRODUCTION';
  const incidentUrl = `https://soundproofcinemadesigner.com/admin/system-health?incident=${encodeURIComponent(reference)}`;
  const heading = isTest ? 'Controlled test alert' : notificationHeading(action);
  const diag = diagnostics || describeDiagnosticStatus({
    error_code: current?.errorCode || null, http_status: current?.httpStatus || null,
    stage_failed: current?.stageFailed || null, cause_classification, workaround_available,
  });
  const historyBlock = section(
    'Incident history',
    'Cumulative for the whole incident, across all projects. These counts do not belong to the current project.',
    historyRows({ reference, firstDetectedAt, current, history, occurrenceCount }),
  );
  const currentBlock = section(
    'Current occurrence',
    'Only the event that triggered this email.',
    currentRows({ environment, operation, component, identity, current, history, isTest }),
  );
  const diagnosticBlock = section(
    'Diagnostic status',
    'Failure, root cause, recovery action and demonstrated recovery are stated separately.',
    diagnosticRows(diag, user_blocked),
  );
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sound Proof Incident ${refText}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; }
    .brand-logo { display: block; width: 100%; max-width: 440px; height: auto; margin: 0 auto; border: 0; }
    .header-caption { margin-left: auto; margin-right: auto; text-align: center; }
    @media only screen and (max-width: 600px) {
      .outer-cell { padding: 12px 10px 0 !important; }
      .email-shell { width: 100% !important; max-width: 100% !important; border-radius: 6px !important; }
      .brand-header { padding: 24px 18px 22px !important; }
      .brand-logo { max-width: 260px !important; height: auto !important; }
      .content-wrap { padding: 16px 10px 20px !important; }
      .content-card { padding: 24px 18px !important; }
    }
  </style>
  <!--[if !mso]><!--><link href="https://fonts.googleapis.com/css2?family=Didact+Gothic&display=swap" rel="stylesheet" type="text/css"><!--<![endif]-->
</head>
<body style="margin:0;padding:0;background-color:#F3F0EB;font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#F3F0EB;">
    <tr>
      <td align="center" class="outer-cell" style="padding:28px 20px 0;">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="600" class="email-shell" style="width:600px;max-width:600px;background-color:#FFFFFF;border:1px solid #DCDBD6;border-radius:8px;overflow:hidden;">
          <tr>
            <td class="brand-header" style="padding:38px 44px 30px;background-color:#FFFFFF;text-align:center;border-bottom:3px solid #213428;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" align="center">
                <tr>
                  <td style="text-align:center;vertical-align:middle;">
                    <img src="https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/a8e555dac_Screenshot2025-08-31at135313.jpg" alt="Sound Proof" class="brand-logo" style="display:block;width:100%;max-width:440px;height:auto;margin:0 auto;border:0;" />
                    <div class="header-caption" style="margin-top:16px;font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:10px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#1B1A1A;">
                      Professional Home Cinema Engineering
                    </div>
                    <div class="header-caption" style="margin-top:4px;font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:9px;font-weight:500;letter-spacing:0.04em;text-transform:uppercase;color:#625143;">
                      Powered by Artcoustic Design Intelligence (ADI)
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="content-wrap" style="padding:28px 30px 34px;background-color:#FFFFFF;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border:1px solid #DCDBD6;border-radius:8px;background-color:#FFFFFF;">
                <tr>
                  <td class="content-card" style="padding:40px;">
                    <h1 data-field="heading" style="font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:22px;font-weight:700;color:#213428;margin:0 0 6px;line-height:1.25;text-align:center;">
                      ${escapeHtml(heading)}
                    </h1>
                    <p style="font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:14px;font-weight:600;color:#625143;margin:0 0 24px;text-align:center;letter-spacing:0.02em;">
                      ${refText} · ${envLabel} · <span style="color:${severityColor};">${severityLabel}</span>
                    </p>
                    <p style="color:#1B1A1A;font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:15px;margin:0 0 20px;line-height:1.5;font-weight:400;">
                      ${isTest ? 'This is a controlled alert delivery test. No dealer failure occurred.' : escapeHtml(notificationIntro(action))}
                    </p>
                    ${historyBlock}
                    ${currentBlock}
                    ${diagnosticBlock}
                    <p style="font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:13px;font-weight:700;color:#213428;margin:0 0 8px;">
                      Diagnostic message (this occurrence)
                    </p>
                    <p data-field="diagnostic_message" style="font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:13px;color:#1B1A1A;background:#F3F0EB;padding:14px 16px;border-radius:8px;border:1px solid #DCDBD6;margin:0 0 24px;line-height:1.5;">
                      ${summaryText}
                    </p>
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin:8px 0 28px;">
                      <tr>
                        <td style="text-align:center;">
                          <a href="${incidentUrl}" style="background-color:#213428;color:#FFFFFF;text-decoration:none;display:inline-block;width:auto;max-width:100%;box-sizing:border-box;padding:14px 34px;border-radius:8px;font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:15px;font-weight:600;border:1px solid #213428;">
                            View in System Health
                          </a>
                        </td>
                      </tr>
                    </table>
                    <p style="font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:13px;color:#625143;margin:0 0 6px;line-height:1.5;">
                      This private administrator alert contains account and project identifiers and diagnostic details. It excludes credentials, design briefs and document content.
                    </p>
                    <p style="font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;font-size:15px;font-weight:700;color:#213428;margin:18px 0 4px;">
                      The Sound Proof Team<br>Artcoustic
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#F3F0EB;">
    <tr>
      <td align="center" style="padding:24px 20px 32px;">
        <p style="max-width:600px;margin:0;color:#737373;font-size:12px;font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;line-height:18px;text-align:center;">
          This is an automated system health alert from Sound Proof. Replies to this email address are not monitored.
        </p>
        <p style="max-width:600px;margin:6px 0 0;color:#737373;font-size:11px;font-family:'Didact Gothic','Century Gothic',Arial,sans-serif;line-height:16px;text-align:center;">
          Sound Proof is an Artcoustic platform.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}