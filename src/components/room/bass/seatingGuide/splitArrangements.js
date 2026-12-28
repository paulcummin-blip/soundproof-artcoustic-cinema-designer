// SEAT-11C: front/rear combinations with independent placement on each wall,
// as ordinary Stage 1 candidates. Offered to the Guide's chosen layouts only.
import { FAMILY_IDS as F } from '@/components/room/bass/stage1/stage1FamilyRegistry';
import { PAIR_OFFSETS, seed, source } from '@/components/room/bass/seatingGuide/standardArrangements';

const SINGLE_X = [0, 0.25, 0.333, 0.5, 0.667, 0.75, 1];

export function splitArrangements(quantity) {
  if (quantity === 2) {
    return SINGLE_X.flatMap(front => SINGLE_X.map(rear =>
      seed(F.TWO_ASYMMETRIC_BOUNDARY_CUSTOM, [source(front, 0), source(rear, 1)])));
  }
  if (quantity === 4) {
    return PAIR_OFFSETS.flatMap(front => PAIR_OFFSETS.map(rear => seed(F.FOUR_SYMMETRIC_BOUNDARY_CUSTOM,
      [source(front, 0), source(1 - front, 0), source(rear, 1), source(1 - rear, 1)])));
  }
  return [];
}