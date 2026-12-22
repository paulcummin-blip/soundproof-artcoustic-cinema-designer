/**
 * DocumentsAssetsControl
 * ----------------------
 * A collapsible control that consolidates the coordinated document workflow
 * (Technical Report, Speaker Design, Client Proposal) and the Project Assets
 * list into one prominent section of the project workspace.
 *
 * Collapsed: a prominent header — folder icon, the heading "Documents &
 *   Assets", the supporting line "Create reports, drawings and client
 *   proposals", and a concise progress pill ("0 of 3 created").
 *
 * Expanded: the existing DocumentWorkflowPanel (document cards with their
 *   creation actions) followed by the existing ProjectAssetsSection (grouped
 *   by design version, with individual downloads and Download All).
 *
 * Default state: collapsed at the start of every new browser session. The
 *   user's manual choice is remembered for the rest of that session (across
 *   page navigation and refreshes) using session-scoped storage. A new browser
 *   session resets to collapsed. The section is never auto-expanded when
 *   documents are generated or updated.
 *
 * This is a presentation-only wrapper. It does not change document generation,
 * readiness rules, approval controls, storage behaviour, or any of the
 * underlying workflow logic — it only changes how those existing components
 * are arranged in the header.
 */
import React, { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Folder } from "lucide-react";
import DocumentWorkflowPanel from "@/components/documentWorkflow/DocumentWorkflowPanel";
import ProjectAssetsSection from "@/components/projectAssets/ProjectAssetsSection";
import { WORKFLOW_STATE } from "@/components/documentWorkflow/documentWorkflowStatus";

// Session-scoped storage key — resets to collapsed when a new browser session
// begins, but remembers the user's manual choice across navigation and refresh
// within the same session.
const STORAGE_PREFIX = "b44_docs_assets_session_open_";

/**
 * Restrained, muted colour states for the completion indicator, consistent
 * with the Sound Proof palette. Avoids bright traffic-light colours.
 *   0 of 3 — muted red
 *   1–2 of 3 — muted amber/orange
 *   3 of 3 — Artcoustic dark green
 */
const INDICATOR_STYLES = {
  0: { bg: "#F5EAE8", border: "#E2C9C4", color: "#9B5547" },
  1: { bg: "#F7F0E2", border: "#E2D4B5", color: "#8A7332" },
  2: { bg: "#F7F0E2", border: "#E2D4B5", color: "#8A7332" },
  3: { bg: "#EDF3EF", border: "#C8D6CC", color: "#213428" },
};

function indicatorStyle(readyCount) {
  return INDICATOR_STYLES[readyCount] || INDICATOR_STYLES[0];
}

/**
 * Build a concise progress summary from the workflow status.
 * Returns { text, readyCount, total }.
 */
function buildSummary(workflowStatus) {
  const total = 3;
  if (!workflowStatus || workflowStatus.loading) {
    return { text: "Loading", readyCount: 0, total };
  }
  const { technicalReport, speakerDesign, clientProposal } = workflowStatus;
  const steps = [technicalReport, speakerDesign, clientProposal];
  const readyCount = steps.filter((s) => s?.state === WORKFLOW_STATE.READY).length;
  const generating = steps.some((s) => s?.state === WORKFLOW_STATE.GENERATING);
  const hasFailed = steps.some((s) => s?.state === WORKFLOW_STATE.FAILED);
  const hasOutdated = steps.some((s) => s?.state === WORKFLOW_STATE.OUTDATED);
  const hasVerificationUnavailable = steps.some((s) => s?.state === WORKFLOW_STATE.VERIFICATION_UNAVAILABLE);

  let text = `${readyCount} of ${total} created`;
  if (generating) text = "Creating…";
  else if (hasFailed) text = `${readyCount} of ${total} created · Needs attention`;
  else if (hasOutdated) text = `${readyCount} of ${total} created · Outdated`;
  else if (hasVerificationUnavailable) text = "Check documents";
  else if (steps.some(s => s?.state === WORKFLOW_STATE.PREVIOUS)) {
    const previous = steps.filter(s => s?.state === WORKFLOW_STATE.PREVIOUS).length;
    text = `${readyCount} current · ${previous} previous`;
  }

  return { text, readyCount, total };
}

