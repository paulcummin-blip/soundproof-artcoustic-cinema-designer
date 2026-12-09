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

/** metres -> ordinary display number without suffix. */
export const formatActiveValue = (metres, unit = getActiveMeasurementUnit()) => formatDisplayValue(metres, unit);