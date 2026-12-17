/**
 * DesignReviewPage.jsx
 * ---------------------
 * In-app RP22 Compliance Report — Design Review workspace.
 *
 * Route: /DesignReview?projectId={projectId}
 *
 * Page structure:
 *   1. RP22 Compliance Report header (ReportCover branding + action bar)
 *   2. Project Summary card (project, client, room, system, screen, seating)
 *   3. Four collapsible Design Review sections:
 *      - Design Overview (OPEN by default)
 *      - Drawings & Geometry
 *      - Parameter Details (controlled)
 *      - Recommendations & Products (controlled)
 *
 * CRITICAL: Does NOT mount useRP22AnalysisEngine, DesignRecommendationEngine,
 * or a second pricing calculation. Reads the already-settled analysis and full
 * commercial price snapshot from the project-scoped Room Designer handoff.
 */

import React, { useEffect, useState, useCallback, useMemo } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useActiveProjectId } from "@/components/state/project-session";
import { useCanonicalProject } from "@/components/state/projectHydrationStore";
import { useAppState } from "@/components/AppStateProvider";
import { hydrateProjectIntoAppState } from "@/components/utils/hydrateProjectIntoAppState";
import { mergeProjectAndVersion } from "@/lib/versionAuthority";
import { readDesignReviewHandoff, subscribeDesignReviewHandoff } from "@/components/state/designReviewHandoff";
import {
  readRequestedVersionId,
  resolveReportVersionId,
} from "@/components/report/reportVersionRequest";
import { useVersionedEngineeringAuthority } from "@/components/engineering/useVersionedEngineeringAuthority";
import {
  readProjectRecord,
  readProjectVersionRecord,
} from "@/components/state/projectReadCache";
import { CollapsiblePanel } from "@/components/ui/CollapsiblePanel";
import ReportCover from "@/components/report/ReportCover";
import DesignOverviewBlock from "@/components/designreview/DesignOverviewBlock";
import ParameterExplorer from "@/components/designreview/ParameterExplorer";
import DrawingsBlock from "@/components/designreview/DrawingsBlock";
import RecommendationsBlock from "@/components/designreview/RecommendationsBlock";
import TechnicalInstalledCalibration from "@/components/report/technical/TechnicalInstalledCalibration";
import DesignReviewActions from "@/components/designreview/DesignReviewActions";
import ProjectSummaryCard from "@/components/designreview/ProjectSummaryCard";
import { BarChart3, PenTool, ListChecks, Package, Sparkles } from "lucide-react";
import AiSummaryPanel from "@/components/aiSummary/AiSummaryPanel";

const COLORS = {
  bg: "#F1F0EE",
  primary: "#213428",
  body: "#3E4349",
  muted: "#77736B",
};

const FONT_BODY = "'Didact Gothic', 'Century Gothic', sans-serif";

function ReportReadinessPanel({ title, message, projectId, missing = [], onRetry = null }) {
  const backTo = projectId
    ? `/RoomDesigner?projectId=${encodeURIComponent(projectId)}`
    : "/Projects";
  return (
    <div
      data-technical-report-readiness="blocked"
      style={{ minHeight: "70vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: COLORS.bg, fontFamily: FONT_BODY }}
    >
      <div style={{ width: "100%", maxWidth: 620, padding: "28px 32px", borderRadius: 10, border: "1px solid #E6E4DD", background: "#FFFFFF" }}>
        <div style={{ fontSize: 20, fontWeight: 700, color: COLORS.primary }}>{title}</div>
        <div style={{ marginTop: 10, fontSize: 13, lineHeight: 1.55, color: COLORS.body }}>{message}</div>
        {missing.length > 0 && (
          <div style={{ marginTop: 14, fontSize: 12, lineHeight: 1.6, color: COLORS.muted }}>
            Missing results: {missing.join(", ")}.
          </div>
        )}
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 20 }}>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            style={{ padding: "9px 16px", borderRadius: 6, border: 0, background: COLORS.primary, color: "#FFFFFF", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: FONT_BODY }}
          >
            Retry
          </button>
        )}
        <Link
          to={backTo}
          style={{ display: "inline-block", padding: "9px 16px", borderRadius: 6, background: onRetry ? "#FFFFFF" : COLORS.primary, border: onRetry ? `1px solid ${COLORS.primary}` : "none", color: onRetry ? COLORS.primary : "#FFFFFF", textDecoration: "none", fontSize: 13, fontWeight: 700 }}
        >
          Back to Room Designer
        </Link>
        </div>
      </div>
    </div>
  );
}

