import {prepareDiscoveryArrangement} from './bass/seatingGuide/discoveryApply';
import {useOptionalSharedBassResults} from './bass/bassResultsStore';
import {useCheckpointedCommits} from './bass/bda/bdaCheckpointAuthority';
import AnDIDiscovery from './bass/seatingGuide/AnDIDiscovery';
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { useAppState } from '@/components/AppStateProvider';
import { canPlanBass } from '@/components/room/bass/seatingGuide/guideInputs';
import { useGuideExpanded, useGuideLayouts, useGuideSettings } from '@/components/room/bass/seatingGuide/guideStore';
import { availableLayouts } from '@/components/room/bass/seatingGuide/layoutSelection';
import BassGuideLayoutControls from '@/components/room/BassGuideLayoutControls';
import Segmented from '@/components/room/BassGuideSegmented';
import { useSubwooferCompatibilityActions } from '@/components/hooks/useSubwooferCompatibilityActions';
import { installedWallPlacementOptions } from '@/components/utils/subwooferInstanceCompatibility';
import { GuideBands } from '@/components/room/rv/render/BassGuideLegend';

// Controls only. The plan owns the one Guide calculation; these share its settings.
// Heading and panel match Seat Priority, directly above.
export default function BassGuideControls({ installedPlacementDisabled = false }) {
  const appState = useAppState();
  const [{ quantity, range, picks, discoverySelected }, update] = useGuideSettings();
  const layouts = useGuideLayouts();
  const compat = useSubwooferCompatibilityActions(appState, appState.frontSubsCfg, appState.rearSubsCfg);
  const shared=useOptionalSharedBassResults();
  const {checkpointedCommitInstances}=useCheckpointedCommits({
    projectId:shared?.scopeId,versionId:shared?.versionId,appState,
    completedBassAuthority:shared?.completedBassAuthority,
    commitInstances:compat.commitArrangementChange,commitSeating:appState.setSeatingPositions,
    baseDesignFingerprint:shared?.baseDesignFingerprint,
  });
  const applied=appState.subwooferInstances?.some(i=>i.enabled!==false)&&appState.subwooferInstances.filter(i=>i.enabled!==false).every(i=>i.positionSource==='discovery');
  const applyDiscovery=result=>{
    if(installedPlacementDisabled||shared?.editingBlocked||!compat.hasCanonicalInstances)return;
    const next=prepareDiscoveryArrangement(result,appState.subwooferInstances,appState.roomDims);
    if(!next.valid){setNotice(next.reason);return;}
    const committed=checkpointedCommitInstances(next.instances,{front:{placementMode:'manual',isManual:true},rear:{placementMode:'manual',isManual:true}});
    if(committed===false){setNotice('The previous design could not be secured. Please try again.');return;}
    update({quantity:result.sources.length,discoverySelected:true});
    appState.setShowRoomModesOverlay(true);
    setNotice(null);
  };
  const installed = appState.isProjectHydrationReady && appState.subwooferInstancesStatus === 'valid' && !canPlanBass(appState);
  const walls = installed ? ['front', 'rear'].map(wall => ({
    wall, ...installedWallPlacementOptions(appState.subwooferInstances, wall, appState.roomDims),
  })) : [];
  const [notice, setNotice] = useState(null);
  const preliminary = canPlanBass(appState);
  const active = installed ? appState.subwooferInstances.filter(i => i.enabled !== false) : [];
  const installedQuantity = active.length;
  const frontCount = active.filter(i => i.legacyGroup === 'front').length;
  const rearCount = active.filter(i => i.legacyGroup === 'rear').length;
  const installedLocation = frontCount && rearCount ? 'both' : frontCount ? 'front' : rearCount ? 'rear' : null;
  const changeInstalled = (q, location) => {
    if (installedPlacementDisabled) return;
    setNotice(compat.setGuideArrangement(q, location) ? null : 'This arrangement does not fit the selected cabinets. Try a different placement or product.');
  };
  const { widthM, lengthM, heightM } = appState.roomDims || {};
  const planOptions = useMemo(() => preliminary && [widthM, lengthM, heightM].every(n => Number.isFinite(n) && n > 0)
    ? availableLayouts({ widthM, lengthM, heightM }, quantity) : [], [preliminary, widthM, lengthM, heightM, quantity]);
  const planControls = layouts?.quantity === quantity ? layouts
    : { quantity, options: planOptions, current: picks?.[quantity] || { location: quantity === 4 ? 'both' : 'front', front: null, rear: null } };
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
      {preliminary && <Segmented label="Preliminary bass arrangement" value={quantity}
        options={[[1, '1 sub'], [2, '2 subs'], [4, '4 subs']]} onChange={q => update({ quantity: q, discoverySelected:false })} />}
      {preliminary && <BassGuideLayoutControls {...planControls} onPick={pick => update({ picks: { ...picks, [quantity]: pick }, discoverySelected:false })} />}
      {installed && <>
        <Segmented label="Subwoofer arrangement" value={installedQuantity} options={[[1, '1 sub'], [2, '2 subs'], [4, '4 subs']]}
          disabled={installedPlacementDisabled} onChange={q => {
            if (q !== installedQuantity) changeInstalled(q, q === 4 ? 'both' : q === 1 && installedLocation === 'both' ? 'front' : installedLocation || 'front');
          }} />
        <Segmented label="Location" value={installedLocation}
          options={installedQuantity === 4 ? [['both', 'Front & rear']] : installedQuantity === 2 ? [['front', 'Front'], ['rear', 'Rear'], ['both', 'Front & rear']] : [['front', 'Front'], ['rear', 'Rear']]}
          disabled={installedPlacementDisabled || ![1, 2].includes(installedQuantity)}
          onChange={location => { if (location !== installedLocation) changeInstalled(installedQuantity, location); }} />

      </>}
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
      {notice && <p role="status" className="text-xs text-muted-foreground">{notice}</p>}
      <AnDIDiscovery onApply={applyDiscovery} disabled={installedPlacementDisabled||shared?.editingBlocked||!compat.hasCanonicalInstances} applied={applied&&(!preliminary||discoverySelected!==false)}/>
    </div>}
  </div>;
}