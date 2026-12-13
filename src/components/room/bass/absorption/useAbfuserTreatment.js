// useAbfuserTreatment.js — read-only view of the design's Abfuser treatment for ADI's
// acoustic advice: the existing ADI recommendation and the design's included
// (priced) quantity, computed exactly as the Room Designer does. It writes nothing
// (the Room Designer's own authority keeps the stored quantity in step).
import { useMemo } from "react";
import { useAppState } from "@/components/AppStateProvider";
import { calculateAbfuserRecommendation } from "@/components/utils/adiAbfuserRecommendation";
import { resolveIncludedAbfuserQuantity } from "@/components/utils/abfuserInclusionAuthority";

export default function useAbfuserTreatment() {
  const appState = useAppState();
  const placed = appState?.speakerSystem?.placedSpeakers;
  return useMemo(() => {
    const recommendation = calculateAbfuserRecommendation({
      room: appState?.roomDims,
      speakers: placed || [],
      seating: appState?.seatingPositions,
      screen: appState?.screen,
      acousticTreatmentSettings: {
        enabled: appState?.acousticTreatmentEnabled,
        selectedQuantity: appState?.selectedAbfuserQty,
        quantitySource: appState?.abfuserQtySource,
        legacyAutoQuantity: appState?.legacyAbfuserAutoQty,
      },
    });
    const includedQuantity = resolveIncludedAbfuserQuantity({
      enabled: appState?.acousticTreatmentEnabled === true,
      quantitySource: appState?.abfuserQtySource,
      selectedQuantity: appState?.selectedAbfuserQty,
      recommendedQuantity: recommendation?.recommendedQuantity ?? 0,
    });
    return { recommendation, includedQuantity };
  }, [appState?.roomDims, placed, appState?.seatingPositions, appState?.screen, appState?.acousticTreatmentEnabled,
    appState?.selectedAbfuserQty, appState?.abfuserQtySource, appState?.legacyAbfuserAutoQty]);
}