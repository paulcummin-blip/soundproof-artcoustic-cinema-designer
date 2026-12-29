import EditingPause from '@/components/roomdesigner/EditingPause';
import {narrativeIsCurrent} from '@/components/report/projectReport/reportNarrativeCurrent';
import useReportFailureMonitoring from '@/components/systemHealth/useReportFailureMonitoring';
import { useMeasurementPreferenceVersion } from '@/components/state/measurementPreferenceStore';
/**
 * RP22ClientReport
 * ----------------
 * Client-facing Visual Report — Page 1: Sound Around the Listener
 * (RP22 Parameter 5 — Spatial resolution)
 *
 * Route: /RP22ClientReport?projectId={projectId}
 *
 * Does NOT mount useRP22AnalysisEngine, useSeatResponses, or RoomVisualisation.
 * Builds one page-local, hydration-gated P5 snapshot using existing production
 * helpers only.
 */

import React, { useCallback, useMemo, useSyncExternalStore } from "react";
import { useReportPhotos } from '@/components/documentWorkflow/ReportPhotoPicker';
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  readPlanDrawingReadiness,
  subscribePlanDrawingReadiness,
} from "@/components/report/projectReport/planDrawingReadiness";
import { useClientReportAuthority } from "@/components/report/client/useClientReportAuthority";
import { useReportPricing } from "@/components/report/client/useReportPricing";
import { resolveDisplayType } from "@/components/models/screen/displayTypeAuthority";
import { selectClientP9Overhead } from "@/components/report/client/selectClientP9Overhead";
import { selectClientP5SeatResults } from "@/components/report/client/selectClientP5SeatResults";
import ClientReportPage from "@/components/report/client/ClientReportPage";
import ClientReportPrintStyles from "@/components/report/client/ClientReportPrintStyles";
import ReportTypographyStyles from "@/components/report/typography/ReportTypographyStyles";
import { useClientReportPdfExport } from "@/components/report/client/useClientReportPdfExport";
import ReportExportProgressPanel from "@/components/report/client/ReportExportProgressPanel";
import useAutoDesignIntent, { AUTO_INTENT } from "@/components/report/projectReport/useAutoDesignIntent";
import { NARRATIVE_NOT_ENABLED_STATUS } from "@/components/report/projectReport/optionalNarrativeAuthority";
import resolveNarrativeNotEnabled from "@/components/report/projectReport/narrativeNotEnabledResolver";
import { resolveSavedDesignContext } from "@/components/adi/designContext/resolveSavedDesignContext";
import useAutoStoreSpeakerDesign from "@/components/report/speakerDesign/useAutoStoreSpeakerDesign";
import ReportLoadingOverlay from "@/components/report/ReportLoadingOverlay";
import TechnicalReportGenerationOverlay from "@/components/report/client/generation/TechnicalReportGenerationOverlay";
import TechnicalReportReadyOverlay from "@/components/report/client/generation/TechnicalReportReadyOverlay";
import useGenerationScreen from "@/components/report/client/generation/useGenerationScreen";
import {
  useConsumedReportActionIntent,
  useReportActionIntent,
} from "@/components/report/reportActionIntent";
import useReportFilenameIdentity from '@/components/report/useReportFilenameIdentity';
// The opening's strengths are no longer a fixed list: ADI selects this design's
// own highlights from the frozen evidence inside useProjectReportPages.
import { selectClientRecommendedSeatingPosition } from "@/components/report/client/selectClientRecommendedSeatingPosition";
import { selectClientBestListeningArea } from "@/components/report/client/selectClientBestListeningArea";
import { selectClientTimbreConsistency } from "@/components/report/client/selectClientTimbreConsistency";
import { selectClientFrontSoundstageDynamicRange } from "@/components/report/client/selectClientFrontSoundstageDynamicRange";
import { selectClientNonScreenDynamicRange } from "@/components/report/client/selectClientNonScreenDynamicRange";
import { selectClientScreenSeating } from "@/components/report/client/selectClientScreenSeating";
import { buildP19RspGraph } from "@/components/report/technical/bassResponseGraphAuthority";
import { useCompletedBassAuthority } from "@/components/room/bass/completedBassResultStore";
import { selectClientBassPerformance } from "@/components/report/client/selectClientBassPerformance";
import { selectClientP2SystemArchitecture } from "@/components/report/client/selectClientP2SystemArchitecture";
import { selectClientPerSeatPerformance } from "@/components/report/client/selectClientPerSeatPerformance";
import { selectClientP7FrontWides } from "@/components/report/client/selectClientP7FrontWides";
import TechnicalReportDocument from "@/components/report/technical/TechnicalReportDocument";
import { LOGO_URL } from "@/components/report/ReportCover";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Download } from "lucide-react";
import ReportStatePanel from "@/components/report/ReportStatePanel";
import { buildReportGateDiagnostics } from "@/components/report/reportGateDiagnostics";
import BackToProposalLink from "@/components/report/BackToProposalLink";
import BackToProjectLibraryLink from "@/components/report/BackToProjectLibraryLink";
import { readRequestedVersionId } from "@/components/report/reportVersionRequest";
import { deriveReportReadiness, REPORT_STATE } from "@/components/report/reportReadinessAuthority";
import { useReportSnapshot } from "@/components/report/useReportSnapshot";
import { useSavedReportFingerprint } from "@/components/report/useSavedReportFingerprint";
import {
  preparingKey,
  preparingElapsedSeconds,
  clearPreparingWindow,
} from "@/components/report/reportPreparingClock";
import useFrozenReportBass from '@/components/report/useFrozenReportBass';
import {
  subscribeIsometricReportReady,
  isometricReportReady,
  clearIsometricReportReadiness,
} from '@/components/report/isometric/isometricReportReadinessStore';
import IsometricReportImage from '@/components/report/isometric/IsometricReportImage';
import IsometricPreparationNotice from '@/components/report/isometric/IsometricPreparationNotice';
import useIsometricPreparation from '@/components/report/isometric/useIsometricPreparation';
import ReportSnapshotBanner from "@/components/report/ReportSnapshotBanner";
import ReportUpdatingNotice from "@/components/report/ReportUpdatingNotice";
import ReportGateDiagnosticsPanel from "@/components/report/ReportGateDiagnosticsPanel";
import {
  REPORT_SNAPSHOT_STATUS,
  buildSnapshotPayload,
  currentSourceFingerprints,
} from "@/components/report/reportSnapshotAuthority";
import { useProjectReportPages } from "@/components/report/projectReport/useProjectReportPages";
import {
  PROJECT_REPORT_TITLE,
  PROJECT_REPORT_SNAPSHOT_TYPE,
  PROJECT_REPORT_DOCUMENT_TYPE,
} from "@/components/report/projectReport/projectReportIdentity";
import { buildProductsSelected, layoutVisibilityFilter } from "@/components/report/reportProductsSelected";
import { systemFormat } from "@/shared/systemFormat";
import { buildSpeakerDesignRows } from "@/components/report/speakerDesign/speakerDesignRows";
import { reportDateLabel } from "@/components/report/reportFirstPageMeta";
import { validateReportExportIntegrity, reportIntegrityMessage } from "@/components/report/reportExportIntegrity";

import { useAuth } from '@/lib/AuthContext';
import { invalidateProjectRead } from '@/components/state/projectReadCache';
import { useEditingControl } from '@/components/roomdesigner/useEditingControl';
import { fetchSharedRecord, isSharedProject } from '@/components/state/sharedProjectStore';
import StoredTechnicalReport from '@/components/report/client/StoredTechnicalReport';
import TranslateReportPanel from '@/components/documentTranslation/TranslateReportPanel';
import { reportSaveNotice } from '@/components/report/reportPreparationRecovery';
import { buildProjectReportTitle } from '@/components/report/reportPdfTitle';

