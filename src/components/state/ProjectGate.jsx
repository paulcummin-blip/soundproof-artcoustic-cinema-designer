import {reportClientFailure} from "@/components/systemHealth/clientExperienceMonitor";
import {buildFailureDetail} from "@/components/state/projectReadFailureMeta";
import { runPilotReopenRetry } from "@/components/state/pilotRequestCoordination";
// ProjectGate.jsx
// --------------------------------
// Renders project-dependent content ONLY when the canonical hydration state
// allows it:
//
//   none    → no project selected (neutral prompt, never a default room)
//   loading → project-specific (or neutral) loading shell
//   failed  → "Project could not be loaded. Retry / Return to Projects."
//   loaded  → the page renders with real saved project data
//
// requiresDesign (default true) means the saved design state must be hydrated.
// Identity-only surfaces (Project Images, sidebars) pass requiresDesign={false}
// and render as soon as the project identity is known.

import React from "react";
import { Link, useLocation } from "react-router-dom";
import { libraryEntry } from "@/components/library/libraryNavigation";
import log from "@/components/utils/logger";
import {
  useCanonicalProject,
  retryProjectHydration,
} from "@/components/state/projectHydrationStore";
import ProjectLoadingShell from "@/components/state/ProjectLoadingShell";
import RoomDimensionsRequired from "@/components/state/RoomDimensionsRequired";
import ProjectDesignHydrator from "@/components/state/ProjectDesignHydrator";
import ProjectOpeningResolver from "@/components/state/ProjectOpeningResolver";
import ProjectOpeningWarnings from "@/components/state/ProjectOpeningWarnings";
import {
  dismissProjectOpeningWarnings,
  retryProjectOpening,
  useProjectOpening,
} from "@/components/state/projectOpeningAuthority";

const FONT_BODY = "'Didact Gothic', 'Century Gothic', sans-serif";

function Shell({ title, message, children }) {
  return (
    <div
      style={{
        minHeight: "60vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        background: "#F5F4F0",
        fontFamily: FONT_BODY,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 560,
          background: "#FFFFFF",
          border: "1px solid #E6E4DD",
          borderRadius: 10,
          padding: "28px 32px",
          textAlign: "center",
        }}
      >
        <div style={{ fontSize: 18, fontWeight: 700, color: "#1B1A1A", fontFamily: "'Didact Gothic', sans-serif" }}>
          {title}
        </div>
        <div style={{ fontSize: 13, color: "#625143", marginTop: 8, lineHeight: 1.5 }}>{message}</div>
        {children}
      </div>
    </div>
  );
}

