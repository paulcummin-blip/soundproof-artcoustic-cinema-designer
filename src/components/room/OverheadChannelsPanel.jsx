import React, { useState, useEffect, useCallback } from 'react';
import LoudspeakerGroupLayout from '@/components/room/loudspeakerGroups/LoudspeakerGroupLayout';
import AmplifierPowerField from '@/components/room/loudspeakerGroups/AmplifierPowerField';
import Rp22ResultControl from '@/components/room/loudspeakerGroups/Rp22ResultControl';
import { CollapsiblePanel } from '@/components/ui/CollapsiblePanel';
import { useAppState } from '@/components/AppStateProvider';
import OverheadChannelSelector from '@/components/speakers/OverheadChannelSelector';
import OverheadSplStrip from '@/components/speakers/OverheadSplStrip';
import { getMlpSeat } from "@/components/utils/spl/centralSplEngine";
import { getTargetOverheadIds } from '@/components/room/utils/dolbyHelpers';
import { assignModelsForRoles, resolveOverheadModelForRole } from '@/components/room/utils/speakerAssignmentAuthority';

const P13_THRESHOLDS_REC = { L1: 99, L2: 102, L3: 105, L4: 108 };
const P13_THRESHOLDS_MIN = { L1: 96, L2: 99, L3: 102, L4: 105 };

function computeRP22Level(splDb, thresholds) {
  if (!Number.isFinite(splDb)) return null;
  if (splDb >= thresholds.L4) return 4;
  if (splDb >= thresholds.L3) return 3;
  if (splDb >= thresholds.L2) return 2;
  if (splDb >= thresholds.L1) return 1;
  return 'FAIL';
}