export default function RP22ClientReport() {
  const [params, setParams] = useSearchParams();
  // Capture the selection alongside the creation request. Consuming the action
  // replaces the navigation entry before the generating child mounts.
  const location = useLocation();
  const [selection] = React.useState(() => location.state?.reportPhotos);
  const { intent, consumed } = useConsumedReportActionIntent(params, setParams);
  const [completed, setCompleted] = React.useState(false);
  // REPORT-05A: the verified completion carries the project, version and elapsed time of the
  // attempt that just finished, so the completion screen can state them. Generation is
  // otherwise unmounted exactly as before and the stored report takes over.
  const [completion, setCompletion] = React.useState(null);
  const onStored = useCallback((info) => { setCompleted(true); setCompletion(info || null); }, []);
  const dismissCompletion = useCallback(() => setCompletion(null), []);
  const projectId = params.get('projectId') || params.get('id') || null;
  const versionId = readRequestedVersionId(params);
  const willGenerate = !completed && (intent.autoStore || intent.updateReport || intent.regenerateIntent);
  // Both parties to a protected design need a fresh editing session on this
  // route. Reuse the Designer's account-scoped decision. Reading an issued
  // document never enters the editing flow.
  const { user, isLoadingAuth } = useAuth();
  const generating = consumed && willGenerate && !!projectId;
  const editing = useEditingControl(generating ? projectId : null, {
    designerUser: isLoadingAuth ? null : user ?? null,
    reloadLatest: () => isSharedProject(projectId)
      ? fetchSharedRecord(projectId, { refresh: true })
      : invalidateProjectRead(projectId, versionId),
  });
  if (generating && editing.designerEntry !== 'ordinary') {
    const accessReady = editing.designerEntry === 'controlled' &&
      editing.projectId === projectId && (editing.status === 'editing' || editing.paused) &&
      editing.session && Number.isInteger(editing.fence) && editing.expiresAt > Date.now();
    if (!accessReady) {
      const pending = editing.designerEntry === 'checking' ||
        (editing.designerEntry === 'controlled' && ['acquiring','syncing','verifying'].includes(editing.status));
      return <p role="status" className="p-5 text-sm text-[#555650]">{pending
        ? 'Loading' : <>We couldn’t confirm editing access. <a href="/Projects" className="underline">Return to Projects</a></>}</p>;
    }
  }
  if (!consumed) return <p role="status">Loading</p>;
  if (completed || !(intent.autoStore || intent.updateReport || intent.regenerateIntent || intent.translate)) {
    return <>
      <StoredTechnicalReport key={projectId + ':' + versionId} projectId={projectId} requestedVersionId={versionId} downloadOnOpen={intent.exportPdf} />
      {completion && <TechnicalReportReadyOverlay completion={completion} onView={dismissCompletion} />}
    </>;
  }
  return <>
    {editing.paused && <EditingPause control={editing} />}
    <GenerateClientReport reportIntent={intent} onStored={onStored} selection={selection} />
  </>;
}

