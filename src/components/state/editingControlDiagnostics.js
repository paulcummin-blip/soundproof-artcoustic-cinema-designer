// editingControlDiagnostics.js
// SHARE-02R6: safe System Health attribution for editing-session renewal and
// shared-save failures. Records only identifiers and outcomes: correlation id,
// operation action, safe backend error code, HTTP status, failure stage and the
// editing authority outcome. Never a design payload, credential or token.

import { reportClientFailure } from "@/components/systemHealth/clientExperienceMonitor";

export const EDITING_DIAGNOSTIC_CODE = "DESIGN_SAVE_FAILED";
const SAFE_CODE = /^[A-Z0-9_]{2,60}$/;

export function newCorrelationId() {
  try { return crypto?.randomUUID?.() || `c-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`; }
  catch { return `c-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`; }
}

export function reportEditingFailure({ action, stage, correlationId, status, code, authority, projectId }) {
  const safeCode = SAFE_CODE.test(String(code || "")) ? code : "NO_BACKEND_CODE";
  const safeCorrelation = /^[a-zA-Z0-9-]{8,100}$/.test(String(correlationId || "")) ? correlationId : "none";
  const detail = `action=${action}; stage=${stage}; authority=${authority}; backend_code=${safeCode}; http=${status ?? "none"}; correlation=${safeCorrelation}`;
  reportClientFailure({
    // SHARE-02R8: one code that already exists in the System Health contract
    // (and is accepted for collaborative recipients). The authority outcome, never
    // the code, distinguishes a temporary renewal problem from a confirmed loss.
    code: EDITING_DIAGNOSTIC_CODE,
    operation: `editing-control:${action}`,
    detail,
    http_status: status ?? undefined,
    correlationId,
    projectId: projectId ? String(projectId) : undefined,
  });
}