import { PERSISTENCE_OUTCOME as OUTCOME, persistenceError, verificationError, editingUnavailableError } from "@/components/room/bass/persistenceOutcome.js";
import { shouldArmDesignAutosave } from "@/components/state/autosaveIntent";
import { useEditingControlState } from '@/components/roomdesigner/useEditingControl';
import { beginSaveMeasurement } from '@/components/systemHealth/saveReliabilityMonitor';
import { observeSaveEvidence } from '@/components/state/saveReliabilityEvidence';
// Extracted verbatim from src/pages/RoomDesigner.jsx (lines 204–1132)
import { useState, useCallback, useEffect, useRef } from "react";
import { registerElectronicPersistence } from "@/components/room/bass/optimiseWorkflow/electronicPersistence.js";
import { Project } from "@/entities/Project";
import { DESIGN_CONFLICT, PROTECTED_SAVE_MESSAGE, isProtectedBaseline, createSaveBaseline, sameHydratedDesign, assertSaveBaseline, assertDesignUnchanged, saveDesignConditionally, saveVersionOnlyConditionally, saveSharedConditionally } from "@/components/state/conditionalDesignSave";
import { base44 } from "@/api/base44Client";
import { readProjectRecord, readProjectVersionRecord, invalidateProjectRead } from "@/components/state/projectReadCache";
import { isSharedProject } from "@/components/state/sharedProjectStore";
import { getSaveMode, saveDesignStateRouted, getSaveBlockedMessage } from "@/components/state/sharedProjectSave";
import { buildReadFailureContext } from "@/components/state/projectReadFailureMeta";
import { mergeProjectAndVersion, buildDesignState, buildSharedUpdate } from "@/lib/versionAuthority";
import { manualSizeFromPersisted } from "@/components/models/screen/manualScreenConfig";
import { serializeProject } from "@/components/utils/serializeProject";
import { resolveAbfuserQuantityFromProject } from "@/components/utils/abfuserQuantityMigration";
import { readPersistedScreenPlaneM } from "@/components/utils/screenPlanePersistence";
import { deriveSubwoofersFromCfg } from "@/components/utils/deriveSubwoofersFromCfg";
// Stage 1: subwooferInstances is the new canonical authority for bass analysis.
// deriveSubwoofersFromCfg remains as a legacy fallback only.
import { parseProjectJson } from "@/components/roomdesigner/RoomDesignerHelpers";
import { hydrateProjectIntoAppState } from "@/components/utils/hydrateProjectIntoAppState";
import { INSTANCE_STATUS, MIGRATION_STATE } from "@/components/utils/subwooferInstanceCompatibility";
import { canSave as hydrationCanSave, markLoaded, markError, createAuthority } from "@/components/state/hydrationAuthority";
import { logSaveEvent } from "@/components/state/saveAuditLog";
import {
  beginDesignHydration,
  completeDesignHydration,
  failDesignHydration,
  getProjectHydration,
} from "@/components/state/projectHydrationStore";
import { checkDestructiveSave } from "@/components/state/destructiveSaveTripwire";
import { useAppliedCalibrationAuthority } from "@/components/room/bass/appliedCalibrationAuthority/appliedCalibrationAuthorityStore.js";
import { serializeAppliedCalibration } from "@/components/room/bass/appliedCalibrationAuthority/appliedCalibrationPersistence.js";
import { useOptimiserPlanAuthority, getOptimiserPlanAuthority, setOptimiserPlanAuthority, subscribeOptimiserPlan } from "@/components/room/bass/optimiserPlan/optimiserPlanStore.js";
import { serializeOptimiserPlan, acknowledgeOptimiserPlanSave } from "@/components/room/bass/optimiserPlan/optimiserPlanPersistence.js";
import { sameCompletedPlan, planSaveDeadline, joinDesignAutosave } from "@/components/room/bass/optimiserPlan/completedPlanSave.js";
import { engineeringIdentity, sharedFromSignature, checkPlanDesignCompatibility } from "@/components/room/bass/optimiserPlan/planDesignCompatibility.js";
import { observePlanBinding, bindPersistedPlan, planMatchesIdentity, selectOutgoingPlan } from "@/components/room/bass/optimiserPlan/planBinding.js";
import { hydratedEngineeringProjection } from "@/components/room/bass/optimiserPlan/hydratedEngineeringProjection.js";
import { OPTIMISER_FAILURE_STATUS } from "@/components/room/bass/optimiserPlan/optimiserPlanConstants.js";
import { resolveLandedPlanRecovery } from "@/components/room/bass/optimiserPlan/resolveLandedPlanRecovery.js";
import { assembleSharedRecoveryProof, createSharedRecoveryProjectReader } from "@/components/room/bass/optimiserPlan/assembleSharedRecoveryProof.js";
import { getEditingControlState } from "@/components/state/editingControlStore";
import { invokePilotRequest } from "@/components/state/pilotRequestCoordination";
import { newCorrelationId } from "@/components/state/correlationId";
import {
  COMMERCIAL_BLOCK_REASON,
  clearCommercialEdits,
  createCommercialAuthority,
  guardCommercialSave,
  markCommercialHydrated,
  normaliseCommercialSelections,
  setActiveCommercialAuthority,
  summariseCommercialSelections,
} from "@/components/state/commercialHydrationAuthority";