export default function DocumentsAssetsControl({
  projectId,
  versionId,
  projectName,
  clientName = null,
  projectReference = null,
  versionName,
  engineeringFingerprint,
  workflowStatus,
  deferred = false,
  onExpand,
  onRetryVerification = null,
  disabled = false,
  onOpenReport,
  priceData = null,
}) {
  const summary = buildSummary(workflowStatus);

  // Collapsed by default at the start of a new browser session. The user's
  // manual choice is remembered for the rest of the session via sessionStorage.
  const storageKey = projectId ? `${STORAGE_PREFIX}${projectId}` : null;
  const [open, setOpen] = useState(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#documents-assets'
        && new URLSearchParams(window.location.search).get('project') === String(projectId)) return true;
    if (!storageKey) return false; // no project context yet — collapsed
    try {
      const stored = sessionStorage.getItem(storageKey);
      if (stored === "1") return true;
      if (stored === "0") return false;
    } catch { /* sessionStorage unavailable */ }
    return false; // new session — always collapsed
  });

  // Persist the user's explicit choice for the current session only.
  useEffect(() => {
    if (!storageKey) return;
    try { sessionStorage.setItem(storageKey, open ? "1" : "0"); } catch { /* ignore */ }
  }, [storageKey, open]);
  useEffect(() => { if (open && deferred) onExpand?.(); }, [open, deferred, onExpand]);

  return (
    <div id="documents-assets" className="flex-1 min-w-0 scroll-mt-24">
      <div className="rounded-lg border border-[#E2DED7] bg-[#FBFAF8] overflow-hidden">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center justify-between w-full px-3.5 py-2.5 hover:bg-[#F5F4F0] transition-colors"
          aria-expanded={open}
        >
          <span className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
            {open ? (
              <ChevronDown className="w-4 h-4 shrink-0" style={{ color: "#625143" }} />
            ) : (
              <ChevronRight className="w-4 h-4 shrink-0" style={{ color: "#625143" }} />
            )}
            <Folder className="w-4 h-4 shrink-0" style={{ color: "#213428" }} />
            <span className="flex flex-col min-w-0 text-left">
              <span className="text-[13px] font-semibold text-[#1B1A1A] leading-tight text-left" style={{ fontFamily: 'Didact Gothic, sans-serif' }}>
                Documents & Assets
              </span>
              <span className="text-[11px] text-[#8B8378] leading-tight text-left">
                Create reports, drawings and client proposals
              </span>
            </span>
          </span>
          {(() => {
            if (deferred) return null;
            const ind = indicatorStyle(summary.readyCount);
            return (
              <span
                className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 ml-2"
                style={{
                  backgroundColor: ind.bg,
                  borderColor: ind.border,
                  color: ind.color,
                  letterSpacing: "0.01em",
                }}
              >
                {summary.text}
              </span>
            );
          })()}
        </button>

        {open && !deferred && (
          <div className="px-3.5 pb-3.5 pt-2.5 border-t border-[#E2DED7]">
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,65fr)_minmax(0,35fr)] gap-3.5 items-start">
              <DocumentWorkflowPanel
                projectId={projectId}
                versionId={versionId}
                projectName={projectName}
                versionName={versionName}
                engineeringFingerprint={engineeringFingerprint}
                workflowStatus={workflowStatus}
                onRetryVerification={onRetryVerification}
                disabled={disabled}
                onOpenReport={onOpenReport}
                priceData={priceData}
              />
              <ProjectAssetsSection
                projectId={projectId}
                projectName={projectName}
                compact
                alwaysLoad
                defaultOpen
                project={{ name: projectName, client_name: clientName, project_reference: projectReference }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}