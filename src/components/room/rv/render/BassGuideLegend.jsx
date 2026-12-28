import React from 'react';
import { LoaderCircle } from 'lucide-react';
import { guideColour } from '@/components/room/bass/seatingGuide/guideAssessment';

const ramp = (...depths) => `linear-gradient(90deg,${depths.map(db => `rgb(${guideColour(db)})`).join(',')})`;
const bands = [[ramp(0, 1, 2, 3), '0–3 dB'], [ramp(4, 5), '4–5 dB'], [ramp(6, 8), '6–8 dB'], [ramp(9, 30), '9+ dB']];

export function GuideBands() {
  return bands.map(([background, label]) => <span key={label} className="flex items-center gap-1 whitespace-nowrap">
    <span className="h-3 w-4 rounded-sm border border-foreground/10" style={{background}} />{label}
  </span>);
}

export default function BassGuideLegend({ loading, refining, unavailable }) {
  return <div role="status" className="pointer-events-none absolute bottom-2 left-2 z-10 flex items-center gap-2 rounded-md border bg-background/95 px-2.5 py-1.5 text-[11px] text-foreground shadow-sm">
    {unavailable ? 'Guide unavailable' : <>
      {loading && <><LoaderCircle size={13} className="animate-spin" aria-label="Updating Bass Seating Guide" /><span>{refining ? 'Refining map…' : 'Preparing map…'}</span></>}
      <span className="text-muted-foreground">Placement only · 1.2 m</span>
      <GuideBands />
    </>}
  </div>;
}