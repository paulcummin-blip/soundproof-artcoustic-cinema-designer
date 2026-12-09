// activeLengthText.js
//
// Non-hook presentation helpers for text builders that run outside a React
// component body (ADI / Improve Bass movement descriptions). They read the
// ACTIVE project's unit preference at call time and re-express distances only.
// Geometry stays in metres; frequencies, angles, delays and SPL are never
// passed through here. Components that render this text also call
// useMeasurementUnit() so they re-render when the unit changes.

import { getActiveProjectId } from "@/components/state/project-session";
import { getProjectMeasurementUnit } from "@/components/state/measurementPreferenceStore";
import {
  formatLength,
  formatLengthList,
  formatPreciseLength,
  localiseLengthText,
} from "@/components/utils/measurementUnits";

const activeUnit = () => getProjectMeasurementUnit(getActiveProjectId());

/** metres -> ordinary display in the active unit ("2.60 m" | "260 cm" | "2600 mm"). */
export const activeLength = (metres) => formatLength(metres, activeUnit());

/** metres -> true 1 mm precision in the active unit. */
export const activeLengthPrecise = (metres) => formatPreciseLength(metres, activeUnit());

/** millimetres (a calculated movement) -> true 1 mm precision in the active unit. */
export const activeLengthMm = (mm) => {
  const n = Number(mm);
  return Number.isFinite(n) ? formatPreciseLength(n / 1000, activeUnit()) : "";
};

/** metres[] -> "7.29 × 5.18 × 2.8 m" style dimension list at true 1 mm precision. */
export const activeLengthList = (metresList) => formatLengthList(metresList, activeUnit());

/** Re-express the distances inside a sentence in the active unit. */
export const localiseActive = (text) => localiseLengthText(text, activeUnit());