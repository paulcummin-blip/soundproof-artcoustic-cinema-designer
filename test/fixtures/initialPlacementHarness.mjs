// Drives the real placement path for one disposable cinema and reads the result
// from the real RP22 engine. See test/_placement-loader.mjs for what is stubbed.
import React from 'react';
import { act, create } from 'react-test-renderer';

globalThis.window ??= new EventTarget();
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.__ui = {};
const quiet = console.log;
console.log = (...a) => (typeof a[0] === 'string' && /^\[(SP|EXTRA|b44)/i.test(a[0]) ? undefined : quiet(...a));

const { default: SpeakerPlacement } = await import('@/components/room/SpeakerPlacement');
const { seedSpeakersFromPreset } = await import('@/components/room/utils/dolbyHelpers');
const { resolveInitialLcrPosition } = await import('@/components/room/placement/initialSpeakerPlacement');
const { useAutoHugSurroundsToWalls } = await import('@/components/room/rv/hooks/useAutoHugSurroundsToWalls');
const { useFrontWideAutoPlacement } = await import('@/components/room/rv/hooks/useFrontWideAutoPlacement');
const { useOverheadSkylightNoGo } = await import('@/components/hooks/useOverheadSkylightNoGo');
const { resolveSideSurroundVisualSpan } = await import('@/components/room/rv/hooks/useSideSurroundVisualSpanM');
const { computeFrontWideZonesStrict } = await import('@/components/utils/frontWideZones');
const { useAllSeatSplMetrics } = await import('@/components/hooks/useAllSeatSplMetrics');
const { useAnalysisSpeakers } = await import('@/components/hooks/useAnalysisSpeakers');
const { useRP22AnalysisEngine } = await import('@/components/hooks/useRP22AnalysisEngine');
const { getSpeakerModelMeta } = await import('@/components/models/speakers/registry');
const { getCanonicalRole } = await import('@/components/utils/surroundRoleMap');
const { SIDE_ALLOW_OVERHANG } = await import('@/components/room/rvPlanHelpers');

const DRAGGING = { current: false };
const OFFSET = { current: { L: 0, R: 0 } };
const SPL = { lcrW: 200, surroundsW: 100, overheadsW: 100, p13Mode: 'minimum', globalEqHeadroomDb: 0, screenLossDb: 0 };
const splInputs = () => ({ powerW: 100 });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const noop = () => {};

/** The speaker list a new design starts with: every role present, only the screen speakers chosen. */
export function newDesign(room) {
  const dims = { width: room.dims.widthM, length: room.dims.lengthM, height: room.dims.heightM };
  return seedSpeakersFromPreset({ preset: room.layout, roomDimensions: dims }).filter((s) => s.role !== 'LFE').map((s) => {
    if (!/^F/.test(s.role)) return s;
    const model = 'evolve-4-2';
    return { ...s, model, position: resolveInitialLcrPosition({ role: s.role, model, roomDims: room.dims, rsp: room.rsp, screenFrontPlaneM: 0.2, screen: {} }) };
  });
}

function Designer({ room, speakers, store }) {
  const [speakerSystem, setSpeakerSystem] = React.useState({ placedSpeakers: speakers, dolbyLayout: room.layout });
  const [surroundModel, setGlobalSurroundModel] = React.useState(room.surroundModel ?? null);
  const [overheadGlobalModel, setOverheadGlobalModel] = React.useState(room.overheadModel ?? null);
  const placed = speakerSystem.placedSpeakers;
  store.renders = (store.renders || 0) + 1;
  store.speakers = placed;
  store.history.push(placed);
  store.setSpeakerSystem = setSpeakerSystem;
  const { dims, rsp, seats } = room;
  const app = React.useMemo(() => ({
    isHydrated: true, seatingPositions: seats, roomDims: dims, mlpX_m: rsp.x, mlpY_m: rsp.y, roomElements: room.elements || [],
    splConfig: SPL, getEffectiveSplInputs: splInputs, enableFrontWides: true, screen: {}, screenFrontPlaneM: 0.2,
    setGlobalSurroundModel, setOverheadGlobalModel, setUseWidesInsteadOfRears: noop, useFrontGlobal: true, useMidGlobal: true, useRearGlobal: true,
  }), [room]);
  globalThis.__app = { ...app, speakerSystem, setSpeakerSystem, globalSurroundModel: surroundModel, overheadGlobalModel, dolbyLayout: room.layout };

  const onSetSpeakers = React.useCallback((u) => setSpeakerSystem((p) => {
    const next = typeof u === 'function' ? u(p.placedSpeakers) : u;
    return next === p.placedSpeakers ? p : { ...p, placedSpeakers: next };
  }), []);
  const zones = React.useMemo(() => computeFrontWideZonesStrict({
    mlpPoint: rsp, dimensions: { width: dims.widthM, length: dims.lengthM }, placedSpeakers: placed, getModelDimsM: getSpeakerModelMeta,
  }), [placed, room]);
  const span = React.useMemo(() => resolveSideSurroundVisualSpan({
    mlpY_m: rsp.y, seatingPositions: seats, placedSpeakers: placed, getModelDimsM: getSpeakerModelMeta, lengthM: dims.lengthM, getCanonicalRole,
  }), [placed, room]);
  const plan = { placedSpeakers: placed, onSetSpeakers, widthM: dims.widthM, lengthM: dims.lengthM, heightM: dims.heightM,
    isAnyDraggingRef: DRAGGING, getModelDimsM: getSpeakerModelMeta, getCanonicalRole, mlp: rsp, restoredWides: null };
  useAutoHugSurroundsToWalls({ ...plan, sideSurroundVisualSpanM: span });
  useFrontWideAutoPlacement({ ...plan, isDraggingFW: DRAGGING, frontWideZones: zones, fwOffsetRef: OFFSET, clamp, SIDE_ALLOW_OVERHANG });
  useOverheadSkylightNoGo({ ...plan, roomElements: app.roomElements });

  const active = useAnalysisSpeakers({ placedSpeakers: placed, speakerSystem, sevenBedLayoutType: 'rears', dolbyPreset: room.layout });
  const spl = useAllSeatSplMetrics({ _seatingPositions: seats, analysisSpeakers: active, appState: globalThis.__app, mlpAnchorEffective: rsp });
  store.engine = useRP22AnalysisEngine({
    includeBassAnalysis: false, placedSpeakers: placed, visiblePlanSpeakers: active, seatingPositions: seats, dimensions: dims,
    mlpBasis: 'front', mlpPointOverride: rsp, seatSplMetrics: spl, dolbyLayout: room.layout, aimState: globalThis.__app, overheadState: {}, screen: {}, screenFrontPlaneM: 0.2,
  });
  return React.createElement(SpeakerPlacement, {
    dimensions: { width: dims.widthM, length: dims.lengthM, height: dims.heightM }, dolbyPreset: room.layout,
    sevenBedLayoutType: 'rears', onSevenBedLayoutTypeChange: noop, onDolbyPresetChange: noop, frontWideOverlay: zones,
  });
}

export function openDesign(room, speakers = newDesign(room)) {
  const store = { history: [] };
  let tree;
  act(() => { tree = create(React.createElement(Designer, { room, speakers, store })); });
  return {
    store,
    speakers: () => store.speakers,
    at: (role) => store.speakers.find((s) => s.role === role)?.position,
    chooseSurrounds: (model = 'evolve-2-1') => act(() => globalThis.__ui.surround.onChange({ value: { master: model }, override: {} })),
    chooseOverheads: (model = 'architect-2-1') => act(() => globalThis.__ui.overhead.onGlobalModelChange(model)),
    update: (fn) => act(() => store.setSpeakerSystem((p) => ({ ...p, placedSpeakers: fn(p.placedSpeakers) }))),
    setRoom: (next) => act(() => tree.update(React.createElement(Designer, { room: next, speakers, store }))),
    levels: () => readLevels(store.engine, room),
    close: () => act(() => tree.unmount()),
  };
}

const n = (level) => { const v = Number(String(level ?? '').replace('L', '')); return level != null && level !== '' && Number.isFinite(v) ? v : null; };

/** Published grades from the live engine, in the shape the placement assessment uses. */
export function readLevels(engine, room) {
  const seats = {};
  for (const seat of [...room.seats, { id: 'mlp' }]) {
    const r = {};
    for (const p of [5, 6, 9, 10, 17]) {
      const v = n(engine.perSeatRp22?.[seat.id]?.rp22?.[p]?.level);
      if (v !== null) r[`p${p}`] = v;
    }
    seats[seat.id] = r;
  }
  const g = engine.gradedParameters.primary;
  const out = {};
  for (const p of [7, 11, 13]) { const v = n(g[p]?.level); if (v !== null) out[`p${p}`] = v; }
  return { room: out, seats };
}