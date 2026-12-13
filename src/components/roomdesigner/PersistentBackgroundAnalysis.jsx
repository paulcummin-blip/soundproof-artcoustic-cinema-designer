// PersistentBackgroundAnalysis — the one place the Room Designer's automatic
// background calculations are owned: the Stage 1/2 placement recommendations and
// the absorption assessment. It is mounted once, in the persistent Room Designer
// lifecycle (inside the room-level bass analysis owner), NOT inside the controls
// panel, so the calculations start as soon as the design is valid and continue
// whichever workspace view (Plan, Split, Technical) or accordion is open.
// Switching views never unmounts or restarts them. Renders nothing.
import React, { Suspense } from "react";
import AbsorptionAdviceBackgroundRunner from "@/components/room/bass/absorption/AbsorptionAdviceBackgroundRunner";

const EvaluatedRecommendationBackgroundRunner = React.lazy(() =>
  import("@/components/room/bass/bda/EvaluatedRecommendationBackgroundRunner").then((m) => ({ default: m.default }))
);

export default function PersistentBackgroundAnalysis({ appState, roomDims, seatingPositions, frontSubsCfg, rearSubsCfg }) {
  return (
    <>
      <Suspense fallback={null}>
        <EvaluatedRecommendationBackgroundRunner
          appState={appState}
          roomDims={roomDims}
          seatingPositions={seatingPositions}
          frontSubsCfg={frontSubsCfg}
          rearSubsCfg={rearSubsCfg}
        />
      </Suspense>
      <AbsorptionAdviceBackgroundRunner />
    </>
  );
}