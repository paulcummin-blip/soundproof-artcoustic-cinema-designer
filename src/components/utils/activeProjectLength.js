// activeProjectLength.js
//
// Non-React access to the active project's length unit, for plain-JS text
// builders (ADI descriptions, recommendation wording, report text). React
// components should prefer the useMeasurementUnit hook so they re-render when
// the preference changes. Presentation only; geometry stays in metres.

import { getActiveProjectId } from "@/components/state/project-session";
import { getProjectMeasurementUnit } from "@/components/state/measurementPreferenceStore";
import {
  formatLength,
  formatPreciseLength,
  formatSignedLength,
  formatDisplayValue,
  localiseLengthText,
} from "@/components/utils/measurementUnits";

export function getActiveMeasurementUnit() {
  return getProjectMeasurementUnit(getActiveProjectId());
}

/** metres -> ordinary display in the active project's unit ("1.00 m" | "100 cm" | "1000 mm"). */
export const formatActiveLength = (metres, unit = getActiveMeasurementUnit()) => formatLength(metres, unit);

/** metres -> true 1 mm precision in the active project's unit. */
export const formatActivePreciseLength = (metres, unit = getActiveMeasurementUnit()) => formatPreciseLength(metres, unit);

/** metres -> signed ordinary display ("+10 cm"). */
export const formatActiveSignedLength = (metres, unit = getActiveMeasurementUnit()) => formatSignedLength(metres, unit);

/** Re-express distances written inside a sentence in the active project's unit. */
export const localiseActiveLengthText = (text, unit = getActiveMeasurementUnit()) => localiseLengthText(text, unit);

/** millimetres -> true 1 mm precision in the active project's unit (movement instructions). */
export const formatActiveMillimetres = (mm, unit = getActiveMeasurementUnit()) => formatPreciseLength(Number(mm) / 1000, unit);

/** metres -> ordinary display number without suffix. */
export const formatActiveValue = (metres, unit = getActiveMeasurementUnit()) => formatDisplayValue(metres, unit);