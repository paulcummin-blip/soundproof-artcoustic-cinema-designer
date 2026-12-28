import React from 'react';
import Segmented from '@/components/room/BassGuideSegmented';
import { LOCATIONS, PLACEMENTS, nextPick } from '@/components/room/bass/seatingGuide/layoutSelection';

// SEAT-11A: only combinations the existing candidates support are offered.
export default function BassGuideLayoutControls({ options, current, onPick }) {
  const locations = LOCATIONS.filter(([id]) => id === current.location || options.some(o => o.location === id));
  const placements = PLACEMENTS.filter(([id]) => options.some(o =>
    o.placement === id && (!current.location || o.location === current.location)));
  const choose = field => value => onPick(nextPick(options, current, field, value));
  return <>
    {locations.length > 0 && <Segmented label="Location" value={current.location} options={locations} onChange={choose('location')} />}
    {placements.length > 0 && <Segmented label="Placement" value={current.placement} options={placements} onChange={choose('placement')} />}
  </>;
}