export { GenerateClientReport as TmpGenerateClientReport }; // TEMP REPORT-05B.1 probe
function GenerateClientReport({ reportIntent, onStored, selection }) {
  useMeasurementPreferenceVersion(); // restate dimensions if the account's units arrive after the page
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const projectId = useMemo(
    () =>
      searchParams.get("projectId") ||
      searchParams.get("id") ||
      null,
    [searchParams]
  );

  // The version this report was opened FOR. The Project Library's report row
  // passes it explicitly; a page opened without one states the project's active
  // version. The loaded Room Designer version is never consulted — that is what
  // opened the wrong version's report.
  const requestedVersionId = useMemo(() => readRequestedVersionId(searchParams), [searchParams]);

  // VIEW vs UPDATE vs GENERATE.
  //
  // VIEW: a saved report's OWN engineering fingerprint is resolved first: while a
  // saved Technical Report exists this page renders from that exact immutable
  // publication, so a later design change can mark it Update Needed but can never
  // alter it.
  //
  // UPDATE: when the URL carries updateReport=1 the page switches to the
  // version's CURRENT durable engineering publication. A saved report whose
  // pinned publication is no longer present (e.g. the version's
  // engineering_publications map has moved on) would otherwise load no summary
  // and the readiness gate would block the very regeneration the user asked
  // for. The current publication is the one persist() already saves against, so
  // this only unblocks the generation path — it never substitutes newer
  // calculations into a report that is merely being viewed.
  //
  // GENERATE: no saved report means the current version authority, which is
  // generation mode.
  const updateRequested = reportIntent.updateReport === true;
  const savedReport = useSavedReportFingerprint({
    projectId,
    requestedVersionId,
    reportType: PROJECT_REPORT_SNAPSHOT_TYPE,
  });
  const authority = useClientReportAuthority(projectId, requestedVersionId, {
    savedEngineeringFingerprint: updateRequested ? null : savedReport.fingerprint,
    savedSnapshot: savedReport.saved,
  });
  // The P19 evidence graph reads the same saved completed bass contract the
  // Room Designer and the Technical Report read. Nothing is recalculated, and
  // when the saved post-EQ RSP curve and target are unavailable the P19 page
  // states that plainly instead of drawing an unrelated curve.
  const completedBassAuthority = useFrozenReportBass(projectId, authority.versionId, authority.publication);
  // Isometric report render readiness gate — the WebGL image must finish
  // before the PDF export may run. Same lightweight store the Technical Report
  // reads, so both export paths wait for the same deterministic image.
  const isometricReadinessKey = (projectId && authority.versionId)
    ? `${projectId}::${authority.versionId}`
    : null;
  const isometricReportImageReady = useSyncExternalStore(
    subscribeIsometricReportReady,
    () => isometricReportReady(isometricReadinessKey),
    () => false,
  );
  // Bounded illustration preparation: it always resolves to ready, recovering
  // automatically, or a failure with one Retry image action. A failure is reported
  // to System Health once, as report illustration preparation, and never blocks
  // the saved report, the verified engineering or the registered Speaker Design.
  // `illustrationActive` is declared with the readiness below, once it is known.
  const [illustrationActive, setIllustrationActive] = React.useState(false);
  const illustration = useIsometricPreparation({
    readinessKey: isometricReadinessKey,
    active: illustrationActive,
    projectId,
    versionId: authority.versionId || null,
  });
  const isometricCaptureFailed = illustration.failed;
  const handleRetryIsometric = illustration.retry;
  // Clear isometric readiness when the project or version changes, so a stale
  // image from a previous project is never reused.
  React.useEffect(() => {
    return () => { clearIsometricReportReadiness(); };
  }, [isometricReadinessKey]);
  const engineeringSummary = authority.engineeringSummary || null;
  const p19SeatAuthority = engineeringSummary?.p19SeatAuthority || null;
  const appState = authority.reportApp;
  const p12Mode = engineeringSummary?.roomResultsByParameter?.[12]?.targetBasis || "minimum";
  const p13Mode = engineeringSummary?.roomResultsByParameter?.[13]?.targetBasis || "minimum";
  const {
    hydrating,
    projectDetails,
    p5Snapshot,
    p9Snapshot,
    roomDims,
    screen,
    screenFrontPlaneM,
    screenWidthM,
    rsp,
    rspSourceLabel,
    seatingPositions,
    placedSpeakers,
    subwooferInstances,
    analysisResult,
    allSeatSplMetrics,
    versionNumber,
    versionName,
  } = authority;

  // The report's priced schedule is recomputed from the FROZEN product
  // selection (the publication's placed speakers, subwoofers and acoustic
  // treatment) against the CURRENT Product Master — the same engine the Room
  // Designer prices with. A price added after publication no longer leaves a
  // stale "price not set" blocker, and the report and the Room Designer make
  // one consistent pricing decision. The product selection stays frozen; only
  // the price lookup is current.
  const reportPricing = useReportPricing({
    appState,
    placedSpeakers,
    projectId,
    frozenPriceData: authority.authoritySnapshot?.priceData || null,
  });
  // The report content reads appState.reportPriceData for the priced schedule
  // (e.g. the acoustic treatment quantity). Override it with the recomputed
  // schedule so the content and the readiness verdict share one price source.
  const effectiveAppState = useMemo(
    () => ({ ...appState, reportPriceData: reportPricing.priceSummary }),
    [appState, reportPricing.priceSummary],
  );

  // The report's canonical readiness state is derived below, once the
  // published bass authority has resolved. One state governs the whole report.

  // ── P19 evidence graph ──
  // The corrected (post-EQ) response at the RSP against the target, built from
  // the saved completed bass contract through the shared P19 graph authority —
  // the same evidence the Technical Report's P19 page draws.
  const p19Graph = useMemo(() => buildP19RspGraph({
    contract: completedBassAuthority?.contract || null,
    authoritative: completedBassAuthority?.authoritative === true,
    roomDims,
  }), [completedBassAuthority?.contract, completedBassAuthority?.authoritative, roomDims]);

  // ── Export integrity ────────────────────────────────────────────────────
  // Content-based validation: the PDF must contain actual engineering evidence,
  // not merely the correct number of pages. This check runs before the export
  // button is enabled and again immediately before PDF generation, so an
  // incomplete report can never export. It never fabricates missing results and
  // never substitutes old evidence — it only reports what is present.
  // Design assumptions (P15/P21) are deliberately absent from the client-facing
  // report: they are engineering caveats and remain in the Technical Report.

  // PASSIVE CONSUMER: the Visual Report reads the exact coverage result
  // published by the Room Designer's canonical engineering summary.
  const coverageResult = engineeringSummary?.project?.coverage || null;
  const coverageSentence = coverageResult?.statement || null;

  // ── RP23 Screen Size / Seating (uses existing RP23 viewing-angle authority) ──
  const screenSeating = useMemo(() => {
    if (hydrating || !engineeringSummary || !Array.isArray(seatingPositions) || !screenWidthM) {
      return { seats: [], zones: [], hasAny: false, explanation: "" };
    }
    return selectClientScreenSeating({
      seatingPositions,
      screenFrontPlaneM,
      screenWidthM,
      aspectRatio: screen?.aspectRatio,
      engineeringSummary,
      // The design's own display authority, so the page is named and presented for
      // the display it actually documents.
      displayType: resolveDisplayType(projectDetails),
    });
  }, [hydrating, engineeringSummary, seatingPositions, screenFrontPlaneM, screenWidthM, screen?.aspectRatio, projectDetails]);

  // ── Best Listening Area — passive read from the canonical summary ──
  const bestListeningArea = useMemo(() => {
    if (hydrating || !engineeringSummary || !Array.isArray(seatingPositions)) {
      return { seats: [], rsp: null, counts: {}, hasAny: false, hasPrimary: false, explanation: "" };
    }
    return selectClientBestListeningArea({
      engineeringSummary,
      seatingPositions,
      rsp,
    });
  }, [hydrating, engineeringSummary, seatingPositions, rsp]);

  // ── Timbre Consistency — passive read from the canonical summary ──
  const timbreConsistency = useMemo(() => {
    if (hydrating || !engineeringSummary || !Array.isArray(seatingPositions)) {
      return { seats: [], counts: {}, hasAnyValidResult: false };
    }
    return selectClientTimbreConsistency({
      engineeringSummary,
      seatingPositions,
    });
  }, [hydrating, engineeringSummary, seatingPositions]);

  // ── P9 Overhead — passive read from the canonical summary ──
  const p9Overhead = useMemo(() => {
    if (hydrating || !engineeringSummary || !Array.isArray(seatingPositions)) {
      return { seats: [], counts: {}, hasAnyValidResult: false, summary: "" };
    }
    return selectClientP9Overhead({ engineeringSummary, seatingPositions });
  }, [hydrating, engineeringSummary, seatingPositions]);

  // ── P5 seat results — P5 is assessed at every seating position, so the
  // RSP-centred drawing is paired with the published per-seat result map.
  const p5SeatResults = useMemo(() => {
    if (hydrating || !engineeringSummary || !Array.isArray(seatingPositions)) return null;
    return selectClientP5SeatResults({ engineeringSummary, seatingPositions });
  }, [hydrating, engineeringSummary, seatingPositions]);

  // ── P2 System Architecture — passive read from the canonical summary ──
  const p2SystemArchitecture = useMemo(() => {
    if (hydrating || !engineeringSummary || !Array.isArray(placedSpeakers)) return null;
    return selectClientP2SystemArchitecture(engineeringSummary, placedSpeakers, subwooferInstances);
  }, [hydrating, engineeringSummary, placedSpeakers, subwooferInstances]);

  // ── P7 Front Wides — passive read from the canonical summary ──
  const p7FrontWides = useMemo(() => {
    if (hydrating || !engineeringSummary || !Array.isArray(placedSpeakers) || !rsp) return null;
    return selectClientP7FrontWides(engineeringSummary, placedSpeakers, rsp, analysisResult, roomDims);
  }, [hydrating, engineeringSummary, placedSpeakers, rsp, analysisResult, roomDims]);

  // ── Recommended seating position — passive P1 authority read ──
  const recommendedSeatingPosition = useMemo(() => {
    if (hydrating || !engineeringSummary || !Array.isArray(seatingPositions)) {
      return { seats: [], rsp: null, hasAny: false };
    }
    return selectClientRecommendedSeatingPosition({
      engineeringSummary,
      seatingPositions,
      rsp,
    });
  }, [hydrating, engineeringSummary, seatingPositions, rsp]);

  // P12 presentation reads the published value and published level directly.
  const frontSoundstage = useMemo(() => {
    if (hydrating || !engineeringSummary || !Array.isArray(seatingPositions)) {
      return { seats: [], rsp: null, fl: null, fc: null, fr: null, minimum: null, level: null, hasAny: false };
    }
    return selectClientFrontSoundstageDynamicRange({
      analysisResult,
      engineeringSummary,
      allSeatSplMetrics,
      seatingPositions,
      rsp,
      p12Mode,
    });
  }, [hydrating, analysisResult, engineeringSummary, allSeatSplMetrics, seatingPositions, rsp, p12Mode]);

  // P13 presentation reads the published value and published level directly.
  const nonScreenSoundstage = useMemo(() => {
    if (hydrating || !engineeringSummary || !Array.isArray(seatingPositions)) {
      return { seats: [], rsp: null, speakerSplValues: [], minimum: null, level: null, hasAny: false };
    }
    return selectClientNonScreenDynamicRange({
      analysisResult,
      engineeringSummary,
      allSeatSplMetrics,
      seatingPositions,
      rsp,
      p13Mode,
    });
  }, [hydrating, analysisResult, engineeringSummary, allSeatSplMetrics, seatingPositions, rsp, p13Mode]);

  const hasSeatingPosition = recommendedSeatingPosition.hasAny && !!rsp;

  // ── Bass Performance (P14/P18/P19/P20) — current applied design ──
  // Passive read from the canonical summary. The Visual Report never reads raw
  // contract grades, so P19/P20 cannot diverge from the app or other reports.
  const bassPerformance = useMemo(() => {
    if (hydrating || !engineeringSummary) return null;
    return selectClientBassPerformance(engineeringSummary, seatingPositions);
  }, [hydrating, engineeringSummary, seatingPositions]);

  // ── Per-Seat Performance — the seat pop-up, laid out as the seating plan ──
  // One compact card per assessed seat, carrying the published RP22/RP23 levels
  // read through the pop-up's own presenters. P19 is deliberately absent: it is
  // assessed at the reference seating position only, never seat by seat.
  const perSeatPerformance = useMemo(() => {
    if (hydrating || !engineeringSummary || !Array.isArray(seatingPositions)) {
      return { hasAny: false, rows: [] };
    }
    return selectClientPerSeatPerformance({
      engineeringSummary,
      seatingPositions,
      bassPerformance,
      rsp,
    });
  }, [hydrating, engineeringSummary, seatingPositions, bassPerformance, rsp]);

  // Published geometry/system context for the ADI Design Summary. Read from
  // the saved project, so ADI receives the same inputs here as everywhere else.
  const reportGeometry = useMemo(() => {
    const lengthM = Number(roomDims?.lengthM) || 0;
    const seatYs = (Array.isArray(seatingPositions) ? seatingPositions : [])
      .map((seat) => Number(seat?.y ?? seat?.position?.y))
      .filter((value) => Number.isFinite(value));
    return {
      roomDims: {
        widthM: Number(roomDims?.widthM) || 0,
        lengthM,
        heightM: Number(roomDims?.heightM) || 0,
      },
      rearWallDistanceM: lengthM > 0 && seatYs.length > 0
        ? Math.max(0, lengthM - Math.max(...seatYs))
        : null,
    };
  }, [roomDims, seatingPositions]);

  const reportSystem = useMemo(() => ({
    subwooferCount: (Array.isArray(subwooferInstances) ? subwooferInstances : [])
      .filter((sub) => sub && sub.enabled !== false).length,
  }), [subwooferInstances]);

  // The design's client-facing system format, resolved ONCE for this report from
  // the one shared format authority: bed channels . ACTIVE subwoofers . overhead
  // channels. Every page of the document states this one value, so the fact sheet,
  // the opening statements and the system page can never disagree. The canonical
  // Dolby/codec identity and the published engineering authority are untouched.
  const reportSystemFormat = useMemo(() => systemFormat({
    layout: appState?.dolbyLayout,
    subwooferInstances,
    frontSubsCfg: appState?.frontSubsCfg,
    rearSubsCfg: appState?.rearSubsCfg,
  }), [appState?.dolbyLayout, subwooferInstances, appState?.frontSubsCfg, appState?.rearSubsCfg]);

  // The document's closing About Sound Proof page is the Technical Report's own,
  // mounted with the Technical pages below: the consolidated report states About
  // Sound Proof exactly once.

  // The page list is the consolidated document: the two front pages, then the
  // Visual Report's own pages in their existing order. The Technical Report's
  // pages follow them, mounted by this page — see the render below. No competing
  // page order or heading logic exists here.

  // ── Canonical report state ──────────────────────────────────────────────
  // One authority decides whether this report is Not Ready, Preparing, Ready
  // or Failed. PDF export is enabled only in the Ready state, and Preparing is
  // bounded: it always resolves to a definite state instead of waiting
  // indefinitely.
  // The wait is measured on the session's preparing clock for this project
  // version, not on a counter that a re-render or a remount would restart. A
  // report that cannot be prepared therefore always reaches Not Ready instead of
  // waiting indefinitely.
  const preparingWindowKey = preparingKey(projectId, requestedVersionId);
  const [stateSeconds, setStateSeconds] = React.useState(0);

  React.useEffect(() => {
    const tick = () => setStateSeconds(preparingElapsedSeconds(preparingWindowKey));
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [preparingWindowKey]);

  const priceSummary = reportPricing.priceSummary;
  // Pricing is only reported as incomplete when the CURRENT Product Master
  // genuinely has no price for a selected product. While the Product Master
  // loads, pricing is unknown — never a transient false blocker from an empty
  // price map. A genuine missing price names the product (see pricingMissingItem).
  const pricingStatus = reportPricing.pricingStatus;

  const derivedReadiness = deriveReportReadiness({
    // A saved report is never rendered from the current authority while its own
    // recorded fingerprint is still being resolved.
    hydrating: hydrating || !savedReport.resolved,
    roomDims,
    placedSpeakers,
    engineeringSummary,
    bassPerformance,
    assessment: { reportComplete:authority.reportComplete, status:authority.publicationGate?.status,
      reason:authority.reportCompleteness?.reason, missing:authority.publicationGate?.missing },
    pricingStatus,
    pricingMissingItem: reportPricing.pricingMissingItem,
    elapsedSeconds: stateSeconds,
  });
  // ── THE TWO NOT-READY STATES ARE DISTINCT ────────────────────────────────
  // An incomplete assessment and a stale publication are different problems and
  // must never be labelled as each other. Staleness is the authority's own
  // determination — the saved publication exists but its bass fingerprint no
  // longer matches the current version. Incompleteness is the real absence of
  // assessment items. Each state states its own body, label and action, so the
  // card can never describe two different problems at once.
  const incompleteAssessmentKeys = [...new Set([
    ...(authority.reportCompleteness?.missingParameterKeys || []),
    ...(authority.reportCompleteness?.incompleteSeatParameterKeys || []),
  ])];
  const gateStatus = authority.publicationGate?.status || null;
  // The assessment itself is genuinely incomplete: items are missing, or the
  // authority says the assessment is not there at all.
  const assessmentIncomplete = incompleteAssessmentKeys.length > 0
    || gateStatus === "assessment_incomplete"
    || gateStatus === "assessment_missing";
  // A stale publication: stated by the gate pointer, or by the authority's own
  // stale-publication reason.
  const publicationStale = gateStatus === "stale_pointer"
    || authority.reportCompleteness?.bassAuthorityOutOfDate === true
    || /publication is stale/i.test(authority.reportCompleteness?.reason || "");

  const STALE_PUBLICATION_BODY = "The saved engineering publication is stale. The bass fingerprint no longer matches the current version.";
  const INCOMPLETE_ASSESSMENT_BODY = "The current assessment is incomplete. Complete the missing items before creating the Technical Report.";
  const PUBLISH_CURRENT_ASSESSMENT_ACTION = "Update the Technical Report to publish the current assessment and refresh the report evidence.";
  const COMPLETE_ASSESSMENT_ACTION = "Complete the missing assessment items in Room Designer, then create the Technical Report.";

  // Missing keys during hydration are unknown, not unfinished calculations.
  // A missing historical publication is a publication problem even when its
  // absent summary makes the completeness reader list every parameter.
  const readinessBase = hydrating || !savedReport.resolved
    ? derivedReadiness
    : assessmentIncomplete && !publicationStale
    ? {
        ...derivedReadiness,
        state: REPORT_STATE.NOT_READY,
        missing: [
          { key: "engineering_assessment", label: "Saved assessment incomplete" },
          ...incompleteAssessmentKeys.map((key) => ({
            key,
            label: key.toUpperCase(),
            action: "Complete this parameter in Room Designer.",
          })),
        ],
        nextAction: COMPLETE_ASSESSMENT_ACTION,
        reason: INCOMPLETE_ASSESSMENT_BODY,
        canExport: false,
      }
    : publicationStale
      ? {
          ...derivedReadiness,
          state: REPORT_STATE.NOT_READY,
          // A complete assessment needs saving, not repairing: the missing item is
          // the stale publication itself, and the body already says why.
          missing: [{ key: "engineering_publication", label: "Saved publication stale" }],
          nextAction: PUBLISH_CURRENT_ASSESSMENT_ACTION,
          reason: STALE_PUBLICATION_BODY,
          canExport: false,
        }
      : derivedReadiness;

  // The design version this report belongs to. One object states it on the
  // first page and in the exported filename, so the two can never disagree.
  const reportVersion = useMemo(
    () => ({ number: versionNumber, name: versionName }),
    [versionNumber, versionName]
  );

  // The report's own date — the project's report date, read from the same shared
  // builder the first-page meta line uses, so the cover's Date row and the
  // masthead can never disagree, and neither moves when the report is reopened.
  const reportOnDate = useMemo(() => reportDateLabel(projectDetails), [projectDetails]);

  // ── Systems / Products Selected — the equipment schedule ────────────────
  // The report's own canonical product derivation (the same rows the Technical
  // Report and the frozen Engineering Snapshot state), so the consolidated
  // report cannot name a different package from the one the design was specified
  // and priced from.
  const productsSelected = useMemo(
    () => buildProductsSelected({
      placedSpeakers,
      frontSubsCfg: appState?.frontSubsCfg,
      rearSubsCfg: appState?.rearSubsCfg,
      subwooferInstances,
      acousticTreatmentEnabled: appState?.acousticTreatmentEnabled === true,
      selectedAbfuserQty: Number(appState?.selectedAbfuserQty) || 0,
      isVisible: appState?.getSpeakerVisibility,
    }),
    [
      placedSpeakers,
      appState?.frontSubsCfg,
      appState?.rearSubsCfg,
      subwooferInstances,
      appState?.acousticTreatmentEnabled,
      appState?.selectedAbfuserQty,
      appState?.getSpeakerVisibility,
    ]
  );

  // ── The Technical Report's composition ────────────────────────────────────
  // The automatic ADI Project Summary. Mounted before the page composition so
  // its status is available to the Project Summary page (failure card + Retry)
  // and to the export gate. One generation, no separate editorial pass.
  // Design Intent generation is restricted to explicit Update Report or first
  // generation. Ordinary viewing of a saved report never triggers generation
  // or modifies the saved snapshot's payload.
  // Design Intent generation is enabled for first generation, explicit Update
  // Report, and the Create New path (regenerateIntent). The last case carries
  // an existing saved report, so without this flag the forced regeneration
  // would be gated off and the designer's new explanations would never reach
  // the writer.
  // An explicit update replaces stale frozen evidence first. The confirmed
  // snapshot save republishes savedReport and enables one writer invocation.
  // The writer also checks the stored status, even when fingerprints agree.
  const refreshingEvidence = updateRequested && (savedReport.saved?.status === REPORT_SNAPSHOT_STATUS.STALE || !savedReport.resolved || !!savedReport.error ||
    (savedReport.saved && !savedReport.presentationOnlyMove && savedReport.currentFingerprint &&
      savedReport.saved.source_fingerprints?.engineeringFingerprint !== savedReport.currentFingerprint));
  // Opened to translate: the saved report is read, and nothing is generated or saved.
  const translating = reportIntent.translate && !reportIntent.autoStore && !updateRequested && !reportIntent.regenerateIntent;
  const autoIntentEnabled = !translating && !refreshingEvidence && authority.geometryVerified &&
    (updateRequested || !savedReport.saved || reportIntent.regenerateIntent);
  // The pre-generation context review for the auto-generation flow. Before the
  // first Design Intent is generated, ADI asks the designer about design
  // decisions whose reasons the engineering evidence does not establish.
  // When the designer arrives from the Document Workflow panel, skip
  // exclusions from that panel's review are carried via the URL so the
  // designer does not see the dialog twice and skipped answers are excluded
  // from this generation only.
  const urlSkipCtx = React.useMemo(() => {
    try {
      const raw = new URLSearchParams(window.location.search).get('skipCtx');
      if (!raw) return [];
      return raw.split(',').map((id) => id.trim()).filter(Boolean);
    } catch { return []; }
  }, []);
  const urlContextRevision = React.useMemo(() => new URLSearchParams(window.location.search).get('ctxRev'), []);
  const onBeforeGenerateCallback = React.useCallback(async () => {
    // The saved context revision read when the report was requested is carried
    // in the URL. Otherwise read what is saved for this version now. No
    // questions are ever asked.
    if (urlContextRevision) return { skippedQuestionIds: urlSkipCtx, contextRevision: urlContextRevision };
    return resolveSavedDesignContext({ projectId, versionId: authority.versionId });
  }, [projectId, authority.versionId, urlSkipCtx, urlContextRevision]);
  const { status: autoIntentStatus, reason: autoIntentReason, retry: retryAutoIntent, verifiedCurrent: autoIntentVerified } = useAutoDesignIntent({
    projectId,
    versionId: authority.versionId,
    enabled: autoIntentEnabled,
    onBeforeGenerate: onBeforeGenerateCallback,
    forceRegenerate: reportIntent.regenerateIntent,
    reportReady: readinessBase.state === REPORT_STATE.READY,
  });
  // The Astra narrative is optional when the writer is simply not enabled for this
  // login: nothing was attempted, and the report's own deterministic summary stands.
  // Every other refusal or failure keeps blocking the report as before.
  //
  // The optional state is recognised two ways so a fresh-session reopen (localStorage
  // cleared) still opens a writer-disabled report:
  //   1. the current generation's writer_flag_off refusal (live status)
  //   2. a `narrative_not_enabled` marker the report carries on its saved snapshot,
  //      written when it was first issued without narrative
  // A genuine writer failure never carries the marker, so it stays fail-closed.
  const savedNarrativeAccepted = narrativeIsCurrent(savedReport.saved);
  const narrativeNotEnabled = resolveNarrativeNotEnabled({
    autoIntentStatus,
    autoIntentReason,
    savedSnapshot: savedReport.saved,
    savedNarrativeAccepted,
    regenerateIntent: reportIntent.regenerateIntent,
    updateReport: reportIntent.updateReport,
    autoStore: reportIntent.autoStore,
  });
  const summaryIntentStatus = narrativeNotEnabled ? NARRATIVE_NOT_ENABLED_STATUS : autoIntentStatus;

  // The page CONTENT is assembled by the report's own composition hook; the
  // composition authority (projectReportRegistry) owns the document — the section
  // order, each page's heading and continuation state, and the P1–P21 inclusion
  // rule. No competing page order or heading logic exists here.
  const photos = useReportPhotos(projectId, authority.versionId, selection);
  const basePages = useProjectReportPages({
    hydrating,
    engineeringSummary,
    projectDetails,
    reportVersion,
    reportOnDate,
    productsSelected,
    p5Snapshot,
    p5SeatResults,
    p9Snapshot,
    p9Overhead,
    bestListeningArea,
    timbreConsistency,
    frontSoundstage,
    nonScreenSoundstage,
    screenSeating,
    p2SystemArchitecture,
    p7FrontWides,
    hasSeatingPosition,
    recommendedSeatingPosition,
    bassPerformance,
    perSeatPerformance,
    roomDims,
    screen,
    screenFrontPlaneM,
    screenWidthM,
    rsp,
    rspSourceLabel,
    seatingPositions,
    placedSpeakers,
    subwooferInstances,
    systemFormat: reportSystemFormat,
    p19Graph,
    coverageSentence,
    reportGeometry,
    reportSystem,
    appState: effectiveAppState,
    projectId,
    versionId: authority.versionId || null,
    autoIntentStatus: summaryIntentStatus,
    autoIntentReason,
    onRetryAutoIntent: retryAutoIntent,
    onReturnToProject: () => navigate(`/RoomDesigner?projectId=${projectId}`),
  });

  // ── Export integrity ────────────────────────────────────────────────────
  // Content-based validation: the PDF must contain actual engineering evidence,
  // not merely the correct number of pages. This check runs before the export
  // button is enabled and again immediately before PDF generation, so an
  // incomplete report can never export. It never fabricates missing results and
  // never substitutes old evidence — it only reports what is present.
  const reportShowDesignRating = authority.authoritySnapshot?.showAsdr !== false;
  const orderedPages = useMemo(() => basePages.length && photos.pages?.length
    ? [...basePages, ...photos.pages] : basePages, [basePages, photos.pages]);
  const pageIntegrity = useMemo(() => validateReportExportIntegrity({
    publication: authority.publication,
    engineeringSummary,
    completedBassAuthority,
    p19Graph,
    showDesignRating: reportShowDesignRating,
    isometricReportImageReady,
    pageCount: orderedPages.length,
  }), [authority.publication, engineeringSummary, completedBassAuthority, p19Graph, reportShowDesignRating, isometricReportImageReady, orderedPages.length]);

  const geometryMessage = "The saved room and seats could not be matched to this assessment. Check the design before issuing a new PDF.";
  const exportIntegrity = authority.geometryVerified ? pageIntegrity : { ready:false, issues:[geometryMessage] };

  // The Technical plan drawings (room plan, dimensioned room plan, speaker
  // position plan) are captured by the embedded Technical Report once its pages
  // are ready. The export waits for them: a report exported before they exist
  // would print without them.
  const planDrawings = useSyncExternalStore(
    subscribePlanDrawingReadiness,
    readPlanDrawingReadiness,
    readPlanDrawingReadiness,
  );

  // The version's Current Speaker Design, read from the SAME frozen design state
  // this report was built from and through the same product authority the Current
  // Speaker Design panel uses — the same visibility rule, the same model names,
  // the same dual-centre cabinet rule and the same subwoofer derivation. Exporting
  // this report exports this schedule with it, against this same version. Nothing
  // here changes the design, the layout or any count.
  const speakerDesignCompanion = useMemo(() => ({
    layout: appState?.dolbyLayout || null,
    groups: buildSpeakerDesignRows({
      placedSpeakers,
      frontSubsCfg: appState?.frontSubsCfg || null,
      rearSubsCfg: appState?.rearSubsCfg || null,
      subwooferInstances,
      // The frozen version's own display identity and screen construction, with
      // the report's canonical screen front plane, so the front stage's placement
      // note is stated from the design's real geometry and never from a generic
      // description of a screen.
      screen: {
        ...(appState?.screen || {}),
        screenFrontPlaneM: screenFrontPlaneM ?? appState?.screen?.screenFrontPlaneM ?? null,
      },
      isVisible: appState?.getSpeakerVisibility
        || layoutVisibilityFilter(appState?.dolbyLayout, appState?.sevenBedLayoutType),
      // The designer's own acoustic treatment selection — the SAME inputs the
      // pricing engine and the report's Products Selected block read — so the
      // Abfuser row states the same quantity the System summary prices.
      acousticTreatmentEnabled: appState?.acousticTreatmentEnabled === true,
      selectedAbfuserQty: Number(appState?.selectedAbfuserQty) || 0,
    }).groups,
  }), [
    placedSpeakers,
    subwooferInstances,
    appState?.frontSubsCfg,
    appState?.rearSubsCfg,
    appState?.screen,
    screenFrontPlaneM,
    appState?.getSpeakerVisibility,
    appState?.dolbyLayout,
    appState?.sevenBedLayoutType,
    appState?.acousticTreatmentEnabled,
    appState?.selectedAbfuserQty,
  ]);

  const filenameIdentity = useReportFilenameIdentity(projectDetails);
  // Exporting this report also stores the issued PDF in the project library.
  // The source identity is resolved at export time, in the background.
  const issuedDocument = {
    projectId,
    versionId: authority.versionId || null,
    accountId: projectDetails?.account_id || null,
    documentType: PROJECT_REPORT_DOCUMENT_TYPE,
    issueFingerprint: authority.publication?.engineering_fingerprint || null,
    requireDesignRating: reportShowDesignRating && !!engineeringSummary?.project?.rating,
    activeCabinets: authority.publication?.report_snapshot?.report_project?.subwooferInstances
      ?.filter(sub => sub && sub.enabled !== false).length || 0,
    title: PROJECT_REPORT_TITLE,
    resolveSource: () => ({
      versionId: authority.versionId || null,
      selectedVersionIds: authority.versionId ? [authority.versionId] : [],
      sourceRecordId: reportSnapshot.saved?.id || null,
      sourceFingerprints: snapshotFingerprints,
      sourceStatusAtExport: reportSnapshot.status === REPORT_SNAPSHOT_STATUS.STALE
        ? 'source_changed'
        : 'current',
    }),
  };
  const { exporting, progressStore, error: exportError, handleExport: rawHandleExport, publication, retryMissing } = useClientReportPdfExport({
    activePageCount: !photos.failed && !photos.pending && authority.geometryVerified && readinessBase.state === REPORT_STATE.READY && filenameIdentity.ready ? orderedPages.length : 0,
    // The project name is read from the authoritative Project record, like every
    // other identity segment: the filename never depends on the report's frozen
    // presentation object, which does not carry the project's identity fields.
    projectName: filenameIdentity.projectName || projectDetails?.name,
    versionNumber,
    versionName,
    // The exported filename names every populated project identity field —
    // dealer, project name, client name and reference — so the file identifies
    // itself out of context.
    dealerName: filenameIdentity.dealerName,
    clientName: filenameIdentity.clientName,
    projectReference: filenameIdentity.projectReference,
    issuedDocument,
    // The report's companion document: the same version's Current Speaker Design,
    // created and stored in the Library when this report is exported, so the
    // designer never has to remember a second PDF button.
    speakerDesignCompanion,
  });

  // A failed export resolves the report to the canonical Failed state.
  const issueGeometryBlocked = !authority.geometryVerified && !authority.hydrating && !hydrating && savedReport.resolved &&
    !!authority.publication && (reportIntent.exportPdf || reportIntent.autoStore || reportIntent.regenerateIntent || updateRequested);
  const authorityReadFailed = issueGeometryBlocked || authority.readFailed || authority.bassRestoreFailed || !!savedReport.error;
  const readiness = photos.failed
    ? { state: REPORT_STATE.FAILED, missing: [], canExport: false, reason: 'A selected project photograph could not be loaded.', nextAction: 'Return to Documents & Assets and choose the photographs again.' }
    : authorityReadFailed
    ? {
        state: REPORT_STATE.FAILED,
        missing: [],
        nextAction: "Retry the saved engineering read, or return to the project.",
        reason: issueGeometryBlocked ? geometryMessage : savedReport.error || authority.readError || "Saved engineering results could not be read.",
        canExport: false,
      }
    // A stored, verified Technical Report is never presented as a failed report:
    // a companion document's own failure is named, and recovered, on its card.
    : exportError && publication.reportStored !== true
      ? {
          state: REPORT_STATE.FAILED,
          missing: [],
          nextAction: "Retry the report, or return to the project.",
          reason: exportError,
          canExport: false,
        }
      : readinessBase;

  const reportReady = readiness.state === REPORT_STATE.READY;
  // The illustration is prepared as soon as the report data is ready: the clock that
  // bounds it starts then.
  React.useEffect(() => { setIllustrationActive(reportReady); }, [reportReady]);
  // ── Unified report loading overlay ──────────────────────────────────────
  // One continuous loading experience replaces the detailed preparation
  // checklist and the separate late ADI banner. The report stays hidden until
  // the complete report AND the accepted ADI narrative are both ready, so no
  // unfinished section is ever revealed and no second loading banner appears.
  //
  //   Building Report — project state, engineering evidence, report sections
  //                     and document data are being assembled.
  //   Writing Report  — ADI is generating the project summary.
  //
  // Both stages are driven by the report's actual lifecycle states (report
  // readiness and the ADI auto-intent status) — no artificial timers, no
  // simulated progress. A saved, complete report (an accepted narrative already
  // on its saved snapshot) opens without either generation stage.
  const adiComplete = autoIntentStatus === AUTO_INTENT.COMPLETE;
  const adiRunning = autoIntentStatus === AUTO_INTENT.RUNNING;
  // ADI failure only counts when the assessment itself is ready (so the report
  // genuinely reached ADI) and there is no already-accepted saved narrative
  // (a saved complete report reuses its narrative and never shows this error).
  const adiFailed = autoIntentStatus === AUTO_INTENT.FAILED && !narrativeNotEnabled && reportReady && (!savedNarrativeAccepted || reportIntent.regenerateIntent);
  // The report is fully ready to display once engineering/pages are ready AND
  // the ADI narrative is accepted — either just generated or reused from the
  // saved snapshot.
  const reportFullyReady = !photos.pending && reportReady && !adiRunning && (narrativeNotEnabled || (reportIntent.regenerateIntent ? autoIntentVerified : (savedNarrativeAccepted || autoIntentVerified)));
  // Every export entry point must wait for both the narrative and drawings.
  // Downloads are handled by StoredTechnicalReport only after durable storage.

  // The one issuance path: captures, validates, stores, verifies and registers
  // the PDF through the existing issued-document pipeline. No browser print
  // dialogue is ever opened here: the dealer retrieves the stored PDF.
  const handleStoreOnly = useCallback(() => {
    if (!reportFullyReady || !exportIntegrity.ready || publication.status === 'storing') return;
    return rawHandleExport();
  }, [reportFullyReady, exportIntegrity.ready, publication.status, rawHandleExport]);
  const generationFailed = readiness.state === REPORT_STATE.FAILED || adiFailed;
  // The overlay stage: "writing" once ADI is generating; "building" otherwise.
  const overlayStage = adiRunning ? 'writing' : 'building';
  // The generation-stage heading ("Building Report"/"Writing Report") is shown
  // only when a generation is genuinely expected — i.e. once the saved-report
  // fingerprint has resolved and there is no accepted narrative on the saved
  // snapshot. A saved, complete report (or one still being read back) shows a
  // neutral loader instead, so it opens without either generation stage.
  const showGenerationStage = savedReport.resolved && !savedNarrativeAccepted;
  // The retry/recovery action for a failed generation, by failure kind. ADI
  // failure reuses the existing ADI retry; an authority/export failure reuses
  // the existing read/export retry.
  // An export failure is stated, and retried, in ONE place: the export progress
  // panel, which knows the failed document and the step that failed. The header
  // button, the failed-state panel and the inline message do not repeat it.
  const panelOwnsExportFailure = !!exportError && !adiFailed && !authorityReadFailed
    && publication.status === 'incomplete' && publication.failed.length > 0;
  const failedRetry = adiFailed
    ? retryAutoIntent
    : authorityReadFailed
      ? authority.retry
      : exportError && !panelOwnsExportFailure
        ? () => retryMissing(publication.failed[0]?.key || 'project_report')
        : undefined;
  const failedReason = adiFailed
    ? (autoIntentReason || 'The project summary could not be written. Try again, or return to the project.')
    : (readiness.reason || 'The report could not be generated.');

  // Leaving Preparing closes the window, so a later attempt measures its own wait.
  React.useEffect(() => {
    if (readiness.state !== REPORT_STATE.PREPARING) clearPreparingWindow(preparingWindowKey);
  }, [readiness.state, preparingWindowKey]);

  // ── Saved report snapshot (Visual Report) ────────────────────────────────
  // Once this report is generated it is saved against the project version. A
  // later design change marks it as generated before the latest changes instead
  // of blanking it, and Regenerate overwrites that saved report in place.
  const snapshotFingerprints = useMemo(
    () =>
      currentSourceFingerprints({
        authoritySnapshot: authority.authoritySnapshot,
        engineeringSummary,
        // Final report identity follows the publication's frozen seating priorities.
      }),
    [authority.authoritySnapshot, engineeringSummary, projectId]
  );

  const snapshotPayload = useMemo(
    () =>
      buildSnapshotPayload({
        engineeringFingerprint: authority.authoritySnapshot?.engineeringFingerprint || null,
        presentation: {
          showAsdr: authority.authoritySnapshot?.showAsdr,
          priceData: reportPricing.priceSummary,
          seatingPositions,
          placedSpeakers,
          subwooferInstances,
          dolbyLayout: authority.authoritySnapshot?.dolbyLayout || null,
        },
        pages: orderedPages,
        narrativeNotEnabled,
      }),
    [authority.authoritySnapshot, seatingPositions, placedSpeakers, subwooferInstances, orderedPages, narrativeNotEnabled]
  );

  // ── Snapshot save gate ────────────────────────────────────────────────────
  // The initial snapshot save (no existing saved report) proceeds without
  // waiting for Design Intent, because the generation backend reads the saved
  // snapshot's frozen evidence to produce the narrative. A re-save on an
  // existing snapshot waits for Design Intent to settle, so the accepted
  // narrative is never overwritten by a report payload that does not carry it.
  // A settled Design Intent (COMPLETE or FAILED) or an already-accepted saved
  // narrative unblocks the save; a generation that is not expected never blocks.
  const designIntentSettled = autoIntentStatus === AUTO_INTENT.COMPLETE
    || autoIntentStatus === AUTO_INTENT.FAILED
    || !autoIntentEnabled
    || savedNarrativeAccepted;
  const snapshotSaveReady = !savedReport.saved || designIntentSettled;

  const reportSnapshot = useReportSnapshot({
    projectId,
    versionId: authority.versionId,
    accountId: projectDetails?.account_id || null,
    reportType: PROJECT_REPORT_SNAPSHOT_TYPE,
    currentFingerprints: { ...snapshotFingerprints,
      engineeringFingerprint: savedReport.currentFingerprint || snapshotFingerprints.engineeringFingerprint },
    // The version's publication moved past this saved report for presentation
    // only, so the design itself is unchanged and the report is not out of date.
    samePhysicalDesign: savedReport.presentationOnlyMove === true,
    payload: snapshotPayload,
    reportSource: { project: projectDetails, engineeringSummary, app: appState,
      presentation: { seatingPositions, placedSpeakers, priceData: reportPricing.priceSummary } },
    ready: !translating && !photos.pending && reportReady && orderedPages.length > 0 && snapshotSaveReady,
  });

  // ── Report actions requested by the link that opened this report ──────────
  // The Project Library's rows ask for one of these: ?autoPrint=1 exports this
  // report's PDF, ?updateReport=1 creates an updated report from the design as it
  // stands. Both run through THIS report's own handlers — the same ones its own
  // buttons call — and neither changes the saved report's status.
  // reportIntent is read above (before useClientReportAuthority) so an
  // explicit Update Report request can switch the authority to the current
  // publication.
  useReportActionIntent({
    requested: reportIntent.exportPdf,
    ready: reportFullyReady && filenameIdentity.ready && orderedPages.length > 0 && !exporting && exportIntegrity.ready && !!reportSnapshot.saved?.id && !reportSnapshot.saving && !reportSnapshot.saveFailed && reportSnapshot.status !== REPORT_SNAPSHOT_STATUS.STALE && !refreshingEvidence,
    onRun: handleStoreOnly,
  });
  useReportActionIntent({
    requested: reportIntent.autoStore || reportIntent.updateReport || reportIntent.regenerateIntent,
    ready: reportFullyReady && filenameIdentity.ready && orderedPages.length > 0 && !exporting && exportIntegrity.ready && !!reportSnapshot.saved?.id && !reportSnapshot.saving && !reportSnapshot.saveFailed && reportSnapshot.status !== REPORT_SNAPSHOT_STATUS.STALE && !refreshingEvidence,
    onRun: handleStoreOnly,
  });
  useReportActionIntent({
    requested: reportIntent.updateReport,
    ready: reportReady
      && !reportSnapshot.loading && !reportSnapshot.saveFailed
      && (reportSnapshot.status === REPORT_SNAPSHOT_STATUS.STALE || reportSnapshot.saved?.status === REPORT_SNAPSHOT_STATUS.STALE)
      && !reportSnapshot.saving,
    onRun: reportSnapshot.regenerate,
  });

  // ── A stale saved report is updated by Sound Proof itself ────────────────
  // A report the design has moved past is not a decision for the designer: when
  // the report can already be generated from the design as it stands, the
  // updated report is prepared automatically and replaces the previous one. Only
  // an update that cannot be finished reaches the screen, with Retry.
  const staleSavedReport = reportSnapshot.status === REPORT_SNAPSHOT_STATUS.STALE;

  // Project Documents update: a current report also brings this version's Speaker
  // Design up to date when it is missing or made for another design fingerprint.
  useAutoStoreSpeakerDesign({
    enabled: !translating && authority.geometryVerified && reportReady && !staleSavedReport && !!reportSnapshot.saved?.id && filenameIdentity.ready,
    projectId,
    versionId: authority.versionId || null,
    engineeringFingerprint: snapshotFingerprints.engineeringFingerprint || null,
    storeParameters: {
      groups: speakerDesignCompanion.groups,
      layout: speakerDesignCompanion.layout || null,
      projectName: filenameIdentity.projectName || projectDetails?.name,
      dealerName: filenameIdentity.dealerName,
      clientName: filenameIdentity.clientName,
      projectReference: filenameIdentity.projectReference,
      versionName,
      versionNumber,
      projectId,
      accountId: projectDetails?.account_id || null,
      resolveSource: () => ({
        versionId: authority.versionId || null,
        selectedVersionIds: authority.versionId ? [authority.versionId] : [],
        sourceRecordId: reportSnapshot.saved?.id || null,
        sourceFingerprints: snapshotFingerprints,
        sourceStatusAtExport: 'current',
      }),
    },
  });
  const reportRegenerable = reportReady && orderedPages.length > 0;
  // A stale saved report is NEVER regenerated automatically. It stays visible
  // as the previous report: the banner states "Design updated" and the
  // designer's own "Create Updated Report" action is the only thing that
  // replaces it. Opening or viewing a stale report writes nothing — the saved
  // report keeps the exact engineering and bass publication identities it was
  // generated from until the designer explicitly chooses to update it.
  const staleUpdateInProgress = staleSavedReport && reportSnapshot.saving;

  // Declared before the generation screen below, which receives it as `onBack`:
  // a const read before its declaration throws on every render.
  const handleBackToProject = () => {
    if (!projectId) return;
    navigate(`/RoomDesigner?projectId=${projectId}`);
  };

  // REPORT-05A: the full-screen generation screen. Every input is a signal this page already
  // holds; the screen covers the mounted report and starts, retries and stores nothing itself.
  const generationScreen = useGenerationScreen({
    projectId,
    publication,
    progressStore,
    reportReady,
    reportFullyReady,
    adiRunning,
    illustrationReady: isometricReportImageReady,
    illustrationFailure: isometricCaptureFailed && !exporting
      ? { heading: 'The cinema illustration needs another try', message: illustration.message, retryLabel: 'Retry image', onRetry: handleRetryIsometric }
      : null,
    snapshotSaving: reportSnapshot.saving,
    snapshotAttention: reportReady && !reportSnapshot.saving
      ? (reportSnapshot.saveFailed
        ? reportSaveNotice(reportSnapshot.saveFailureKind, reportSnapshot.regenerate)
        : (staleSavedReport && !updateRequested
          ? { heading: 'The design has changed since this report was last saved', message: 'Create an updated Technical Report from the design as it now stands.', retryLabel: 'Create updated report', onRetry: reportSnapshot.regenerate }
          : null))
      : null,
    waitingDetail: reportFullyReady && !exportIntegrity.ready
      ? reportIntegrityMessage(exportIntegrity, completedBassAuthority,
        !!(projectId && authority.versionId && authority.publication && authority.geometryVerified))
      : null,
    notReady: readiness.state === REPORT_STATE.NOT_READY,
    noPages: reportReady && orderedPages.length === 0,
    externalFailureShown: generationFailed && !panelOwnsExportFailure,
    projectName: projectDetails?.name || null,
    versionNumber,
    versionName,
    retryMissing,
    onBack: handleBackToProject,
    onStored,
  });

  // The gate's own account of this report: which authority exists, whether it is
  // complete, what is missing, and whether the saved report still matches.
  const gateDiagnostics = buildReportGateDiagnostics({
    projectId,
    versionId: authority.versionId,
    reportType: PROJECT_REPORT_SNAPSHOT_TYPE,
    hasSavedEngineeringAuthority: !!engineeringSummary,
    hasCompleteEngineeringSnapshot: authority.reportComplete === true,
    hasReportSnapshot: !!reportSnapshot.saved,
    missingParameters: authority.reportCompleteness?.missingParameterKeys,
    incompleteSeatParameters: authority.reportCompleteness?.incompleteSeatParameterKeys,
    sourceFingerprint: snapshotFingerprints?.engineeringFingerprint ?? null,
    savedFingerprint: reportSnapshot.saved?.source_fingerprints?.engineeringFingerprint ?? null,
    snapshotStatus: reportSnapshot.status,
    gateResult: readiness.state,
    blockReason: readiness.reason || authority.reportCompleteness?.reason || null,
  });

  useReportFailureMonitoring({
    projectId, versionId: authority.versionId, reportType: 'project',
    loading: hydrating || !savedReport.resolved,
    readFailed: authorityReadFailed,
    blocked: authority.reportComplete === false,
    hasSavedEvidence: !!authority.publication || !!engineeringSummary || !!reportSnapshot.saved,
  });

  // The one action flow for both not-ready states: the Room Designer, for THIS
  // version, is where a stale publication is refreshed and where an incomplete
  // assessment is completed. Opening it refreshes the publication; the Project
  // Report can then be generated, or refreshed by its own Update action. No
  // second publication path is created here.
  const handleUpdateProjectReport = () => {
    if (!projectId) return;
    const targetVersion = authority.versionId || requestedVersionId || null;
    navigate(`/RoomDesigner?projectId=${projectId}${targetVersion ? `&versionId=${targetVersion}` : ""}`);
  };

  const viewedVersionId = authority.versionId || requestedVersionId || null;

  const handleOpenBassSimulation = () => {
    if (!projectId) return;
    navigate(`/RoomDesigner?projectId=${projectId}`);
  };

  return (
    <div className="client-report-root" style={{
      minHeight: "100vh",
      background: "#F1F0EE",
      fontFamily: "Didact Gothic, Century Gothic, sans-serif",
    }}>
      {/* Shared report typography system — the Visual Report preview and its
          PDF export both read their type from this one source. The preview
          keeps its own screen-adapted body sizes, so only the families,
          custom properties and heading roles are applied here; the exported
          PDF carries the full A4 set. */}
      <ReportTypographyStyles scope=".client-report-root" profile="a4" includeBodyRole={false} />
      {/* ── Header ── */}
      <div className="client-report-screen-only" style={{
        padding: "20px 32px",
        borderBottom: "1px solid #DCDBD6",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}>
        <div>
          <h1 style={{
            margin: 0,
            fontSize: 22,
            fontWeight: 600,
            color: "#213428",
            fontFamily: "Didact Gothic, Century Gothic, sans-serif",
          }}>
            Technical Report
          </h1>
          {projectDetails && (
            <p style={{
              margin: "4px 0 0 0",
              fontSize: 13,
              color: "#625143",
            }}>
              {projectDetails.name}
              {projectDetails.client_name ? ` — ${projectDetails.client_name}` : ""}
            </p>
          )}
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {/* Library context only — absent when the report was opened from the project
              flow. The primary return route when it came from the Project Library. */}
          <BackToProjectLibraryLink
            className="client-report-screen-only"
            projectId={projectId}
            versionId={viewedVersionId}
          />
          {/* Proposal context only — absent when the report was opened from the project flow */}
          <BackToProposalLink className="client-report-screen-only" />
          <Button
            type="button"
            onClick={handleBackToProject}
            disabled={!projectId}
            style={{
              fontFamily: "Didact Gothic, Century Gothic, sans-serif",
              backgroundColor: "#F8F8F7",
              border: "1px solid #213428",
              color: "#213428",
              opacity: 1,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <ArrowLeft className="w-4 h-4 mr-2" style={{ color: "#213428", flexShrink: 0 }} />
            Back to Project
          </Button>
          <Button
            type="button"
            disabled={!generationFailed || !failedRetry || exporting}
            onClick={generationFailed ? failedRetry : undefined}
            className="client-report-screen-only"
            style={{
              fontFamily: "Didact Gothic, Century Gothic, sans-serif",
              backgroundColor: "#213428",
              border: "1px solid #213428",
              color: "#FFFFFF",
              opacity: 1,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <Download className="w-4 h-4 mr-2" style={{ color: "#FFFFFF", flexShrink: 0 }} />
            {generationFailed ? (failedRetry ? 'Retry report' : panelOwnsExportFailure ? 'Report not stored' : 'Report unavailable')
              : exporting ? 'Storing report…' : publication.status === 'complete' ? 'Report stored'
              : isometricCaptureFailed ? 'Illustration needed'
              : adiRunning ? 'Writing project summary…' : 'Preparing Technical Report…'}
          </Button>
        </div>
        {reportReady && !exportIntegrity.ready && !exporting && !isometricCaptureFailed && (
          <div className="client-report-screen-only" style={{
            padding: "4px 32px 0",
            fontSize: 12,
            color: "#4A230F",
            fontFamily: "Didact Gothic, Century Gothic, sans-serif",
          }}>
            {reportIntegrityMessage(exportIntegrity, completedBassAuthority,
              !!(projectId && authority.versionId && authority.publication && authority.geometryVerified))}
          </div>
        )}
      </div>

      {/* The one illustration notice and the one Retry image action. It does not
          wait for the rest of the report to be ready, and states no internal error. */}
      {isometricCaptureFailed && !exporting && (
        <IsometricPreparationNotice message={illustration.message} onRetry={handleRetryIsometric} />
      )}

      {publication.status !== 'idle' && (
        <ReportExportProgressPanel
          store={progressStore}
          publication={publication}
          onRetryMissing={retryMissing}
        />
      )}

      {/* ── Body — active pages drive both screen and print ── */}
      <div className="client-report-body" style={{
        padding: "32px",
        maxWidth: 900,
        margin: "0 auto",
      }}>
        {/* Saved report: the design has moved past it. The saved report is a frozen
            document, so it stays visible exactly as it was generated — the banner
            states "Design updated" and offers "Create Updated Report". Sound Proof
            never replaces it automatically; only the designer's own action
            regenerates the report against the current publication. */}
        <ReportSnapshotBanner
          className="client-report-screen-only"
          status={reportSnapshot.status}
          reportType={PROJECT_REPORT_SNAPSHOT_TYPE}
          changedKeys={reportSnapshot.changedKeys}
          generatedAt={reportSnapshot.generatedAt}
          generatedBy={reportSnapshot.generatedBy}
          regenerating={reportSnapshot.saving}
          onRegenerate={reportSnapshot.regenerate}
          autoUpdating={false}
          autoUpdateFailed={false}
          evidenceIncomplete={reportSnapshot.evidenceIncomplete}
          evidenceMismatches={reportSnapshot.evidenceMismatches}
          saveFailed={reportSnapshot.saveFailed}
          blockedReason={reportSnapshot.saveBlockedReason}
          onRetry={reportSnapshot.regenerate}
        />
        {staleUpdateInProgress && <ReportUpdatingNotice className="client-report-screen-only" />}
        {reportFullyReady && reportSnapshot.status !== REPORT_SNAPSHOT_STATUS.CURRENT && (
          <div className="client-report-screen-only">
            <ReportGateDiagnosticsPanel diagnostics={gateDiagnostics} />
          </div>
        )}
        {!projectId ? (
          <div className="client-report-screen-only" style={{
            background: "#FFFFFF",
            borderRadius: 16,
            padding: 64,
            textAlign: "center",
            color: "#625143",
            fontFamily: "Didact Gothic, Century Gothic, sans-serif",
            boxShadow: "0 2px 12px rgba(0, 0, 0, 0.06)",
            border: "1px solid #DCDBD6",
          }}>
            Open a project from the Room Designer to view its Technical Report.
          </div>
        ) : generationFailed && panelOwnsExportFailure ? null : generationFailed ? (
          <div className="client-report-screen-only">
            <ReportStatePanel
              state={REPORT_STATE.FAILED}
              reportLabel="Technical Report"
              reason={failedReason}
              onReturn={handleBackToProject}
              onRetry={failedRetry}
              retryLabel="Retry"
              diagnostics={gateDiagnostics}
            />
          </div>
        ) : readiness.state === REPORT_STATE.NOT_READY ? (
          <div className="client-report-screen-only">
            <ReportStatePanel
              state={REPORT_STATE.NOT_READY}
              reportLabel="Technical Report"
              missing={readiness.missing}
              nextAction={readiness.nextAction}
              reason={readiness.reason}
              onReturn={handleBackToProject}
              onRetry={(assessmentIncomplete || publicationStale) ? handleUpdateProjectReport : undefined}
              retryLabel={assessmentIncomplete ? "Complete Assessment" : "Update Technical Report"}
              diagnostics={gateDiagnostics}
            />
          </div>
        ) : reportReady && orderedPages.length === 0 ? (
          <div className="client-report-screen-only" style={{
            background: "#FFFFFF",
            borderRadius: 16,
            padding: 64,
            textAlign: "center",
            color: "#625143",
            fontFamily: "Didact Gothic, Century Gothic, sans-serif",
            boxShadow: "0 2px 12px rgba(0, 0, 0, 0.06)",
            border: "1px solid #DCDBD6",
          }}>
            No active report pages.
          </div>
        ) : !reportFullyReady ? (
          <ReportLoadingOverlay stage={showGenerationStage ? overlayStage : 'loading'} />
        ) : (
          orderedPages.map((page, i) => (
            <ClientReportPage
              key={page.id}
              pageId={page.id}
              isFirst={i === 0}
              isLast={i === orderedPages.length - 1}
              projectDetails={projectDetails}
              logoUrl={LOGO_URL}
              printData={page.printData}
              productsSelected={productsSelected}
              engineeringSummary={engineeringSummary}
              version={reportVersion}
            >
              {page.visual}
            </ClientReportPage>
          ))
        )}

        {/* THE TECHNICAL REPORT'S OWN PAGES, EXACTLY AS IT PRINTS THEM.
            Mounted after the Visual pages so the document moves from the
            client-facing story and its visual evidence into the detailed
            engineering: the level definitions, the project and system overview,
            the performance summary, the ASDR scorecard, the room plan, dimensions
            and speaker position plan, the complete P1–P21 parameter-card sequence
            in its own block, the elevations, the sightlines, the screen-wall
            detail, the primary-seat bass curves and the single closing About
            Sound Proof page. Nothing about those pages is edited, re-sectioned,
            split apart or given a competing presentation. */}
        {reportFullyReady && orderedPages.length > 0 && <TechnicalReportDocument embeddedReport={{ engineering: authority.engineeringAuthority, savedReport }} p19Graph={p19Graph} completedBassAuthority={completedBassAuthority} forceCurrentPublication={updateRequested} />}
        {/* Standalone isometric image capture: starts as soon as the report data
            is ready (reportReady), not waiting for the full report (reportFullyReady)
            or the Technical Report to mount. The image is stored in the shared
            readiness store and read by IsometricReportPage inside the Technical
            Report, so the PDF export gate opens earlier and the isometric image
            is never the reason the report stays on "Building Report". */}
        {reportReady && isometricReadinessKey && (
          <IsometricReportImage
            appState={appState}
            stableDimensions={{ width: roomDims?.widthM, length: roomDims?.lengthM, height: roomDims?.heightM }}
            placedSpeakers={placedSpeakers}
            seatingPositions={seatingPositions}
            mlpPoint={rsp ? { x: rsp.x, y: rsp.y } : null}
            screen={screen}
            roomElements={appState?.roomElements || []}
            dolbyLayout={appState?.dolbyLayout || appState?.dolbyConfig || '5.1'}
            getSpeakerVisibility={appState?.getSpeakerVisibility || null}
            readinessKey={isometricReadinessKey}
          />
        )}
      </div>

      <ClientReportPrintStyles />
      {generationScreen && !translating && <TechnicalReportGenerationOverlay {...generationScreen} />}
      {translating && !generationFailed && (
        <TranslateReportPanel
          ready={reportFullyReady && orderedPages.length > 0 && filenameIdentity.ready && isometricReportImageReady && exportIntegrity.ready
            && reportSnapshot.status === REPORT_SNAPSHOT_STATUS.CURRENT}
          message={staleSavedReport ? 'The design has changed. Update the English Technical Report before translating it.' : 'Opening the accepted Technical Report…'}
          issuedDocument={issuedDocument}
          filename={buildProjectReportTitle(filenameIdentity.projectName || projectDetails?.name, { number: versionNumber, name: versionName },
            { dealerName: filenameIdentity.dealerName, clientName: filenameIdentity.clientName, projectReference: filenameIdentity.projectReference })}
          onClose={() => window.location.assign(`/RP22ClientReport?projectId=${projectId}&versionId=${authority.versionId || requestedVersionId || ''}`)}
        />
      )}
    </div>
  );
}