import {prepareStandardGuideArrangement} from './bass/seatingGuide/discoveryApply';
import {useOptionalSharedBassResults} from './bass/bassResultsStore';
import {useCheckpointedCommits} from './bass/bda/bdaCheckpointAuthority';
import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { useAppState } from '@/components/AppStateProvider';
import { canPlanBass } from '@/components/room/bass/seatingGuide/guideInputs';
import { useGuideExpanded, useGuideSettings } from '@/components/room/bass/seatingGuide/guideStore';
import { matchesLayout } from '@/components/room/bass/seatingGuide/layoutSelection';
import { usePlacementGuideModel } from './bass/seatingGuide/usePlacementGuidePreparation';
import { buildPlacementGuideCatalog } from './bass/seatingGuide/placementGuideCatalog';
import BassGuideLayoutControls from '@/components/room/BassGuideLayoutControls';
import Segmented from '@/components/room/BassGuideSegmented';
import { useSubwooferCompatibilityActions } from '@/components/hooks/useSubwooferCompatibilityActions';
import { GuideBands } from '@/components/room/rv/render/BassGuideLegend';

// Controls only. The plan owns the one Guide calculation; these share its settings.
// Heading and panel match Seat Priority, directly above.
export default function BassGuideControls({ installedPlacementDisabled = false }) {
  const appState = useAppState();
  const [{ quantity, range, picks }, update] = useGuideSettings();
  const {current,standard,layouts,entries}=usePlacementGuideModel(appState);
  const compat = useSubwooferCompatibilityActions(appState, appState.frontSubsCfg, appState.rearSubsCfg);
  const shared=useOptionalSharedBassResults();
  const {checkpointedCommitInstances}=useCheckpointedCommits({
    projectId:shared?.scopeId,versionId:shared?.versionId,appState,
    completedBassAuthority:shared?.completedBassAuthority,
    commitInstances:compat.commitArrangementChange,commitSeating:appState.setSeatingPositions,
    baseDesignFingerprint:shared?.baseDesignFingerprint,
  });
  const [notice, setNotice] = useState(null);
  const preliminary = canPlanBass(appState);
  const active=(appState.subwooferInstances||[]).filter(i=>i.enabled!==false);
  const discoveryApplied=active.length>0&&active.every(i=>i.positionSource==='discovery');
  const disabled=installedPlacementDisabled||shared?.editingBlocked||!compat.hasCanonicalInstances;
  const commit=(next,mode='manual')=>{
    if(!next.valid){setNotice(next.reason);return false;}
    try {
      checkpointedCommitInstances(next.instances,{front:{placementMode:mode,isManual:true},rear:{placementMode:mode,isManual:true}});
      setNotice(null);return true;
    } catch(error) {setNotice(error.message);return false;}
  };
  const selectStandard=(choice=standard)=>{
    if(!choice||disabled)return;
    const {quantity:q,layout}=choice;
    // Before any arrangement has been committed, exploring standard reference
    // cabinets is view-only. Once AnDI has been applied, switch the actual
    // canonical layout back, not merely the colour overlay.
    if(preliminary&&active.length) {
      if(!commit(prepareStandardGuideArrangement(choice,appState.subwooferInstances,appState.roomDims)))return;
    } else if(!preliminary) {
      // Rebuild from the FULL authoritative records at the instant of selection;
      // the field catalogue intentionally ignores tuning and other metadata.
      const fresh=buildPlacementGuideCatalog(appState,shared?.authoritative?.normalizedPhysicsOptions);
      const candidate=fresh?.entries.find(e=>e.key===choice.key&&matchesLayout(e.layout,layout)&&e.instances);
      if(!candidate){setNotice('This placement is no longer available for the selected cabinets.');return;}
      if((candidate.key!==current?.key||discoveryApplied)&&!commit({valid:true,instances:candidate.instances}))return;
    }
    update({quantity:q,picks:{...picks,[q]:layout},discoverySelected:false});
    appState.setShowRoomModesOverlay(true);
    setNotice(null);
  };
  const selectChoice=(q,pick)=>{
    if(disabled)return;
    const options=(entries||[]).filter(e=>e.quantity===q);
    const choice=options.find(e=>pick&&matchesLayout(e.layout,pick)) ||
      options.find(e=>matchesLayout(e.layout,q===4?{location:'both',front:'quarter',rear:'quarter'}:{location:'front',front:q===1?'centre':'quarter'})) || options[0];
    if(!choice)return;
    if(preliminary&&!active.length) {
      update({quantity:q,picks:{...picks,[q]:choice.layout},discoverySelected:false});
    } else selectStandard(choice);
  };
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
      {layouts && <Segmented label="Symmetrical subwoofer arrangement" value={layouts.quantity}
        options={[[1,'1 sub'],[2,'2 subs'],[4,'4 subs']]} disabled={disabled}
        onChange={q=>selectChoice(q,picks?.[q])}/>}
      {layouts && <BassGuideLayoutControls {...layouts} disabled={disabled} onPick={pick=>selectChoice(layouts.quantity,pick)}/>}
      <Segmented label="Frequency range" value={range}
        options={[['focus', '30–60 Hz'], ['standard', '20–120 Hz']]} onChange={r => update({ range: r })} />
      <div className="flex flex-wrap gap-3 text-[11px] text-foreground"><GuideBands /><span className="text-muted-foreground">Before optimisation and calibration</span></div>
      {notice && <p role="status" className="text-xs text-muted-foreground">{notice}</p>}
      {discoveryApplied && <p className="text-xs text-muted-foreground">Custom placement in use. Select a standard arrangement to change it.</p>}
    </div>}
  </div>;
}