/**
 * narrativeNotEnabledResolver.js
 * ------------------------------
 * Pure resolver for the report's `narrativeNotEnabled` flag.
 *
 * The Astra narrative is optional only in two cases:
 *   1. A LIVE `writer_flag_off` refusal — the writer is not enabled for this
 *      login, so nothing was attempted.
 *   2. A PASSIVE reopen of a previously issued writer-disabled report whose
 *      saved snapshot carries the `narrative_not_enabled` marker — so a fresh
 *      session (localStorage cleared) still recognises the optional state
 *      without calling the backend.
 *
 * The stored marker (case 2) is restricted to PASSIVE reopen: it must never
 * mask a genuine provider, validation or readback failure on a NEW explicitly
 * requested generation. When the designer explicitly regenerates the narrative
 * (`regenerateIntent`), only a fresh `writer_flag_off` refusal keeps the report
 * optional; every other failure is retained as a real failure.
 *
 * Pure: no React, no DOM, no side effects. Testable under plain `node --test`.
 */
import {
  isNarrativeNotEnabledReason,
  isNarrativeOptionalForSnapshot,
} from './optionalNarrativeAuthority.js';

// Mirror of useAutoDesignIntent.AUTO_INTENT. Kept local so this module stays
// pure (the hook module imports @/ aliases that need a test mount-loader).
const FAILED = 'failed';
const RUNNING = 'running';
const COMPLETE = 'complete';

export function resolveNarrativeNotEnabled({
  autoIntentStatus,
  autoIntentReason,
  savedSnapshot,
  savedNarrativeAccepted,
  regenerateIntent,
}) {
  // Case 1: a live writer-not-enabled refusal.
  if (autoIntentStatus === FAILED
    && isNarrativeNotEnabledReason(autoIntentReason)) {
    return true;
  }
  // Case 2: passive reopen of a previously issued writer-disabled report.
  // The stored marker never applies to an explicitly requested new
  // generation, so a genuine failure on a new run is retained.
  if (isNarrativeOptionalForSnapshot(savedSnapshot)
    && autoIntentStatus !== RUNNING
    && autoIntentStatus !== COMPLETE
    && !regenerateIntent
    && !savedNarrativeAccepted) {
    return true;
  }
  return false;
}

export default resolveNarrativeNotEnabled;