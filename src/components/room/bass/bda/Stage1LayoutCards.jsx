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
import {prepareStandardGuideArrangement} from '../seatingGuide/discoveryApply';
import {buildStage1PreviewFromQualification, normalisePreviewsForDisplay} from './stage1ResponseRecovery';
import React, { useEffect, useMemo, useRef, useState } from "react";
import { inspectLayoutApplication, recordSubwooferLayoutOutcome } from "@/components/systemHealth/subwooferLayoutDiagnostics";
import {
  buildQuantityApplyInstances,
  resolveQuantityApplyState,
} from "@/components/room/bass/optimiserPlan/quantityPlacementApplyAuthority";
import { coordinatesMatch } from "@/components/room/bass/best-layout/applyRecommendationUtils";
import { installedBottomHeights } from "@/components/utils/subwooferMounting";
import { stage1InstalledCentre, resolveStage1InstalledInstances } from "./stage1InstalledGeometry.js";
import { stage1CabinetFootprint } from "./stage1CabinetFootprint";
import Stage1HoverEnlarge from "./Stage1HoverEnlarge";
import Stage1SearchStatus from "./Stage1SearchStatus";
import Stage1ResponseGraph from "./Stage1ResponseGraph";
import Stage1RecommendationStatus from "./Stage1RecommendationStatus";
import Stage1ComparisonTable from "./Stage1ComparisonTable";
import Stage1AssessmentSummary from "./Stage1AssessmentSummary";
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
  SELECTION_STATE, instancesSignature, buildSelectionSnapshot, resolveSelectionSummary,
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
  const radius = Math.max(0.04, Math.min(width, length) * 0.04);
  const pad = radius * 1.5;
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
            ringR={radius * 0.95} dotR={radius * 0.95 * 3 / 8} tickR={radius * 0.95 * 11 / 8}
            strokeWidth={radius * 0.95 * 2.5 / 8} tickStrokeWidth={radius * 0.95 / 8} />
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
  isSelected,
  isRecommended,
  onSelect,
  isApplied,
  onConfirmApply,
  canApply,
  blockReason,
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
    <div data-stage1-card-quantity={option.quantity} data-adi-recommended={isRecommended ? "true" : undefined}
      className={`flex h-full flex-col rounded-lg border p-5 transition-colors ${
      isRecommended ? "bg-[#F2F6F2]" : "bg-white"
    } ${
      isSelected || isApplied
        ? "border-[#213428] shadow-[0_0_0_1px_#213428]"
        : isRecommended ? "border-[#A8BFAE] hover:border-[#789780]" : "border-[#E2DED7] hover:border-[#BFB9AE]"
    }`}>
      <div className="flex min-h-[44px] items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[15px] font-semibold text-[#1B1A1A]" style={{ fontFamily: "Didact Gothic, sans-serif" }}>
            {option.isCurrent && <span className="block text-[12px] text-[#3F6B52]">Your Current Design</span>}
            {LAYOUT_TITLES[option.quantity] || String(option.quantity)+' Subwoofers'}
          </div>
          {option.familyLabel && (
            <div className="text-[11px] text-[#8A7B6A] truncate">{option.familyLabel}</div>
          )}
        </div>
        {(isRecommended || isApplied) && (
          <div className="shrink-0 text-right">
            {isRecommended && <span className="block text-[11px] font-semibold text-[#3F6B52]">ADI recommendation</span>}
            {isApplied && <span className="block text-[11px] font-medium text-[#3F6B52]">Applied</span>}
          </div>
        )}
      </div>
      <Stage1RecommendationStatus recommendation={option.recommendation} />
      <div className="mt-4">
        <Stage1HoverEnlarge
          label={`${LAYOUT_TITLES[option.quantity]} layout illustration`}
          renderEnlarged={() => (
            <LayoutMiniSchematic option={option} roomDims={roomDims} seatingPositions={seatingPositions} rspPosition={rspPosition} />
          )}
        >
          <LayoutMiniSchematic option={option} roomDims={roomDims} seatingPositions={seatingPositions} rspPosition={rspPosition} />
        </Stage1HoverEnlarge>
      </div>
      <div className="mt-5">
        <Stage1HoverEnlarge
          label={`${LAYOUT_TITLES[option.quantity]} response graph`}
          disabled={!responsePreview}
          renderEnlarged={() => (
            <Stage1ResponseGraph
              repair={repair}
              preview={responsePreview}
              yMin={responseYMin}
              yMax={responseYMax}
              height={CARD_GRAPH_HEIGHT}
              showLegend
              interactiveLegend
            />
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
      {option.comparison && <p className="mt-3 text-[12px] text-[#625143]">{option.comparison.text}</p>}
      <div className="mt-auto flex items-center gap-2 pt-6">
        {isSelected && !isApplied ? (
          <>
            <button type="button" onClick={onConfirmApply} disabled={!canApply}
              className="flex-1 rounded-md bg-[#213428] px-3 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-[#3E4349] disabled:cursor-not-allowed disabled:opacity-50">
              Apply {option.quantity}-sub layout
            </button>
            <button type="button" onClick={() => onSelect(null)}
              className="rounded-md border border-[#D9D5CE] px-3 py-2 text-[12px] text-[#625143] hover:bg-[#F3F1EC]">
              Cancel
            </button>
          </>
        ) : (
          <button type="button" onClick={() => onSelect(optionKey)} disabled={isApplied || !option.ready}
            className="w-full rounded-md border border-[#D9D5CE] px-3 py-2 text-[12px] font-medium text-[#1B1A1A] hover:bg-[#F3F1EC] disabled:opacity-50">
            {isApplied ? "Current layout" : option.isCurrent ? "Keep this layout" : "Select"}
          </button>
        )}
      </div>
      {isSelected && !canApply && blockReason && (
        <div className="mt-1.5 text-[10px] text-[#4A230F]">{blockReason}</div>
      )}
    </div>
  );
}

