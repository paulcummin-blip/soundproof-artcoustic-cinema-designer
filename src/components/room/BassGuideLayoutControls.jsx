import React from 'react';
import Segmented from '@/components/room/BassGuideSegmented';
import { LOCATIONS, PLACEMENTS, nextPick } from '@/components/room/bass/seatingGuide/layoutSelection';

const WALLS = [['front', 'Front placement'], ['rear', 'Rear placement']];

// SEAT-11C: each wall in use has its own placement. Four subs are always split,
// so they offer no wall selector.
export default function BassGuideLayoutControls({ quantity, options, current, onPick, disabled=false }) {
  const choose = field => value => onPick(nextPick(options, current, field, value));
  return <>
    {quantity !== 4 && options.length > 0 && <Segmented label="Location" value={current.location} disabled={disabled}
      options={LOCATIONS.filter(([id]) => options.some(o => o.location === id))} onChange={choose('location')} />}
    {WALLS.map(([wall, label]) => {
      if (current.location !== wall && current.location !== 'both') return null;
      const placements = PLACEMENTS.filter(([id]) =>
        options.some(o => o.location === current.location && o[wall] === id));
      return placements.length > 0 && <div key={wall} className="space-y-1">
        <div className="text-xs text-muted-foreground">{label}</div>
        <Segmented label={label} value={current[wall]} disabled={disabled} options={placements} onChange={choose(wall)} emphasizeFractions />
      </div>;
    })}
  </>;
}