// Hook to encapsulate project loading, saving, and state management
export function useProjectLoader(
appState, // Pass appState directly for setters
{
  projectIdFromUrl,
  dolbyPreset,
  dimensions, // This will now be stableDimensions, derived from appState.roomDims
  screen, seatingPositions, roomElements, overlays, frozenTabs,
  setDimensions, // This will now be appState.setRoomDims
  setScreen, setSeatingPositions, setRoomElements, setOverlays, setDolbyConfig,
  setDolbyPreset, // Added to update the local state in RoomDesignerWithState
  setSpeakerSystem, // From useSpeakerSystemStore, passed down
  placedSpeakers, // Now taken from the prop
  sevenBedLayoutType, // This is now passed in
  setSevenBedLayoutType,
  frontSubsCfg, // Pass sub config for saving
  rearSubsCfg, // Pass sub config for saving
  setFrontSubsCfg, // Pass setter
  setRearSubsCfg, // Pass setter
  // NEW: LCR Aiming props
  lcrAimMode,
  setLcrAimMode,
  // NEW: Front Wide Toggle
  enableFrontWides,
  setEnableFrontWides,
  // NEW: SPL Handoff data for saving
  selectedSpeakersByRole, // Now comes from appState
  setSelectedSpeakersByRole, // Setter for appState
  speakerNodes, // Now comes from appState
  setSpeakerNodes, // Setter for appState
  // NEW: Overhead selections for persistence
  overheadGlobalModel,
  setOverheadGlobalModel,
  overheadFrontOverride,
  setOverheadFrontOverride,
  overheadMidOverride,
  setOverheadMidOverride,
  overheadRearOverride,
  setOverheadRearOverride,
  useFrontGlobal,
  setUseFrontGlobal,
  useMidGlobal,
  setUseMidGlobal,
  useRearGlobal,
  setUseRearGlobal,
  // NEW: Row Spacing
  rowSpacingM,
  setRowSpacingM,
  // NEW: Seats Per Row By Row
  seatsPerRowByRow,
  setSeatsPerRowByRow,
  // NEW: Free Move LCR
  freeMoveLcr,
  setFreeMoveLcr,
  // NEW: Bed-layer surround persistence
  globalSurroundModel,
  setGlobalSurroundModel,
  extraSurroundCount,
  setExtraSurroundCount,
  // stableDimensions alias (needed in save/autosave buildProjectData)
  stableDimensions,
  // isProjectMode is retained for signature compatibility; a valid project is
  // always required (the page shell redirects to Projects when none is present),
  // so the local-draft / scratch path is retired.
  isProjectMode,
}) {
  const [projectIdState, setProjectIdState] = useState(projectIdFromUrl);
  const [projectNameState, setProjectNameState] = useState("Untitled Room"); // Internal projectName for loader
  const [loadState, setLoadState] = useState({ phase: "idle", error: null, name: null });
  const [autosaveStatus, setAutosaveStatus] = useState("idle");
  const hydratedRoomDimsProjectIdRef = useRef(null);
  // Tracks the loaded project's room_dimensions_edited flag so serializeProject
  // never resets it to false. Set during loadProject, cleared on project switch.
  const loadedRoomDimensionsEditedRef = useRef(false);
  // Hydration authority — gates ALL database writes. A project must reach
  // status "loaded" with matching projectId + loadGenerationId before any
  // save (autosave or manual) is permitted.
  const loadGenerationRef = useRef(0);
  const loadAttemptRef = useRef(0);
  const hydrationAuthorityRef = useRef(null);
  // Structural counts snapshot from the hydrated DB record, used by the
  // destructive-save tripwire to detect accidental hydration wipes.
  const hydratedStructuralCountsRef = useRef(null);
  // Active ProjectVersion ID — tracks which version's design_state is loaded.
  // Set during loadProject, used by autosave/manual save to write design_state
  // to the correct ProjectVersion record.
  const activeVersionIdRef = useRef(null);
  const saveBaselineRef = useRef(null);
  // Commercial-collection hydration gate. A database write is refused until the
  // priced selections of this exact project + version — manual extras, acoustic
  // treatment, price-display basis — have finished loading, and a populated
  // selection may not collapse to a default without a real designer edit.
  const commercialAuthorityRef = useRef(null);
  // Opening and hydration are read-only. Autosave is armed only after a user
  // interaction occurs after the current project has finished loading.
  const autosaveUserArmedRef = useRef(false);

  // Active Project ID — resolved from URL params / props. Declared early so
  // hooks below (e.g. useAppliedCalibrationAuthority) can reference it
  // without hitting a temporal-dead-zone error.
  const activeProjectId = (() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get("projectId") || params.get("project") || params.get("id") || projectIdFromUrl || null;
    } catch {
      return projectIdFromUrl || null;
    }
  })();

  // Subscribe to the Applied Calibration Authority so autosave re-runs when
  // the authority changes (accept, continue, reset, manual edit). The hook
  // returns the current authority object; serializeAppliedCalibration converts
  // it to a plain object for persistence in design_state.
  const appliedCalAuthority = useAppliedCalibrationAuthority(
    activeProjectId || projectIdState || null,
    appState?.activeVersionId || null,
  );

  // The saved ADI Optimisation Plan (evaluated optimiser result) is persisted
  // on the same per-version basis, so the optimisation plan returns on reopen
  // and is never recomputed to recreate the recommendation.
  const optimiserPlanAuthority = useOptimiserPlanAuthority(
    activeProjectId || projectIdState || null,
    appState?.activeVersionId || null,
  );

  // SHARED PAYLOAD BUILDER — single source of truth for both autosave and manual save.
  // Both paths must use this function so their signatures are always identical.
  const buildSharedProjectPayload = useCallback(() => {
    const liveFrontSubsCfg = appState?.frontSubsCfg ?? frontSubsCfg;
    const liveRearSubsCfg  = appState?.rearSubsCfg  ?? rearSubsCfg;
    const projectData = serializeProject({
      name: projectNameState,
      roomDims: appState.roomDims,
      dimensions: appState.roomDims,
      roomOrientation: appState?.roomOrientation,
      screen,
      seatingPositions: appState?.seatingPositions || seatingPositions || [],
      seatsPerRowByRow,
      rowSpacingM,
      seatingRows: appState?.seatingRows,
      seatsPerRow: appState?.seatsPerRow,
      seatSpacing: appState?.seatSpacing,
      mlpBasis: appState?.mlpBasis,
      seatingBlockOffset: appState?.seatingBlockOffset,
      rowEarHeights: appState?.rowEarHeights,
      linkEarPlatformHeights: appState?.linkEarPlatformHeights,
      placedSpeakers: appState?.speakerSystem?.placedSpeakers || placedSpeakers || [],
      roomElements,
      selectedSpeakersByRole: appState.selectedSpeakersByRole,
      speakerNodes: appState.speakerNodes,
      dolbyLayout: dolbyPreset,
      overlays,
      frozenTabs,
      sevenBedLayoutType,
      frontSubsCfg: liveFrontSubsCfg,
      rearSubsCfg: liveRearSubsCfg,
      subwooferInstances: appState?.subwooferInstances ?? null,
      lcrAimMode,
      enableFrontWides,
      free_move_lcr: !!freeMoveLcr,
      globalSurroundModel,
      extraSurroundCount,
      overheadGlobalModel,
      overheadFrontOverride,
      overheadMidOverride,
      overheadRearOverride,
      useFrontGlobal,
      useMidGlobal,
      useRearGlobal,
      screenFrontPlaneM: appState.screenFrontPlaneM,
      splConfig: appState.splConfig,
      p12Mode: appState.p12Mode,
      p12Level: appState.p12Level,
      aimFrontWidesAtMLP: appState?.aimFrontWidesAtMLP,
      aimSideSurroundsAtMLP: appState?.aimSideSurroundsAtMLP,
      aimRearSurroundsAtMLP: appState?.aimRearSurroundsAtMLP,
      rspMode: appState?.rspMode,
      manualRspY_m: appState?.manualRspY_m,
      manualRspX_m: appState?.manualRspX_m,
      designatedRspSeatId: appState?.designatedRspSeatId,
      viewingPriority: appState?.viewingPriority,
      acousticTreatmentEnabled: appState?.acousticTreatmentEnabled,
      selectedAbfuserQty: appState?.selectedAbfuserQty,
      abfuserQtySource: appState?.abfuserQtySource,
      legacyAbfuserAutoQty: appState?.legacyAbfuserAutoQty,
      p15ConstructionLevel: appState?.p15ConstructionLevel,
      p21EarlyReflectionPreset: appState?.p21EarlyReflectionPreset,
      existingRoomDimensionsEdited: loadedRoomDimensionsEditedRef.current,
      appliedCalibration: serializeAppliedCalibration(appliedCalAuthority),
      optimiserPlan: serializeOptimiserPlan(getOptimiserPlanAuthority(
        activeProjectId || projectIdState || null,
        appState?.activeVersionId || null,
      )),
      // Commercial selections (per-version). Read from hydrated app state, so a
      // save can never invent a default for a value that failed to load.
      manualExtras: appState?.manualExtras,
      priceMode: appState?.priceMode,
      showPrices: appState?.showPrices,
      difficultyMultiplier: appState?.difficultyMultiplier,
    });
    // Outgoing payload boundary: a completed ADI plan rides on this payload only
    // when it is bound to this payload's engineering inputs. Otherwise the
    // previously stored plan stays and the rest of the payload saves normally.
    if (projectData?.optimiser_plan) {
      projectData.optimiser_plan = selectOutgoingPlan(
        globalThis[`__rdAutosaveRefs_${activeProjectId || projectIdState || ""}`],
        projectData.optimiser_plan,
        hydratedEngineeringProjection(buildDesignState(projectData), buildSharedUpdate(projectData)),
      );
    }
    return projectData;
  }, [
    projectNameState, appState, frontSubsCfg, rearSubsCfg, screen,
    appState?.subwooferInstances,
    seatingPositions, seatsPerRowByRow, rowSpacingM, placedSpeakers,
    roomElements, dolbyPreset, overlays, frozenTabs, sevenBedLayoutType,
    lcrAimMode, enableFrontWides, freeMoveLcr,
    overheadGlobalModel, overheadFrontOverride, overheadMidOverride, overheadRearOverride,
    useFrontGlobal, useMidGlobal, useRearGlobal,
    appState?.acousticTreatmentEnabled, appState?.selectedAbfuserQty,
    appState?.abfuserQtySource, appState?.legacyAbfuserAutoQty,
    appState?.manualExtras, appState?.priceMode,
    appState?.showPrices, appState?.difficultyMultiplier,
    appState?.aimFrontWidesAtMLP, appState?.aimSideSurroundsAtMLP, appState?.aimRearSurroundsAtMLP,
    appliedCalAuthority,
    optimiserPlanAuthority,
  ]);

  const parseMaybe = useCallback((val, fallback) => {
    if (val == null) return fallback;
    if (Array.isArray(val)) return val;
    if (typeof val === "object") return val; // plain object from API — return as-is
    if (typeof val === "string" && val.trim()) {
      try {return JSON.parse(val);} catch {/* ignore */}
    }
    return fallback;
  }, []);

  const hydrateFromProject = useCallback((p) => {
    if (!p) return;

    // DEBUG: Log what we're loading
    if (globalThis.__B44_LOGS) console.log('[RD] hydrateFromProject', {
      id: p.id, name: p.name,
      seating_positions: typeof p.seating_positions === 'string' ? p.seating_positions.slice(0, 200) : p.seating_positions,
      selected_speakers: typeof p.selected_speakers === 'string' ? p.selected_speakers.slice(0, 200) : p.selected_speakers
    });

    hydrateProjectIntoAppState(p, appState, {
      setScreen, setDolbyConfig, setDolbyPreset,
      setSevenBedLayoutType, setLcrAimMode, setEnableFrontWides, setFreeMoveLcr,
      setOverheadGlobalModel, setOverheadFrontOverride, setOverheadMidOverride, setOverheadRearOverride,
      setUseFrontGlobal, setUseMidGlobal, setUseRearGlobal,
      setRowSpacingM, setSeatsPerRowByRow,
      setSeatingRows: appState?.setSeatingRows,
      setSeatsPerRow: appState?.setSeatsPerRow,
      setSeatSpacing: appState?.setSeatSpacing,
      setMlpBasis: appState?.setMlpBasis,
      setSeatingBlockOffset: appState?.setSeatingBlockOffset,
      setRowEarHeights: appState?.setRowEarHeights,
      setOverlays, setSeatingPositions, setRoomElements,
      setFrontSubsCfg, setRearSubsCfg,
      setSelectedSpeakersByRole, setSpeakerNodes, setSpeakerSystem,
      setGlobalSurroundModel,
      setExtraSurroundCount,
      setRspMode: appState?.setRspMode,
      setManualRspY_m: appState?.setManualRspY_m,
      setManualRspX_m: appState?.setManualRspX_m,
      setDesignatedRspSeatId: appState?.setDesignatedRspSeatId,
      setLinkEarPlatformHeights: appState?.setLinkEarPlatformHeights,
      });
  }, [
  appState?.setRoomDims,
  setScreen, setDolbyConfig, setDolbyPreset, setSevenBedLayoutType, setLcrAimMode,
  setEnableFrontWides, setFreeMoveLcr,
  setOverheadGlobalModel, setOverheadFrontOverride, setOverheadMidOverride, setOverheadRearOverride,
  setUseFrontGlobal, setUseMidGlobal, setUseRearGlobal,
  setRowSpacingM, setSeatsPerRowByRow,
  setOverlays, setSeatingPositions, setRoomElements,
  setFrontSubsCfg, setRearSubsCfg,
  setSelectedSpeakersByRole, setSpeakerNodes, setSpeakerSystem]
  );


  const loadProject = useCallback(async (signal, idOverride, forceRefresh = false, beforeEditing = false) => {
    const id = idOverride || activeProjectId || projectIdState;
    if (!id) return;
    // Detect that ProjectDesignHydrator (in the ProjectGate loading shell) has
    // ALREADY hydrated THIS EXACT project. Read the canonical store (not a
    // readiness boolean + any versionId) so the check is identity-exact: the
    // store's projectId must match, design must be "loaded", and there must be
    // no error. This covers a brand-new project whose V1 version has not been
    // created yet (activeVersionId is legitimately null in that case).
    // A manual reload (reloadProject) passes forceRefresh=true to force a full
    // re-hydrate regardless, without remounting an already open editor.
    const canonical = getProjectHydration();
    const wasAlreadyHydrated = canonical.projectId === id
      && canonical.design === "loaded"
      && !canonical.error;
    if (!wasAlreadyHydrated) {
      appState?.setProjectHydrationReady?.(false);
    }
    const loadGeneration = loadGenerationRef.current;
    const loadAttempt = ++loadAttemptRef.current;
    const loadIsCurrent = () => !signal?.aborted
      && loadGeneration === loadGenerationRef.current
      && loadAttempt === loadAttemptRef.current;
    const assertLoadCurrent = () => {
      if (!loadIsCurrent()) {
        throw new DOMException("The design selection changed during refresh.", "AbortError");
      }
    };
    const beginLocalHydration = () => {
      hydrationAuthorityRef.current = createAuthority(id, loadGeneration);
      commercialAuthorityRef.current = createCommercialAuthority({
        projectId: id, versionId: null, loadGenerationId: loadGeneration,
      });
      setActiveCommercialAuthority(commercialAuthorityRef.current);
      clearCommercialEdits();
    };
    if (!beforeEditing) beginLocalHydration();
    if (!wasAlreadyHydrated) {
      setLoadState({ phase: "loading", error: null, name: null });
      // Publish the canonical hydration state so no surface renders this project's
      // placeholder data while the saved design state is still loading.
      beginDesignHydration(id);
    }
    const pathway = isSharedProject(id) ? "shared" : "owned";
    let failingOperation = "readProjectRecord";
    try {
      // AbortController signal is not directly supported by the SDK, but the operation is fast.
      const project = await readProjectRecord(id, { forceSharedRefresh: forceRefresh });
      assertLoadCurrent();

      if (project) {
      let p = project;
      if (globalThis.__B44_LOGS) console.log('[RD] loadProject result', { projectIdState, id: p?.id, name: p?.name });

      // ─── Version migration & loading ──────────────────────────────────
      // Ensure the project has a V1 ProjectVersion (lazy migration).
      // Then load the active version's design_state and merge with the
      // Project's shared fields for hydration.
      let mergedP = p;
      let loadedSaveVersion = null;
      let createdMigrationVersionId = null;
      // A version read failure is handled by the outer load-error boundary;
      // it must never become a successful legacy/default design load.
      {
        if (!p?.active_version_id && !isSharedProject(id)) {
          failingOperation = "migrateProjectVersions";
          const migRes = await base44.functions.invoke('migrateProjectVersions', { project_id: id });
          assertLoadCurrent();
          if (migRes?.data?.version_id) {
            if (migRes.data.migrated === true) createdMigrationVersionId = migRes.data.version_id;
            invalidateProjectRead(id);
            failingOperation = "readProjectRecord";
            const reloaded = await readProjectRecord(id);
            assertLoadCurrent();
            if (reloaded) p = reloaded;
          }
        }
        if (p?.active_version_id) {
          failingOperation = "readProjectVersionRecord";
          const version = await readProjectVersionRecord(p.active_version_id);
          assertLoadCurrent();
          if (!version || version.id !== p.active_version_id || version.project_id !== id) {
            throw new Error("The selected design version could not be loaded for this project. Retry opening it.");
          }
          loadedSaveVersion = version;
          mergedP = mergeProjectAndVersion(p, version);
        } else {
          throw new Error("The project has no saved design version. Retry opening it.");
        }
      }

      const loadedSaveBaseline = createSaveBaseline(p, loadedSaveVersion);
      const currentCanonical = getProjectHydration();
      const previousBaseline = saveBaselineRef.current || currentCanonical.identity?.saveBaseline;
      const sameSharedDesign = isSharedProject(id) && currentCanonical.projectId === id
        && currentCanonical.design === "loaded" && !currentCanonical.error
        && sameHydratedDesign(previousBaseline, loadedSaveBaseline);
      if (beforeEditing && sameSharedDesign) {
        saveBaselineRef.current = loadedSaveBaseline;
        activeVersionIdRef.current = loadedSaveVersion.id;
        hydrationAuthorityRef.current = markLoaded(createAuthority(id, loadGeneration));
        return;
      }
      if (beforeEditing) {
        autosaveUserArmedRef.current = false;
        beginLocalHydration();
      }

      // Skip the state overwrite when ProjectDesignHydrator already hydrated —
      // hydrateFromProject would clobber any user change made during the boot
      // re-load window (e.g. the first seat-count change on a new project).
      const hydratedVersionId = canonical.identity?.activeVersionId || null;
      // A newly created V1 seeds this same legacy design. Preserve a genuine
      // first interaction made while that migration was pending. An existing
      // version found by migration never qualifies for this exception.
      const sameLegacyDesignJustVersioned = !hydratedVersionId
        && !appState?.activeVersionId
        && createdMigrationVersionId === p.active_version_id;
      // Shared views have no local edits to preserve. Apply the authorised
      // saved state at the designer handoff even if the opening gate loaded it.
      const canRetainHydratedDesign = !forceRefresh && !isSharedProject(id) && wasAlreadyHydrated
        && (hydratedVersionId === p.active_version_id || sameLegacyDesignJustVersioned)
        && (!appState?.activeVersionId || appState.activeVersionId === hydratedVersionId);
      if (!canRetainHydratedDesign && !(sameSharedDesign && !forceRefresh)) {
        appState?.setProjectHydrationReady?.(false);
        hydrateFromProject(mergedP);
      }
      // Commit the version identity only after that exact version's design is
      // available. A later pointer must not relabel an earlier AppState.
      saveBaselineRef.current = canRetainHydratedDesign && !sameLegacyDesignJustVersioned
        ? canonical.identity?.saveBaseline || null
        : loadedSaveBaseline;
      activeVersionIdRef.current = p.active_version_id;
      appState?.setActiveVersionId?.(p.active_version_id);
      setProjectNameState(mergedP?.name || "Project"); // Update internal projectName state
      // Capture the loaded room_dimensions_edited flag so the autosave path
      // never resets it to false. Defaults to false for pre-feature projects.
      loadedRoomDimensionsEditedRef.current = mergedP?.room_dimensions_edited === true;
      setLoadState({ phase: "loaded", error: null, name: mergedP?.name || "Project" });
      completeDesignHydration(id, {
        name: mergedP?.name || null,
        clientName: mergedP?.client_name || null,
        projectReference: mergedP?.project_reference || null,
        activeVersionId: mergedP?.active_version_id || null,
        saveBaseline: saveBaselineRef.current,
        installedBassOnOpen: mergedP?.subwooferInstances?.some?.(sub => sub?.model && sub.enabled !== false) === true,
      });
      // Only enable saving after successful same-project hydration.
      hydrationAuthorityRef.current = markLoaded(hydrationAuthorityRef.current);
      appState?.setProjectHydrationReady?.(true);
      // Commercial hydration complete: this version's priced selections are
      // loaded, so autosave may now write them.
      commercialAuthorityRef.current = markCommercialHydrated(
        createCommercialAuthority({
          projectId: id,
          versionId: activeVersionIdRef.current,
          loadGenerationId: loadGenerationRef.current,
        }),
        normaliseCommercialSelections(mergedP),
      );
      setActiveCommercialAuthority(commercialAuthorityRef.current);
      // Snapshot structural counts for the destructive-save tripwire.
      const _parseArr = (v) => { if (Array.isArray(v)) return v; if (typeof v === "string") { try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; } } return []; };
      hydratedStructuralCountsRef.current = {
        speakers: _parseArr(mergedP?.selected_speakers).length,
        subs: Array.isArray(mergedP?.subwooferInstances) ? mergedP.subwooferInstances.length : 0,
        roomElements: _parseArr(mergedP?.room_elements).length,
        seatingPositions: _parseArr(mergedP?.seating_positions).length,
        dolbyConfig: mergedP?.dolby_config || "5.1",
      };

      // Stamp the loaded signature using the same serializeProject() shape that
      // autosave/manual save compare against, so the autosave effect does not
      // falsely mark the freshly loaded project as dirty.
      // CRITICAL: the signature baseline is built from the MERGED version data
      // (mergedP), never from the raw Project entity. Per-version design fields
      // live in design_state; reading raw p would baseline against stale legacy
      // fields and cause false dirty detection after a version switch.
      const loadedId = mergedP?.id || p?.id || id;
      if (loadedId) {
        const loadedRefKey = `__rdAutosaveRefs_${loadedId}`;
        if (!globalThis[loadedRefKey]) {
          globalThis[loadedRefKey] = {
            dirty: false, inFlight: false,
            lastSavedSig: "", lastSavedSharedSig: "", lastQueuedSig: "",
            lastSaveAt: 0, intervalId: null, debounceId: null, saveToken: 0,
          };
        }
        const rLoad = globalThis[loadedRefKey];

        // Parse entity fields exactly as hydrateProjectIntoAppState does,
        // then feed them into serializeProject() so the sig format matches autosave.
        const _parseMaybe = (val, fallback) => {
          if (val == null) return fallback;
          if (Array.isArray(val) || (typeof val === "object")) return val;
          if (typeof val === "string" && val.trim()) { try { return JSON.parse(val); } catch { /* */ } }
          return fallback;
        };
        let loadedRoomDims = { widthM: 4.5, lengthM: 6.0, heightM: 2.4 };
        if (mergedP?.roomDims) {
          try {
            const rd = JSON.parse(mergedP.roomDims);
            loadedRoomDims = { widthM: Number(rd?.widthM ?? rd?.width) || 4.5, lengthM: Number(rd?.lengthM ?? rd?.length) || 6.0, heightM: Number(rd?.heightM ?? rd?.height) || 2.4 };
          } catch { loadedRoomDims = { widthM: Number(mergedP?.room_width) || 4.5, lengthM: Number(mergedP?.room_length) || 6.0, heightM: Number(mergedP?.room_height) || 2.4 }; }
        } else {
          loadedRoomDims = { widthM: Number(mergedP?.room_width) || 4.5, lengthM: Number(mergedP?.room_length) || 6.0, heightM: Number(mergedP?.room_height) || 2.4 };
        }
        const loadedScreen = {
          visibleWidthInches: Number(mergedP?.screen_size) || 120,
          aspectRatio: mergedP?.aspect_ratio || "16:9",
          manualMode: !!mergedP?.manual_dimensions,
          manualWidthM: Number(mergedP?.manual_width_m) || 0,
          manualHeightM: Number(mergedP?.manual_height_m) || 0,
          // The baseline must carry the same manual authority hydration restores,
          // so a freshly loaded project is never marked dirty by the override.
          manualSize: manualSizeFromPersisted(mergedP),
          mountMode: mergedP?.screen_mount_mode || "floating",
          floatDepthM: Number(mergedP?.float_depth_m) || 0.2,
          showScreenPlane: !!mergedP?.show_screen_plane,
          showCavity: !!mergedP?.show_cavity,
          showScreenWall: !!mergedP?.show_screen_wall,
          speakerClearanceM: Number(mergedP?.speaker_clearance_m) || 0.02,
          heightFromFloorM: typeof mergedP?.screen_height_from_floor === "number" ? mergedP.screen_height_from_floor : 0.5,

          // CRITICAL: restore TV preset state
          tvPresetKey: mergedP?.tv_preset_key ?? null,
          tvWidthMm: Number(mergedP?.tv_width_mm) || null,
          // The baseline must carry the same screen border thickness hydration
          // restores, so the stored engineering identity matches the live one.
          borderThicknessM: Number(mergedP?.border_thickness_m) || 0.08,
        };
        const loadedFrontSubsCfg = _parseMaybe(mergedP?.front_subs_cfg ?? mergedP?.frontSubsCfg, null);
        const loadedRearSubsCfg  = _parseMaybe(mergedP?.rear_subs_cfg  ?? mergedP?.rearSubsCfg,  null);
        // The commercial baseline uses the SAME normaliser as hydration, so a
        // freshly loaded project can never be marked dirty by a commercial field.
        const loadedCommercial = normaliseCommercialSelections(mergedP);
        const loadedProjectData = serializeProject({
          name: mergedP?.name || "Untitled Room",
          roomDims: loadedRoomDims,
          dimensions: loadedRoomDims,
          roomOrientation: mergedP?.room_orientation || "length_front",
          screen: loadedScreen,
          seatingPositions: _parseMaybe(mergedP?.seating_positions, []),
          seatsPerRowByRow: _parseMaybe(mergedP?.seats_per_row_by_row, []),
          rowSpacingM: Number(mergedP?.row_spacing_m) || 1.8,
          placedSpeakers: _parseMaybe(mergedP?.selected_speakers, []),
          roomElements: _parseMaybe(mergedP?.room_elements, []),
          selectedSpeakersByRole: _parseMaybe(mergedP?.selected_speakers_by_role, {}),
          speakerNodes: _parseMaybe(mergedP?.spl_speaker_nodes, []),
          dolbyLayout: mergedP?.dolby_config || "5.1",
          overlays: _parseMaybe(mergedP?.overlays, {}),
          frozenTabs: _parseMaybe(mergedP?.frozen_tabs, {}),
          sevenBedLayoutType: mergedP?.seven_bed_layout_type || "rears",
          frontSubsCfg: loadedFrontSubsCfg,
          rearSubsCfg: loadedRearSubsCfg,
          subwooferInstances: _parseMaybe(mergedP?.subwooferInstances, null),
          lcrAimMode: mergedP?.lcr_aim_mode || "angled",
          enableFrontWides: !!mergedP?.enable_front_wides,
          free_move_lcr: !!mergedP?.free_move_lcr,
          globalSurroundModel: mergedP?.global_surround_model || null,
          extraSurroundCount: Number(mergedP?.extra_surround_count) || 0,
          overheadGlobalModel: mergedP?.overhead_global_model || null,
          overheadFrontOverride: mergedP?.overhead_front_override || null,
          overheadMidOverride: mergedP?.overhead_mid_override || null,
          overheadRearOverride: mergedP?.overhead_rear_override || null,
          useFrontGlobal: typeof mergedP?.use_front_global === "boolean" ? mergedP.use_front_global : true,
          useMidGlobal: typeof mergedP?.use_mid_global === "boolean" ? mergedP.use_mid_global : true,
          useRearGlobal: typeof mergedP?.use_rear_global === "boolean" ? mergedP.use_rear_global : true,
          screenFrontPlaneM: readPersistedScreenPlaneM(mergedP?.screen_front_plane_m),
          splConfig: _parseMaybe(mergedP?.spl_config, null),
          p12Mode: mergedP?.spl_config?.p12_mode ?? null,
          p12Level: mergedP?.spl_config?.p12_level ?? null,
          aimFrontWidesAtMLP: !!mergedP?.aim_front_wides_at_mlp,
          aimSideSurroundsAtMLP: !!mergedP?.aim_side_surrounds_at_mlp,
          aimRearSurroundsAtMLP: !!mergedP?.aim_rear_surrounds_at_mlp,
          rspMode: mergedP?.rsp_mode || "auto_from_screen",
          manualRspY_m: (() => { const v = Number(mergedP?.manual_rsp_y_m); return Number.isFinite(v) ? v : null; })(),
          manualRspX_m: (() => { const v = Number(mergedP?.manual_rsp_x_m); return Number.isFinite(v) ? v : null; })(),
          designatedRspSeatId: typeof mergedP?.designated_rsp_seat_id === "string" ? mergedP.designated_rsp_seat_id : null,
          acousticTreatmentEnabled: !!mergedP?.acoustic_treatment_enabled,
          // Legacy automatic quantities migrate to legacyAutoQuantity and are not
          // restored as the selected quantity — nothing is priced unless the
          // designer accepted it.
          selectedAbfuserQty: resolveAbfuserQuantityFromProject(mergedP).selectedQuantity,
          abfuserQtySource: resolveAbfuserQuantityFromProject(mergedP).quantitySource,
          legacyAbfuserAutoQty: resolveAbfuserQuantityFromProject(mergedP).legacyAutoQuantity,
          p15ConstructionLevel: mergedP?.p15_construction_level || "purpose-built",
          p21EarlyReflectionPreset: mergedP?.p21_early_reflection_preset || "l3",
          existingRoomDimensionsEdited: mergedP?.room_dimensions_edited === true,
          linkEarPlatformHeights: typeof mergedP?.link_ear_platform_heights === "boolean" ? mergedP.link_ear_platform_heights : true,
          appliedCalibration: mergedP?.applied_calibration ?? null,
          optimiserPlan: mergedP?.optimiser_plan ?? null,
          manualExtras: loadedCommercial.manualExtras,
          priceMode: loadedCommercial.priceMode,
          showPrices: loadedCommercial.showPrices,
          difficultyMultiplier: loadedCommercial.difficultyMultiplier,
          // Per-version seating/layout fields the live payload carries from
          // appState. The baseline must carry the same stored values so its
          // engineering identity matches the live one on cold reopen.
          seatingRows: mergedP?.seating_rows,
          seatsPerRow: mergedP?.seats_per_row,
          seatSpacing: mergedP?.seat_spacing,
          mlpBasis: mergedP?.mlp_basis,
          seatingBlockOffset: mergedP?.seating_block_offset,
          rowEarHeights: _parseMaybe(mergedP?.row_ear_heights, []),
          viewingPriority: mergedP?.viewing_priority,
        });
        delete loadedProjectData.name;
        delete loadedProjectData.client_name;

        let loadedSig = "";
        try { loadedSig = JSON.stringify(loadedProjectData); } catch { loadedSig = ""; }
        rLoad.lastSavedSig = loadedSig;
        rLoad.lastSavedSharedSig = (() => { try { return JSON.stringify(buildSharedUpdate(loadedProjectData)); } catch { return ""; } })();
        rLoad.lastQueuedSig = loadedSig;
        rLoad.dirty = false;
        try {
          bindPersistedPlan(rLoad, loadedProjectData.optimiser_plan,
            hydratedEngineeringProjection(buildDesignState(loadedProjectData), buildSharedUpdate(loadedProjectData)));
        } catch { bindPersistedPlan(rLoad, loadedProjectData.optimiser_plan, null); }
        // preserve saveToken if already set by a prior save in this session
      }
      } else {
        // Project not found in cloud — FAIL CLOSED. Do not allow default state
        // to overwrite a potentially-stale record. Saving stays disabled.
        if (globalThis.__B44_LOGS) console.log('[RoomDesigner] Project not found in cloud; saving disabled (fail-closed).');
        hydrationAuthorityRef.current = markError(hydrationAuthorityRef.current);
        appState?.setProjectHydrationReady?.(false);
        setLoadState({ phase: "error", error: "Project not found", name: null });
        failDesignHydration(id, "Project not found", buildReadFailureContext(null, {
          operation: failingOperation, pathway, nullReturnType: true,
        }));
        if (beforeEditing) throw new Error("The saved project could not be verified before editing.");
      }
    } catch (err) {
      const errMsg = String(err?.message || err || '');

      // Abort is fine – usually navigating away or changing project.
      // Do NOT enable saving on abort — the new project will set its own authority.
      if (err?.name === "AbortError" || !loadIsCurrent()) {
        if (beforeEditing) {
          assertLoadCurrent();
          throw err;
        }
        return;
      }

      // Stale / invalid ID / 404 – don't keep retrying, mark as error
      if (errMsg.includes("Invalid id value") || errMsg.includes("Object not found") || errMsg.includes("404")) {
        if (globalThis.__B44_LOGS) console.log("[RoomDesigner] Invalid project ID detected, keeping it but stopping auto-reload.");
        hydrationAuthorityRef.current = markError(hydrationAuthorityRef.current);
        appState?.setProjectHydrationReady?.(false);
        setLoadState({ phase: "error", error: errMsg, name: null });
        failDesignHydration(id, errMsg, buildReadFailureContext(err, { operation: failingOperation, pathway }));
        if (beforeEditing) throw err;
        return;
      }

      // Any other load error (including 429 rate limit) – stop auto-reload
      window.__APP_DEBUG = window.__APP_DEBUG || [];
      window.__APP_DEBUG.push(`[RoomDesigner] Project load error: ${errMsg}`);
      if (globalThis.__B44_LOGS) console.error("[RoomDesigner] Failed to load project:", err);
      hydrationAuthorityRef.current = markError(hydrationAuthorityRef.current);
      appState?.setProjectHydrationReady?.(false);
      setLoadState({ phase: "error", error: errMsg, name: null });
      failDesignHydration(id, errMsg, buildReadFailureContext(err, { operation: failingOperation, pathway }));
      if (beforeEditing) throw err;
    }
    // NO finally block — saving is enabled ONLY on successful load, never on failure.
  }, [projectIdState, hydrateFromProject, setProjectNameState]);

  const reloadProject = useCallback((signal, { beforeEditing = false } = {}) => {
    // No project? nothing to reload.
    if (!projectIdState) return;
    return loadProject(signal, null, true, beforeEditing);
  }, [projectIdState, loadProject]);

  const handleProjectCreated = useCallback((id) => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("project", id);
      window.history.replaceState({}, "", url.toString());
    } catch (e) {
      if (globalThis.__B44_LOGS) console.error("Failed to update URL:", e);
    }
    setProjectIdState(id);
  }, []);

  const isHydratingRef = useRef(false); // Initialize with false
  const autosaveProjectIdRef = useRef(null); // tracks which project the autosave timers belong to
  const isMountedRef = useRef(true);
  // Long-lived timers must dispatch the current committed save callback.
  // Capturing the first render here can later persist a transient zero plane.
  const autosaveAttemptRef = useRef(null);
  const departingSaveRef = useRef(null);
  const waitForDepartingSave = useCallback((projectId, session) => {
    const work = departingSaveRef.current;
    return work?.projectId === projectId && work.session === session ? work.result : true;
  }, []);
  useEffect(() => {
    isMountedRef.current = true;
    const pendingSharedEdit = () => {
      const attempt = autosaveAttemptRef.current;
      const control = getEditingControlState();
      if (!attempt || control.status !== "editing" || control.projectId !== String(attempt.projectId)) return null;
      const bucket = globalThis[`__rdAutosaveRefs_${attempt.projectId}`];
      return bucket && (bucket.dirty || bucket.inFlight) ? { attempt, bucket, control } : null;
    };
    const warnBeforeClose = (event) => {
      if (pendingSharedEdit()) { event.preventDefault(); event.returnValue = ""; }
    };
    window.addEventListener("beforeunload", warnBeforeClose);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeClose);
      const pending = pendingSharedEdit();
      if (pending) {
        const { attempt, bucket, control } = pending;
        // Drain the existing writer and its last queued edit under this session.
        // Keep the same closure, version and normal save guards across navigation.
        const finish = async () => {
          if (bucket.autosaveTask) await bucket.autosaveTask;
          if (bucket.dirty && getEditingControlState().session === control.session) {
            await attempt.run({ captureCurrentIntent: true });
          }
          return !bucket.dirty && !bucket.inFlight;
        };
        departingSaveRef.current = { projectId: control.projectId, session: control.session,
          result: finish().catch(() => false) };
      }
      isMountedRef.current = false;
      autosaveAttemptRef.current = null;
    };
  }, []);

  useEffect(() => {
    // Update the ref whenever loadState changes
    const isCurrentlyHydrating = activeProjectId ? loadState.phase !== "loaded" : false;
    isHydratingRef.current = isCurrentlyHydrating;
  }, [loadState.phase, activeProjectId]);

  useEffect(() => {
    autosaveUserArmedRef.current = false;
    if (loadState.phase !== "loaded" || typeof window === "undefined") return;
    const armAutosave = event => {
      if (shouldArmDesignAutosave(event)) autosaveUserArmedRef.current = true;
    };
    window.addEventListener("input", armAutosave, true);
    window.addEventListener("change", armAutosave, true);
    window.addEventListener("pointerup", armAutosave, true);
    window.addEventListener("keydown", armAutosave, true);
    return () => {
      window.removeEventListener("input", armAutosave, true);
      window.removeEventListener("change", armAutosave, true);
      window.removeEventListener("pointerup", armAutosave, true);
      window.removeEventListener("keydown", armAutosave, true);
    };
  }, [loadState.phase, activeProjectId]);


  // Auto-save ONLY for an existing project.
  // Quiet autosave: mark dirty on changes, then commit at most every 10s (and also on short pauses).
  const electronicEditingControl = useEditingControlState();
  const pausedSave = useRef(null);
  useEffect(() => {
    autosaveAttemptRef.current = null;
    const effectiveProjectId = activeProjectId || projectIdState || null;
    if (!effectiveProjectId) {
      // No project — the page shell should have redirected to Projects.
      // Defensive guard: do not touch the backend without a project identity.
      setAutosaveStatus("idle");
      return;
    }

    // SHARE-02B: shared projects with active editing control can autosave
    // through the server's authorised save operation. When editing is
    // blocked (no control, another editor, expired), autosave is disabled.
    if (getSaveMode(effectiveProjectId) === "blocked") {
      if (electronicEditingControl.status === "verifying") pausedSave.current = {
        project: effectiveProjectId, version: activeVersionIdRef.current, generation: loadGenerationRef.current,
        session: electronicEditingControl.session, fence: electronicEditingControl.fence,
      };
      setAutosaveStatus("idle");
      return;
    }

    // Skip if hydrating
    if (isHydratingRef.current) {
      setAutosaveStatus("hydrating");
      return;
    }

    const AUTOSAVE_INTERVAL_MS = 30_000;
    const AUTOSAVE_DEBOUNCE_MS = 1_000;

    // --- refs (keyed per project so stale sigs from a previous project don't bleed in) ---
    const refKey = `__rdAutosaveRefs_${effectiveProjectId}`;
    if (!globalThis[refKey]) {
      globalThis[refKey] = {
        dirty: false,
        inFlight: false,
        lastSavedSig: "",
        lastSavedSharedSig: "",
        lastQueuedSig: "",
        lastSaveAt: 0,
        intervalId: null,
        debounceId: null,
        saveToken: 0, // incremented by any save that wins; stale completions check this before stamping
      };
    }
    const r = globalThis[refKey];

    const buildProjectData = () => {
      const data = buildSharedProjectPayload();
      // Autosave must never rename a project
      delete data.name;
      delete data.client_name;
      return data;
    };

    const computeSig = (data) => {
      try {
        return JSON.stringify(data);
      } catch {
        // If something non-serialisable ever slips in, treat as "changed"
        return String(Date.now());
      }
    };

    // --- Authority gate: block autosave when instance status is not VALID ---
    const instanceStatus = appState?.subwooferInstancesStatus ?? INSTANCE_STATUS.UNINITIALISED;
    if (instanceStatus === INSTANCE_STATUS.UNINITIALISED || instanceStatus === INSTANCE_STATUS.ERROR) {
      setAutosaveStatus("idle");
      return;
    }

    // --- Migration gate: RUNTIME_MIGRATED → re-baseline, do not save ---
    // Hydration migrated CFG to instances, changing the serialized payload.
    // Re-baseline the signature so this migration change doesn't trigger a save.
    // A genuine user edit transitions migrationState to NONE (via compat handlers),
    // which re-runs this effect and allows normal autosave.
    const migrationState = appState?.subwooferInstanceMigrationState ?? MIGRATION_STATE.NONE;
    if (migrationState === MIGRATION_STATE.RUNTIME_MIGRATED) {
      let baselineSig = "";
      try { baselineSig = computeSig(buildProjectData()); } catch { baselineSig = String(Date.now()); }
      r.lastSavedSig = baselineSig;
      r.lastQueuedSig = baselineSig;
      r.dirty = false;
      setAutosaveStatus("saved");
      return;
    }

    const performAutosave = async ({ captureCurrentIntent = false } = {}) => {
      if (!effectiveProjectId) return;
      if (isHydratingRef.current) return;

      // HARD SAVE AUTHORITY: database writes are permitted ONLY when the
      // hydration authority confirms this exact project + generation has
      // successfully hydrated. This prevents default/partially-hydrated
      // state from overwriting a real saved project.
      if (!hydrationCanSave(hydrationAuthorityRef.current, effectiveProjectId, loadGenerationRef.current)) {
        setAutosaveStatus("idle");
        return;
      }

      // Only save when dirty, and avoid overlapping writes
      if (saveBaselineRef.current?.conflict) {
        r.dirty = true;
        r.lastError = saveBaselineRef.current.conflict;
        setAutosaveStatus("conflict");
        return;
      }
      if (!r.dirty || r.inFlight || getSaveMode(effectiveProjectId) === "blocked") return;

      // Protected project without an acquired editing session: never attempt a direct
      // write. The edits stay in the browser and the designer is told why.
      if (getSaveMode(effectiveProjectId) !== "server" && isProtectedBaseline(saveBaselineRef.current)) {
        r.lastError = PROTECTED_SAVE_MESSAGE;
        setAutosaveStatus("protected");
        return;
      }

      r.inFlight = true;

      // Capture the token BEFORE the await so we can detect if a manual save
      // completed while this autosave was in flight and already incremented it.
      const myToken = r.saveToken;
      let finishSave;
      let attemptedBaseline;

      try {
        // The payload and its destination are one capture, before any await.
        const savedVersionId = activeVersionIdRef.current;
        const myGeneration = loadGenerationRef.current;
        const saveScopeCurrent = () => !!savedVersionId
          && activeVersionIdRef.current === savedVersionId
          && loadGenerationRef.current === myGeneration
          && hydrationCanSave(hydrationAuthorityRef.current, effectiveProjectId, myGeneration);
        if (!saveScopeCurrent()) throw new Error("No matching hydrated design version is available to save.");
        const data = buildProjectData();
        const sig = computeSig(data);
        // An explicit ADI flush can start before the render effect has queued
        // this payload. Register the captured intent before awaiting the save;
        // a later user edit still replaces it and keeps the queue dirty.
        if (captureCurrentIntent) r.lastQueuedSig = sig;

        // Neither a timer nor departure may replay an unconfirmed shared
        // write, or report a revert to the old signature as a verified save.
        const unresolved = saveBaselineRef.current?.unconfirmedDesign;
        if (unresolved && (sig === r.lastSavedSig || sig === unresolved.submittedSig)) {
          setAutosaveStatus(unresolved.status);
          return;
        }
        if (sig === r.lastSavedSig) {
          r.dirty = false;
          setAutosaveStatus("saved");
          r.inFlight = false;
          return;
        }

        setAutosaveStatus("saving");
        // Destructive-save tripwire: compare outgoing structural counts against
        // the hydrated snapshot. If multiple major groups collapse to empty,
        // block the save — this looks like an accidental hydration wipe.
        const tripwireResult = checkDestructiveSave(hydratedStructuralCountsRef.current, data);
        if (tripwireResult.destructive) {
          setAutosaveStatus("error");
          if (globalThis.__B44_LOGS) console.error("[RoomDesigner] DESTRUCTIVE_SAVE_BLOCKED (autosave):", tripwireResult.reason);
          logSaveEvent({
            projectId: effectiveProjectId,
            source: "autosave",
            hydrationGenerationId: loadGenerationRef.current,
            hydrationStatus: hydrationAuthorityRef.current?.status || "unknown",
            payloadHash: sig.slice(0, 64),
            structuralCounts: {
              seats: Array.isArray(data.seating_positions) ? data.seating_positions.length : 0,
              speakers: Array.isArray(data.selected_speakers) ? data.selected_speakers.length : 0,
              subs: Array.isArray(data.subwooferInstances) ? data.subwooferInstances.length : 0,
              roomElements: Array.isArray(data.room_elements) ? data.room_elements.length : 0,
            },
            systemFormat: data.dolby_config,
            blocked: true,
            blockReason: tripwireResult.reason,
          });
          r.inFlight = false;
          return;
        }

        // Commercial hydration gate: a project's priced selections must not be
        // written from defaults, and a populated selection must not collapse
        // because a report route or render cycle has not finished.
        const commercialGuard = guardCommercialSave({
          authority: commercialAuthorityRef.current,
          projectId: effectiveProjectId,
          versionId: activeVersionIdRef.current,
          outgoing: data,
        });
        if (commercialGuard.blocked) {
          const hydrationIncomplete = commercialGuard.reason === COMMERCIAL_BLOCK_REASON.HYDRATION_INCOMPLETE;
          setAutosaveStatus(hydrationIncomplete ? "idle" : "error");
          if (globalThis.__B44_LOGS) console.error("[RoomDesigner] COMMERCIAL_SAVE_BLOCKED (autosave):", commercialGuard.reason, commercialGuard.detail);
          logSaveEvent({
            projectId: effectiveProjectId,
            source: "autosave",
            hydrationGenerationId: loadGenerationRef.current,
            hydrationStatus: commercialAuthorityRef.current?.status || "unknown",
            payloadHash: sig.slice(0, 64),
            structuralCounts: {
              seats: Array.isArray(data.seating_positions) ? data.seating_positions.length : 0,
              speakers: Array.isArray(data.selected_speakers) ? data.selected_speakers.length : 0,
              subs: Array.isArray(data.subwooferInstances) ? data.subwooferInstances.length : 0,
              roomElements: Array.isArray(data.room_elements) ? data.room_elements.length : 0,
            },
            systemFormat: data.dolby_config,
            commercial: summariseCommercialSelections(data),
            blocked: true,
            blockReason: commercialGuard.reason,
          });
          r.inFlight = false;
          return;
        }

        // ─── Version-aware save ──────────────────────────────────────────
        // Split the serialized data into shared fields (→ Project) and
        // design_state (→ ProjectVersion). Both are saved so the active
        // version's design state is independent from other versions.
        const designState = buildDesignState(data);
        const sharedData = buildSharedUpdate(data);
        const sharedSig = (() => { try { return JSON.stringify(sharedData); } catch { return String(Date.now()); } })();
        if (!saveScopeCurrent()) throw new Error("The edited version changed before saving.");
        const baseline = saveBaselineRef.current;
        finishSave = beginSaveMeasurement(effectiveProjectId, savedVersionId, "autosave", baseline);
        assertSaveBaseline(baseline, effectiveProjectId, savedVersionId);
        const guardScope = () => {
          if (!saveScopeCurrent()) {
            observeSaveEvidence(baseline, "superseded");
            throw new Error("The edited version changed during save.");
          }
        };
        const autoSaveMode = getSaveMode(effectiveProjectId);
        attemptedBaseline = { baseline, submittedSig: autoSaveMode === "server" ? sig : null };
        if (autoSaveMode === "server") {
          // SHARE-02B: route through the server's authorised save operation.
          const sharedChanged = sharedSig !== r.lastSavedSharedSig;
          await saveDesignStateRouted(
            effectiveProjectId, baseline, designState,
            sharedChanged ? sharedData : null, guardScope
          );
          if (!saveScopeCurrent()) throw new Error("The edited version changed during save.");
          if (savedVersionId) {
            r.persistedPlan = designState.optimiser_plan || null;
            acknowledgeOptimiserPlanSave(effectiveProjectId, savedVersionId, designState.optimiser_plan);
          }
        } else {
          // Only coalesce the adjacent reads of an owned, version-only flush.
          // A Project edit still needs a preflight before the shared write, then
          // a separate fresh comparison before the version write.
          const versionOnly = !!savedVersionId && sharedSig === r.lastSavedSharedSig;
          if (!versionOnly) await assertDesignUnchanged(baseline, effectiveProjectId, savedVersionId);
          if (sharedSig !== r.lastSavedSharedSig) {
            await saveSharedConditionally(baseline, sharedData, guardScope);
          }
          if (!saveScopeCurrent()) {
            observeSaveEvidence(baseline, "superseded");
            throw new Error("The edited version changed during save. No other version was written.");
          }
          if (savedVersionId) {
            const terminalTrace = designState.optimiser_plan?.terminalTrace;
            try {
              if (versionOnly) await saveVersionOnlyConditionally(baseline, designState, guardScope);
              else await saveDesignConditionally(baseline, designState, guardScope);
            } catch (error) {
              if (terminalTrace) console.info("[Bass ADI plan save failure]", JSON.stringify({
                runId: terminalTrace.runId, projectId: effectiveProjectId, versionId: savedVersionId,
                planSave: "failed", stage: "project-version-update",
              }));
              throw error;
            }
            r.persistedPlan = designState.optimiser_plan || null;
            acknowledgeOptimiserPlanSave(effectiveProjectId, savedVersionId, designState.optimiser_plan);
          }
        }

        delete baseline.unconfirmedDesign;
        finishSave?.(true);
        // If the project switched while we were awaiting, our write is stale —
        // do not stamp state for a different project.
        if (loadGenerationRef.current !== myGeneration) {
          setAutosaveStatus(r.dirty ? "dirty" : "saved");
          return;
        }

        // If a manual save completed while we were awaiting, its token bump means
        // our result is now stale — do not overwrite the newer stamped state.
        if (r.saveToken !== myToken) {
          // Do not stamp old state, but resolve the badge to the correct calm
          // state based on what the winning save already recorded in the bucket.
          setAutosaveStatus(r.dirty ? "dirty" : "saved");
          return;
        }

        // Ensure our local state keeps the id we just wrote to
        if (!projectIdState) {
          setProjectIdState(effectiveProjectId);
        }

        // Acknowledgement: identify the exact payload that was saved and
        // compare it against the LATEST queued design signature. A newer edit
        // made while this save was in flight must NOT be silently cleared.
        // Only clear dirty when the acknowledged payload matches the latest
        // design state; otherwise keep the project dirty and re-schedule the
        // latest payload so it receives its own save.
        r.lastSavedSig = sig;
        r.lastSavedSharedSig = sharedSig;
        r.lastSaveAt = Date.now();
        if (r.lastQueuedSig === sig) {
          r.dirty = false;
          setAutosaveStatus("saved");
        } else {
          // A newer edit is queued. Keep the queue dirty and re-schedule the
          // latest payload after the current in-flight save settles. This
          // preserves the one-in-flight-save-per-project queue while ensuring
          // the newer value is never lost.
          r.dirty = true;
          setAutosaveStatus("dirty");
          if (r.debounceId) clearTimeout(r.debounceId);
          r.debounceId = setTimeout(runLatestSave, AUTOSAVE_DEBOUNCE_MS);
        }
        logSaveEvent({
          projectId: effectiveProjectId,
          source: "autosave",
          hydrationGenerationId: myGeneration,
          hydrationStatus: "loaded",
          payloadHash: sig.slice(0, 64),
          structuralCounts: {
            seats: Array.isArray(data.seating_positions) ? data.seating_positions.length : 0,
            speakers: Array.isArray(data.selected_speakers) ? data.selected_speakers.length : 0,
            subs: Array.isArray(data.subwooferInstances) ? data.subwooferInstances.length : 0,
            roomElements: Array.isArray(data.room_elements) ? data.room_elements.length : 0,
          },
          systemFormat: data.dolby_config,
          blocked: false,
          blockReason: null,
        });
        // Successful save → transition migration state to PERSISTED
        if (typeof appState?.setSubwooferInstanceMigrationState === "function") {
          appState.setSubwooferInstanceMigrationState(MIGRATION_STATE.PERSISTED);
        }
      } catch (e) {
        finishSave?.(false, e);
        r.lastError = e?.message || "The version update failed.";
        // Dispatch was suspended before a write could be admitted. The
        // existing dirty bucket owns this draft and the next guarded flush.
        if (r.dirty && (e?.code === "RATE_LIMIT_WAIT" || e?.code === "ACCOUNT_CHECK_PENDING")) {
          setAutosaveStatus("dirty");
          return;
        }
        if (globalThis.__B44_LOGS) console.error("Error during autosave:", e);
        const failureStatus = e?.code === DESIGN_CONFLICT ? "conflict" : "error";
        if (attemptedBaseline) attemptedBaseline.baseline.unconfirmedDesign = { status: failureStatus, submittedSig: attemptedBaseline.submittedSig };
        setAutosaveStatus(failureStatus);
      } finally {
        r.inFlight = false;
      }
    };

    const trySaveNow = options => joinDesignAutosave(r, () => performAutosave(options));
    autosaveAttemptRef.current = { projectId: effectiveProjectId, run: trySaveNow };
    const runLatestSave = () => {
      const current = autosaveAttemptRef.current;
      if (current?.projectId === effectiveProjectId) void current.run();
    };

    // Compute signature once — used to decide whether to queue a new debounce
    let currentSig = "";
    try {
      currentSig = computeSig(buildProjectData());
    } catch {
      currentSig = String(Date.now()); // treat as changed if build fails
    }

    if (!autosaveUserArmedRef.current) {
      // Hydration and downstream normalisation may settle over several renders.
      // Until the designer interacts, keep re-baselining instead of treating
      // those restore-only changes as edits or writing them back to the DB.
      r.lastSavedSig = currentSig;
      r.lastQueuedSig = currentSig;
      r.dirty = false;
      if (!r.inFlight) setAutosaveStatus("saved");
      return;
    }

    const paused = pausedSave.current;
    pausedSave.current = null;
    const resumed = paused && paused.project === effectiveProjectId && paused.version === activeVersionIdRef.current &&
      paused.generation === loadGenerationRef.current && paused.session === electronicEditingControl.session &&
      paused.fence === electronicEditingControl.fence && electronicEditingControl.status === "editing";
    // Reverting an edit cancels a queued change only before dispatch. Once
    // the write is in flight the revert is itself the latest edit to save.
    if (currentSig === r.lastSavedSig && !r.inFlight) {
      r.lastQueuedSig = currentSig;
      const unresolved = saveBaselineRef.current?.unconfirmedDesign;
      r.dirty = !!unresolved;
      setAutosaveStatus(unresolved?.status || "saved");
    } else if (currentSig !== r.lastQueuedSig || (resumed && !r.inFlight)) {
      // Payload has changed AND differs from what is already queued — reschedule
      r.dirty = true;
      r.lastQueuedSig = currentSig;
      setAutosaveStatus("dirty");
      if (r.debounceId) clearTimeout(r.debounceId);
      r.debounceId = setTimeout(runLatestSave, AUTOSAVE_DEBOUNCE_MS);
    }
    // else: payload changed but matches what is already queued — leave the pending debounce alone

    // Interval: ensure we commit at least every 30 seconds while dirty
    if (!r.intervalId) {
      r.intervalId = setInterval(runLatestSave, AUTOSAVE_INTERVAL_MS);
    }

    // Cleanup: only tear down timers when the project ID changes or the component unmounts.
    // Normal payload-change re-runs must NOT cancel a pending debounce/interval —
    // that was the root cause of the "stuck on pending changes" bug.
    const capturedProjectId = effectiveProjectId;
    autosaveProjectIdRef.current = capturedProjectId;
    return () => {
      const projectChanged = autosaveProjectIdRef.current !== capturedProjectId;
      const unmounting = !isMountedRef.current;
      if (projectChanged || unmounting) {
        const rCleanup = globalThis[`__rdAutosaveRefs_${capturedProjectId}`];
        if (rCleanup?.intervalId) {
          clearInterval(rCleanup.intervalId);
          rCleanup.intervalId = null;
        }
        if (rCleanup?.debounceId) {
          clearTimeout(rCleanup.debounceId);
          rCleanup.debounceId = null;
        }
      }
      // else: same project, normal payload-change re-run — leave timers alive
    };
  }, [
  buildSharedProjectPayload,
  electronicEditingControl.status,
  loadState.phase,
  projectIdState,
  projectIdFromUrl,
  projectNameState,
  dolbyPreset,
  screen,
  seatingPositions,
  placedSpeakers,
  roomElements,
  overlays,
  frozenTabs,
  sevenBedLayoutType,
  appState.frontSubsCfg,
  appState.rearSubsCfg,
  appState?.subwooferInstances,
  lcrAimMode,
  enableFrontWides,
  appState.roomDims,
  appState.selectedSpeakersByRole,
  appState.speakerNodes,
  overheadGlobalModel,
  overheadFrontOverride,
  overheadMidOverride,
  overheadRearOverride,
  useFrontGlobal,
  useMidGlobal,
  useRearGlobal,
  rowSpacingM,
  appState.screenFrontPlaneM,
  seatsPerRowByRow,
  appState.splConfig,
  freeMoveLcr,
  appState?.globalSurroundModel,
  appState?.extraSurroundCount,
  appState?.subwooferInstancesStatus,
  appState?.subwooferInstanceMigrationState,
  appState?.rspMode,
  appState?.manualRspY_m,
  appState?.manualRspX_m,
  appState?.designatedRspSeatId,
  appState?.viewingPriority,
  appState?.acousticTreatmentEnabled,
  appState?.selectedAbfuserQty,
  appState?.p15ConstructionLevel,
  appState?.p21EarlyReflectionPreset,
  appState?.linkEarPlatformHeights,
    appliedCalAuthority,
    optimiserPlanAuthority]
  );

  // Start and cancel loads by project identity. Room state and the loader
  // callback can change while that same project's version read is pending.
  const bootLoadRef = useRef(loadProject);
  useEffect(() => {
    bootLoadRef.current = loadProject;
  }, [loadProject]);

  const bootProjectId = activeProjectId || projectIdState || null;
  const bootReady = appState?.isHydrated;
  const setProjectHydrationReady = appState?.setProjectHydrationReady;
  useEffect(() => {
    if (!bootReady || !bootProjectId) return;

    const controller = new AbortController();

    try {
      // Project switch: increment load generation to invalidate any in-flight
      // saves from the previous project. Cancel pending autosave timers and
      // clear the hydration authority so no database write can occur until
      // the new project successfully hydrates.
      loadGenerationRef.current += 1;
      hydrationAuthorityRef.current = null;
      hydratedStructuralCountsRef.current = null;
      // Commercial hydration is void for the new project until it loads.
      commercialAuthorityRef.current = null;
      setActiveCommercialAuthority(null);
      clearCommercialEdits();
      // Cancel any pending autosave timers for the previous project.
      const prevProjectId = autosaveProjectIdRef.current;
      if (prevProjectId) {
        const prevRefs = globalThis[`__rdAutosaveRefs_${prevProjectId}`];
        if (prevRefs?.intervalId) { clearInterval(prevRefs.intervalId); prevRefs.intervalId = null; }
        if (prevRefs?.debounceId) { clearTimeout(prevRefs.debounceId); prevRefs.debounceId = null; }
      }
      setProjectHydrationReady?.(false);
      setProjectIdState(bootProjectId);
      void bootLoadRef.current(controller.signal, bootProjectId);
    } catch (e) {
      if (globalThis.__B44_LOGS) console.error("[RoomDesigner] boot init error:", e);
    }

    return () => controller.abort();
  }, [bootReady, bootProjectId, setProjectHydrationReady]);


  const electronicSaveLiveRef = useRef(null);
  electronicSaveLiveRef.current = { buildSharedProjectPayload, appState };

  const electronicSaveProjectId = activeProjectId || projectIdState;
  // Bind each newly written ADI plan result to the engineering identity live at
  // the moment the optimiser wrote it (completion, validated auto-apply result).
  useEffect(() => {
    const projectId = electronicSaveProjectId;
    const versionId = appState?.activeVersionId;
    if (!projectId || !versionId) return undefined;
    const observe = () => {
      const bucket = globalThis[`__rdAutosaveRefs_${projectId}`];
      const plan = getOptimiserPlanAuthority(projectId, versionId);
      if (!bucket || !plan) return;
      let identity = null;
      try {
        const data = electronicSaveLiveRef.current.buildSharedProjectPayload();
        identity = hydratedEngineeringProjection(buildDesignState(data), buildSharedUpdate(data));
      } catch { identity = null; }
      observePlanBinding(bucket, plan, identity);
    };
    observe();
    return subscribeOptimiserPlan(observe);
  }, [electronicSaveProjectId, appState?.activeVersionId]);
  const electronicSaveMode = getSaveMode(electronicSaveProjectId, electronicEditingControl);
  useEffect(() => {
    const projectId = electronicSaveProjectId;
    const versionId = appState?.activeVersionId;
    if (!projectId || !versionId || loadState.phase !== "loaded") return;
    // SHARE-02B: shared projects with active editing control can persist
    // electronic settings through the server's authorised save operation.
    // When editing is blocked the owner stays registered and refuses admission
    // itself, so the caller sees "editing control unavailable" (a retained, not
    // failed, result) rather than a missing save owner.
    return registerElectronicPersistence(projectId, versionId, async (work, {saveCompletedPlan = false, verifyRetainedPlan = null} = {}, measure) => {
      if (getSaveMode(projectId) === "blocked") throw editingUnavailableError(new Error(getSaveBlockedMessage(projectId)));
      const bucket = globalThis[`__rdAutosaveRefs_${projectId}`];
      if (!bucket) throw new Error("The save owner is not ready.");
      assertSaveBaseline(saveBaselineRef.current, projectId, versionId);
      const generation = loadGenerationRef.current;
      const current = () => isMountedRef.current && generation === loadGenerationRef.current &&
        activeVersionIdRef.current === versionId &&
        hydrationCanSave(hydrationAuthorityRef.current, projectId, generation);
      // Live engineering identity, read from the same payload the autosave uses.
      const liveEngineeringIdentity = () => {
        const data = electronicSaveLiveRef.current.buildSharedProjectPayload();
        return hydratedEngineeringProjection(buildDesignState(data), buildSharedUpdate(data));
      };
      const waitStart = Date.now();
      while (bucket.inFlight && Date.now()-waitStart < 30000) await new Promise(resolve=>setTimeout(resolve,50));
      if (bucket.inFlight || !current()) throw new Error("The project is busy or changed before saving.");
      // SHARE-02B: for server-routed saves, the server fences internally.
      // This admission row is already a fresh, identity-checked read. Reuse
      // it once here only. The evaluated-design flush, pre-write merge,
      // conditional guard and readback below must all see fresh state.
      let admissionRow;
      if (getSaveMode(projectId) !== "server") {
        try { admissionRow = await assertDesignUnchanged(saveBaselineRef.current, projectId, versionId); }
        catch (error) {
          if (!saveCompletedPlan || error?.code === DESIGN_CONFLICT) throw error;
          throw verificationError("The saved design could not be verified.", error);
        }
      }
      // A completed optimisation is an explicit save action, even when the
      // read-only opening gate never observed an input event (or HMR re-armed
      // that gate). Save its evaluated design through all normal guards first;
      // never attach a current plan to an older stored design.
      let alreadySaved = false;
      if (saveCompletedPlan) {
        let savedVersion;
        try { savedVersion = admissionRow ?? await planSaveDeadline("plan-read-before-design-save", () => readProjectVersionRecord(versionId, {force:true})); }
        catch (error) { throw verificationError("The saved version could not be verified before saving ADI results.", error); }
        if (savedVersion?.id !== versionId || savedVersion.project_id !== projectId ||
            getOptimiserPlanAuthority(projectId, versionId)?.run?.runId !== saveCompletedPlan.run.runId) {
          throw verificationError("The version or optimisation run changed before saving.");
        }
        const savedPlan = savedVersion.design_state?.optimiser_plan;
        if (savedPlan?.run?.runId !== saveCompletedPlan.run.runId &&
            Date.parse(savedPlan?.run?.startedAt) > Date.parse(saveCompletedPlan.run.startedAt)) {
          throw persistenceError(OUTCOME.ADMISSION_DENIED, "A newer optimisation is already saved; the older plan was retained without overwriting it.");
        }
        alreadySaved = sameCompletedPlan(savedPlan, saveCompletedPlan);
        // A revisit may only prove a plan that is already stored. It cannot
        // arm autosave, flush an edit, write a plan or replace a different run.
        if (verifyRetainedPlan && (!alreadySaved || !verifyRetainedPlan() || !current() || bucket.inFlight || bucket.dirty)) return false;
        // ── LANDED-BUT-BLOCKED RECOVERY ──
        // When the exact completed run already landed in the version but the
        // in-memory authority still carries a stale plan_save_blocked failure,
        // acknowledge it in-memory without a new write — but only when the
        // authoritative read (savedVersion, read above) proves the stored
        // engineering identity matches the live design, the current session
        // holds editing control, and no conflicting admitted write is pending.
        // Never infers identity from the bass cache key, never unconditionally
        // clears the failure, never overwrites newer work (sameCompletedPlan
        // already rejected a different/newer run), never treats a denied
        // admission as success. Other admitted writes keep their own authority.
        if (alreadySaved) {
          const authorityPlan = getOptimiserPlanAuthority(projectId, versionId);
          if ((authorityPlan?.failure?.status === OPTIMISER_FAILURE_STATUS.PLAN_SAVE_BLOCKED || verifyRetainedPlan)
              && authorityPlan?.run?.runId === saveCompletedPlan.run.runId) {
            const liveIdentity = liveEngineeringIdentity();
            const isServerRouted = getSaveMode(projectId) === "server";
            let storedIdentity, compatibility, recovery;
            if (isServerRouted) {
              // SHARED recovery: proof must come from the server, not browser-
              // local state. Fresh authoritative shared fields (Project read) +
              // a server-authorised grant/fence and settlement read (the
              // projectSharePilot `holder` action). If any proof is absent or
              // unresolved, fail closed — the landed plan is retained and not
              // acknowledged from bucket.inFlight / lastSavedSharedSig alone.
              const ec = getEditingControlState();
              const proof = await assembleSharedRecoveryProof({
                localFence: ec?.fence ?? null,
                localSession: ec?.session ?? null,
                readHolder: () => invokePilotRequest(base44, {
                  action: "holder", project_id: String(projectId), correlation_id: newCorrelationId(),
                }).then((r) => r?.data || null).catch(() => null),
                // forceSharedRefresh (NOT force) — see assembleSharedRecoveryProof.
                // projectReadCache ignores `force` on the shared path and would
                // return a stale cached Project; the reader factory pins the
                // correct option so the stored shared fields are authoritative.
                readProject: createSharedRecoveryProjectReader(readProjectRecord, projectId),
              });
              storedIdentity = proof.sharedFields
                ? hydratedEngineeringProjection(savedVersion.design_state, proof.sharedFields)
                : null;
              compatibility = checkPlanDesignCompatibility({
                startedWith: liveIdentity, live: liveIdentity, stored: storedIdentity,
              });
              recovery = resolveLandedPlanRecovery({
                currentPlan: authorityPlan,
                storedPlan: savedPlan,
                compatibility,
                editingAuthorised: proof.editingAuthorised,
                conflictingPending: proof.conflictingPending,
                sharedProof: { required: true, established: proof.established },
                at: new Date().toISOString(),
              });
            } else {
              // OWNED recovery: existing exact-result verification path with
              // browser-local proof. Unchanged — owned behavior is preserved.
              storedIdentity = hydratedEngineeringProjection(
                savedVersion.design_state, sharedFromSignature(bucket.lastSavedSharedSig));
              compatibility = checkPlanDesignCompatibility({
                startedWith: liveIdentity, live: liveIdentity, stored: storedIdentity,
              });
              recovery = resolveLandedPlanRecovery({
                currentPlan: authorityPlan,
                storedPlan: savedPlan,
                compatibility,
                editingAuthorised: getSaveMode(projectId) !== "blocked",
                conflictingPending: !!bucket.inFlight,
                at: new Date().toISOString(),
              });
            }
            if (verifyRetainedPlan) {
              if (!recovery.recover || !current() || !verifyRetainedPlan() || bucket.dirty || bucket.inFlight
                  || getSaveMode(projectId) === "blocked"
                  || authorityPlan !== getOptimiserPlanAuthority(projectId, versionId)) return false;
              setOptimiserPlanAuthority(projectId, versionId, recovery.acknowledgedPlan);
              return true;
            }
            if (recovery.recover) {
              setOptimiserPlanAuthority(projectId, versionId, recovery.acknowledgedPlan);
            } else if (recovery.reason === "shared_proof_unavailable") {
              throw persistenceError(OUTCOME.ADMISSION_DENIED, "The landed plan could not be verified against the server. Editing control or the saved shared design could not be confirmed; the plan was retained.");
            } else if (compatibility.ok !== true) {
              throw persistenceError(OUTCOME.ADMISSION_DENIED, compatibility.reason);
            } else if (recovery.reason === "editing_not_authorised") {
              throw persistenceError(OUTCOME.ADMISSION_DENIED, getSaveBlockedMessage(projectId) || "Editing control is not available.");
            } else if (recovery.reason === "conflicting_pending_write") {
              throw persistenceError(OUTCOME.ADMISSION_DENIED, "Another save is in progress. Retry when it completes.");
            }
          }
        }
      }
      if (verifyRetainedPlan) return false;
      if (saveCompletedPlan && !alreadySaved) {
        autosaveUserArmedRef.current = true;
        bucket.lastSavedSig = "";
        bucket.lastError = null;
        bucket.dirty = true;
      }
      // Flush existing user edits before taking the same one-writer lock.
      if (!alreadySaved) {
        if (saveCompletedPlan) await planSaveDeadline("evaluated-design-save", () => autosaveAttemptRef.current?.run({ captureCurrentIntent: true }));
        else await autosaveAttemptRef.current?.run();
      }
      if (!current()) throw new Error("The project changed before the ADI save.");
      if (bucket.inFlight) throw new Error("Another design save is still in progress.");
      bucket.inFlight = true;
      if (bucket.debounceId) clearTimeout(bucket.debounceId);
      measure.attachBaseline(saveBaselineRef.current);
      const read = async () => {
        const row=await readProjectVersionRecord(versionId,{force:true});
        if (!row || (row.project_id && row.project_id!==projectId)) throw new Error("The saved design version does not match.");
        return row;
      };
      const readback = async () => {
        const row=await read(), ds=row.design_state;
        return {instances:ds.subwooferInstances,crossover:ds.spl_config?.crossover,receipt:ds.spl_config?.bassAdiReceipt};
      };
      const persist = async (settings,receipt) => {
        const row=await read();
        // A single entity update contains ALL electronic settings and the receipt.
        // Merge only those fields; preserve physical and unrelated design data.
        const ds=row.design_state;
        const next={...ds,subwooferInstances:settings.instances,
          spl_config:{...ds.spl_config,crossover:settings.crossover,bassAdiReceipt:receipt}};
        if (getSaveMode(projectId) === "server") {
          await saveDesignStateRouted(projectId, saveBaselineRef.current, next, null, () => { if (!current()) throw new Error("The project changed during the ADI save."); });
        } else {
          await saveDesignConditionally(saveBaselineRef.current, next, () => { if (!current()) throw new Error("The project changed during the ADI save."); });
        }
      };
      try {
        if (!saveCompletedPlan) setAutosaveStatus("saving");
        const writePlan = async plan => {
          if (!current()) throw persistenceError(OUTCOME.ADMISSION_DENIED, "The project changed before saving the completed plan.");
          let row;
          try { row = await read(); }
          catch (error) { throw verificationError("The saved version could not be verified before writing the ADI plan.", error); }
          // A dirty queue alone is not grounds to reject a plan-only write. Unsaved
          // edits are acceptable only while the live engineering inputs are
          // unchanged since this save began AND the stored design already carries
          // them. Otherwise the plan is retained, not attached.
          const liveIdentity = liveEngineeringIdentity();
          const verdict = checkPlanDesignCompatibility({
            // The run's own validated identity, never one captured at Save time.
            startedWith: planMatchesIdentity(bucket, plan, liveIdentity) ? liveIdentity : null,
            live: liveIdentity,
            stored: bucket.dirty
              ? hydratedEngineeringProjection(row.design_state, sharedFromSignature(bucket.lastSavedSharedSig))
              : liveIdentity,
          });
          if (!verdict.ok) throw persistenceError(OUTCOME.ADMISSION_DENIED, verdict.reason);
          // Merge only the plan into the freshly read version; geometry,
          // electronics and historical engineering publications are untouched.
          const planState = {...row.design_state, optimiser_plan:plan};
          if (getSaveMode(projectId) === "server") {
            await saveDesignStateRouted(projectId, saveBaselineRef.current, planState, null, () => { if (!current()) throw new Error("The project changed during the ADI save."); });
          } else {
            await saveDesignConditionally(saveBaselineRef.current, planState, () => { if (!current()) throw new Error("The project changed during the ADI save."); });
          }
          bucket.persistedPlan = plan;
        };
        const result=await work({readback,persist,current,readVersion:read,writePlan});
        if(current() && !bucket.dirty) setAutosaveStatus("saved");
        return result;
      } catch(error) {
        if(current()) {
          bucket.lastError = error?.message;
          if (!saveCompletedPlan || error?.persistenceOutcome === OUTCOME.FAILED) {
            setAutosaveStatus(error?.code === DESIGN_CONFLICT ? "conflict" : "error");
          }
        }
        throw error;
      } finally {
        bucket.inFlight=false;
        // Reconcile the normal save queue with the latest React state. Do not
        // clear newer edits or stamp a signature for a different project.
        if(current() && (!saveCompletedPlan || bucket.dirty)){
          bucket.dirty=true;
          bucket.saveToken=(bucket.saveToken||0)+1;
          bucket.debounceId=setTimeout(()=>autosaveAttemptRef.current?.run(),1000);
        }
      }
    });
  }, [electronicSaveProjectId, electronicSaveMode, appState?.activeVersionId, loadState.phase]);

  const manualSaveProject = useCallback(async () => {
    // Work out which project we are saving into:
    // 1) local state set by loader
    // 2) id from URL query (?project=...)
    const effectiveProjectId = projectIdState || projectIdFromUrl || null;

    // SHARE-02B: pilot projects with active editing control save through the
    // server's authorised save operation. When editing is blocked (another
    // editor holds control, lease expired, or the recipient lacks control),
    // the save is refused before any database write is attempted.
    const saveMode = getSaveMode(effectiveProjectId);
    if (saveMode === "blocked") {
      setAutosaveStatus("error");
      return { success: false, error: getSaveBlockedMessage(effectiveProjectId) };
    }
    if (saveMode !== "server" && isProtectedBaseline(saveBaselineRef.current)) {
      const protectedBucket = globalThis[`__rdAutosaveRefs_${effectiveProjectId}`];
      if (protectedBucket) protectedBucket.lastError = PROTECTED_SAVE_MESSAGE;
      setAutosaveStatus("protected");
      return { success: false, error: PROTECTED_SAVE_MESSAGE };
    }

    // HARD SAVE AUTHORITY: manual save must obey the same hydration gate as autosave.
    if (!hydrationCanSave(hydrationAuthorityRef.current, effectiveProjectId, loadGenerationRef.current)) {
      setAutosaveStatus("error");
      return { success: false, error: "Project has not finished loading. Wait for hydration to complete before saving." };
    }

    setAutosaveStatus("saving");

    // Reuse the same per-project bucket as autosave so we share the inFlight lock
    const savedRefKey = `__rdAutosaveRefs_${effectiveProjectId}`;
    if (!globalThis[savedRefKey]) {
      globalThis[savedRefKey] = {
        dirty: false,
        inFlight: false,
        lastSavedSig: "",
        lastSavedSharedSig: "",
        lastQueuedSig: "",
        lastSaveAt: 0,
        intervalId: null,
        debounceId: null,
        saveToken: 0,
      };
    }
    const rMS = globalThis[savedRefKey];

    // Block if autosave already owns the lock
    if (rMS.inFlight) {
      setAutosaveStatus("saving");
      return { success: false, error: "Save already in progress." };
    }
    rMS.inFlight = true;
    let finishSave;
    let attemptedBaseline;

    try {
      const savedVersionId = activeVersionIdRef.current;
      const myGeneration = loadGenerationRef.current;
      const saveScopeCurrent = () => !!savedVersionId
        && activeVersionIdRef.current === savedVersionId
        && loadGenerationRef.current === myGeneration
        && hydrationCanSave(hydrationAuthorityRef.current, effectiveProjectId, myGeneration);
      if (!saveScopeCurrent()) throw new Error("No matching hydrated design version is available to save.");
      // Use shared payload builder — identical shape to autosave so signatures always match.
      const projectData = buildSharedProjectPayload();

      // DEBUG: Log what we're about to save
      if (globalThis.__B44_LOGS) console.log('[RD] manualSaveProject payload', effectiveProjectId, {
        room: { w: projectData.room_width, l: projectData.room_length, h: projectData.room_height },
        seating_count: Array.isArray(projectData.seating_positions) ? projectData.seating_positions.length : 0,
        speakers_count: Array.isArray(projectData.selected_speakers) ? projectData.selected_speakers.length : 0,
        screen_size: projectData.screen_size,
        dolby: projectData.dolby_config
      });

      let savedProject;
      let sharedSigMS = "";

      if (effectiveProjectId) {
        // Updating an existing project.
        // Do not let RoomDesigner rename it.
        delete projectData.name;
        delete projectData.client_name;

        // Destructive-save tripwire for manual save.
        const tripwireResult = checkDestructiveSave(hydratedStructuralCountsRef.current, projectData);
        if (tripwireResult.destructive) {
          setAutosaveStatus("error");
          if (globalThis.__B44_LOGS) console.error("[RoomDesigner] DESTRUCTIVE_SAVE_BLOCKED (manual):", tripwireResult.reason);
          logSaveEvent({
            projectId: effectiveProjectId,
            source: "manual",
            hydrationGenerationId: loadGenerationRef.current,
            hydrationStatus: hydrationAuthorityRef.current?.status || "unknown",
            payloadHash: (() => { try { return JSON.stringify(projectData).slice(0, 64); } catch { return "error"; } })(),
            structuralCounts: {
              seats: Array.isArray(projectData.seating_positions) ? projectData.seating_positions.length : 0,
              speakers: Array.isArray(projectData.selected_speakers) ? projectData.selected_speakers.length : 0,
              subs: Array.isArray(projectData.subwooferInstances) ? projectData.subwooferInstances.length : 0,
              roomElements: Array.isArray(projectData.room_elements) ? projectData.room_elements.length : 0,
            },
            systemFormat: projectData.dolby_config,
            blocked: true,
            blockReason: tripwireResult.reason,
          });
          rMS.inFlight = false;
          return { success: false, error: `Save blocked: ${tripwireResult.reason}. If this is intentional, use the reset function.` };
        }

        // Commercial hydration gate — identical rule to autosave. A manual save
        // must never write defaults over a populated priced selection.
        const commercialGuardMS = guardCommercialSave({
          authority: commercialAuthorityRef.current,
          projectId: effectiveProjectId,
          versionId: activeVersionIdRef.current,
          outgoing: projectData,
        });
        if (commercialGuardMS.blocked) {
          const hydrationIncompleteMS = commercialGuardMS.reason === COMMERCIAL_BLOCK_REASON.HYDRATION_INCOMPLETE;
          setAutosaveStatus(hydrationIncompleteMS ? "idle" : "error");
          rMS.inFlight = false;
          return {
            success: false,
            error: `Save blocked: ${commercialGuardMS.reason}. ${commercialGuardMS.detail || ""}`.trim(),
          };
        }

        // ─── Version-aware manual save ───────────────────────────────────
        // Split the serialized data into shared fields (→ Project) and
        // design_state (→ ProjectVersion). Both are saved so the active
        // version's design state is independent from other versions.
        const designStateMS = buildDesignState(projectData);
        const sharedDataMS = buildSharedUpdate(projectData);
        sharedSigMS = (() => { try { return JSON.stringify(sharedDataMS); } catch { return String(Date.now()); } })();
        if (!saveScopeCurrent()) throw new Error("The edited version changed before saving.");
        const baseline = saveBaselineRef.current;
        finishSave = beginSaveMeasurement(effectiveProjectId, savedVersionId, "manual", baseline);
        assertSaveBaseline(baseline, effectiveProjectId, savedVersionId);
        const guardScope = () => {
          if (!saveScopeCurrent()) {
            observeSaveEvidence(baseline, "superseded");
            throw new Error("The edited version changed during save.");
          }
        };
        attemptedBaseline = { baseline, submittedSig: saveMode === "server" ? JSON.stringify(projectData) : null };
        if (saveMode === "server") {
          // SHARE-02B: route through the server's authorised save operation.
          // The server fences internally; skip assertDesignUnchanged.
          const sharedChanged = sharedSigMS !== rMS.lastSavedSharedSig;
          await saveDesignStateRouted(
            effectiveProjectId, baseline, designStateMS,
            sharedChanged ? sharedDataMS : null, guardScope
          );
          savedProject = { id: effectiveProjectId };
          if (!saveScopeCurrent()) throw new Error("The edited version changed during save.");
          if (savedVersionId) {
            rMS.persistedPlan = designStateMS.optimiser_plan || null;
            acknowledgeOptimiserPlanSave(effectiveProjectId, savedVersionId, designStateMS.optimiser_plan);
          }
        } else {
          await assertDesignUnchanged(baseline, effectiveProjectId, savedVersionId);
          if (sharedSigMS !== rMS.lastSavedSharedSig) {
            savedProject = await saveSharedConditionally(baseline, sharedDataMS, guardScope);
          } else {
            savedProject = { id: effectiveProjectId };
          }
          if (!saveScopeCurrent()) {
            observeSaveEvidence(baseline, "superseded");
            throw new Error("The edited version changed during save. No other version was written.");
          }
          if (savedVersionId) {
            const terminalTrace = designStateMS.optimiser_plan?.terminalTrace;
            try {
              await saveDesignConditionally(baseline, designStateMS, guardScope);
            } catch (error) {
              if (terminalTrace) console.info("[Bass ADI plan save failure]", JSON.stringify({
                runId: terminalTrace.runId, projectId: effectiveProjectId, versionId: savedVersionId,
                planSave: "failed", stage: "project-version-update",
              }));
              throw error;
            }
            rMS.persistedPlan = designStateMS.optimiser_plan || null;
            acknowledgeOptimiserPlanSave(effectiveProjectId, savedVersionId, designStateMS.optimiser_plan);
          }
        }

        delete baseline.unconfirmedDesign;
        finishSave?.(true);
        // If the project switched while we were awaiting, do not stamp state.
        if (loadGenerationRef.current !== myGeneration) {
          setAutosaveStatus("error");
          return { success: false, error: "Project changed during save." };
        }

        // Make sure our local state tracks this id
        if (!projectIdState) {
          setProjectIdState(effectiveProjectId);
        }
      } else {
        // A project identity is required to save. Projects are created only via
        // the Projects flow, never silently from inside Room Designer.
        setAutosaveStatus("error");
        return { success: false, error: "No project is open. Open a project from Projects first." };
      }

      if (savedProject) {
        if (globalThis.__B44_LOGS) console.log('[RD] manualSaveProject result', {
          projectIdState, effectiveProjectId, savedId: savedProject?.id,
        });

        // Stamp the saved signature NOW (before any reload that re-hydrates state)
        // so the autosave effect does not see the post-hydration state as dirty.
        const savedSig = (() => { try { return JSON.stringify(projectData); } catch { return ""; } })();
        // Bump the token so any autosave that was in-flight before this point
        // will see r.saveToken !== myToken after its own await and abort its stamp.
        rMS.saveToken = (rMS.saveToken || 0) + 1;
        rMS.lastSavedSig = savedSig;
        rMS.lastSavedSharedSig = sharedSigMS;
        rMS.lastSaveAt = Date.now();
        // Same acknowledgement guard as autosave: only clear dirty when the
        // acknowledged manual-save payload matches the latest queued design
        // signature. A newer edit made while this manual save was in flight
        // must remain dirty so it receives its own save.
        if (rMS.lastQueuedSig === savedSig) {
          rMS.dirty = false;
          setAutosaveStatus("saved");
        } else {
          rMS.dirty = true;
          setAutosaveStatus("dirty");
          if (rMS.debounceId) clearTimeout(rMS.debounceId);
          rMS.debounceId = setTimeout(() => {
            const current = autosaveAttemptRef.current;
            if (current?.projectId === effectiveProjectId) void current.run();
          }, 1000);
        }
        logSaveEvent({
          projectId: effectiveProjectId,
          source: "manual",
          hydrationGenerationId: loadGenerationRef.current,
          hydrationStatus: "loaded",
          payloadHash: savedSig.slice(0, 64),
          structuralCounts: {
            seats: Array.isArray(projectData.seating_positions) ? projectData.seating_positions.length : 0,
            speakers: Array.isArray(projectData.selected_speakers) ? projectData.selected_speakers.length : 0,
            subs: Array.isArray(projectData.subwooferInstances) ? projectData.subwooferInstances.length : 0,
            roomElements: Array.isArray(projectData.room_elements) ? projectData.room_elements.length : 0,
          },
          systemFormat: projectData.dolby_config,
          blocked: false,
          blockReason: null,
        });
        // Successful manual save → transition migration state to PERSISTED
        if (typeof appState?.setSubwooferInstanceMigrationState === "function") {
          appState.setSubwooferInstanceMigrationState(MIGRATION_STATE.PERSISTED);
        }
        return { success: true };
      } else {
        setAutosaveStatus("error");
        if (globalThis.__B44_LOGS) console.error("Failed to save project: No response from server.");
        return { success: false, error: "Save operation failed." };
      }
    } catch (e) {
      finishSave?.(false, e);
      rMS.lastError = e?.message;
      const failureStatus = e?.code === DESIGN_CONFLICT ? "conflict" : "error";
      if (attemptedBaseline) attemptedBaseline.baseline.unconfirmedDesign = { status: failureStatus, submittedSig: attemptedBaseline.submittedSig };
      setAutosaveStatus(failureStatus);
      if (globalThis.__B44_LOGS) console.error("Error during manual save:", e);
      return { success: false, error: e.message || String(e) };
    } finally {
      rMS.inFlight = false;
    }
  }, [
  buildSharedProjectPayload,
  projectIdState,
  projectIdFromUrl,
  isProjectMode]
  );

  return {
    projectId: projectIdState,
    projectName: projectNameState,
    loadState,
    autosaveStatus,
    handleSaveProject: manualSaveProject,
    waitForDepartingSave,
    reloadProject
  };
}