export default function DesignReviewPage() {
  const app = useAppState();
  const [geometryReadyProjectId, setGeometryReadyProjectId] = useState(null);
  const { projectId: routeProjectId } = useParams();
  const [searchParams] = useSearchParams();
  const activeProjectId = useActiveProjectId();
  const canonicalProject = useCanonicalProject();
  const projectId =
    routeProjectId ||
    searchParams.get("projectId") ||
    searchParams.get("project") ||
    searchParams.get("id") ||
    activeProjectId;

  const [projectDetails, setProjectDetails] = useState(null);
  const [loadingProject, setLoadingProject] = useState(true);

  // The active version is resolved from the loaded Project record — the
  // version-scoped authority and every consumer below read the same identity.
  const canonicalVersionId = String(canonicalProject.projectId || "") === String(projectId || "")
    ? canonicalProject.identity?.activeVersionId || null
    : null;
  // The version this page was ASKED for wins. The Visual Report, the Room
  // Designer and the Project Library all pass the version being viewed, so a
  // review opened for one version can never resolve another version's design.
  // The active version is only the fallback for a page opened without one.
  const requestedVersionId = readRequestedVersionId(searchParams);
  const activeVersionId = resolveReportVersionId({
    requestedVersionId,
    activeVersionId: projectDetails?.active_version_id || canonicalVersionId || null,
  });

  // ── Version-scoped engineering authority (durable first) ────────────────
  // Design Review reads the settled result from the DB Published Engineering
  // Authority for this version, with the same-window handoff overlaid as an
  // optimisation. A direct/cold load no longer depends on browser storage.
  //
  // Declared above the seating memo and the price snapshot below, which both
  // read from it.
  const asdrAuthority = useVersionedEngineeringAuthority(projectId, activeVersionId);
  const asdrData = asdrAuthority.snapshot;

  const priceData = asdrData?.priceData?.showPrices ? asdrData.priceData : null;

  // ── Resolved seating authority ──
  // Same-project Room Designer seats are carried with the canonical result
  // handoff. A direct load (or a project without a usable handoff) falls back
  // to the persisted Project geometry. Never infer seat ownership from whatever
  // AppState happens to contain on this route.
  const resolvedSeatingPositions = useMemo(() => {
    const handoffSeats = Array.isArray(asdrData?.seatingPositions)
      ? asdrData.seatingPositions
      : [];
    const handoffBelongsToCurrentProject =
      String(asdrData?.projectId || "") === String(projectId || "") &&
      handoffSeats.length > 0;
    if (handoffBelongsToCurrentProject) return handoffSeats;

    return Array.isArray(projectDetails?.seating_positions)
      ? projectDetails.seating_positions
      : [];
  }, [asdrData, projectId, projectDetails]);

  // Stage C: Parameter Explorer state (page-level)
  const [paramDetailsOpen, setParamDetailsOpen] = useState(false);
  const [expandedParamKey, setExpandedParamKey] = useState(null);
  const [activeFilter, setActiveFilter] = useState("all");

  // Stage D: Recommendations & Products panel state
  const [recsOpen, setRecsOpen] = useState(false);

  // Fetch full project entity for the summary card
  useEffect(() => {
    if (!projectId) {
      setProjectDetails(null);
      setLoadingProject(false);
      return;
    }
    let cancelled = false;
    // Clear the previous project's record before fetching the next one so its
    // seat geometry cannot render under the new project identity.
    setProjectDetails(null);
    setGeometryReadyProjectId(null);
    setLoadingProject(true);
    readProjectRecord(projectId).then(async (p) => {
      if (cancelled) return;
      if (p) {
        // Merge with the requested ProjectVersion — the version this page was
        // opened for — so per-version design fields come from its design_state,
        // not from the legacy Project position or another version.
        let merged = p;
        const versionId = requestedVersionId || p.active_version_id;
        if (versionId) {
          try {
            const version = await readProjectVersionRecord(versionId);
            if (!cancelled && version) {
              merged = mergeProjectAndVersion(p, version);
            }
          } catch (verErr) {
            console.warn("[DesignReviewPage] Version fetch failed, using project-only:", verErr);
          }
        }
        // Preserve live same-project edits; cold/direct loads use the same
        // hydration path as Room Designer and the PDF report before drawing.
        if (!(activeProjectId === projectId && app?.isProjectHydrationReady === true)) {
          hydrateProjectIntoAppState(merged, app, { ...app, setDolbyPreset: app.setDolbyLayout });
        }
        setGeometryReadyProjectId(merged.id || p.id);
        // Store the MERGED project (Project + active version design_state), not
        // the raw Project entity. Per-version design fields (speakers, subs,
        // seating, room dims, screen, etc.) come from design_state; storing raw
        // p would show stale legacy fields when a version has diverged.
        setProjectDetails(merged || null);
      }
    }).catch(() => {
      if (!cancelled) setProjectDetails(null);
    }).finally(() => {
      if (!cancelled) setLoadingProject(false);
    });
    return () => { cancelled = true; };
    // The requested version is part of the identity this read resolves: a new
    // version in the URL reads that version's record, never the previous one's.
  }, [projectId, requestedVersionId]);

  // Keep the persistent sidebar on the same project-scoped price snapshot,
  // including on a direct/new-tab Design Review load.
  useEffect(() => {
    if (typeof window === "undefined" || !priceData) return;
    if (String(priceData.projectId || "") !== String(projectId || "")) return;
    window.__ROOM_DESIGNER_PRICE__ = priceData;
  }, [priceData, projectId]);

  const engineeringSummary =
    asdrData?.engineeringSummary
      ?? asdrData?.rating?.engineeringSummary
      ?? null;

  // Stage C: Handle Lowest Performance Results row click from Design Overview
  const handleParamClick = useCallback((paramKey) => {
    if (!paramKey) return;
    setParamDetailsOpen(true);
    setActiveFilter("all");
    setExpandedParamKey(paramKey);
  }, []);

  // Stage D: Handle "View Recommendations" click from Design Overview
  const handleShowRecommendations = useCallback(() => {
    setRecsOpen(true);
  }, []);

  const handleExpandParam = useCallback((key) => {
    setExpandedParamKey(key);
  }, []);

  const handleFilterChange = useCallback((filter) => {
    setActiveFilter(filter);
  }, []);

  const reportRestoring = !!projectId && (loadingProject || (!!activeVersionId && asdrAuthority.loading));
  const missingResults = [
    ...(asdrAuthority.reportCompleteness?.missingParameterKeys || []),
    ...(asdrAuthority.reportCompleteness?.incompleteSeatParameterKeys || []),
  ].map((key) => key === "screen" ? "RP23 screen assessment" : String(key).toUpperCase());

  if (reportRestoring) {
    return (
      <ReportReadinessPanel
        title="Still restoring saved report results"
        message="The Technical Report is waiting for the saved engineering and bass authority for this design version. No partial report has been opened or saved."
        projectId={projectId}
      />
    );
  }

  if (!!projectId && (asdrAuthority.readFailed || asdrAuthority.bassRestoreFailed)) {
    return (
      <ReportReadinessPanel
        title="Saved engineering results could not be read"
        message={asdrAuthority.readError || asdrAuthority.bassRestoreError || "The saved engineering results could not be read. Nothing has been treated as missing or uncalculated."}
        projectId={projectId}
        onRetry={asdrAuthority.retry}
      />
    );
  }

  if (!!projectId && (!activeVersionId || !asdrAuthority.reportComplete)) {
    return (
      <ReportReadinessPanel
        title="Technical Report not ready"
        message={!activeVersionId
          ? "This project has no saved design version yet. Continue the design in Room Designer before opening the Technical Report."
          : (asdrAuthority.reportCompleteness?.reason || "The saved engineering assessment is incomplete. Continue the design before opening the Technical Report.")}
        projectId={projectId}
        missing={[...new Set(missingResults)]}
      />
    );
  }

  return (
    <div style={{
      minHeight: "100vh",
      background: COLORS.bg,
      fontFamily: FONT_BODY,
      color: COLORS.body,
    }}>
      {/* ── RP22 Compliance Report header (existing branding) ── */}
      <div style={{
        maxWidth: 920,
        margin: "0 auto",
        padding: "24px 16px 0",
      }}>
        <ReportCover variant="screen" />

        {/* Action bar */}
        <div style={{
          display: "flex",
          justifyContent: "flex-end",
          marginBottom: 16,
        }}>
          <DesignReviewActions projectId={projectId} versionId={activeVersionId} priceData={priceData} />
        </div>

        {/* Project Summary card */}
        {projectDetails ? (
          <ProjectSummaryCard project={projectDetails} />
        ) : (
          !projectId && !loadingProject && (
            <div style={{
              padding: "24px 16px",
              textAlign: "center",
              color: COLORS.muted,
              fontFamily: FONT_BODY,
              fontSize: 13,
            }}>
              No project selected. Open a project from the Room Designer.
            </div>
          )
        )}
      </div>

      {/* ── Four Design Review sections ── */}
      <div style={{
        maxWidth: 920,
        margin: "0 auto",
        padding: "16px 16px 32px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}>
        <CollapsiblePanel
          title="Design Overview"
          icon={<BarChart3 style={{ width: 16, height: 16, color: COLORS.primary }} />}
          defaultOpen={true}
        >
          <DesignOverviewBlock
            engineeringSummary={engineeringSummary}
            recommendations={asdrData?.recommendations}
            onParamClick={handleParamClick}
            onShowRecommendations={handleShowRecommendations}
          />
        </CollapsiblePanel>

        <CollapsiblePanel
          title="Drawings & Geometry"
          icon={<PenTool style={{ width: 16, height: 16, color: COLORS.primary }} />}
        >
          {geometryReadyProjectId === projectId ? (
            <DrawingsBlock asdrData={asdrData} />
          ) : (
            <div role="status">Loading project geometry…</div>
          )}
        </CollapsiblePanel>

        <CollapsiblePanel
          title="Parameter Details"
          icon={<ListChecks style={{ width: 16, height: 16, color: COLORS.primary }} />}
          isOpen={paramDetailsOpen}
          onToggle={() => setParamDetailsOpen(prev => !prev)}
        >
          <ParameterExplorer
            engineeringSummary={engineeringSummary}
            expandedParamKey={expandedParamKey}
            onExpandParam={handleExpandParam}
            activeFilter={activeFilter}
            onFilterChange={handleFilterChange}
            seatingPositions={resolvedSeatingPositions}
          />
        </CollapsiblePanel>

        <CollapsiblePanel
          title="Recommendations & Products"
          icon={<Package style={{ width: 16, height: 16, color: COLORS.primary }} />}
          isOpen={recsOpen}
          onToggle={() => setRecsOpen(prev => !prev)}
        >
          <TechnicalInstalledCalibration
            subwooferInstances={projectDetails?.subwooferInstances || []}
            crossover={projectDetails?.spl_config?.crossover || null}
            roomDims={{
              widthM: projectDetails?.room_width,
              lengthM: projectDetails?.room_length,
              heightM: projectDetails?.room_height,
            }}
          />
          <div style={{ height: 12 }} />
          <RecommendationsBlock asdrData={asdrData} priceData={priceData} />
        </CollapsiblePanel>

        <CollapsiblePanel
          title="Client Summary"
          icon={<Sparkles style={{ width: 16, height: 16, color: COLORS.primary }} />}
        >
          <AiSummaryPanel
            projectId={projectId}
            versionId={activeVersionId}
            publishedSnapshot={asdrData}
            projectDetails={projectDetails}
          />
        </CollapsiblePanel>
      </div>
    </div>
  );
}