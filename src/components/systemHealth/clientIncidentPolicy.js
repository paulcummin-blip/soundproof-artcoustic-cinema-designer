import { hasRateLimit } from "../../lib/rateLimitCoordination.js";

// Only bounded diagnostic metadata crosses the browser/server boundary.
export const CLIENT_FAILURES = Object.freeze({
 AUTHENTICATION_CONTEXT_FAILED: 'Sound Proof could not complete the authenticated session or account verification.',
 REPORT_NARRATIVE_FAILED: 'The report writer could not finish the project summary.',
 RENDER_FAILED: 'A part of the application failed to render.',
 RENDER_VALUE_REJECTED: 'A screen rejected a value that React could not render.',
 UNHANDLED_ERROR: 'An unexpected browser error interrupted the application.',
 UNHANDLED_REJECTION: 'An asynchronous operation failed without a handled recovery.',
 DATA_REQUEST_FAILED: 'An application data request failed.',
 DATA_REQUEST_STALLED: 'An application data request did not finish within two minutes.',
 UI_UNRESPONSIVE: 'The foreground application was unresponsive for at least ten seconds.',
 PROJECT_LOAD_FAILED: 'The selected project could not be loaded.',
 PROJECT_LOAD_STALLED: 'The project opening process stopped making progress.',
 SPEAKER_ROLE_MISSING: 'A required speaker role was missing after a configuration change although a global model was selected.',
 SUBWOOFER_LAYOUT_APPLICATION_FAILED: 'The selected subwoofer layout did not apply as expected.',
 DESIGN_SAVE_FAILED: 'A measured design save failed.',
 DESIGN_SAVE_UNRESOLVED: 'A measured design save has an uncertain persistence outcome.',
 BASS_CALCULATION_FAILED: 'The bass calculation failed or timed out.',
 ADI_OPTIMISATION_FAILED: 'The ADI optimisation failed or timed out.',
 ADI_PLAN_VERIFICATION_UNAVAILABLE: 'The ADI result was retained while the saved design identity could not be verified.',
 REPORT_SAVED_EVIDENCE_REJECTED: 'A report rejected previously saved engineering evidence.',
 REPORT_EVIDENCE_READ_FAILED: 'Saved report evidence could not be read.',
});
export function safeDiagnostic(value, max = 700) {
 return String(value ?? '').slice(0,4000)
  .replace(/https?:\/\/[^\s)]+/gi, s => {try {const u=new URL(s);return u.origin+u.pathname;}catch{return '[url]';}})
  .replace(/(?:Bearer\s+|(?:token|password|secret|authorization|api[_-]?key)\s*[:=]\s*)[^\s,;]+/gi, '[credential removed]')
  .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email removed]')
  .replace(/(["'`])[^\n]*?\1/g,'[quoted value removed]')
  .replace(/[<>]/g,'').slice(0,max);
}
export function safeRoute(value) {
 const path=String(value||'/').split(/[?#]/)[0];
 return /^\/[a-zA-Z0-9/_-]*$/.test(path) ? path.slice(0,160) : '/';
}
export function requestFailureWarrantsAlert(error) {
 if (error?.name==='AbortError' || error?.code==='ERR_CANCELED' || hasRateLimit(error)) return false;
 const status=Number(error?.response?.status || error?.status || 0);
 return status===0 || status===408 || status>=500;
}