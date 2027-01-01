// Stage1LayoutCards.jsx
// ---------------------------------------------------------------------------
// Model-independent Stage 1 placement recommendation cards.
//
// Displays one card per subwoofer quantity (1, 2, 4) with the best practical
// front/rear-wall arrangement, its actual evaluated wall positions (mini
// schematic), and comparative Stage 1 screening evidence (primary nulls,
// primary variation, primary smoothness, secondary variation). No RP22
// grades are shown — Stage 1 screening metrics are comparative acoustic
// evidence, not RP22 Performance Levels.
//
// These recommendations are model-independent: they appear as soon as Stage
// 1 discovery is complete, regardless of whether a subwoofer model, P14
// target or Stage 2 evaluation exists. A failed Stage 2 assessment never
// hides these cards — product capability (P14, P18, physical fit) is a
// separate evaluation shown in the performance section.
//
// Apply uses the existing quantity-aware Apply authority
// (quantityPlacementApplyAuthority) with the Stage 1 virtual-source wall
// positions. At Apply, resolve any selected cabinet with the same centre
// convention used by Stage 2. Model-independent previews stay unchanged.
//
// The best side-wall candidate is retained per quantity as
// `sideWallAlternative` on the option but is NOT shown as a card — the
// exceptional side-wall threshold is validated separately.
// ---------------------------------------------------------------------------

import useCurrentDesign from './useCurrentDesign';
import {compareDesigns} from './currentDesignAdvice';
import { DESIGN_MODELS, WALL_GROUPS, installedDesignIdentity, defaultLayoutModels, layoutModelCounts, prepareIntegratedSubwooferDesign, frontCabinetClash } from './integratedSubwooferDesign';
import { subwooferDisplayLabel } from '@/components/utils/subwooferDisplayLabel';
import {buildStage1PreviewFromQualification, normalisePreviewsForDisplay} from './stage1ResponseRecovery';
import React, { useEffect, useMemo, useRef, useState } from "react";
import { inspectLayoutApplication, recordSubwooferLayoutOutcome } from "@/components/systemHealth/subwooferLayoutDiagnostics";
import {
  resolveQuantityApplyState,
} from "@/components/room/bass/optimiserPlan/quantityPlacementApplyAuthority";
import { coordinatesMatch } from "@/components/room/bass/best-layout/applyRecommendationUtils";
import { stage1InstalledCentre } from "./stage1InstalledGeometry.js";
import { stage1CabinetFootprint } from "./stage1CabinetFootprint";
import Stage1HoverEnlarge from "./Stage1HoverEnlarge";
import Stage1SearchStatus from "./Stage1SearchStatus";
import Stage1ResponseGraph from "./Stage1ResponseGraph";
import Stage1ChallengingRoomAdvisory from "./Stage1ChallengingRoomAdvisory";
import { showChallengingRoomAdvisory } from "./stage1RecommendationVerdict";
import { presentationStateOf } from "./stage1PresentationState";
import { layoutPlacementLabel, comparisonPlacementLabels } from "./stage1LayoutCardCopy";
import { buildCommercialPlacementAdvice } from "./stage1CommercialPlacementAdvice";
import NoPrimarySeatsPrompt from "./NoPrimarySeatsPrompt";
import Stage1DetailedAnalysis from "./Stage1DetailedAnalysis";
import Stage1SchematicSeats from "./Stage1SchematicSeats";
import RspReferenceMarker from "@/components/report/client/RspReferenceMarker";
import Stage1SeatLegend from "./Stage1SeatLegend";
import { stage1InfoTooltipText } from "./stage1InfoTooltipText";
import { buildSeatAssessment, anySeatAssessed } from "./stage1SeatAssessment";
import CollapsibleRegion from "./CollapsibleRegion";
import Stage1SelectionSummary, { ToggleControl } from "./Stage1SelectionSummary";
import useStage1SelectionPresentation from "./useStage1SelectionPresentation";

import {
  SELECTION_STATE, instancesSignature, buildSelectionSnapshot, resolveSelectionSummary, resolveHighlightedLayoutKey,
} from "./stage1SelectionPresentation";

// The screening-context rows now live in the shared detailed analysis; the
// depression formatter stays importable from here.
export { formatDepression } from "./Stage1ScreeningRows";

