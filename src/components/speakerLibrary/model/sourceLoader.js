// LIBRARY-02 — loads the EXISTING engineering sources, read-only. No copy is made.
// The two modules no application code imports are loaded with dynamic import, so they
// stay out of every non-library bundle path.

import { MODELS } from "@/components/models/speakers/registry";
import { artcousticSpeakers } from "@/components/data/speakerData";
import { subPerformance, subDimsMM } from "@/components/data/subwooferData";

let pending = null;

export function loadStaticSources() {
  if (!pending) {
    pending = Promise.all([
      import("@/components/models/speakers/overrides/evolve-spl"),
      import("@/components/models/SpeakerData"),
    ]).then(([overrides, dimensions]) => ({
      registryModels: MODELS,
      speakerRecords: artcousticSpeakers,
      subPerformance,
      subDimsMM,
      overrides: overrides.EVOLVE_SPL_OVERRIDES,
      dimensionCatalogue: dimensions.SPEAKERS,
    }));
    pending.catch(() => { pending = null; });
  }
  return pending;
}