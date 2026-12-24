// components/pricing/usePriceCalculation.jsx
//
// The React wrapper around the commercial pricing engine. All of the actual
// pricing lives in commercialPriceBreakdown.js (pure) so that non-React
// consumers — per-version commercial reporting — price a design with exactly
// the same engine. This hook only resolves the caller's price list access and
// the Product Master, then delegates. Which price list applies, its currency and
// its tax are the server's answer (ADI-INT-01B), never a browser decision.
import { useMemo } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useActiveProjectId } from '@/components/state/project-session';
import { internationalTerms, presentedPriceList } from './priceListInfo';
import { useProductPriceMap } from './useProductPriceMap';
import { computeCommercialPriceBreakdown, getCommercialPrice } from './commercialPriceBreakdown';

// Re-exported so existing importers of the engine keep working.
export { getCommercialPrice };

export function usePriceCalculation({
  placedSpeakers = [],
  frontSubsCfg = null,
  rearSubsCfg = null,
  difficultyMultiplier = 1.0,
  priceMode = 'incVat',
  manualExtras = [],
  soundbarSelections = {},
  acousticTreatmentEnabled = false,
  selectedAbfuserQty = 0,
  screen = null,
}) {
  const { user } = useAuth();
  const activeProjectId = useActiveProjectId();
  const isAdmin = user?.role === 'admin';
  const hasPriceAccess =
    isAdmin
    || user?.access_context?.capabilities?.priceList === true;
  // An administrator working in a dealer's project sees that dealer's prices.
  const { priceMap, soundbarOptions, priceList: serverList, loading: priceMapLoading } = useProductPriceMap(hasPriceAccess, isAdmin ? activeProjectId : null);
  const sessionTerritory = user?.access_context?.account?.territory || user?.territory;
  const priceList = useMemo(() => presentedPriceList(serverList, sessionTerritory), [serverList, sessionTerritory]);

  return useMemo(() => computeCommercialPriceBreakdown({
    placedSpeakers,
    frontSubsCfg,
    rearSubsCfg,
    difficultyMultiplier,
    priceMode,
    manualExtras,
    soundbarSelections,
    acousticTreatmentEnabled,
    selectedAbfuserQty,
    priceMap,
    soundbarOptions,
    priceListAvailable: hasPriceAccess && priceList.available,
    priceListLoading: priceMapLoading,
    territoryCode: priceList.territory,
    territoryLabel: priceList.territory_label,
    currency: priceList.currency,
    internationalPricing: internationalTerms(priceList),
    screen,
  }), [placedSpeakers, frontSubsCfg, rearSubsCfg, difficultyMultiplier, priceMode, manualExtras, soundbarSelections, acousticTreatmentEnabled, selectedAbfuserQty, priceMap, soundbarOptions, priceMapLoading, hasPriceAccess, priceList, screen]);
}