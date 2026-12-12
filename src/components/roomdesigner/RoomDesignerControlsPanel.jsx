import React, { Suspense, useState, useMemo, useEffect, useRef } from "react";
import { roomDimensionsEstablished } from "@/components/room/seatPriorityHelper/seatPriorityHelperLogic";
import { REVIEW_PRIMARY_SEATING_EVENT } from "@/components/room/bass/bda/primarySeatingGuidance";
import { Ruler, Monitor, Users, Speaker, Waves, Box, FileText } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/CollapsiblePanel";
import SpeakerPositionsReadout from "@/components/room/SpeakerPositionsReadout";
import RP22CompliancePanel from "@/components/rp22/RP22CompliancePanel";
import { buildLiveComplianceSummary } from "@/components/rp22/buildLiveComplianceSummary";
import { useSharedBassResults } from "@/components/room/bass/bassResultsStore";
import { publishLiveRp22Summary, clearLiveRp22Summary } from "@/components/state/designReviewHandoff";
import { isSharedReadOnly } from "@/components/state/sharedEditAuthority";
import { useEditingControlState } from "@/components/roomdesigner/useEditingControl";
import { registerAssumedLevelHandler } from "@/components/state/assumedLevelStore";
import OptionsPanel from "@/components/roomdesigner/OptionsPanel";
import RoomDimensionReflowBanner from "@/components/room/RoomDimensionReflowBanner";
import SeatBoundaryWarning from "@/components/room/SeatBoundaryWarning";
import SeatPriorityHelper from "@/components/room/seatPriorityHelper/SeatPriorityHelper";

const RoomDimensions = React.lazy(() =>
  import("@/components/room/RoomDimensions").then((m) => ({ default: m.default ?? m.RoomDimensions }))
);
const ScreenConfiguration = React.lazy(() =>
  import("@/components/room/ScreenConfiguration").then((m) => ({ default: m.default ?? m.ScreenConfiguration }))
);
const SeatingLayout = React.lazy(() =>
  import("@/components/room/SeatingLayout").then((m) => ({ default: m.default ?? m.SeatingLayout }))
);
const SpeakerPlacement = React.lazy(() =>
  import("@/components/room/SpeakerPlacement").then((m) => ({ default: m.default ?? m.SpeakerPlacement }))
);
const RoomElements = React.lazy(() =>
  import("@/components/room/RoomElements").then((m) => ({ default: m.default ?? m.RoomElements }))
);
const BassDesignAssistant = React.lazy(() =>
  import("@/components/room/bass/BassDesignAssistant").then((m) => ({ default: m.default }))
);
const EvaluatedRecommendationBackgroundRunner = React.lazy(() =>
  import("@/components/room/bass/bda/EvaluatedRecommendationBackgroundRunner").then((m) => ({ default: m.default }))
);

