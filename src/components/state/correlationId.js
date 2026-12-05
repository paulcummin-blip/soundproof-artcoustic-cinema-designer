// Correlation ids tie one frontend request to the bounded backend diagnostic for
// it (HEALTH-13A). Diagnostic only: never used for authorisation. The format must
// match the projectSharePilot request validation: 8-100 letters, digits, hyphens.
export function newCorrelationId() {
  try { return crypto?.randomUUID?.() || `c-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`; }
  catch { return `c-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`; }
}