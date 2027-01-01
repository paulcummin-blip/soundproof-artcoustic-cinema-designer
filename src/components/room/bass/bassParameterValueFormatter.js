// bassParameterValueFormatter.js — Dependency-safe extraction of
// formatBassParameterValue to break the circular import between
// bassResultsPresentation.js and bassCompliancePresentation.js.
//
// This module has NO imports back into either presentation module.
// Behaviour is identical to the original function — pure extraction.

import { resolveRp22DesignValue, formatP19Display } from "@/components/utils/rp22/resolveRp22DesignValue";
import { formatSplDisplay, roundDbValue } from "@/components/utils/splDisplayFormatter";

const isFiniteNumber = (value) => value !== null
  && value !== undefined
  && value !== ""
  && typeof value !== "boolean"
  && Number.isFinite(Number(value));

const normalizeIntegerNoise = (value) => {
  const number = Number(value);
  const nearestInteger = Math.round(number);
  return Math.abs(number - nearestInteger) <= 1e-8 ? nearestInteger : number;
};

export function formatBassParameterValue(key, value) {
  if (!isFiniteNumber(value)) return "";
  const number = normalizeIntegerNoise(value);
  if (key === "p14") return formatSplDisplay(number);
  if (key === "p18") return `${Math.floor(number)} Hz`;
  if (key === "p19") return formatP19Display(value);
  if (key === "p20") {
    const pid = 20;
    const designVal = resolveRp22DesignValue(pid, Math.abs(number));
    return `±${designVal.toFixed(1)} dB`;
  }
  const whole = roundDbValue(number);
  return whole === null ? "" : `${whole} dB`;
}