const LAYOUT_TITLES = { 1: "1 Subwoofer", 2: "2 Subwoofers", 4: "4 Subwoofers" };
// Larger plan and response graph on each card; the dB axis stays common to all.
const CARD_GRAPH_HEIGHT = 120;

function sourcesFromOption(option) {
  return (option?.coordinates || []).map((coord) => ({
    x: Number(coord.x),
    y: Number(coord.y),
    placement: coord.placement,
  }));
}

/**
 * Stage 1 arrangement match: checks enabled quantity and active cabinet
 * positions only. No model, orientation or height check — Stage 1 is
 * model-independent.
 */
function arrangementMatchesStage1Option(instances, option, roomDims) {
  if (!option) return false;
  const enabled = (Array.isArray(instances) ? instances : []).filter((i) => i?.enabled !== false);
  if (enabled.length === 0) return false;
  if (enabled.length !== Number(option.quantity)) return false;

  const recSources = sourcesFromOption(option);
  const currentSources = enabled
    .map((sub) => {
      const position = sub?.position || {};
      const group = sub?.group || sub?.legacyGroup;
      const placement = group === "rear" ? "rear" : "front";
      const reference = recSources.find(candidate => {
        if (candidate.placement !== placement) return false;
        try {
          const centre = stage1InstalledCentre(candidate, sub, roomDims);
          return Math.abs(centre.x - Number(position.x)) <= 0.01 &&
            Math.abs(centre.y - Number(position.y)) <= 0.01;
        } catch { return false; }
      });
      return reference || { x: NaN, y: NaN, placement };
    })
    .filter((s) => Number.isFinite(s.x) && Number.isFinite(s.y));

  return coordinatesMatch(currentSources, recSources);
}

function LayoutMiniSchematic({ option, roomDims, seatingPositions, rspPosition, className = "h-44 w-full" }) {
  const width = Number(roomDims?.widthM) || 1;
  const length = Number(roomDims?.lengthM) || 1;
  const radius = Math.min(0.125, Math.min(width, length) * 0.03);
  const pad = Math.min(width,length)*0.06;
  const seatAssessment = useMemo(() => buildSeatAssessment(option), [option]);
  return (
    <svg preserveAspectRatio="xMidYMid meet" viewBox={`${-pad} ${-pad} ${width + 2 * pad} ${length + 2 * pad}`} className={`${className} rounded border border-[#EFEDE8] bg-[#FAF9F7]`}
      role="img" aria-label={`Schematic: ${option?.quantity || 0} subwoofers`}>
      <rect x="0" y="0" width={width} height={length} fill="none"
        stroke="#BFB9AE" strokeWidth={Math.max(0.015, radius * 0.15)} />
      <line x1={0} y1={0} x2={width} y2={0} stroke="#1B1A1A"
        strokeWidth={Math.max(0.03, radius * 0.3)} />
      <line x1={0} y1={length} x2={width} y2={length} stroke="#1B1A1A"
        strokeWidth={Math.max(0.03, radius * 0.3)} />
      <Stage1SchematicSeats seats={seatingPositions} assessment={seatAssessment} />
      {Number.isFinite(rspPosition?.x) && Number.isFinite(rspPosition?.y) && (
        <g>
          <title>Reference seating position (RSP)</title>
          <RspReferenceMarker cx={rspPosition.x} cy={rspPosition.y}
            ringR={radius*0.70} dotR={radius*0.38} tickR={radius*0.95}
            strokeWidth={radius*0.13} tickStrokeWidth={radius*0.08} />
        </g>
      )}
      {(option?.coordinates || []).map((coord, index) => {
        // Representative SUB3-12 footprint (display only): same dimensions and
        // wall orientation as System Designer Plan View, held inside the room.
        const footprint = stage1CabinetFootprint(coord, roomDims);
        if (!footprint) return null;
        return (
          <rect key={index} data-stage1-cabinet-footprint={footprint.wall || "free"}
            x={footprint.x} y={footprint.y} width={footprint.width} height={footprint.height}
            rx={0} ry={0} fill="#213428" />
        );
      })}
    </svg>
  );
}

