import { reportClientFailure } from './clientExperienceMonitor.js';

// SPEAKER-01: records a System Health incident when a configuration change left
// a required speaker role missing although a valid global model is selected.
// Intentionally unassigned channels are never passed in, so they never report.
export function recordMissingSpeakerRoles({ layout, missing, kind = 'surround' }) {
  if (!Array.isArray(missing) || missing.length === 0) return;
  reportClientFailure({
    code: 'SPEAKER_ROLE_MISSING',
    operation: 'speaker-layout-apply',
    detail: `layout=${layout} kind=${kind} missing_roles=${missing.join(',')} global_model_selected=true`,
  });
}