function optionKeyFor(option) {
  if (!option) return "none";
  return option.evidenceKey;
}

function splitCoordsByPlacement(coords) {
  const front = [];
  const rear = [];
  for (const coord of (Array.isArray(coords) ? coords : [])) {
    if (coord.placement === "rear") rear.push(coord);
    else front.push(coord);
  }
  return { front, rear };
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
  const [selectedKey, setSelectedKey] = useState(null);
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
  const stage1Previews=useMemo(()=>current ? {
    ...normalisePreviewsForDisplay(orderedOptions.map(buildStage1PreviewFromQualification)),
    repairs:basePreviews?.repairs,
  }:basePreviews,[basePreviews,current,orderedOptions]);
  const previewMap = useMemo(() => new Map(
    (stage1Previews?.previews || []).map(preview => [preview.evidenceKey, preview])
  ), [stage1Previews]);

  const isApplied = (option) => current ? !!option?.isCurrent && !current.planned :
    !pending && !failed && arrangementMatchesStage1Option(subwooferInstances, option, roomDims);

  const handleConfirmApply = (option) => {
    setApplyError(null);
    if (!option?.ready) return;
    if (option.isCurrent) {
      if (!option.planned || option !== current || !geometry?.centres) return;
      if (!stage1Fingerprint || option.fingerprint?.split("|")[0]!==stage1Fingerprint.split("|")[0] || subwooferInstances.some(i=>i.enabled!==false)) {
        setApplyError("The layout has changed. Review the updated comparison before applying.");
        return;
      }
      try {
        const next=prepareStandardGuideArrangement({sources:geometry.centres},subwooferInstances,roomDims);
        if (!next.valid) {setApplyError(next.reason);return;}
        commitInstances(next.instances,{front:{placementMode:'manual',isManual:true},rear:{placementMode:'manual',isManual:true}});
      } catch (error) {setApplyError(error.message || 'The guide layout could not be applied.');return;}
      setSelectedKey(null);
      onApplied?.();
      return;
    }
    const products = [...new Set([frontSubsCfg?.model, rearSubsCfg?.model].filter(Boolean))];
    const scope = {
      projectId, versionId,
      layout: option.familyLabel || LAYOUT_TITLES[option.quantity],
      product: products.join('/') || 'not selected',
    };
    const recordFailure = (reason, generated, error) => {
      // A model-independent preview is a valid incomplete design.
      if (!products.length) return;
      recordSubwooferLayoutOutcome(scope, inspectLayoutApplication(option.quantity, generated, [], reason), error);
    };
    if (typeof commitInstances !== "function") {
      recordFailure("commit_unavailable");
      setApplyError("Subwoofer instances are not ready.");
      return;
    }
    const coords = sourcesFromOption(option);
    const { front, rear } = splitCoordsByPlacement(coords);

    // Stage 1 Apply: use the Stage 1 geometry fingerprint (model-independent).
    // No evidence/physical checks (no Stage 2 evaluation). No boundary
    // re-check (no model → no cabinet dimensions).
    const applyState = resolveQuantityApplyState({
      candidateFingerprint: option.fingerprint,
      currentFingerprint: stage1Fingerprint,
      coordinates: coords,
      quantity: option.quantity,
      roomDims: null,
      model: null,
    });
    if (!applyState.canApply) {
      if (['no-coordinates', 'unsupported-quantity'].includes(applyState.blockReason)) {
        recordFailure(applyState.blockReason);
      }
      setApplyError(STALE_OR_BLOCKED[applyState.blockReason] || "This layout can no longer be applied.");
      return;
    }

    const result = buildQuantityApplyInstances({
      coordinates: coords,
      quantity: option.quantity,
      instances: subwooferInstances,
      defaults: {
        model: frontSubsCfg?.model || rearSubsCfg?.model || null,
        bottomHeightM: installedBottomHeights(subwooferInstances),
        roomDims,
        frontOrientation: frontSubsCfg?.orientation ?? null,
        rearOrientation: rearSubsCfg?.orientation ?? null,
      },
      frontCoords: front,
      rearCoords: rear,
    });
    if (!result.valid) {
      recordFailure(result.error, result.instances);
      setApplyError(STALE_OR_BLOCKED[result.error] || "This layout could not be applied exactly. No changes were made.");
      return;
    }
    let installed;
    try {
      // Independent placement cannot certify actual product headroom.
      // Stage 2 can assess a carried candidate without changing the installation.
      installed = resolveStage1InstalledInstances(result.instances, roomDims);
    } catch (err) {
      recordFailure("installation_geometry_rejected", result.instances, err);
      setApplyError(err.message);
      return;
    }
    try {
      commitInstances(installed, {
        front: { placementMode: "manual", isManual: true },
        rear: { placementMode: "manual", isManual: true },
      });
    } catch (err) {
      recordFailure("commit_failed", result.instances, err);
      setApplyError(err?.message || "Could not save a restore point. The layout was not applied.");
      return;
    }
    const instanceProducts = [...new Set(installed.filter(instance => instance.enabled !== false).map(instance => instance.model).filter(Boolean))];
    if (instanceProducts.length) pendingApply.current = {
      scope: { ...scope, product: instanceProducts.join('/') },
      quantity: option.quantity,
      instances: installed,
    };
    setSelectedKey(null);
    if (typeof onApplied === "function") onApplied();
  };

  const discovering = status === "discovering";
  const waiting = status === "waiting";

  const preferredKey = pending || failed || discovering || waiting || status==="unavailable" ? null : comparison.preferredKey;
  // Stated only when at least one arrangement actually qualified as Recommended;
  // when none qualifies the existing best-available guidance speaks instead.
  const hasRecommendedLocations = !discovering && !waiting && status !== "unavailable"
    && orderedOptions.some((o) => o?.recommendation?.status === "recommended");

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
        {/* Only a state that needs saying is stated; a ready set speaks for itself. */}
        {(status === "unavailable" || waiting || discovering || current || pending || failed || hasRecommendedLocations) && (
          <p className="mt-1 text-[12px] text-[#625143]" data-stage1-status-message={discovering ? "calculating" : hasRecommendedLocations ? "ready" : undefined}>
            {status === "unavailable"
              ? (waitingReason || "Saved placement evidence could not be verified.")
              : waiting
                ? "Enter room dimensions and seating to discover layouts."
                : discovering
                  ? "ADI is calculating the best subwoofer locations for this room and your chosen seating layout."
                  : pending ? "Assessing your current layout against the same seats and room."
                  : failed ? "Your current layout could not be assessed. The layouts below are ADI search results only."
                  : current ? comparison.advice
                  : "ADI has identified the recommended subwoofer locations for this room and your chosen seating layout."}
          </p>
        )}
        {current && <p className="mt-1 text-[11px] text-[#625143]">{current.planned ? 'Your starting layout comes from the Bass Seating Guide. ' : ''}All layouts show predicted bass after the same ADI optimisation, before product selection and calibration.</p>}
        {discovering && <Stage1SearchStatus progress={stage1Progress} />}
        {Number.isFinite(stage1CandidateCount) && stage1CandidateCount > 0 && !discovering && (
          <p className="mt-1.5 text-[12px] text-[#625143]">
            {stage1CandidateCount >= 100
              ? <>ADI has evaluated <span className="font-bold text-[#1B1A1A]">{stage1CandidateCount}</span> potential subwoofer arrangements for your room.</>
              : <>ADI has evaluated {stage1CandidateCount} potential subwoofer arrangements for your room.</>}
          </p>
        )}
        </CollapsibleRegion>
      </div>

      {/* Selection confirmation (full comparison open) and compact summary (folded). */}
      {summary && (
        <>
          <CollapsibleRegion open={showFull} instant={presentation.instant}>
            <div className="flex items-center justify-between gap-3 pt-4" data-stage1-selection-confirmation={summary.state}>
              <span className={`text-[12px] font-medium ${summary.state === SELECTION_STATE.VALID ? "text-[#3F6B52]" : "text-[#8C6D2F]"}`}>
                {summary.state === SELECTION_STATE.VALID
                  ? `${summary.snapshot.quantity}-subwoofer layout applied`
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
                onExpand={() => presentation.toggle(true)}
              />
            </div>
          </CollapsibleRegion>
        </>
      )}

      <CollapsibleRegion open={showFull} instant={presentation.instant} data-stage1-comparison="true">
      <div className="space-y-6 pt-6">
      <NoPrimarySeatsPrompt seatingPositions={seatingPositions} />

      <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(280px,1fr))]">
        {discovering && [0, 1, 2].map((q) => (
          <div key={q} className="h-24 animate-pulse rounded-lg border border-dashed border-[#C9C2B8] bg-[#F8F7F4]" />
        ))}
        {!discovering && orderedOptions.map((option, index) => {
          const key = optionKeyFor(option);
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
              isRecommended={option?.ready === true && option.evidenceKey === preferredKey}
              isSelected={selectedKey === key}
              onSelect={key => {
                setSelectedKey(key);
                if (key) onLayoutPreview?.();
              }}
              isApplied={isApplied(option)}
              onConfirmApply={() => handleConfirmApply(option)}
              canApply={option?.ready === true}
            />
          );
        })}
      </div>
      {!discovering && anySeatAssessed(orderedOptions) && <Stage1SeatLegend />}
      {!discovering && orderedOptions.every((o) => !o) && !waiting && (
        <p className="text-[11px] text-[#625143]">No wall arrangements discovered for this room. Manual placement remains available.</p>
      )}
      {applyError && <p className="text-[11px] text-red-700">{applyError}</p>}
      {!discovering && !waiting && !orderedOptions.every((o) => !o) && (
        <>
          <Stage1ComparisonTable designPreferredKey={preferredKey} options={orderedOptions} seatingPositions={seatingPositions} />
          {!current && !pending && !failed && <Stage1AssessmentSummary options={orderedOptions} seatingPositions={seatingPositions} />}
          <Stage1DetailedAnalysis searchOnly={!!current} options={baseOptions} seatingPositions={seatingPositions} />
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