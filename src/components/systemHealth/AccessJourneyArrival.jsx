import { useEffect } from 'react';
import { journeyLanded } from '@/lib/accessJourney';

// Mounted once the signed-in application shell renders. The journey monitor decides, after a short settle
// period and only if no render failure occurred, that the landing page is usable.
export default function AccessJourneyArrival() {
  useEffect(() => { journeyLanded(); }, []);
  return null;
}