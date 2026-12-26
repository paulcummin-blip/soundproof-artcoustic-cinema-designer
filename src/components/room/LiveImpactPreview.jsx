import React, { useLayoutEffect, useRef, useState } from 'react';
import { useAllSeatSplMetrics } from '@/components/hooks/useAllSeatSplMetrics';
import { useRP22AnalysisEngine } from '@/components/hooks/useRP22AnalysisEngine';
import { useAnalysisSpeakers } from '@/components/hooks/useAnalysisSpeakers';
import { computeMLPAndPrimary } from '@/components/utils/computeMLPAndPrimary';
import { computeEffectiveRsp } from '@/components/room/rsp/computeEffectiveRsp';
import SeatingDragImpactCard from './SeatingDragImpactCard';

// Use the same RSP rules as the plan. Only linked seats/rows follow seating moves.
function previewRsp({ inputs, app, seats, marker, kind }) {
  const anchor = inputs.mlpPointOverride;
  if (kind === 'mlpMarker' && Number.isFinite(marker?.y)) {
    return { ...anchor, x: marker.x ?? anchor?.x, y: marker.y, z: 1.2 };
  }
  const mode = app?.rspMode;
  if (kind !== 'seat' || !mode || mode === 'auto_from_screen' || mode === 'manual_position') return anchor;
  const seat = seats.find(s => s.id === app.designatedRspSeatId);
  const dims = inputs.dimensions;
  const width = dims.width ?? dims.widthM;
  const derived = computeMLPAndPrimary(seats, width, dims.length ?? dims.lengthM, 'front');
  const rsp = computeEffectiveRsp({ rspMode: mode, designatedRspSeat: seat, roomWidthM: width,
    rowDerivedRspYByMode: derived?.rowDerivedRspYByMode, currentMlpY_m: anchor?.y });
  const z = mode === 'seat_bound' && Number.isFinite(seat?.z) ? seat.z : anchor?.z;
  return { ...anchor, x: rsp.effectiveRspX_m ?? anchor?.x, y: rsp.effectiveRspY_m ?? anchor?.y, z };
}

// Only mounted while moving. No setters, autosave, bass solver or publication.
function GeometrySample({ sample, card }) {
  const { inputs, app, speakers, seats } = sample;
  const visible = useAnalysisSpeakers({ placedSpeakers: speakers, speakerSystem: app.speakerSystem,
    sevenBedLayoutType: app.sevenBedLayoutType, getSpeakerVisibility: app.getSpeakerVisibility,
    dolbyPreset: inputs.dolbyLayout });
  const rsp = React.useMemo(() => previewRsp(sample), [sample]);
  const spl = useAllSeatSplMetrics({ _seatingPositions: seats, analysisSpeakers: visible,
    appState: app, mlpAnchorEffective: rsp });
  const preview = useRP22AnalysisEngine({ ...inputs, placedSpeakers: speakers, visiblePlanSpeakers: visible,
    seatingPositions: seats, mlpPointOverride: rsp, seatSplMetrics: spl, includeBassAnalysis: false,
    diagnosticOwner: 'live-impact-preview' });
  return <SeatingDragImpactCard {...card} live={preview} />;
}

// Coalesce pointer updates. Never restart the timer on movement and never let
// a pending sample outlive its gesture. The final comparison is the settled one.
export function LiveImpactPreview({ draft, ...card }) {
  const [sample, setSample] = useState(draft);
  const latest = useRef(draft);
  const timer = useRef(null);
  useLayoutEffect(() => {
    latest.current = draft;
    if (draft.tick === sample.tick || timer.current !== null) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      setSample(latest.current);
    }, 50);
  }, [draft, sample]);
  useLayoutEffect(() => () => { clearTimeout(timer.current); timer.current = null; }, []);
  return <GeometrySample sample={sample} card={card} />;
}