export default function OverheadChannelsPanel({
  overheadCount,
  overheadGlobalModel, setOverheadGlobalModel,
  overheadFrontOverride, setOverheadFrontOverride,
  overheadMidOverride, setOverheadMidOverride,
  overheadRearOverride, setOverheadRearOverride,
  useFrontGlobal, setUseFrontGlobal,
  useMidGlobal, setUseMidGlobal,
  useRearGlobal, setUseRearGlobal,
  disabled,
  placedSpeakers,
  setSpeakers,
  mlpPoint,
  effectivePreset,
  allSeatSplMetrics,
  mlpSeat,
}) {
  const appState = useAppState() || {};
  const { splConfig = {}, updateGlobalSpl } = appState;

  const [overheadsPowerInputValue, setOverheadsPowerInputValue] = useState(String(splConfig?.overheadsW ?? 100));

  useEffect(() => {
    setOverheadsPowerInputValue(String(splConfig?.overheadsW || 100));
  }, [splConfig?.overheadsW]);

  // The overhead control is the user action that installs overhead equipment:
  // selecting a model gives it to the roles the current format requires, and
  // clearing it removes them again. Format changes, reloads and placement never
  // assign a model on their own.
  const selection = {
    globalModel: overheadGlobalModel,
    frontOverride: overheadFrontOverride,
    midOverride: overheadMidOverride,
    rearOverride: overheadRearOverride,
    useFrontGlobal,
    useMidGlobal,
    useRearGlobal,
  };

  const applyOverheadSelection = useCallback((next) => {
    if (typeof setSpeakers !== 'function') return;
    const roles = getTargetOverheadIds(effectivePreset);
    if (!roles.length) return;
    setSpeakers((prev) => assignModelsForRoles(
      Array.isArray(prev) ? prev : [],
      roles,
      (role) => resolveOverheadModelForRole(role, next),
    ));
  }, [setSpeakers, effectivePreset]);

  const handleGlobalModelChange = (model) => {
    setOverheadGlobalModel(model);
    applyOverheadSelection({ ...selection, globalModel: model });
  };

  const handleFrontOverrideChange = (model) => {
    setOverheadFrontOverride(model);
    setUseFrontGlobal(false);
    applyOverheadSelection({ ...selection, frontOverride: model, useFrontGlobal: false });
  };

  const handleMidOverrideChange = (model) => {
    setOverheadMidOverride(model);
    setUseMidGlobal(false);
    applyOverheadSelection({ ...selection, midOverride: model, useMidGlobal: false });
  };

  const handleRearOverrideChange = (model) => {
    setOverheadRearOverride(model);
    setUseRearGlobal(false);
    applyOverheadSelection({ ...selection, rearOverride: model, useRearGlobal: false });
  };

  const handleUseFrontGlobalChange = (next) => {
    setUseFrontGlobal(next);
    applyOverheadSelection({ ...selection, useFrontGlobal: next });
  };

  const handleUseMidGlobalChange = (next) => {
    setUseMidGlobal(next);
    applyOverheadSelection({ ...selection, useMidGlobal: next });
  };

  const handleUseRearGlobalChange = (next) => {
    setUseRearGlobal(next);
    applyOverheadSelection({ ...selection, useRearGlobal: next });
  };

  if (overheadCount === 0) return null;

  const isMinimumMode = splConfig?.p13Mode === 'minimum' || !splConfig?.p13Mode;

  // Same assessment as before: the worst displayed overhead SPL at the RSP.
  const p13 = (() => {
    if (!allSeatSplMetrics) return null;
    const mlpMetrics = allSeatSplMetrics.get("mlp");
    const seatMetrics = mlpMetrics || (mlpSeat ? allSeatSplMetrics.get(mlpSeat.id) : null);
    if (!seatMetrics?.spl?.uppers) return null;
    const overheadTileSplDb = Object.values(seatMetrics.spl.uppers)
      .map(s => s?.value).filter(v => Number.isFinite(v)).map(v => Math.ceil(v));
    if (overheadTileSplDb.length === 0) return null;
    const pillBasisDb = Math.min(...overheadTileSplDb);
    const thresholds = isMinimumMode ? P13_THRESHOLDS_MIN : P13_THRESHOLDS_REC;
    return { level: computeRP22Level(pillBasisDb, thresholds) };
  })();

  const selectorProps = {
    overheadCount,
    globalModel: overheadGlobalModel,
    onGlobalModelChange: handleGlobalModelChange,
    frontOverride: overheadFrontOverride,
    midOverride: overheadMidOverride,
    rearOverride: overheadRearOverride,
    onFrontOverrideChange: handleFrontOverrideChange,
    onMidOverrideChange: handleMidOverrideChange,
    onRearOverrideChange: handleRearOverrideChange,
    useFrontGlobal,
    useMidGlobal,
    useRearGlobal,
    onUseFrontGlobalChange: handleUseFrontGlobalChange,
    onUseMidGlobalChange: handleUseMidGlobalChange,
    onUseRearGlobalChange: handleUseRearGlobalChange,
    disabled,
  };

  const handlePowerChange = (e) => {
    const newValue = e.target.value;
    if (newValue !== '' && !/^\d+$/.test(newValue)) return;
    setOverheadsPowerInputValue(newValue);
    if (newValue === '') return;
    const val = parseInt(newValue, 10);
    if (Number.isFinite(val) && val >= 1 && val <= 5000) {
      updateGlobalSpl?.({ overheadsW: val });
    }
  };

  const handlePowerBlur = (e) => {
    const val = parseInt(e.target.value, 10);
    if (!Number.isFinite(val) || val < 1 || val > 5000) {
      setOverheadsPowerInputValue(String(splConfig?.overheadsW || 100));
    } else {
      const clamped = Math.max(1, Math.min(5000, val));
      setOverheadsPowerInputValue(String(clamped));
      if (clamped !== (splConfig?.overheadsW || 100)) {
        updateGlobalSpl?.({ overheadsW: clamped });
      }
    }
  };

  return (
    <CollapsiblePanel title="Overhead Channels" defaultOpen={false}>
      <LoudspeakerGroupLayout
        left={(
          <>
            <OverheadChannelSelector {...selectorProps} section="model" />
            <OverheadSplStrip
              allSeatSplMetrics={allSeatSplMetrics}
              mlpSeat={mlpSeat}
              dolbyLayout={effectivePreset}
            />
            <AmplifierPowerField
              label="Amplifier Power"
              value={overheadsPowerInputValue}
              onChange={handlePowerChange}
              onBlur={handlePowerBlur}
              disabled={disabled}
            />
            <Rp22ResultControl
              parameterLabel="Parameter 13. Non-screen speakers SPL capability at RSP"
              mode={isMinimumMode ? 'minimum' : 'recommended'}
              onModeChange={(mode) => updateGlobalSpl?.({ p13Mode: mode })}
              pillLabel="RP22 P13 (Overheads)"
              level={p13?.level}
              showPill={!!p13}
              disabled={disabled}
            />
          </>
        )}
        right={<OverheadChannelSelector {...selectorProps} section="config" />}
      />
    </CollapsiblePanel>
  );
}