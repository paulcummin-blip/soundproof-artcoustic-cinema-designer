// TEMPORARY diagnostic — ASDR-01.1 verification of the Osprey House summary.
// Removed once the regression suite is in place.
import { readFileSync } from 'node:fs';
import {
  calculateScopedRoomDesignRating,
} from '../src/components/report/technical/artcousticSystemDesignRating.js';
import {
  getCategoryFloorSummaries,
  getDesignPerformanceIndex,
} from '../src/components/report/technical/designRatingPresentation.js';
import { parameterFloorLevel } from '../src/components/utils/rp22/seatScopeFloorAuthority.js';

const data = JSON.parse(readFileSync('/tmp/osprey-authority.json', 'utf8'));
const parameters = data.parameterAuthority;
const authority = { parameters, seatIds: data.allSeatIds };

// Mirrors summariseEngineeringResults exactly: project/rating aliases Primary.
const primaryRating = calculateScopedRoomDesignRating(authority, data.primarySeatIds);
const secondaryRating = calculateScopedRoomDesignRating(authority, data.secondarySeatIds);
const projectRating = primaryRating;

const scopes = {
  primary: { seatIds: data.primarySeatIds, rating: primaryRating },
  secondary: { seatIds: data.secondarySeatIds, rating: secondaryRating },
  project: { seatIds: data.allSeatIds, rating: projectRating },
};

for (const [scope, { seatIds, rating }] of Object.entries(scopes)) {
  const cats = getCategoryFloorSummaries(rating, { parameters, seatIds });
  console.log(`\n── ${scope} (${seatIds.join(', ')})`);
  console.log(`   DPI now ${getDesignPerformanceIndex(rating)} · stored ${data.stored[scope].dpi}`);
  for (const cat of cats) {
    const stored = data.stored[scope].cats.find(c => c.label === cat.label);
    const drivers = (cat.paramDetails || []).filter(p => p.level === cat.floorLevel).map(p => p.key);
    console.log(`   ${cat.label}: now ${cat.floorLevel ?? '—'} · stored ${stored?.floor ?? '—'} · driven by ${drivers.join(', ') || '—'}`);
  }
  const seatP1 = Object.fromEntries(Object.entries(parameters.p1.seats || {})
    .filter(([id]) => seatIds.includes(id))
    .map(([id, s]) => [id, s.level]));
  console.log(`   P1 seats ${JSON.stringify(seatP1)} → floor ${parameterFloorLevel(parameters.p1, seatIds)}`);
}