export default function ProjectGate({ children, requiresDesign = true }) {
  const hydration = useCanonicalProject();
  const { pathname, search } = useLocation();
  const entry = libraryEntry(pathname, search, hydration);
  // The opening panel is held by the restore checklist: it stays until EVERY row
  // has reached a terminal state — ready, loaded, complete, current, out of date,
  // not generated yet, not calculated yet, not applicable, or failed. "The record
  // has loaded" is not enough, and neither is "the wait ran long": a row that is
  // still restoring keeps the panel open — for as long as it genuinely takes, with
  // the wait reported in stages rather than cut short — and a REQUIRED row that
  // failed keeps it open too (with Retry). There is no continue-anyway path, which
  // is what stops a report or a proposal being opened on a half-restored authority.
  const opening = useProjectOpening(hydration.projectId || null);

  React.useEffect(() => {
    const failed = opening.checklist.filter(row => row.status === 'failed');
    if (hydration.failureType !== 'rate_limited' && (hydration.status === 'failed' || failed.length)) {
      const failureContext = {
        failureType: hydration.failureType,
        operation: hydration.failureOperation,
        pathway: hydration.failurePathway,
        httpStatus: hydration.failureHttpStatus,
        retryAfter: hydration.failureRetryAfter,
        backendCode: hydration.failureBackendCode,
        transportCode: hydration.failureTransportCode,
      };
      const diagDetail = failed.length
        ? `Failed restore stages: ${failed.map(row=>row.key || row.label).join(', ')}`
        : (buildFailureDetail(failureContext) || hydration.error || 'Project could not be loaded');
      reportClientFailure({code:'PROJECT_LOAD_FAILED',operation:'project-opening',
        projectId:hydration.projectId,versionId:hydration.identity?.activeVersionId,
        http_status:hydration.failureHttpStatus || undefined,
        correlationId:hydration.failureCorrelationId || undefined,
        detail:diagDetail});
    }
    if (!opening.holding || !hydration.projectId) return;
    const timer=setTimeout(()=>reportClientFailure({code:'PROJECT_LOAD_STALLED',operation:'project-opening',
      projectId:hydration.projectId,versionId:hydration.identity?.activeVersionId,
      detail:`No opening progress for 120 seconds. Pending: ${opening.holdLabels.join(', ')}`}),120000);
    return ()=>clearTimeout(timer);
  }, [hydration.projectId,hydration.identity?.activeVersionId,hydration.status,hydration.error,hydration.failureType,
    opening.holding, opening.phase, JSON.stringify(opening.checklist.map(row=>[row.key,row.status]))]);

  // One line per opening decision, so a support conversation can see exactly which
  // rows held the panel and what released it. No engineering values, no PII.
  React.useEffect(() => {
    if (!hydration.projectId) return;
    const held = opening.holdLabels.length > 0
      ? ` waiting for: ${opening.holdLabels.join(", ")}`
      : "";
    const released = opening.checklist
      .filter((row) => row.blocking)
      .map((row) => `${row.label}=${row.status}`)
      .join(", ");
    log.debug(
      `[ProjectGate] opening ${opening.holding ? "held" : "released"} `
      + `(attempt ${opening.attempt}, phase ${opening.phase})`
      + (opening.holding ? held : ` — required rows: ${released}`),
    );
  }, [
    hydration.projectId,
    opening.holding,
    opening.phase,
    opening.attempt,
    opening.holdLabels,
    opening.checklist,
  ]);


  // A specific link must never render the previously open library.
  if (entry === "switching") return <ProjectLoadingShell />;

  if (entry === "choose" || hydration.status === "none") {
    return (
      <Shell
        title={entry === "choose" ? "Project Library" : "No project selected"}
        message={entry === "choose"
          ? "Choose a project to see its images, reports and proposals."
          : "Open a project from the Projects page to work on it here. No default room or system is shown."}
      >
        <Link
          to="/Projects"
          style={{
            display: "inline-block",
            marginTop: 18,
            padding: "8px 16px",
            borderRadius: 6,
            background: "#213428",
            color: "#FFFFFF",
            textDecoration: "none",
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {entry === "choose" ? "Choose a project" : "Return to Projects"}
        </Link>
      </Shell>
    );
  }

  if (hydration.status === "failed") {
    return (
      <Shell
        title="Project could not be loaded"
        message={hydration.error || "The saved design for this project could not be loaded."}
      >
        <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 18 }}>
          <button
            type="button"
            onClick={() => {
              if (hydration.failureType === "rate_limited" &&
                  (hydration.failureBackendCode?.startsWith("PILOT_") || hydration.failureTransportCode === "RATE_LIMIT_WAIT")) {
                const failedUrl = window.location.href;
                void runPilotReopenRetry(retryProjectHydration, () => window.location.href === failedUrl).catch(() => {});
              } else {
                retryProjectHydration();
              }
            }}
            style={{
              padding: "8px 16px",
              borderRadius: 6,
              border: "1px solid #213428",
              background: "#213428",
              color: "#FFFFFF",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
              fontFamily: FONT_BODY,
            }}
          >
            Retry
          </button>
          <Link
            to="/Projects"
            style={{
              padding: "8px 16px",
              borderRadius: 6,
              border: "1px solid #DCDBD6",
              background: "#FFFFFF",
              color: "#213428",
              textDecoration: "none",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            Return to Projects
          </Link>
        </div>
      </Shell>
    );
  }

  // BRIEF-02: a project created before its room was measured asks for the missing
  // dimensions before any design page, calculation or placement can start.
  if (requiresDesign && hydration.identity?.roomDimensionsPending === true) {
    return <RoomDimensionsRequired projectId={hydration.projectId} projectName={hydration.identity?.name} />;
  }

  // Identity-only surfaces: render once the project record is known.
  if (!requiresDesign) {
    // The provider already reads the project. Do not also restore the design
    // while that read is pending or let its result replace the identity decision.
    return hydration.identity ? children : <ProjectLoadingShell />;
  }

  // Design-dependent pages: the saved design state is hydrated AND the project
  // opening authorities are ready (or known unavailable), so mount the real
  // page. Without the first branch the gate would fall through to the loading
  // shell even after the hydrator reported the project loaded, and no design page
  // could ever mount; without the second it opened half-restored.
  if (hydration.status === "loaded" && !opening.holding) {
    // The project is open. A stage that failed, went out of date, or never
    // confirmed is reported here rather than swallowed: the project is usable,
    // and the designer can see exactly which step did not resolve cleanly.
    return (
      <>
        <ProjectOpeningWarnings
          warnings={opening.warnings}
          onDismiss={() => dismissProjectOpeningWarnings(hydration.projectId)}
        />
        {children}
      </>
    );
  }

  // Only a project that is still loading (or whose identity is not yet known)
  // reaches the shell. The saved design state is hydrated by the shared
  // hydrator (the same canonical path the pages use), so no page can render a
  // default room/system as if it were this project.
  return (
    <>
      <ProjectDesignHydrator projectId={hydration.projectId} />
      <ProjectOpeningResolver projectId={hydration.projectId} />
      <ProjectLoadingShell
        phase={opening.phase}
        retryAvailable={opening.retryAvailable}
        onRetry={() => retryProjectOpening()}
      />
    </>
  );
}