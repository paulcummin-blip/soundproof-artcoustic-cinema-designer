// useMeasurementUnit — the active project's length-unit preference plus bound
// formatting helpers. Presentation only; geometry stays in metres.

import { useCallback, useMemo } from "react";
import { useActiveProjectId } from "@/components/state/project-session";
import {
  getProjectMeasurementUnit,
  setProjectMeasurementUnit,
  useMeasurementPreferenceVersion,
} from "@/components/state/measurementPreferenceStore";
import {
  formatLength,
  formatLengthValue,
  formatDisplayValue,
  formatPreciseLength,
  formatDrawingLength,
  formatSignedLength,
  parseLengthInput,
} from "@/components/utils/measurementUnits";

export default function useMeasurementUnit() {
  const projectId = useActiveProjectId();
  useMeasurementPreferenceVersion();
  const unit = getProjectMeasurementUnit(projectId);

  const setUnit = useCallback(
    (next) => setProjectMeasurementUnit(projectId, next),
    [projectId]
  );

  return useMemo(
    () => ({
      unit,
      setUnit,
      /** metres -> ordinary display "4.52 m" | "452 cm" | "4520 mm" */
      fmt: (m) => formatLength(m, unit),
      /** metres -> ordinary display number string without suffix */
      fmtValue: (m) => formatDisplayValue(m, unit),
      /** metres -> true 1 mm precision with suffix ("7.075 m" | "707.5 cm" | "7075 mm") */
      fmtPrecise: (m) => formatPreciseLength(m, unit),
      /** metres -> true 1 mm precision number string without suffix (editable inputs) */
      fmtInputValue: (m) => formatLengthValue(m, unit),
      fmtSigned: (m) => formatSignedLength(m, unit),
      /** metres -> drawing annotation text ("4.50 m" | "452 cm" | "4520 mm") */
      fmtDrawing: (m) => formatDrawingLength(m, unit),
      /** typed text in the unit -> metres */
      parse: (raw, opts) => parseLengthInput(raw, unit, opts),
    }),
    [unit, setUnit]
  );
}