function Stage1Card({
  option,
  roomDims,
  seatingPositions, rspPosition, repair, quantity,
  responsePreview,
  responseYMin,
  responseYMax,
  highlightSelection,
  canCancelSelection,
  copy,
  reserveBenefitSpace,
  reserveStartingLabel,
  placementLabel,
  onSelect,
  isApplied,
  optionKey,
}) {
  if (!option) {
    return (
      <div className="rounded-lg border border-dashed border-[#C9C2B8] bg-white/60 p-5">
        <div className="text-[14px] font-semibold text-[#1B1A1A]">{LAYOUT_TITLES[quantity] || "—"}</div>
        <div className="mt-1 text-[11px] text-[#8A7B6A]">No valid wall arrangement discovered for this quantity.</div>
      </div>
    );
  }
  return (
    <div data-stage1-card-quantity={option.quantity} data-stage1-evidence-key={option.evidenceKey} data-stage1-selected={highlightSelection ? "true" : undefined}
      data-stage1-acoustic-distinction={copy.endorsed ? "Recommended placement" : undefined}
      data-stage1-endorsed={copy.endorsed ? "true" : undefined}
      className="flex h-full min-w-0 flex-col rounded-xl border border-border bg-card p-3"
      style={copy.endorsed ? { borderColor:"var(--brand-green)", boxShadow:"inset 0 0 0 2px var(--brand-green)" } : undefined}>
      {reserveStartingLabel && <div className="min-h-4 text-[11px] font-semibold leading-4 text-[color:var(--brand-green)]">
        {option.isCurrent ? "Starting layout" : ""}
      </div>}
      <div className="text-[16px] font-semibold leading-5 text-foreground font-report-heading">
        {LAYOUT_TITLES[option.quantity] || `${option.quantity} Subwoofers`}
      </div>
      <div className="min-h-8 text-[12px] leading-4 text-muted-foreground" data-stage1-placement-label="true">
        {placementLabel || layoutPlacementLabel(option.familyLabel, option, roomDims)}
      </div>
      {reserveBenefitSpace && <div className="min-h-8">{copy.commercialDescription && <p data-stage1-benefit="true" className="text-[12px] font-medium leading-4 text-[color:var(--brand-green)]">{copy.commercialDescription}</p>}</div>}
      <div className="mt-2">
        <Stage1HoverEnlarge
          label={`${LAYOUT_TITLES[option.quantity]} layout illustration`}
          renderEnlarged={() => (
            <LayoutMiniSchematic option={option} roomDims={roomDims} seatingPositions={seatingPositions} rspPosition={rspPosition} />
          )}
        >
          <LayoutMiniSchematic option={option} roomDims={roomDims} seatingPositions={seatingPositions} rspPosition={rspPosition} />
        </Stage1HoverEnlarge>
      </div>
      <div className="mt-2">
        <div className="mb-1 text-[11px] text-muted-foreground">Predicted placement response</div>
        <Stage1HoverEnlarge
          label={`${LAYOUT_TITLES[option.quantity]} response graph`}
          disabled={!responsePreview}
          renderEnlarged={() => (
            <div><div className="mb-1 text-[12px] text-muted-foreground">Predicted placement response</div><Stage1ResponseGraph
              repair={repair}
              preview={responsePreview}
              yMin={responseYMin}
              yMax={responseYMax}
              height={CARD_GRAPH_HEIGHT}
              showLegend
              interactiveLegend
            /></div>
          )}
        >
          <Stage1ResponseGraph
            repair={repair}
            preview={responsePreview}
            yMin={responseYMin}
            yMax={responseYMax}
            height={CARD_GRAPH_HEIGHT}
            showLegend={false}
          />
        </Stage1HoverEnlarge>
      </div>
      <div className="mt-auto flex items-center gap-2 pt-3">
        <button type="button" onClick={() => onSelect(highlightSelection ? null : optionKey)}
          disabled={!option.ready || (highlightSelection && !canCancelSelection)}
          aria-label={canCancelSelection ? "Selected, cancel selection" : highlightSelection ? "Selected" : undefined}
          title={canCancelSelection ? "Cancel selection" : undefined}
          className={`min-h-9 rounded-md border px-3 py-2 text-[12px] font-medium w-full ${highlightSelection
            ? "border-[color:var(--brand-green)] bg-[color:var(--brand-green)] text-white"
            : "border-border text-foreground hover:bg-muted disabled:text-muted-foreground"}`}>
          {highlightSelection ? "Selected" : isApplied ? "Current layout" : "Select layout"}
        </button>
      </div>
    </div>
  );
}

