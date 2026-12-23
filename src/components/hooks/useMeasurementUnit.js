// useMeasurementUnit — the active project's length-unit preference plus bound
// formatting helpers. Presentation only; geometry stays in metres.

import { useCallback, useMemo } from "react";
import { useActiveProjectId } from "@/components/state/project-session";
import {
  getMeasurementPolicy,
  getMeasurementSystem,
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
  localiseLengthText,
} from "@/components/utils/measurementUnits";

export default function useMeasurementUnit() {
  const projectId = useActiveProjectId();
  useMeasurementPreferenceVersion();
  const unit = getProjectMeasurementUnit(projectId);
  const system = getMeasurementSystem();
  const policy = getMeasurementPolicy();

  const setUnit = useCallback(
    (next) => setProjectMeasurementUnit(projectId, next),
    [projectId]
  );

  return useMemo(
    () => ({
      unit,
      setUnit,
      /** 'metric' | 'imperial' — the designer's own measurement system. */
      system,
      /** True when this designer enters and reads dimensions in feet and inches. */
      imperial: system === "imperial",
      /** The territory policy confirmed by the server (systems, default, options). */
      policy,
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
      /** millimetres -> true 1 mm precision text ("250 mm" | "25 cm" | "0.25 m") for movement instructions */
      fmtMm: (mm) => formatPreciseLength(Number(mm) / 1000, unit),
      /** re-express distances written inside a sentence in the project unit */
      localise: (text) => localiseLengthText(text, unit),
      /** typed text in the unit -> metres */
      parse: (raw, opts) => parseLengthInput(raw, unit, opts),
    }),
    [unit, setUnit, system, policy]
  );
}