export default function RoomDesignerControlsPanel({
  appState,
  projectId,
  versionId,
  isFrozen,
  // Room dims
  _roomDims,
  _setRoomDims,
  // Room elements
  roomElements,
  setRoomElementsGuarded,
  // Screen
  stableDimensions,
  _screen,
  setScreenGuarded,
  seatingPositions,
  dolbyPreset,
  // Seating
  handleGenerateSeating,
  _seatsPerRowByRow,
  setSeatsPerRowByRowGuarded,
  seatsPerRow,
  setSeatsPerRowGuarded,
  seatingRows,
  setSeatingRowsGuarded,
  seatSpacing,
  setSeatSpacingGuarded,
  _rowSpacingM,
  setRowSpacingGuarded,
  _seatingBlockOffset,
  setSeatingBlockOffsetGuarded,
  seatingArrangementBasis,
  setSeatingArrangementBasis,
  visualisationRef,
  showMlpRuler,
  setShowMlpRuler,
  // Speakers
  _sevenBedLayoutType,
  setSevenBedLayoutType,
  setDolbyPreset,
  lcrAimMode,
  setLcrAimMode,
  lcrAngleDeg,
  overheadGlobalModelFromState,
  setOverheadGlobalModelFromState,
  overheadFrontOverrideFromState,
  setOverheadFrontOverrideFromState,
  overheadMidOverrideFromState,
  setOverheadMidOverrideFromState,
  overheadRearOverrideFromState,
  setOverheadRearOverrideFromState,
  useFrontGlobalFromState,
  setUseFrontGlobalFromState,
  useMidGlobalFromState,
  setUseMidGlobalFromState,
  useRearGlobalFromState,
  setUseRearGlobalFromState,
  allSeatSplMetrics,
  updateGlobalSplWithProjectSync,
  frontWideZones,
  isNineBedLayout,
  speakerPositionsView,
  setSpeakerPositionsView,
  drawingView = "plan",
  placedSpeakers,
  _seatingPositions,
  // Bass
  frontSubsCfg,
  setFrontSubsCfg,
  rearSubsCfg,
  setRearSubsCfg,
  subWarnings,
  frontSubsForRendering,
  rearSubsForRendering,
  // Report
  analysisResult,
  engineeringSummary,
  p19SeatAuthority,
  freeMoveLcr,
  // Options
  showPrices,
  setShowPrices,
  showAsdr,
  setShowAsdr,
  difficultyMultiplier,
  setDifficultyMultiplier,
  priceData,
  priceMode,
  setPriceMode,
  manualExtras,
  setManualExtras,
  soundbarSelections,
  setSoundbarSelections,
  _frontSubsCfg,
  _rearSubsCfg,
  // RSP mode
  rspMode,
  onRspModeChange,
  manualRspX_m,
  onManualRspX_mChange,
  manualRspY_m,
  onManualRspY_mChange,
  // Designated RSP seat (seat_bound mode)
  designatedRspSeatId,
  onSetDesignatedRspSeatId,
  // Link ear & platform heights
  linkEarPlatformHeights,
  onLinkEarPlatformHeightsChange,
  // Acoustic treatment
  acousticTreatmentEnabled,
  setAcousticTreatmentEnabled,
  selectedAbfuserQty,
  setSelectedAbfuserQty,
  abfuserRecommendation,
}) {
  const [speakersOpen, setSpeakersOpen] = useState(false);
  const [seatingOpen, setSeatingOpen] = useState(false);

  // Valid room dimensions are "established" once they differ from the generic
  // starting room, or the designer has changed them in this session. Used only
  // to time the "Which seats matter most?" helper.
  const startingDimsRef = useRef(null);
  const [dimsChanged, setDimsChanged] = useState(false);
  useEffect(() => {
    const dims = [_roomDims?.widthM, _roomDims?.lengthM, _roomDims?.heightM];
    if (!dims.every((d) => Number.isFinite(Number(d)) && Number(d) > 0)) return;
    const key = dims.join("|");
    if (startingDimsRef.current === null) startingDimsRef.current = key;
    else if (startingDimsRef.current !== key) setDimsChanged(true);
  }, [_roomDims?.widthM, _roomDims?.lengthM, _roomDims?.heightM]);
  const dimensionsEstablished = roomDimensionsEstablished(_roomDims, dimsChanged);

  // ADI seating-priority guidance: "Review Primary seating" opens the existing
  // Seating Layout controls and brings the Primary / Secondary selector into view.
  // Nothing is reclassified here; the designer chooses.
  useEffect(() => {
    let timer = null;
    const onReview = () => {
      setSeatingOpen(true);
      let attempts = 0;
      const reveal = () => {
        const el = document.getElementById('seat-priority-controls');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.style.transition = 'box-shadow 0.3s ease';
          el.style.boxShadow = '0 0 0 2px #213428';
          setTimeout(() => { el.style.boxShadow = 'none'; }, 1800);
        } else if (attempts++ < 20) {
          timer = setTimeout(reveal, 100);
        }
      };
      timer = setTimeout(reveal, 100);
    };
    window.addEventListener(REVIEW_PRIMARY_SEATING_EVENT, onReview);
    return () => {
      window.removeEventListener(REVIEW_PRIMARY_SEATING_EVENT, onReview);
      if (timer) clearTimeout(timer);
    };
  }, []);
  const ecState = useEditingControlState();
  const bassResults = useSharedBassResults();

  // Live Compliance authority: project the same live RP22 analysis result that
  // feeds the seat HUD into the engineering-summary shape RP22CompliancePanel
  // reads. This shows progressive live results as the design is built — room/
  // RSP parameters from gradedParameters.primary, seat parameters from
  // perSeatRp22 — without waiting for the completed published assessment.
  // The frozen published authority (engineeringSummary prop) is still used by
  // OptionsPanel / reports; only the live Compliance panel reads this adapter.
  const liveComplianceSummary = useMemo(
    () => buildLiveComplianceSummary({
      analysisResult,
      bassResults,
      seats: _seatingPositions,
      assumedP15Level: appState?.assumedP15Level,
      assumedP21Level: appState?.assumedP21Level,
    }),
    [analysisResult, bassResults, _seatingPositions, appState?.assumedP15Level, appState?.assumedP21Level],
  );

  // Publish the live RP22 compliance summary to the version-scoped handoff so
  // the left sidebar's compact RP22 Performance Summary updates live as the
  // design changes. This is a read-only projection of the same live analysis
  // the right-hand panel reads — no calculation is performed here. Cleared
  // when the panel unmounts or the project/version is not known so a stale
  // summary never leaks into the sidebar.
  React.useEffect(() => {
    if (!projectId || !versionId) return undefined;
    publishLiveRp22Summary(projectId, versionId, liveComplianceSummary);
    return () => clearLiveRp22Summary(projectId, versionId);
  }, [projectId, versionId, liveComplianceSummary]);

  // Register the real appState setters as the P15/P21 change handlers so the
  // left sidebar's Live RP22 Performance Summary can request level changes
  // through the shared store. This is transport only — the actual state update
  // is the existing appState setter.
  React.useEffect(() => {
    const unreg15 = registerAssumedLevelHandler(15, appState?.setAssumedP15LevelSafe);
    const unreg21 = registerAssumedLevelHandler(21, appState?.setAssumedP21LevelSafe);
    return () => { unreg15(); unreg21(); };
  }, [appState?.setAssumedP15LevelSafe, appState?.setAssumedP21LevelSafe]);

  return (
    <aside className="relative z-30" style={{ minWidth: 0, minHeight: 0, flex: 1, display: "flex", flexDirection: "column" }}>
      <div
        style={{ flex: 1, minHeight: 0, overflow: "auto", overscrollBehaviorY: "var(--split-controls-overscroll, auto)", paddingRight: 8, paddingBottom: 12 }}
        className="space-y-3">

        <RoomDimensionReflowBanner />
        <SeatBoundaryWarning />
        <SeatPriorityHelper
          key={projectId || "no-project"}
          seats={seatingPositions}
          projectId={projectId}
          readOnly={isSharedReadOnly(projectId, ecState)}
          seatingOpen={seatingOpen}
          dimensionsEstablished={dimensionsEstablished}
        />

        {/* Always-mounted background runner for the evaluated 1/2/4-subwoofer
            recommendations. Owns the single Stage 1/2 evaluation so the
            Subwoofer Design accordion can open/close without starting,
            cancelling or restarting the search. Renders nothing. */}
        <Suspense fallback={null}>
          <EvaluatedRecommendationBackgroundRunner
            appState={appState}
            roomDims={stableDimensions}
            seatingPositions={seatingPositions}
            frontSubsCfg={frontSubsCfg}
            rearSubsCfg={rearSubsCfg}
          />
        </Suspense>

        <CollapsiblePanel
          title="Room Dimensions"
          icon={<Ruler className="w-5 h-5" />}
          defaultOpen={true}>
          {isFrozen('dimensions') &&
            <div className="mb-3 text-xs px-3 py-2 rounded border border-amber-300 bg-amber-50 text-amber-800">
              This tab is frozen. Unlock to make changes.
            </div>
          }
          <Suspense fallback={<div>Loading...</div>}>
            <RoomDimensions
              width_m={_roomDims?.widthM}
              length_m={_roomDims?.lengthM}
              height_m={_roomDims?.heightM}
              onChange={(partial) => {
                if (!isFrozen('dimensions') && _setRoomDims) {
                  _setRoomDims((prev) => ({ ...prev, ...partial }));
                }
              }}
              disabled={isFrozen('dimensions')}
              speakerPositionsView={speakerPositionsView}
              onSpeakerPositionsViewChange={setSpeakerPositionsView}
              speakerPositionsDisabled={drawingView !== "plan"} />
          </Suspense>
        </CollapsiblePanel>

        <CollapsiblePanel
          title="Room Elements"
          icon={<Box className="w-5 h-5" />}
          defaultOpen={false}>
          {isFrozen('elements') &&
            <div className="mb-3 text-xs px-3 py-2 rounded border border-amber-300 bg-amber-50 text-amber-800">
              This tab is frozen. Unlock to make changes.
            </div>
          }
          <Suspense fallback={<div>Loading...</div>}>
            <RoomElements
              elements={roomElements}
              onChange={setRoomElementsGuarded}
              disabled={isFrozen('elements')}
              roomDims={appState?.roomDims}
            />
          </Suspense>
        </CollapsiblePanel>

        <CollapsiblePanel
          title="Screen Size"
          icon={<Monitor className="w-5 h-5" />}
          defaultOpen={false}>
          {isFrozen('screen') &&
            <div className="mb-3 text-xs px-3 py-2 rounded border border-amber-300 bg-amber-50 text-amber-800">
              This tab is frozen. Unlock to make changes.
            </div>
          }
          <Suspense fallback={<div>Loading...</div>}>
            <ScreenConfiguration
              dimensions={stableDimensions}
              screen={_screen}
              onScreenChange={setScreenGuarded}
              seatingPositions={seatingPositions}
              dolbyConfig={dolbyPreset}
              disabled={isFrozen('screen')} />
          </Suspense>
        </CollapsiblePanel>

        <CollapsiblePanel
          title="Seating Layout"
          icon={<Users className="w-5 h-5" />}
          defaultOpen={false}
          isOpen={seatingOpen}
          onToggle={() => setSeatingOpen(!seatingOpen)}>
          {isFrozen('seating') &&
            <div className="mb-3 text-xs px-3 py-2 rounded border border-amber-300 bg-amber-50 text-amber-800">
              This tab is frozen. Unlock to make changes.
            </div>
          }
          <Suspense fallback={<div>Loading...</div>}>
            <SeatingLayout
              seatingPositions={seatingPositions}
              onGenerateSeating={handleGenerateSeating}
              seatsPerRowByRow={_seatsPerRowByRow}
              onSeatsPerRowByRowChange={setSeatsPerRowByRowGuarded}
              seatsPerRow={seatsPerRow}
              onSeatsPerRowChange={setSeatsPerRowGuarded}
              seatingRows={seatingRows}
              onSeatingRowsChange={setSeatingRowsGuarded}
              seatSpacing={seatSpacing}
              onSeatSpacingChange={setSeatSpacingGuarded}
              rowSpacingM={_rowSpacingM || 1.8}
              rowCentersM={appState?.rowCentersM || []}
              onRowSpacingChange={(val) => {
                const next = Number(val);
                if (!Number.isFinite(next)) return;
                if (typeof setRowSpacingGuarded === 'function') {
                  setRowSpacingGuarded(next);
                }
              }}
              seatingBlockOffset={_seatingBlockOffset}
              onSeatingBlockOffsetChange={setSeatingBlockOffsetGuarded}
              mlpBasis={seatingArrangementBasis}
              onMlpBasisChange={setSeatingArrangementBasis}
              onSetSeatingPositions={appState?.setSeatingPositions}
              disabled={isFrozen('seating')}
              screen={_screen}
              dimensions={stableDimensions}
              shiftSeatsToMaintainAngle={visualisationRef.current?.shiftSeatsToMaintainAngle}
              showMlpRuler={showMlpRuler}
              onShowMlpRulerChange={setShowMlpRuler}
              rowEarHeights={appState?.rowEarHeights || []}
              onRowEarHeightsChange={appState?.setRowEarHeights}
              rspMode={rspMode}
              onRspModeChange={onRspModeChange}
              manualRspX_m={manualRspX_m}
              onManualRspX_mChange={onManualRspX_mChange}
              manualRspY_m={manualRspY_m}
              onManualRspY_mChange={onManualRspY_mChange}
              designatedRspSeatId={designatedRspSeatId}
              onSetDesignatedRspSeatId={onSetDesignatedRspSeatId}
              linkEarPlatformHeights={linkEarPlatformHeights}
              onLinkEarPlatformHeightsChange={onLinkEarPlatformHeightsChange} />
          </Suspense>
        </CollapsiblePanel>

        <div className="mb-6" id="speakers-section">
          <CollapsiblePanel
            title="Speakers"
            icon={<Speaker className="w-5 h-5" />}
            isOpen={speakersOpen}
            onToggle={() => setSpeakersOpen(!speakersOpen)}>
            {isFrozen('speakers') &&
              <div className="mb-3 text-xs px-3 py-2 rounded border border-amber-300 bg-amber-50 text-amber-800">
                This tab is frozen. Unlock to make changes.
              </div>
            }
            <Suspense fallback={<div>Loading...</div>}>
              <SpeakerPlacement
                disabled={isFrozen('speakers')}
                dimensions={stableDimensions}
                sevenBedLayoutType={_sevenBedLayoutType}
                onSevenBedLayoutTypeChange={setSevenBedLayoutType}
                dolbyPreset={dolbyPreset}
                onDolbyPresetChange={setDolbyPreset}
                lcrAimMode={lcrAimMode}
                onChangeLcrAimMode={setLcrAimMode}
                lcrAngleDeg={lcrAngleDeg}
                overheadGlobalModel={overheadGlobalModelFromState}
                setOverheadGlobalModel={setOverheadGlobalModelFromState}
                overheadFrontOverride={overheadFrontOverrideFromState}
                setOverheadFrontOverride={setOverheadFrontOverrideFromState}
                overheadMidOverride={overheadMidOverrideFromState}
                setOverheadMidOverride={setOverheadMidOverrideFromState}
                overheadRearOverride={overheadRearOverrideFromState}
                setOverheadRearOverride={setOverheadRearOverrideFromState}
                useFrontGlobal={useFrontGlobalFromState}
                setUseFrontGlobal={setUseFrontGlobalFromState}
                useMidGlobal={useMidGlobalFromState}
                setUseMidGlobal={setUseMidGlobalFromState}
                useRearGlobal={useRearGlobalFromState}
                setUseRearGlobal={setUseRearGlobalFromState}
                globalSurroundModel={appState?.globalSurroundModel}
                setGlobalSurroundModel={appState?.setGlobalSurroundModel}
                allSeatSplMetrics={allSeatSplMetrics}
                updateGlobalSpl={updateGlobalSplWithProjectSync}
                frontWideOverlay={frontWideZones}
                allowExtraSurrounds={isNineBedLayout}
                extraSurroundCount={isNineBedLayout ? (appState?.extraSurroundCount ?? 0) : 0}
                onExtraSurroundCountChange={isNineBedLayout ? appState?.setExtraSurroundCount : undefined}
                onP12Update={undefined} />
            </Suspense>

            <SpeakerPositionsReadout
              placedSpeakers={placedSpeakers}
              seatingPositions={_seatingPositions}
              roomWidth={stableDimensions.width}
              roomLength={stableDimensions.length}
              screenFrontPlaneM={appState?.screenFrontPlaneM}
              view={speakerPositionsView} />
          </CollapsiblePanel>
        </div>

        {/* ── Bass Design Assistant — Stage 1 shell ──
            Recommendation-first Bass workspace. Primary bass workflow.
            Shared read-only sessions can inspect saved engineering evidence. */}
        {projectId && (
        <CollapsiblePanel
          title="Subwoofer Design"
          icon={<Waves className="w-5 h-5" />}
          defaultOpen={false}
          keepMounted>
          {isFrozen('bass') &&
            <div className="mb-3 text-xs px-3 py-2 rounded border border-amber-300 bg-amber-50 text-amber-800">
              This tab is frozen. Unlock to make changes.
            </div>
          }
          <Suspense fallback={<div>Loading...</div>}>
            <BassDesignAssistant
              appState={appState}
              frontSubsCfg={frontSubsCfg}
              rearSubsCfg={rearSubsCfg}
              disabled={isFrozen('bass') || isSharedReadOnly(projectId, ecState)}
              readOnly={isSharedReadOnly(projectId, ecState)}
              roomDims={stableDimensions}
              seatingPositions={seatingPositions}
              subWarnings={subWarnings}
              onChangeSpeakerConfig={() => {
                setSpeakersOpen(true);
                setTimeout(() => {
                  document.getElementById('speakers-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 50);
              }}
            />
          </Suspense>
        </CollapsiblePanel>
        )}

        <CollapsiblePanel
          title="Live RP22 Analysis"
          icon={<FileText className="w-5 h-5" />}
          defaultOpen={false}>
          {isFrozen('report') &&
            <div className="mb-3 text-xs px-3 py-2 rounded border border-amber-300 bg-amber-50 text-amber-800">
              This tab is frozen. Unlock to make changes.
            </div>
          }
          <Suspense fallback={<div>Loading...</div>}>
            <RP22CompliancePanel
              engineeringSummary={liveComplianceSummary}
              screen={_screen}
              seatingPositions={_seatingPositions}
              assumedP15Level={appState?.assumedP15Level}
              assumedP21Level={appState?.assumedP21Level}
              onAssumedP15Change={appState?.setAssumedP15LevelSafe}
              onAssumedP21Change={appState?.setAssumedP21LevelSafe} />
          </Suspense>
        </CollapsiblePanel>

        <CollapsiblePanel
          title="Options"
          icon={<Box className="w-5 h-5" />}
          defaultOpen={false}>
          <OptionsPanel
            showPrices={showPrices}
            setShowPrices={setShowPrices}
            showAsdr={showAsdr}
            setShowAsdr={setShowAsdr}
            difficultyMultiplier={difficultyMultiplier}
            setDifficultyMultiplier={setDifficultyMultiplier}
            priceData={priceData}
            priceMode={priceMode}
            setPriceMode={setPriceMode}
            manualExtras={manualExtras}
            setManualExtras={setManualExtras}
            soundbarSelections={soundbarSelections}
            setSoundbarSelections={setSoundbarSelections}
            acousticTreatmentEnabled={acousticTreatmentEnabled}
            setAcousticTreatmentEnabled={setAcousticTreatmentEnabled}
            selectedAbfuserQty={selectedAbfuserQty}
            setSelectedAbfuserQty={setSelectedAbfuserQty}
            abfuserRecommendation={abfuserRecommendation}
            engineeringSummary={engineeringSummary}
            screen={_screen}
          />
        </CollapsiblePanel>
      </div>
    </aside>
  );
}