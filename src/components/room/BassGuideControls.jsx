import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { useAppState } from '@/components/AppStateProvider';
import { canPlanBass } from '@/components/room/bass/seatingGuide/guideInputs';
import { useGuideExpanded, useGuideLayouts, useGuideSettings } from '@/components/room/bass/seatingGuide/guideStore';
import BassGuideLayoutControls from '@/components/room/BassGuideLayoutControls';
import Segmented from '@/components/room/BassGuideSegmented';
import { useSubwooferCompatibilityActions } from '@/components/hooks/useSubwooferCompatibilityActions';
import { installedWallPlacementOptions } from '@/components/utils/subwooferInstanceCompatibility';
import { GuideBands } from '@/components/room/rv/render/BassGuideLegend';

// Controls only. The plan owns the one Guide calculation; these share its settings.
// Heading and panel match Seat Priority, directly above.
export default function BassGuideControls({ installedPlacementDisabled = false }) {
  const appState = useAppState();
  const [{ quantity, range, picks }, update] = useGuideSettings();
  const layouts = useGuideLayouts();
  const compat = useSubwooferCompatibilityActions(appState, appState.frontSubsCfg, appState.rearSubsCfg);
  const installed = appState.isProjectHydrationReady && appState.subwooferInstancesStatus === 'valid' && !canPlanBass(appState);
  const walls = installed ? ['front', 'rear'].map(wall => ({
    wall, ...installedWallPlacementOptions(appState.subwooferInstances, wall, appState.roomDims),
  })) : [];
  const [expanded, toggle] = useGuideExpanded();
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return <div className="mt-5 space-y-3" id="bass-seating-guide-controls">
    <div className="flex items-center justify-between gap-3">
      <button type="button" onClick={toggle} aria-expanded={expanded}
        className="flex items-center gap-1.5 font-report-body text-lg font-bold tracking-[0.01em] text-foreground">
        Bass Seating Guide
        <Chevron className="h-4 w-4" />
      </button>
      <Switch aria-label="Bass Seating Guide" checked={Boolean(appState.showRoomModesOverlay)}
        onCheckedChange={appState.setShowRoomModesOverlay} />
    </div>
    {expanded && <div className="space-y-3 rounded-xl border-[1.5px] border-input bg-muted/40 p-5">
      {canPlanBass(appState) && <Segmented label="Preliminary bass arrangement" value={quantity}
        options={[[1, '1 sub'], [2, '2 subs'], [4, '4 subs']]} onChange={q => update({ quantity: q })} />}
      {canPlanBass(appState) && appState.showRoomModesOverlay && layouts?.quantity === quantity &&
        <BassGuideLayoutControls {...layouts} onPick={pick => update({ picks: { ...picks, [quantity]: pick } })} />}
      {walls.filter(w => w.options.length > 0).map(({wall, options, selected}) =>
        <div key={wall} className="space-y-1">
          <div className="text-xs text-muted-foreground">{wall === 'front' ? 'Front placement' : 'Rear placement'}</div>
          <Segmented label={wall === 'front' ? 'Front placement' : 'Rear placement'} value={selected}
            options={options} disabled={installedPlacementDisabled}
            onChange={mode => {
              if (installedPlacementDisabled || mode === selected) return;
              (wall === 'front' ? compat.applyFrontPlacementPreset : compat.applyRearPlacementPreset)(mode);
            }} />
        </div>)}
      <Segmented label="Frequency range" value={range}
        options={[['focus', '30–60 Hz'], ['standard', '20–120 Hz']]} onChange={r => update({ range: r })} />
      <div className="flex flex-wrap gap-3 text-[11px] text-foreground"><GuideBands /></div>
    </div>}
  </div>;
}