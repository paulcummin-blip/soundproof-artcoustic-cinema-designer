import React from 'react';
import { Switch } from '@/components/ui/switch';
import { useAppState } from '@/components/AppStateProvider';
import { canPlanBass } from '@/components/room/bass/seatingGuide/guideInputs';
import { useGuideSettings } from '@/components/room/bass/seatingGuide/guideStore';
import { GuideBands } from '@/components/room/rv/render/BassGuideLegend';

function Segmented({ label, value, options, onChange }) {
  return <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col rounded-lg border bg-background p-1 text-xs font-medium">
    {options.map(([option, text]) => <button key={option} type="button" aria-pressed={value === option}
      onClick={() => onChange(option)}
      className="min-h-8 rounded-md px-2 text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground">
      {text}
    </button>)}
  </div>;
}

// Controls only. The plan owns the one Guide calculation; these share its settings.
export default function BassGuideControls() {
  const appState = useAppState();
  const [{ quantity, range }, update] = useGuideSettings();
  const enabled = Boolean(appState.showRoomModesOverlay);
  return <div className="mt-3 space-y-2 rounded-md border bg-card px-3 py-2">
    <label className="flex items-center justify-between text-sm font-medium text-card-foreground">
      Bass Seating Guide
      <Switch checked={enabled} onCheckedChange={appState.setShowRoomModesOverlay} />
    </label>
    {enabled && <>
      {canPlanBass(appState) && <Segmented label="Preliminary bass arrangement" value={quantity}
        options={[[1, '1 sub'], [2, '2 subs'], [4, '4 subs']]} onChange={q => update({ quantity: q })} />}
      <Segmented label="Frequency range" value={range}
        options={[['focus', '30–60 Hz'], ['standard', '20–120 Hz']]} onChange={r => update({ range: r })} />
      <div className="flex flex-wrap gap-3 text-[11px] text-foreground"><GuideBands /></div>
    </>}
  </div>;
}