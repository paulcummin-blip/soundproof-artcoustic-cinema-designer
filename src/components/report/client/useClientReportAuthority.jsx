/**
 * useClientReportAuthority
 * ------------------------
 * Page-local, hydration-gated authority hook for the Visual Report.
 *
 * Pipeline:
 *   projectId → fetch project → hydrateProjectIntoAppState → wait for hydration
 *   → resolve canonical RSP → useAnalysisSpeakers → compute one memoised P5 snapshot
 *
 * It does not mount an engineering engine or a bass-result store. Report grades,
 * seat results, floors and DPIs are read only from the published engineering
 * summary. Local geometry is used only to draw diagrams.
 */

import { useEffect, useMemo, useState } from "react";
import { frozenReportAppState } from '@/components/report/frozenReportAppState';
import frozenPublicationProject from '@/components/report/frozenPublicationProject';
import { useAppState } from "@/components/AppStateProvider";
import {
  readProjectRecord,
  readProjectVersionRecord,
} from "@/components/state/projectReadCache";
import { mergeProjectAndVersion } from "@/lib/versionAuthority";
import { hydrateProjectIntoAppState } from "@/components/utils/hydrateProjectIntoAppState";
import { useAnalysisSpeakers } from "@/components/hooks/useAnalysisSpeakers";
import { useEffectiveRsp } from "@/components/room/rsp/useEffectiveRsp";
import { resolveDesignatedRspSeat } from "@/components/room/rsp/rspInputResolver";
import { resolveRspScreenFrontPlaneM, resolveRspScreenWidthM } from "@/components/room/rsp/screenGeometryResolver";
import { computeMLPAndPrimary } from "@/components/utils/computeMLPAndPrimary";
import { computeSurroundRingGaps } from "@/components/utils/p5SurroundGaps";
import { getCanonicalRole } from "@/components/utils/surroundRoleMap";
import { distanceFor57_5FromWidth } from "@/components/room/seatingUtils";
import { getUpperSpeakersForSeat, computeUpperVerticalAnglesForSeat } from "@/components/utils/rp22UpperSeatMetrics";
import { normalizeSeat } from "@/components/report/client/reportSeatNormalisation";
import { useOverheadZonesComputed } from "@/components/room/rv/hooks/useOverheadZonesComputed";
import { useActiveProjectId } from "@/components/state/project-session";
import { resolveEffectiveVisibleWidthInches, isManualOverrideActive } from "@/components/models/screen/resolveEffectiveScreen";
import { resolveDisplayType } from "@/components/models/screen/displayTypeAuthority";
import { readDesignReviewHandoff, subscribeDesignReviewHandoff } from "@/components/state/designReviewHandoff";
import { useVersionedEngineeringAuthority } from "@/components/engineering/useVersionedEngineeringAuthority";
import {
  beginDesignHydration,
  completeDesignHydration,
  failDesignHydration,
  useCanonicalProject,
} from "@/components/state/projectHydrationStore";
import { readVersionIdentity } from "@/components/report/activeVersionIdentity";
import {
  resolveReportVersionId,
  sharedHydrationMatchesRequest,
} from "@/components/report/reportVersionRequest";

// TV preset → viewable width in inches (matches RoomDesigner TV_KEY_TO_INCHES)
const TV_KEY_TO_INCHES = { tv65: 55.55, tv77: 67.36, tv83: 72.52, tv100: 87.80 };

function resolveScreenVisibleWidthInches(screen) {
  if (!screen) return 120;
  // Manual override is the single screen-size authority when active.
  if (isManualOverrideActive(screen)) return resolveEffectiveVisibleWidthInches(screen);
  if (screen.tvPresetKey && TV_KEY_TO_INCHES[screen.tvPresetKey]) {
    return TV_KEY_TO_INCHES[screen.tvPresetKey];
  }
  const vwi = Number(screen.visibleWidthInches);
  if (Number.isFinite(vwi) && vwi > 0) return vwi;
  const mw = Number(screen.manualWidthM);
  if (Number.isFinite(mw) && mw > 0) return mw / 0.0254;
  const mh = Number(screen.manualHeightM);
  const ar = Number(screen.aspectRatio);
  if (Number.isFinite(mh) && mh > 0 && Number.isFinite(ar) && ar > 0) {
    return (mh * ar) / 0.0254;
  }
  return 120;
}

