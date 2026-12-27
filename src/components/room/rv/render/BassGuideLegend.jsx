import React from 'react';
import { LoaderCircle } from 'lucide-react';
import { guideInk } from '@/components/room/bass/seatingGuide/guideAssessment';

const colour = db => {
  const [r,g,b,a] = guideInk(db);
  return `rgba(${r},${g},${b},${a/255})`;
};
const bands = [[colour(0), '0–3 dB'], [colour(5), '4–5 dB'],
  [`linear-gradient(90deg,${colour(6)},${colour(16)},${colour(30)})`, '6+ dB']];

export function GuideBands() {
  return bands.map(([background, label]) => <span key={label} className="flex items-center gap-1 whitespace-nowrap">
    <span className="h-3 w-4 rounded-sm border border-foreground/10" style={{background}} />{label}
  </span>);
}

export default function BassGuideLegend({ loading, unavailable }) {
  return <div role="status" className="pointer-events-none absolute bottom-2 left-2 z-10 flex items-center gap-2 rounded-md border bg-background/95 px-2.5 py-1.5 text-[11px] text-foreground shadow-sm">
    {unavailable ? 'Guide unavailable' : <>
      {loading && <LoaderCircle size={13} className="animate-spin" aria-label="Updating Bass Seating Guide" />}
      <GuideBands />
    </>}
  </div>;
}