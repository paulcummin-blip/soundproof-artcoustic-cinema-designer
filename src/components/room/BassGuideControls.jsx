import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { useAppState } from '@/components/AppStateProvider';
import { canPlanBass } from '@/components/room/bass/seatingGuide/guideInputs';
import { useGuideExpanded, useGuideSettings } from '@/components/room/bass/seatingGuide/guideStore';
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
// Heading and panel match Seat Priority, directly above.
export default function BassGuideControls() {
  const appState = useAppState();
  const [{ quantity, range }, update] = useGuideSettings();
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
      <Segmented label="Frequency range" value={range}
        options={[['focus', '30–60 Hz'], ['standard', '20–120 Hz']]} onChange={r => update({ range: r })} />
      <div className="flex flex-wrap gap-3 text-[11px] text-foreground"><GuideBands /></div>
    </div>}
  </div>;
}