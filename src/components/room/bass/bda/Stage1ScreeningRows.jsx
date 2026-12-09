// Stage1ScreeningRows.jsx
// The Stage 1 20–80 Hz screening context rows (null depths, primary
// smoothness, seat-to-seat variation) for one arrangement. Moved unchanged from
// the layout card into the shared detailed analysis; nothing is removed.

import React from "react";
import { roundDbValue } from "@/components/utils/splDisplayFormatter";
import { roundDb, UNABLE_TEXT } from "./stage1QualificationDisplay";

export function MetricRow({ label, value, hint }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[11px] leading-tight">
      <span className="text-[#8A7B6A]">{label}</span>
      <span className="font-semibold text-[#1B1A1A]" title={hint || undefined}>{value}</span>
    </div>
  );
}

// Screening spreads follow the same nearest-whole-dB convention as the
// qualification rows; unavailable evidence reads "Unable to assess".
function formatDb(value) {
  const whole = roundDb(value);
  return whole === null ? UNABLE_TEXT : `${whole} dB`;
}

export function formatDepression(depression) {
  if (!Number.isFinite(depression?.depthDb)) return "NOT CALCULATED";
  const depth = roundDbValue(depression.depthDb);
  if (depth === 0) return "0 dB";
  if (!Number.isFinite(depression.centreHz)) return "NOT CALCULATED";
  return `−${depth} dB @ ${Math.round(depression.centreHz)} Hz`;
}

function formatScreeningDepression(depression) {
  const text = formatDepression(depression);
  return text === "NOT CALCULATED" ? UNABLE_TEXT : text;
}

export function screeningRows(screening) {
  if (!screening) return [];
  const rows = [];

  rows.push(
    <MetricRow
      key="rspdep"
      label="Deepest RSP depression"
      value={formatScreeningDepression(screening.deepestRspDepression)}
      hint="Stage 1 screening: actual deepest RSP depression in the 20–80 Hz band (same metric as the ≥8 dB broad-depression detector, shown at any depth)"
    />,
  );
  rows.push(
    <MetricRow
      key="pridep"
      label="Deepest Primary depression"
      value={formatScreeningDepression(screening.deepestPrimaryDepression)}
      hint="Stage 1 screening: actual deepest depression across primary seats in the 20–80 Hz band (same metric as the ≥8 dB broad-depression detector, shown at any depth)"
    />,
  );

  const severeSeats = screening.primarySeatsWithSevereBroadNulls;
  if (Number.isFinite(severeSeats)) {
    const seats = screening.primarySeatCount != null ? screening.primarySeatCount : null;
    rows.push(
      <MetricRow
        key="severeseats"
        label="Primary seats with severe nulls"
        value={seats != null ? `${severeSeats} / ${seats} seats` : `${severeSeats} seat${severeSeats === 1 ? "" : "s"}`}
        hint="Stage 1 screening: count of primary seats with a severe broad null (≥10 dB depth, ≥1/8 octave)"
      />,
    );
  }

  const smoothness = screening.primaryResponseSmoothness;
  if (screening.primarySeatCount > 0 && Number.isFinite(smoothness)) {
    rows.push(
      <MetricRow
        key="smooth"
        label="Primary smoothness"
        value={formatDb(Math.abs(smoothness))}
        hint="Stage 1 screening (32 PPO): average primary-seat response variation from mean (lower is smoother)"
      />,
    );
  }

  const varDb = screening.worstPrimarySpatialVariation;
  if (screening.primarySeatCount > 0 && Number.isFinite(varDb)) {
    rows.push(
      <MetricRow
        key="pvar"
        label="Primary seat-to-seat variation"
        value={formatDb(varDb)}
        hint="Stage 1 screening (32 PPO): worst seat-to-seat variation across primary seats (lower is better)"
      />,
    );
  }

  const secVar = screening.secondarySpatialConsistency;
  if (Number.isFinite(secVar)) {
    rows.push(
      <MetricRow
        key="secvar"
        label="Secondary seat-to-seat variation"
        value={formatDb(secVar)}
        hint="Stage 1 screening (32 PPO): worst seat-to-seat variation across secondary seats (lower is better)"
      />,
    );
  }

  return rows;
}