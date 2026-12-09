import React from "react";
import useMeasurementUnit from "@/components/hooks/useMeasurementUnit";

/**
 * Renders one linear distance (metres) in the project's selected unit and re-renders
 * when the preference changes. Presentation only; `precise` selects true 1 mm precision.
 */
export default function ActiveLength({ m, precise = false }) {
  const { fmt, fmtPrecise } = useMeasurementUnit();
  const text = precise ? fmtPrecise(m) : fmt(m);
  return <>{text === "" ? "—" : text}</>;
}