function optionKeyFor(option) {
  if (!option) return "none";
  return option.evidenceKey;
}

export default function Stage1LayoutCards({
  designState,
  projectId,
  versionId,
  options,
  status,
  roomDims,
  seatingPositions, rspPosition,
  subwooferInstances,
  frontSubsCfg,
  rearSubsCfg,
  commitInstances,
  stage1Fingerprint,
  onApplied, onLayoutPreview,
  waitingReason,
  stage1CandidateCount,
  stage1Progress,
  stage1Previews: basePreviews,
}) {
  const [kept, setKept] = useState(null);
  const [draft, setDraft] = useState(null);
  const [applyError, setApplyError] = useState(null);
  const pendingApply = useRef(null);
  useEffect(() => {
    const pending = pendingApply.current;
    pendingApply.current = null;
    if (!pending || pending.scope.projectId !== projectId || pending.scope.versionId !== versionId) return;
    recordSubwooferLayoutOutcome(
      pending.scope,
      inspectLayoutApplication(pending.quantity, pending.instances, subwooferInstances),
    );
  });

  const baseOptions=useMemo(()=>Array.isArray(options)?options:[],[options]);
  const {current,geometry,pending,failed}=useCurrentDesign(designState,
    status==="complete" ? basePreviews?.comparisonContext : null,baseOptions,projectId,versionId);
  const comparison=useMemo(()=>compareDesigns(current,baseOptions,seatingPositions),[current,baseOptions,seatingPositions]);
  const orderedOptions=comparison.ordered;
  const placementLabels=useMemo(()=>comparisonPlacementLabels(orderedOptions,roomDims),[orderedOptions,roomDims]);
  const stage1Previews=useMemo(()=>current ? {
    ...normalisePreviewsForDisplay(orderedOptions.map(buildStage1PreviewFromQualification)),
    repairs:basePreviews?.repairs,
  }:basePreviews,[basePreviews,current,orderedOptions]);
  const previewMap = useMemo(() => new Map(
    (stage1Previews?.previews || []).map(preview => [preview.evidenceKey, preview])
  ), [stage1Previews]);

  const isApplied = (option) => current ? !!option?.isCurrent && !current.planned :
    !pending && !failed && arrangementMatchesStage1Option(subwooferInstances, option, roomDims);

  // Scope temporary choices to the exact design and assessment. Manual model
  // changes, room changes and project switches invalidate the draft immediately.
  const draftScope=JSON.stringify([projectId,versionId,stage1Fingerprint,
    installedDesignIdentity(subwooferInstances),frontSubsCfg?.model,rearSubsCfg?.model,
    frontSubsCfg?.orientation,rearSubsCfg?.orientation,geometry?.planned?geometry.centres:null]);
  const currentDraft=draft?.scope===draftScope?draft:null;
  const selectedKey=currentDraft?.key??null;
  const resetDraft=()=>{setDraft(null);setApplyError(null);};
  useEffect(()=>{setApplyError(null);},[draftScope]);

  const handleConfirmApply = (option, mode, models) => {
    setApplyError(null);
    if (!option?.ready || typeof commitInstances !== "function") return;
    if (mode==='planned') {
      if (!stage1Fingerprint || option.fingerprint?.split("|")[0]!==stage1Fingerprint.split("|")[0]
          || subwooferInstances.some(i=>i.enabled!==false)) {
        setApplyError("The layout has changed. Review the updated comparison before applying.");
        return;
      }
    } else if(mode==='alternative') {
      const check=resolveQuantityApplyState({candidateFingerprint:option.fingerprint,
        currentFingerprint:stage1Fingerprint,coordinates:sourcesFromOption(option),quantity:option.quantity,
        roomDims:null,model:null});
      if(!check.canApply) {setApplyError(STALE_OR_BLOCKED[check.blockReason]||"This layout can no longer be applied.");return;}
    }
    const result=prepareIntegratedSubwooferDesign({mode,option,centres:geometry?.centres,
      instances:subwooferInstances,models,room:roomDims,frontCfg:frontSubsCfg,rearCfg:rearSubsCfg,designState});
    if(!result.valid) {setApplyError(result.reason);return;}
    if(result.unchanged) {resetDraft();return;}
    const installed=result.instances;
    const products=[...new Set(installed.filter(i=>i.enabled!==false).map(i=>i.model).filter(Boolean))];
    const scope={projectId,versionId,layout:option.familyLabel||LAYOUT_TITLES[option.quantity],product:products.join('/')};
    try {
      commitInstances(installed,{front:{placementMode:"manual",isManual:true},rear:{placementMode:"manual",isManual:true}});
    } catch(err) {
      recordSubwooferLayoutOutcome(scope,inspectLayoutApplication(option.quantity,installed,[],"commit_failed"),err);
      setApplyError(err?.message||"Could not save a restore point. The layout was not applied.");
      return;
    }
    pendingApply.current={scope,quantity:option.quantity,instances:installed};
    resetDraft();
    onApplied?.();
  };

  const discovering = status === "discovering";
  const waiting = status === "waiting";

  const assessmentReady = (status === "complete" || status === "incomplete") && !pending && !failed;
  const advice = useMemo(() => buildCommercialPlacementAdvice(orderedOptions, assessmentReady, previewMap), [orderedOptions, assessmentReady, previewMap]);
  const defaultSelection = resolveHighlightedLayoutKey(orderedOptions, null, isApplied);
  const highlightedKey = resolveHighlightedLayoutKey(orderedOptions, selectedKey, isApplied);
  const selectedOption=orderedOptions.find(o=>o?.evidenceKey===highlightedKey);
  const selectedMode=selectedOption?.isCurrent&&selectedOption.planned?'planned':
    selectedOption&&isApplied(selectedOption)?'installed':'alternative';
  const modelCounts=selectedOption?layoutModelCounts(selectedMode,selectedOption,geometry?.centres,subwooferInstances,roomDims):{};
  const modelDefaults=defaultLayoutModels(subwooferInstances,frontSubsCfg,rearSubsCfg);
  const activeModels={...modelDefaults,...(currentDraft?.key===highlightedKey?currentDraft.models:{})};
  const modelsChosen=WALL_GROUPS.every(g=>!modelCounts[g]||activeModels[g]);
  const modelChanges=WALL_GROUPS.some(g=>modelCounts[g]&&activeModels[g]!==modelDefaults[g]);
  const incompleteInstalled=selectedMode==='installed'&&WALL_GROUPS.some(g=>modelCounts[g]&&!modelDefaults[g]);
  const needsApply=selectedMode!=='installed'||modelChanges||incompleteInstalled;
  // Keep the advisory live from the canonical installed cabinets even when
  // the comparison is collapsed or its acoustic assessment is refreshing.
  const installedClash=frontCabinetClash(subwooferInstances,frontSubsCfg,designState);
  // The same draft preparation used by Apply checks real cabinets, not
  // schematic discovery symbols. It performs no writes or acoustic work.
  const draftClash=needsApply && modelsChosen && selectedOption?.ready && !discovering && !waiting && !pending
    && prepareIntegratedSubwooferDesign({mode:selectedMode,option:selectedOption,centres:geometry?.centres,
      instances:subwooferInstances,models:activeModels,room:roomDims,frontCfg:frontSubsCfg,
      rearCfg:rearSubsCfg,designState}).frontCabinetClash;
  const showRoomAdvisory = assessmentReady && !current && showChallengingRoomAdvisory(orderedOptions) &&
    !orderedOptions.some((option) => presentationStateOf(option) === "primary");

  // ── Completed selection: compact summary vs full comparison (view state only) ──
  const signature = useMemo(() => instancesSignature(subwooferInstances), [subwooferInstances]);
  const live = useMemo(() => {
    const applied = current ? (current.planned ? null : current) : pending || failed ? null : orderedOptions.find((o) => o && arrangementMatchesStage1Option(subwooferInstances, o, roomDims));
    return applied ? buildSelectionSnapshot(applied, stage1CandidateCount, signature) : null;
  }, [current,pending,failed,orderedOptions, subwooferInstances, roomDims, stage1CandidateCount, signature]);
  useEffect(() => {
    setKept((prev) => (live || (prev && prev.signature !== signature ? null : prev)));
  }, [live, signature]);
  const summary = useMemo(() => {
    const resolved = resolveSelectionSummary({ live, kept, signature, discovering });
    if (!resolved) return null;
    const count = resolved.snapshot.candidateCount ?? kept?.candidateCount ?? null;
    return { ...resolved, snapshot: { ...resolved.snapshot, candidateCount: count } };
  }, [live, kept, signature, discovering]);
  const presentation = useStage1SelectionPresentation();
  const showFull = !summary || presentation.expanded;
  const diagramOf = (snapshot) => (
    <LayoutMiniSchematic option={snapshot.option} roomDims={roomDims} seatingPositions={seatingPositions}
      rspPosition={rspPosition} className="h-28 w-24" />
  );

  return (
    <div
      data-bda-stage="choose-layout-stage1"
      data-stage1-status={status}
      data-stage1-comparison-open={showFull ? "true" : "false"}
    >
      <div>
        <h4 className="text-[15px] font-semibold text-[#1B1A1A]" style={{ fontFamily: "Didact Gothic, sans-serif" }}>
          Choose Subwoofer Layout
          <span
            className="ml-2 inline-flex h-3.5 w-3.5 cursor-help items-center justify-center rounded-full border border-[#C9C2B8] align-middle text-[9px] font-normal text-[#8A7B6A]"
            title={stage1InfoTooltipText()}
            aria-label={stage1InfoTooltipText()}
            data-stage1-response-info="true"
          >i</span>
        </h4>
        <CollapsibleRegion open={showFull} instant={presentation.instant}>
        <p className="mt-1 text-[12px] text-muted-foreground">Choose the subwoofer layout that provides the best foundation for bass optimisation and calibration.</p>
        {(status === "unavailable" || waiting || discovering || pending || failed) && (
          <p className="mt-1 text-[12px] text-muted-foreground" data-stage1-status-message={discovering ? "calculating" : undefined}>
            {status === "unavailable" ? (waitingReason || "Saved placement evidence could not be verified.")
              : waiting ? "Enter room dimensions and seating to discover layouts."
              : discovering ? "ADI is evaluating subwoofer arrangements."
              : pending ? "Assessing your current layout."
              : "The current layout could not be assessed. Only ADI search results are shown."}
          </p>
        )}
        {discovering && <Stage1SearchStatus progress={stage1Progress} />}
        {Number.isFinite(stage1CandidateCount) && stage1CandidateCount > 0 && !discovering && (
          <p className="mt-1.5 text-[12px] text-[#625143]">
            ADI has evaluated {stage1CandidateCount} potential subwoofer {stage1CandidateCount === 1 ? "arrangement" : "arrangements"} for your room.
          </p>
        )}
        </CollapsibleRegion>
      </div>

      {installedClash && <p role="status" data-installed-cabinet-clash="true"
        className="mt-2 text-[12px] font-medium text-amber-800">
        Front loudspeaker and subwoofer cabinets overlap. Adjust their heights or positions in Front Elevation before installation.
      </p>}

      {/* Selection confirmation (full comparison open) and compact summary (folded). */}
      {summary && (
        <>
          <CollapsibleRegion open={showFull} instant={presentation.instant}>
            <div className="flex items-center justify-between gap-3 pt-4" data-stage1-selection-confirmation={summary.state}>
              <span className={`text-[12px] font-medium ${summary.state === SELECTION_STATE.VALID ? "text-[#3F6B52]" : "text-[#8C6D2F]"}`}>
                {summary.state === SELECTION_STATE.VALID
                  ? ""
                  : "Reassessment required for the applied layout"}
              </span>
              <ToggleControl
                onToggle={() => presentation.toggle(false)}
                aria-expanded={true}
                data-stage1-hide-comparison="true"
                className="rounded-md border border-[#D9D5CE] px-3 py-1.5 text-[11px] font-medium text-[#625143] transition-colors hover:bg-[#F3F1EC]"
              >
                Hide comparison
              </ToggleControl>
            </div>
          </CollapsibleRegion>
          <CollapsibleRegion open={!showFull} instant={presentation.instant}>
            <div className="pt-4">
              <Stage1SelectionSummary
                summary={summary}
                diagram={diagramOf(summary.snapshot)}
                roomDims={roomDims}
                placementLabel={placementLabels.get(summary.snapshot.option?.evidenceKey)}
                endorsed={advice.cards.get(summary.snapshot.option?.evidenceKey)?.endorsed === true}
                onExpand={() => presentation.toggle(true)}
              />
            </div>
          </CollapsibleRegion>
        </>
      )}

      <CollapsibleRegion open={showFull} instant={presentation.instant} data-stage1-comparison="true">
      <div className="space-y-4 pt-3">
      <NoPrimarySeatsPrompt seatingPositions={seatingPositions} />
      {advice.message && !advice.cards.size && <p className="text-[12px] text-muted-foreground">Placement comparison unavailable.</p>}

      <div className="grid gap-4" style={{gridTemplateColumns: orderedOptions.length === 4 ? "repeat(auto-fit,minmax(min(100%,max(320px,calc(50% - 8px))),1fr))" : "repeat(auto-fit,minmax(min(100%,260px),1fr))"}}>
        {discovering && [0, 1, 2].map((q) => (
          <div key={q} className="h-24 animate-pulse rounded-lg border border-dashed border-[#C9C2B8] bg-[#F8F7F4]" />
        ))}
        {!discovering && orderedOptions.map((option, index) => {
          const key = optionKeyFor(option);
          const applied = isApplied(option);
          return (
            <Stage1Card
              key={option?.evidenceKey || index}
              quantity={option?.quantity ?? [1,2,4][index]}
              seatingPositions={seatingPositions}
              rspPosition={rspPosition}
              repair={option?.isCurrent ? undefined : stage1Previews?.repairs?.[option?.quantity]}
              option={option}
              optionKey={key}
              roomDims={roomDims}
              responsePreview={option ? previewMap.get(option.evidenceKey) || null : null}
              responseYMin={stage1Previews?.yMin}
              responseYMax={stage1Previews?.yMax}
              copy={advice.cards.get(option?.evidenceKey) || {}}
              reserveBenefitSpace={[...advice.cards.values()].some(c=>c.commercialDescription)}
              reserveStartingLabel={orderedOptions.some(o=>o?.isCurrent)}
              placementLabel={placementLabels.get(option?.evidenceKey)}
              highlightSelection={highlightedKey === key}
              canCancelSelection={highlightedKey === key && highlightedKey !== defaultSelection}
              onSelect={key => {
                setApplyError(null);
                setDraft(key?{scope:draftScope,key,models:{}}:null);
                if (key) onLayoutPreview?.();
              }}
              isApplied={applied}
            />
          );
        })}
      </div>
      {advice.simplerQuantity != null && <p data-stage1-simpler-opportunity="true" className="text-[12px] text-muted-foreground">
        A simpler installation may be possible with {advice.simplerQuantity} {advice.simplerQuantity===1?'subwoofer':'subwoofers'}, depending on the chosen models' output and bass extension.
      </p>}
      {!discovering && !waiting && selectedOption?.ready && (modelCounts.front||modelCounts.rear) ? (
        <div className="rounded-xl border border-border bg-card p-4 space-y-4" data-integrated-subwoofer-models="true">
          <div>
            <h5 className="text-[15px] font-semibold text-foreground">Select subwoofer models</h5>
            <p className="mt-1 text-[12px] text-muted-foreground">{selectedMode==='installed'?'Current layout':'Selected layout'} · {placementLabels.get(selectedOption.evidenceKey) || layoutPlacementLabel(selectedOption.familyLabel,selectedOption,roomDims)}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {WALL_GROUPS.filter(g=>modelCounts[g]>0).map(g=>(
              <label key={g} className="min-w-0 text-[12px] font-medium text-foreground">
                {g==='front'?'Front':'Rear'} subwoofers · {modelCounts[g]}
                <select data-integrated-sub-model={g} value={activeModels[g]||''}
                  className="mt-1.5 block w-full rounded-md border border-border bg-background px-3 py-2.5 text-[13px]"
                  onChange={e=>{setApplyError(null);setDraft({scope:draftScope,key:highlightedKey,
                    models:{...(currentDraft?.key===highlightedKey?currentDraft.models:{}),[g]:e.target.value}});}}>
                  <option value="" disabled>Select model</option>
                  {modelDefaults[g]==='__mixed__'&&<option value="__mixed__">Keep existing mixed models</option>}
                  {DESIGN_MODELS.map(model=><option key={model} value={model}>{subwooferDisplayLabel(model)}</option>)}
                </select>
              </label>
            ))}
          </div>
          {needsApply&&<p className="text-[12px] text-muted-foreground">The installed acoustic response will be calculated for your chosen models. Check cabinet clearances before installation.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" data-integrated-sub-apply="true"
              disabled={!modelsChosen||!needsApply||pending||typeof commitInstances!=='function'}
              onClick={()=>handleConfirmApply(selectedOption,selectedMode,activeModels)}
              className="min-h-10 flex-1 rounded-md bg-[color:var(--brand-green)] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50">
              {needsApply?'Apply subwoofer design':'Applied'}
            </button>
            {currentDraft&&<button type="button" onClick={resetDraft} className="min-h-10 rounded-md border border-border px-4 py-2 text-[12px]">Cancel</button>}
          </div>
          {draftClash&&<p role="status" data-draft-cabinet-clash="true" className="text-[12px] font-medium text-amber-800">
            Front loudspeaker and subwoofer cabinets overlap. You can apply this layout and adjust their heights or positions in Front Elevation.
          </p>}
          {applyError&&<p role="alert" className="text-[12px] text-red-700">{applyError}</p>}
        </div>
      ):null}
      {!discovering && anySeatAssessed(orderedOptions) && <Stage1SeatLegend />}
      {!discovering && orderedOptions.every((o) => !o) && !waiting && (
        <p className="text-[11px] text-[#625143]">No wall arrangements discovered for this room. Manual placement remains available.</p>
      )}
      {!discovering && !waiting && !orderedOptions.every((o) => !o) && (
        <>
          <Stage1DetailedAnalysis options={orderedOptions} seatingPositions={seatingPositions} roomDims={roomDims} comparisonTable>
            {advice.message && <p data-stage1-placement-advice="true" className="text-[12px] text-muted-foreground">{advice.message}</p>}
            {orderedOptions.some(o=>advice.cards.get(o?.evidenceKey)?.description||o?.comparisonCentres?.length) && (
              <section data-stage1-placement-evidence="true" className="space-y-2 text-[12px] text-muted-foreground">
                <h5 className="font-medium text-foreground">Placement comparison</h5>
                {orderedOptions.filter(o=>advice.cards.get(o?.evidenceKey)?.description||o?.comparisonCentres?.length).map(o=>(
                  <div key={o.evidenceKey}>
                    <div className="font-medium text-foreground">{o.isCurrent?"Starting layout · ":""}{LAYOUT_TITLES[o.quantity]} · {placementLabels.get(o.evidenceKey) || layoutPlacementLabel(o.familyLabel,o,roomDims)}</div>
                    {advice.cards.get(o.evidenceKey)?.description && <p>{advice.cards.get(o.evidenceKey).description}</p>}
                    {o.comparisonCentres?.length>0 && <p className="text-[11px] tabular-nums" data-stage1-placement-centres="true">
                      Acoustic centres (X / Y / Z, mm): {o.comparisonCentres.map(c=>[c.x,c.y,c.z].map(m=>Math.round(m*1000)).join(" / ")).join(" · ")}
                    </p>}
                  </div>
                ))}
              </section>
            )}
            {showRoomAdvisory && <Stage1ChallengingRoomAdvisory />}
          </Stage1DetailedAnalysis>
        </>
      )}
      </div>
      </CollapsibleRegion>
    </div>
  );
}

const STALE_OR_BLOCKED = {
  "stale-candidate-room-or-seating-changed": "The room or seating has changed since this layout was evaluated. Re-evaluate before applying.",
  "no-coordinates": "This layout has no subwoofer positions.",
  "unsupported-quantity": "This layout uses an unsupported subwoofer quantity.",
  "arrangement-mismatch": "This layout could not be applied exactly. No changes were made.",
};