export function useClientReportAuthority(projectId, requestedVersionId = null, { savedEngineeringFingerprint = null, savedSnapshot = null } = {}) {
  const liveApp = useAppState();
  const activeProjectId = useActiveProjectId();
  // The version the shared app state currently holds. The in-session shortcut
  // (below) may only be used when it is the version this report was asked for.
  const sharedHydratedVersionId = useCanonicalProject().identity?.activeVersionId || null;

  const [projectDetails, setProjectDetails] = useState(null);
  const [hydrating, setHydrating] = useState(true);
  const [hydratedProjectId, setHydratedProjectId] = useState(null);
  // The version request that satisfied this hydration, so a request for another
  // version is never answered with the already-hydrated one.
  const [hydratedRequestVersionId, setHydratedRequestVersionId] = useState(null);
  const [versionId, setVersionId] = useState(null);
  const [versionNumber, setVersionNumber] = useState(null);
  const [versionName, setVersionName] = useState(null);

  // VIEW vs GENERATE. When a saved report exists, ITS OWN recorded engineering
  // fingerprint is the authority this report renders from — so a later design
  // change can never alter the visible saved report. No saved report means the
  // current version authority, which is generation mode.
  const engineeringAuthority = useVersionedEngineeringAuthority(projectId, versionId, {
    finalReport: true,
    engineeringFingerprint: savedEngineeringFingerprint,
  });
  const app = useMemo(() => frozenReportAppState(liveApp, engineeringAuthority.publication), [liveApp, engineeringAuthority.publication]);

  // ── 1) Fetch + hydrate ──────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    if (!app) return;

    if (!projectId) {
      setProjectDetails(null);
      setHydrating(false);
      setHydratedProjectId(null);
      setHydratedRequestVersionId(null);
      setVersionId(null);
      setVersionNumber(null);
      setVersionName(null);
      return;
    }

    // ── FAST PATH (SPA navigation from Room Designer) ──────────────────────
    // If the shared AppStateProvider is already hydrated for the EXACT
    // requested project (identity match via session store + usable hydrated
    // design state via isProjectHydrationReady), skip the redundant network
    // hydration and mark ready immediately. Project details fetched
    // non-blocking. Hard refresh fails this check and falls through to the
    // full fetch/hydrate path below.
    // The shortcut may only be taken when the shared state holds the version
    // this report was ASKED FOR. A request for another version always hydrates
    // that version explicitly, so an in-session load can never answer a Level 4
    // request with the loaded Level 1 design.
    const sharedProviderReady =
      activeProjectId === projectId &&
      app?.isProjectHydrationReady === true &&
      sharedHydrationMatchesRequest({
        requestedVersionId,
        hydratedVersionId: sharedHydratedVersionId,
      }) &&
      Number.isFinite(Number(app?.roomDims?.widthM)) &&
      Number.isFinite(Number(app?.roomDims?.lengthM));

    if (sharedProviderReady) {
      setHydrating(false);
      setHydratedProjectId(projectId);
      setHydratedRequestVersionId(requestedVersionId || null);
      // Shared app state already holds this project's saved design state.
      completeDesignHydration(projectId);
      readProjectRecord(projectId).then(async (p) => {
        if (cancelled) return;
        if (!p) return;
        setProjectDetails({
          id: p.id,
          name: p.name,
          client_name: p.client_name,
          created_date: p.created_date,
          dealer_name: p.dealer_name || null,
          project_reference: p.project_reference || null,
          account_id: p.account_id || null,
        });
        const resolvedVersionId = resolveReportVersionId({
          requestedVersionId,
          activeVersionId: p.active_version_id,
        });
        setVersionId(resolvedVersionId);
        // The fast path states the version exactly as the full load does: the
        // saved version name is read here too, so an in-session export or front
        // page never falls back to a generic version label.
        const version = await readVersionIdentity(resolvedVersionId);
        if (cancelled) return;
        setVersionNumber(version.number);
        setVersionName(version.name);
      }).catch(() => { /* non-blocking metadata fetch */ });
      return () => { cancelled = true; };
    }

    // Already hydrated for this exact project and this exact request.
    if (hydratedProjectId === projectId
      && hydratedRequestVersionId === (requestedVersionId || null)
      && !hydrating) return;

    setHydrating(true);
    beginDesignHydration(projectId);

    readProjectRecord(projectId).then(async (p) => {
      if (cancelled) return;
      if (!p) {
        setProjectDetails(null);
        setHydrating(false);
        setHydratedProjectId(null);
        setVersionId(null);
        failDesignHydration(projectId, "Project not found");
        return;
      }
      setProjectDetails({
        id: p.id,
        name: p.name,
        client_name: p.client_name,
        created_date: p.created_date,
        dealer_name: p.dealer_name || null,
        project_reference: p.project_reference || null,
        account_id: p.account_id || null,
      });
      // The version this report was asked for: the explicit request first, the
      // project's active version only as the fallback when none was requested.
      // The Room Designer's loaded version is never consulted.
      const resolvedVersionId = resolveReportVersionId({
        requestedVersionId,
        activeVersionId: p.active_version_id,
      });
      setVersionId(resolvedVersionId);
      // Merge with THAT ProjectVersion so per-version design fields
      // come from design_state, not from the legacy Project position.
      let merged = p;
      if (resolvedVersionId) {
        try {
          const v = await readProjectVersionRecord(resolvedVersionId);
          if (cancelled) return;
          if (v) {
            merged = mergeProjectAndVersion(p, v);
            setVersionNumber(typeof v.version_number === "number" ? v.version_number : null);
            setVersionName(typeof v.version_name === "string" ? v.version_name : null);
          }
        } catch (verErr) {
          console.warn("[useClientReportAuthority] Version fetch failed, using project-only:", verErr);
        }
      }
      hydrateProjectIntoAppState(merged, app, {
        setScreen: app.setScreen,
        setDolbyConfig: app.setDolbyConfig,
        setDolbyPreset: app.setDolbyLayout,
        setSevenBedLayoutType: app.setSevenBedLayoutType,
        setLcrAimMode: app.setLcrAimMode,
        setEnableFrontWides: app.setEnableFrontWides,
        setOverheadGlobalModel: app.setOverheadGlobalModel,
        setOverheadFrontOverride: app.setOverheadFrontOverride,
        setOverheadMidOverride: app.setOverheadMidOverride,
        setOverheadRearOverride: app.setOverheadRearOverride,
        setUseFrontGlobal: app.setUseFrontGlobal,
        setUseMidGlobal: app.setUseMidGlobal,
        setUseRearGlobal: app.setUseRearGlobal,
        setRowSpacingM: app.setRowSpacingM,
        setSeatsPerRowByRow: app.setSeatsPerRowByRow,
        setOverlays: app.setOverlays,
        setSeatingPositions: app.setSeatingPositions,
        setRoomElements: app.setRoomElements,
        setFrontSubsCfg: app.setFrontSubsCfg,
        setRearSubsCfg: app.setRearSubsCfg,
        setSpeakerSystem: app.setSpeakerSystem,
        setSeatingRows: app.setSeatingRows,
        setSeatsPerRow: app.setSeatsPerRow,
        setSeatSpacing: app.setSeatSpacing,
        setMlpBasis: app.setMlpBasis,
        setSeatingBlockOffset: app.setSeatingBlockOffset,
        setRowEarHeights: app.setRowEarHeights,
        setSelectedSpeakersByRole: app.setSelectedSpeakersByRole,
        setSpeakerNodes: app.setSpeakerNodes,
        setGlobalSurroundModel: app.setGlobalSurroundModel,
        setExtraSurroundCount: app.setExtraSurroundCount,
        setRspMode: app.setRspMode,
        setManualRspY_m: app.setManualRspY_m,
        setManualRspX_m: app.setManualRspX_m,
        setDesignatedRspSeatId: app.setDesignatedRspSeatId,
      });
      setHydratedProjectId(p.id);
      setHydratedRequestVersionId(requestedVersionId || null);
      setHydrating(false);
      // The identity states the version whose design state is now loaded, so
      // every surface reading the shared state agrees with what it holds.
      completeDesignHydration(projectId, {
        name: p.name || null,
        clientName: p.client_name || null,
        activeVersionId: resolvedVersionId,
      });
    }).catch((error) => {
      if (cancelled) return;
      setProjectDetails(null);
      setHydrating(false);
      setHydratedProjectId(null);
      failDesignHydration(projectId, error?.message || "Project could not be loaded");
    });

    return () => { cancelled = true; };
  }, [projectId, requestedVersionId]);

  // ── 2) Derived room + screen geometry ───────────────────────────────────
  const roomDims = useMemo(() => ({
    widthM: Number(app?.roomDims?.widthM) || 4.5,
    lengthM: Number(app?.roomDims?.lengthM) || 6.0,
    heightM: Number(app?.roomDims?.heightM) || 2.4,
  }), [app?.roomDims?.widthM, app?.roomDims?.lengthM, app?.roomDims?.heightM]);

  // ── 2a) Stable dimensions (mirrors RP22Report) ──────────
  // P1 reads dimensions.widthM / lengthM / heightM, while the legacy contract
  // uses width / length / height. Provide both aliases from the same canonical
  // numeric values so P1 computes non-negative right/rear distances.
  const stableDimensions = useMemo(() => {
    const width = Number(app?.roomDims?.widthM) || 4.5;
    const length = Number(app?.roomDims?.lengthM) || 6.0;
    const height = Number(app?.roomDims?.heightM) || 2.4;
    return { width, length, height, widthM: width, lengthM: length, heightM: height };
  }, [app?.roomDims?.widthM, app?.roomDims?.lengthM, app?.roomDims?.heightM]);

  const screen = app?.screen || {};

  const screenVisibleWidthInches = useMemo(
    () => resolveScreenVisibleWidthInches(screen),
    [screen?.tvPresetKey, screen?.visibleWidthInches, screen?.manualWidthM, screen?.manualHeightM, screen?.aspectRatio]
  );

  const screenWidthM = useMemo(
    () => resolveRspScreenWidthM(screen),
    [screen?.tvPresetKey, screen?.tvWidthMm, screen?.visibleWidthInches, screen?.manualWidthM, screen?.manualHeightM, screen?.aspectRatio, screen?.manualSize]
  );

  const screenFrontPlaneM = useMemo(
    () => resolveRspScreenFrontPlaneM(app?.screenFrontPlaneM, screen),
    [app?.screenFrontPlaneM, screen?.floatDepthM, screen?.screenPlaneY_m]
  );

  // ── 3) Seating + row-derived RSP Y by mode ───────────────────────────────
  const seatingPositions = useMemo(
    () => Array.isArray(app?.seatingPositions) ? app.seatingPositions : [],
    [app?.seatingPositions]
  );

  const rowDerivedRspYByMode = useMemo(() => {
    if (!seatingPositions.length) return {};
    try {
      const result = computeMLPAndPrimary(
        seatingPositions,
        roomDims.widthM,
        roomDims.lengthM,
        "front"
      );
      return result?.rowDerivedRspYByMode ?? {};
    } catch {
      return {};
    }
  }, [seatingPositions, roomDims.widthM, roomDims.lengthM]);

  // ── 4) Resolve canonical RSP via useEffectiveRsp ────────────────────────
  const rspMode = app?.rspMode || "auto_from_screen";
  const manualRspY_m = app?.manualRspY_m ?? null;
  const currentMlpY_m = app?.mlpY_m ?? null;

  const manualRspX_m = app?.manualRspX_m ?? null;

  // ── Designated RSP seat (seat_bound mode) — resolved from appState ──────
  const designatedRspSeat = useMemo(
    () => resolveDesignatedRspSeat(app?.designatedRspSeatId, seatingPositions),
    [app?.designatedRspSeatId, seatingPositions]
  );

  const { effectiveRspX_m, effectiveRspY_m, rspSourceLabel } = useEffectiveRsp({
    rspMode,
    manualRspY_m,
    manualRspX_m,
    roomWidthM: roomDims.widthM,
    screenFrontPlaneM,
    screenWidthM,
    rowCentersM: app?.rowCentersM || [],
    seatingPositions,
    currentMlpY_m,
    rowDerivedRspYByMode,
    designatedRspSeat,
  });

  // Stage B1: RSP uses canonical green-dot X (effectiveRspX_m) — no centreline reconstruction.
  const rsp = useMemo(() => {
    const x = Number.isFinite(effectiveRspX_m) ? effectiveRspX_m : (roomDims.widthM / 2);
    const y = Number.isFinite(effectiveRspY_m) ? effectiveRspY_m : currentMlpY_m;
    if (!Number.isFinite(y)) return null;
    return { x, y, z: 1.2 };
  }, [roomDims.widthM, effectiveRspX_m, effectiveRspY_m, currentMlpY_m]);

  // ── 5) Analysis speakers (bed-layer, layout-allowed) ─────────────────────
  const placedSpeakers = useMemo(
    () => Array.isArray(app?.speakerSystem?.placedSpeakers) ? app.speakerSystem.placedSpeakers : [],
    [app?.speakerSystem?.placedSpeakers]
  );

  const reportDolbyLayout = app?.dolbyLayout ?? app?.dolbyConfig ?? app?.speakerSystem?.dolbyLayout ?? "5.1";
  const canonicalP2Layout = app?.dolbyLayout ?? app?.dolbyConfig ?? app?.speakerSystem?.dolbyLayout ?? app?.speakerSystem?.dolbyPreset ?? null;

  const analysisSpeakers = useAnalysisSpeakers({
    placedSpeakers,
    speakerSystem: app?.speakerSystem,
    sevenBedLayoutType: app?.sevenBedLayoutType,
    getSpeakerVisibility: app?.getSpeakerVisibility,
    dolbyPreset: reportDolbyLayout,
  });

  // ── 5b) Published engineering authority (durable first) ────────────────
  // Visual reports are passive consumers. They never mount the RP22 engine or
  // rebuild SPL metrics. Every engineering result comes from the DB Published
  // Engineering Authority for this version; the same-window handoff overlays it
  // as an optimisation, so a cold/direct load with empty site storage still
  // restores the published report.
  const publishedEngineering = engineeringAuthority.snapshot;
  const engineeringSummary = publishedEngineering?.engineeringSummary
    ?? publishedEngineering?.rating?.engineeringSummary
    ?? null;
  const analysisResult = publishedEngineering?.analysisResult ?? null;
  const allSeatSplMetrics = null;

  // ── 6) P5 snapshot — depends only on settled RSP + analysis speakers ─────
  const p5Snapshot = useMemo(() => {
    if (!rsp || !analysisSpeakers.length) return null;

    const ringGaps = computeSurroundRingGaps({
      seat: rsp,
      speakers: analysisSpeakers,
      getCanonicalRole,
    });

    const worstGapDeg = ringGaps.worstGapDeg;

    // Bed-layer speakers for display (exclude overheads)
    const bedSpeakers = analysisSpeakers.filter((s) => {
      const canon = getCanonicalRole(s?.role);
      return !canon.startsWith("T") && !canon.startsWith("U");
    });

    // Azimuth from RSP for each bed speaker
    const azimuthDegFromRsp = (pt) => {
      if (!rsp || !pt) return null;
      const dx = Number(pt.x) - Number(rsp.x);
      const dy = Number(pt.y) - Number(rsp.y);
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
      const rad = Math.atan2(dx, -dy);
      let deg = rad * (180 / Math.PI);
      if (deg > 180) deg -= 360;
      if (deg <= -180) deg += 360;
      return deg;
    };

    const speakersWithAzimuth = bedSpeakers
      .map((s) => ({
        speaker: s,
        role: s.role,
        canon: getCanonicalRole(s.role),
        azimuth: azimuthDegFromRsp(s.position),
        position: s.position,
      }))
      .filter((item) => item.azimuth !== null && Number.isFinite(item.azimuth))
      .sort((a, b) => a.azimuth - b.azimuth);

    return {
      rsp,
      rspSourceLabel,
      worstGapDeg,
      level: null,
      gaps: ringGaps.gaps,
      sortedSurrounds: ringGaps.sortedSurrounds,
      speakersWithAzimuth,
      eligibleSurroundCount: ringGaps.sortedSurrounds.length,
      // The design's own LCR aim travels with the snapshot, so the screen page
      // and the printed page draw the front pair at the same authoritative
      // orientation without either of them inventing an angle.
      lcrAimMode: app?.lcrAimMode ?? null,
    };
  }, [rsp, analysisSpeakers, rspSourceLabel, app?.lcrAimMode]);

  // ── 7) Ear height ───────────────────────────────────────────────────────
  const earHeightM = useMemo(() => {
    const rowHeights = Array.isArray(app?.rowEarHeights) ? app.rowEarHeights : [];
    const validRowHeights = rowHeights.map(Number).filter((h) => Number.isFinite(h) && h > 0);
    if (validRowHeights.length > 0) {
      return validRowHeights.reduce((a, b) => a + b, 0) / validRowHeights.length;
    }
    if (seatingPositions.length > 0) {
      const heights = seatingPositions
        .map((s) => Number(s?.earHeightM ?? s?.ear_h ?? s?.z ?? s?.position?.z))
        .filter((h) => Number.isFinite(h) && h > 0);
      if (heights.length > 0) {
        return heights.reduce((a, b) => a + b, 0) / heights.length;
      }
    }
    return 1.2;
  }, [app?.rowEarHeights, seatingPositions]);

  // ── 8) Authoritative P9 seat (Technical-equivalent locked-seat rule) ──────
  // Seat selection order (Client pure-helper path):
  //   1. closest real seat to effective RSP, only when within 0.05 m
  //   2. first real seatingPosition marked isPrimary
  //   3. first available real seat
  // Do not use the synthetic RSP as the authoritative P9 seat.
  const authoritativeSeat = useMemo(() => {
    if (!rsp || !seatingPositions.length) return null;

    const normalized = seatingPositions.map(normalizeSeat).filter(Boolean);
    if (normalized.length === 0) return null;

    // 1. Closest real seat within 0.05 m of effective RSP
    let closest = null;
    let closestDist = Infinity;
    for (const seat of normalized) {
      const dist = Math.hypot(seat.x - rsp.x, seat.y - rsp.y);
      if (dist < closestDist) {
        closestDist = dist;
        closest = seat;
      }
    }
    if (closest && closestDist <= 0.05) return closest;

    // 2. First real primary seat
    const primary = normalized.find((s) => s.isPrimary);
    if (primary) return primary;

    // 3. First available real seat (closest fallback)
    return closest || normalized[0];
  }, [rsp, seatingPositions]);

  // ── 9) Overhead zone bands (preferred placement) ────────────────────────
  // zoneBands must use the authoritative seat, not the synthetic RSP.
  const zoneBands = useOverheadZonesComputed({
    seatingPositions,
    heightM: roomDims.heightM,
    widthM: roomDims.widthM,
    lengthM: roomDims.lengthM,
    mlpY_m: authoritativeSeat?.y,
    mlp: authoritativeSeat,
    placedSpeakers,
    getCanonicalRole,
  });

  // ── 10) P9 snapshot — overhead spatial resolution ─────────────────────────
  // Uses the SAME production helpers as useRP22AnalysisEngine:
  //   getUpperSpeakersForSeat + computeUpperVerticalAnglesForSeat + levelP9_upperSpacing
  // Uses raw placedSpeakers (not filtered analysisSpeakers) for authoritative P9.
  // Uses the authoritative locked seat (not synthetic RSP) for P9 grading.
  // Representative (averaged) row positions are visual-only.
  const p9Snapshot = useMemo(() => {
    if (!rsp || !placedSpeakers.length) return null;

    // Stage B1: P9 headline geometry uses the synthetic green-dot RSP (rsp),
    // not the nearest real authoritativeSeat. authoritativeSeat is retained
    // in the return object for presentation/identification only.
    const p9RefSeat = { ...rsp, id: "mlp", isPrimary: true };
    const roomCenterX = roomDims.widthM / 2;
    const upperSpeakers = getUpperSpeakersForSeat(p9RefSeat, placedSpeakers, getCanonicalRole);

    // A. No overheads
    if (upperSpeakers.length === 0) {
      return {
        authoritativeSeatId: authoritativeSeat.id,
        authoritativeSeat,
        value: null,
        level: "N/A",
        worstGapDeg: null,
        rowElevations: [],
        gaps: [],
        representativeRows: [],
        representativeGaps: [],
        applicable: false,
        reason: "no_overhead_speakers",
        upperSpeakers: [],
        zoneBands,
        rsp,
        earHeightM,
      };
    }

    const result = computeUpperVerticalAnglesForSeat(p9RefSeat, upperSpeakers, roomCenterX);
    const { maxVerticalGapDeg, gaps, worstGap, rowElevations } = result;

    // Build representative rows for visual drawing (merge left+right by row)
    const rowMap = new Map();
    for (const elev of rowElevations) {
      if (!rowMap.has(elev.rowName)) {
        rowMap.set(elev.rowName, {
          rowName: elev.rowName,
          rowIndex: elev.rowIndex,
          sumY: 0,
          sumZ: 0,
          count: 0,
        });
      }
      const group = rowMap.get(elev.rowName);
      group.sumY += elev.avgY;
      group.sumZ += elev.avgZ;
      group.count += 1;
    }

    const representativeRows = [];
    for (const group of rowMap.values()) {
      const avgY = group.sumY / group.count;
      const avgZ = group.sumZ / group.count;
      const dz = avgZ - p9RefSeat.z;
      const dy = avgY - p9RefSeat.y;
      const elevDeg = Math.atan2(dz, dy) * 180 / Math.PI;
      representativeRows.push({
        rowName: group.rowName,
        rowIndex: group.rowIndex,
        avgY,
        avgZ,
        elevDeg,
      });
    }
    representativeRows.sort((a, b) => a.rowIndex - b.rowIndex);

    // Representative gaps for side-view display (front→mid, mid→rear)
    const representativeGaps = [];
    for (let i = 1; i < representativeRows.length; i++) {
      const prev = representativeRows[i - 1];
      const next = representativeRows[i];
      representativeGaps.push({
        fromRow: prev.rowName,
        toRow: next.rowName,
        deg: Math.abs(next.elevDeg - prev.elevDeg),
        fromElevDeg: prev.elevDeg,
        toElevDeg: next.elevDeg,
      });
    }

    // B. Single overhead row: P9 not applicable
    if (!Number.isFinite(maxVerticalGapDeg) || representativeRows.length < 2) {
      return {
        authoritativeSeatId: authoritativeSeat.id,
        authoritativeSeat,
        value: null,
        level: "N/A",
        worstGapDeg: null,
        rowElevations,
        gaps: [],
        representativeRows,
        representativeGaps,
        applicable: false,
        reason: "single_overhead_row",
        upperSpeakers,
        zoneBands,
        rsp,
        earHeightM,
      };
    }

    // C. Two or three overhead rows: geometry only. The published summary
    // below supplies the authoritative value and grade.
    return {
      authoritativeSeatId: authoritativeSeat.id,
      authoritativeSeat,
      value: maxVerticalGapDeg,
      level: null,
      worstGapDeg: worstGap?.deg ?? maxVerticalGapDeg,
      rowElevations,
      gaps,
      representativeRows,
      representativeGaps,
      applicable: true,
      reason: null,
      upperSpeakers,
      zoneBands,
      rsp,
      earHeightM,
    };
  }, [authoritativeSeat, placedSpeakers, roomDims.widthM, earHeightM, zoneBands, rsp]);

  // ── 10a) Published P5/P9 display authority ───────────────────────────
  // Geometry remains local because it only draws the diagrams. Every displayed
  // value and level is read directly from the canonical seat summary.
  const canonicalReportSeatId = engineeringSummary?.primary?.seatIds?.[0]
    ?? engineeringSummary?.project?.seatIds?.[0]
    ?? null;
  const canonicalSeatHud = canonicalReportSeatId
    ? engineeringSummary?.seatHudById?.[canonicalReportSeatId]
    : null;
  const canonicalP5 = canonicalSeatHud?.rp22?.p5 || null;
  const canonicalP9 = canonicalSeatHud?.rp22?.p9 || null;

  const p5SnapshotFinal = useMemo(() => {
    if (!p5Snapshot) return null;
    return {
      ...p5Snapshot,
      worstGapDeg: canonicalP5?.value ?? null,
      level: canonicalP5?.level ?? null,
      formatted: canonicalP5?.formatted ?? null,
      status: canonicalP5?.status ?? null,
      canonical: !!canonicalP5,
      canonicalSeatId: canonicalReportSeatId,
      geometryWorstGapDeg: p5Snapshot.worstGapDeg,
      geometryLevel: null,
    };
  }, [p5Snapshot, canonicalP5, canonicalReportSeatId]);

  const p9SnapshotFinal = useMemo(() => {
    if (!p9Snapshot) return null;
    return {
      ...p9Snapshot,
      level: canonicalP9?.level ?? null,
      value: canonicalP9?.value ?? null,
      formatted: canonicalP9?.formatted ?? null,
      status: canonicalP9?.status ?? null,
      canonical: !!canonicalP9,
      canonicalSeatId: canonicalReportSeatId,
      geometryWorstGapDeg: p9Snapshot.worstGapDeg,
      geometryLevel: null,
    };
  }, [p9Snapshot, canonicalP9, canonicalReportSeatId]);

  // The canonical saved display authority, stated once for the whole report. The
  // project's own record and the design state's own screen both carry it, so a
  // television is named and presented as a television whether its type was chosen
  // in the display dropdown or in the manual size workflow. It is never inferred
  // from an aspect ratio or a dimension: resolveDisplayType is the one authority.
  const reportProjectDetails = useMemo(() => {
    // The pinned publication is the authority for the report's DESIGN facts, and
    // its facts win. Its project IDENTITY — the client, the reference, the dates
    // and the owning account — is project metadata: where the publication pinned
    // none, the project's own record supplies it, so a report generated from a
    // publication frozen before that identity travelled with it still prints the
    // client and the reference the project holds instead of a dash. An identity
    // the publication did pin is never overwritten, and no design fact is read
    // from the live project here.
    const frozen = frozenPublicationProject(engineeringAuthority.publication, savedSnapshot);
    const merged = frozen ? { ...(projectDetails || {}), ...frozen } : projectDetails;
    if (!merged) return merged;
    return { ...merged, display_type: resolveDisplayType({ ...merged, ...(screen || {}) }) };
  }, [projectDetails, engineeringAuthority.publication, screen, savedSnapshot]);

  return {
    projectId,
    versionId,
    versionNumber: reportProjectDetails?.version_number ?? versionNumber,
    versionName: reportProjectDetails?.version_name ?? versionName,
    engineeringAuthority,
    publication: engineeringAuthority.publication,
    projectDetails: reportProjectDetails,
    reportApp:app,
    publicationGate:engineeringAuthority.publicationGate,
    publicationAttempt:engineeringAuthority.publicationAttempt,
    hydrating: hydrating || engineeringAuthority.loading,
    hydrated: hydratedProjectId === projectId && !hydrating && !engineeringAuthority.loading,
    roomDims,
    screen,
    screenFrontPlaneM,
    screenWidthM,
    rsp,
    rspSourceLabel,
    p5Snapshot: p5SnapshotFinal,
    p9Snapshot: p9SnapshotFinal,
    analysisSpeakers,
    // Canonical published authorities
    engineeringSummary,
    analysisResult,
    // The full authority snapshot (publication identity + presentation payload).
    // Read only, so a saved report can record the exact publication it came from.
    authoritySnapshot: publishedEngineering,
    reportComplete: engineeringAuthority.reportComplete,
    geometryVerified: engineeringAuthority.geometryVerified && (!requestedVersionId || versionId === requestedVersionId)
      && hydratedProjectId === projectId && hydratedRequestVersionId === (requestedVersionId || null),
    reportCompleteness: engineeringAuthority.reportCompleteness,
    bassRestoreFailed: engineeringAuthority.bassRestoreFailed,
    readFailed: engineeringAuthority.readFailed,
    readError: engineeringAuthority.readError || engineeringAuthority.bassRestoreError || null,
    retry: engineeringAuthority.retry,
    allSeatSplMetrics,
    authoritativeSeat,
    seatingPositions,
    placedSpeakers,
    subwooferInstances: Array.isArray(app?.subwooferInstances) ? app.subwooferInstances : [],
    earHeightM,
  };
}