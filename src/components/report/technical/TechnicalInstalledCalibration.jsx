/**
 * TechnicalInstalledCalibration.jsx
 * ---------------------------------
 * Technical Report — Installed Subwoofer Calibration table.
 *
 * Shows the CURRENT installed effective calibration for each enabled subwoofer:
 *   - Client-facing product name (SUB2-12, SUB3-12, SUB4-12 — never internal IDs)
 *   - Location/position label (Front Left, Rear Right, etc.)
 *   - Effective delay (ms)
 *   - Gain/trim (dB)
 *   - Polarity (Normal / Inverted)
 *
 * Uses CURRENT installed state from subwooferInstances — never optimiser preview
 * or recommendation data. Only shows values that are actually persisted on the
 * project's subwooferInstances array.
 *
 * Disabled subwoofers are excluded (they are not part of the active calibration).
 */

import VerifiedSubwooferDelays from '@/components/room/bass/VerifiedSubwooferDelays';
import React, { useMemo } from "react";
import { getSpeakerModelMeta } from "@/components/models/speakers/registry";
import { subwooferDisplayLabel } from "@/components/utils/subwooferDisplayLabel";

import {
  REPORT_FONT_HEADING as FONT_HEADING,
  REPORT_FONT_BODY as FONT_BODY,
} from '@/components/report/typography/reportTypography';

const COLORS = {
  bg: "#F1F0EE",
  cardBg: "#FFFFFF",
  primary: "#213428",
  body: "#3E4349",
  secondary: "#625143",
  border: "#E6E4DD",
  borderStrong: "#D9D5CE",
  muted: "#9B8E82",
  label: "#9B8E82",
};

/**
 * Resolve a client-facing product name from a subwoofer instance.
 * Uses the canonical subwooferDisplayLabel helper — never exposes internal
 * lowercase model identifiers.
 */
function resolveClientProductName(instance) {
  const model = instance?.model || instance?.selectedProduct;
  if (!model) return "Subwoofer";
  // subwooferDisplayLabel returns client-facing names like "SUB2-12"
  const label = subwooferDisplayLabel(model);
  if (label && label !== model) return label;
  // Fallback: try registry meta
  try {
    const meta = getSpeakerModelMeta(model);
    if (meta?.displayLabel) return meta.displayLabel;
  } catch { /* ignore */ }
  // Last resort: uppercase the model key
  return String(model).toUpperCase().replace(/-/g, "-");
}

/**
 * Derive a location label from the subwoofer instance position.
 * Front/Back + Left/Right based on room coordinates.
 */
function resolveLocationLabel(instance, roomDims) {
  const pos = instance?.position || {};
  const x = Number(pos.x);
  const y = Number(pos.y);
  const L = Number(roomDims?.lengthM) || 0;
  const W = Number(roomDims?.widthM) || 0;

  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return instance?.positionSource === "manual" ? "Manual" : "—";
  }

  // Front/Back: y < L/2 = Front, y >= L/2 = Back
  const isFront = L > 0 ? y < L / 2 : true;
  // Left/Right: x < W/2 = Left, x >= W/2 = Right
  const isLeft = W > 0 ? x < W / 2 : true;

  const fb = isFront ? "Front" : "Rear";
  const lr = isLeft ? "Left" : "Right";
  return `${fb} ${lr}`;
}

/**
 * Show up to two decimal places for installer delays.
 */
function formatDelay(delayMs) {
  const n = Number(delayMs);
  if (!Number.isFinite(n) || n === 0) return "0 ms";
  return setting(n, " ms");
}

/**
 * Format gain/trim in dB with 1 decimal place, signed.
 */
function formatGain(gainDb) {
  const n = Number(gainDb);
  if (!Number.isFinite(n) || n === 0) return "0 dB";
  // Gain is applied in 0.5 dB steps and is usually negative: show the stored
  // value with its sign rather than a rounded magnitude.
  const sign = n > 0 ? "+" : "-";
  return `${sign}${Math.round(Math.abs(n) * 10) / 10} dB`;
}

/**
 * Format the all-pass phase setting in degrees.
 */
function formatPhase(instance) {
  const n = Number(instance?.phaseControlDeg ?? instance?.phaseAdjust);
  return Number.isFinite(n) && n !== 0 ? `${Math.round(n)}°` : "0°";
}

/**
 * Describe the installed crossover (speaker high-pass and subwoofer low-pass).
 */
function formatCrossoverLine(crossover) {
  const hz = Number(crossover?.frequencyHz);
  if (!Number.isFinite(hz) || hz <= 0) return null;
  const subHz = crossover.linkFrequencies === false && Number(crossover.subwooferFrequencyHz) > 0
    ? Number(crossover.subwooferFrequencyHz) : hz;
  const hp = Number(crossover.speakerHpSlopeDbPerOct) || 24;
  const lp = Number(crossover.subwooferLpSlopeDbPerOct) || 24;
  return `Speaker high-pass ${Math.round(hz)} Hz, ${hp} dB/oct. Subwoofer low-pass ${Math.round(subHz)} Hz, ${lp} dB/oct.`;
}

/**
 * Format polarity as Normal or Inverted.
 */
function formatPolarity(polarity) {
  const n = Number(polarity) || 0;
  return (n < 0 || n === 180) ? "Inverted" : "Normal";
}


// The page belongs exclusively to the version frozen into this report.
// A missing field must never inherit a different live project's settings.
const numberOrNull = value => value == null || typeof value === "boolean" ||
  String(value).trim() === "" || !Number.isFinite(Number(value)) ? null : Number(value);
const setting = (value, unit, signed = false) => {
  const n = numberOrNull(value);
  if (n === null) return "—";
  const digits = unit === " ms" ? 2 : unit === " dB" ? 1 : 0;
  const display = Number(n.toFixed(digits));
  return (signed && display > 0 ? "+" : "") + display + unit;
};
function savedCrossover(crossover) {
  if (!crossover) return null;
  const slope = n => numberOrNull(n) > 0 ? ", " + setting(n, " dB/oct") : "";
  const lowPass = crossover.linkFrequencies === true ? crossover.frequencyHz : crossover.subwooferFrequencyHz;
  return [
    numberOrNull(crossover.frequencyHz) > 0 && "Speaker high-pass " + setting(crossover.frequencyHz, " Hz") + slope(crossover.speakerHpSlopeDbPerOct),
    numberOrNull(lowPass) > 0 && "Subwoofer low-pass " + setting(lowPass, " Hz") + slope(crossover.subwooferLpSlopeDbPerOct)
  ].filter(Boolean).join(". ");
}
function savedLocation(instance, dims) {
  const x = numberOrNull(instance.position?.x), y = numberOrNull(instance.position?.y);
  if (x == null || y == null || !dims.widthM || !dims.lengthM) return "—";
  return resolveLocationLabel(instance, dims) + " · " + Math.round(1000*x) + " / " + Math.round(1000*y);
}

export function TechnicalDesignSettings({ publication, projectId, versionId, evidenceOnly = false, bassAuthority = null }) {
  const project = publication?.report_snapshot?.report_project;
  if (!projectId || !versionId || project?.project_id !== projectId || project.version_id !== versionId ||
      !Array.isArray(project.subwooferInstances) || !project.subwooferInstances.some(s=>s && s.enabled !== false)) return null;
  // The issued report verifies cabinet count without adding a DSP sheet.
  if (evidenceOnly) return <>
    <span hidden aria-hidden="true" data-report-block="cabinet-count"
      data-active-cabinets={project.subwooferInstances.filter(s => s && s.enabled !== false).length} />
    <VerifiedSubwooferDelays authority={bassAuthority} fingerprint={publication?.provenance?.bass_fingerprint}
      instances={project.subwooferInstances} roomDims={{widthM:project.room_width,lengthM:project.room_length}} print />
  </>;
  return (
    <section className="report-page-block" data-report-block="saved-dsp"
      style={{ breakInside:"avoid", pageBreakInside:"avoid", marginTop:"4mm", background:"#fff" }}>
      <TechnicalInstalledCalibration showInPrint designOnly
        subwooferInstances={project.subwooferInstances}
        roomDims={{widthM:project.room_width, lengthM:project.room_length}}
        crossover={project.spl_config?.crossover} />
    </section>
  );
}

/**
 * TechnicalInstalledCalibration
 *
 * @param {Array} subwooferInstances - current project subwooferInstances
 * @param {object} roomDims - { widthM, lengthM, heightM }
 * @param {boolean} showInPrint - if true, renders print-friendly layout
 */
export default function TechnicalInstalledCalibration({ subwooferInstances, roomDims, crossover = null, showInPrint = false, designOnly = false }) {
  const rows = useMemo(() => {
    if (!Array.isArray(subwooferInstances)) return [];
    return subwooferInstances
      .filter((inst) => inst && inst.enabled !== false)
      .map((inst, i) => ({
        id: inst.id || `sub-${i}`,
        product: (designOnly ? (i + 1) + " · " : "") + resolveClientProductName(inst),
        location: designOnly ? savedLocation(inst, roomDims) : resolveLocationLabel(inst, roomDims),
        delay: designOnly ? setting(inst.delayMs, " ms") : formatDelay(inst.delayMs),
        gain: designOnly ? setting(inst.gainDb, " dB", true) : formatGain(inst.gainDb),
        phase: designOnly ? setting(inst.phaseControlDeg ?? inst.phaseAdjust, "°") : formatPhase(inst),
        polarity: designOnly && ![-1,0,1,180].includes(numberOrNull(inst.polarity)) ? "—" : formatPolarity(inst.polarity),
        tuningSource: inst.tuningSource || "manual",
      }));
  }, [subwooferInstances, roomDims, designOnly]);

  if (rows.length === 0) return null;

  const hasAnyTuning = rows.some((r) =>
    r.delay !== "0 ms" || r.gain !== "0 dB" || r.phase !== "0°" || r.polarity === "Inverted"
  );
  const crossoverLine = designOnly ? savedCrossover(crossover) : formatCrossoverLine(crossover);

  return (
    <div style={{
      background: COLORS.cardBg,
      borderRadius: showInPrint ? "0" : "8px",
      padding: showInPrint ? "4mm" : "20px 24px",
      border: `1px solid ${COLORS.border}`,
    }}>
      <div style={{
        fontSize: showInPrint ? "10pt" : "14px",
        fontWeight: 600,
        color: COLORS.primary,
        fontFamily: FONT_HEADING,
        marginBottom: showInPrint ? "2mm" : "12px",
        letterSpacing: "0.04em",
      }}>
        {designOnly ? "Saved subwoofer DSP settings" : "Installed Subwoofer Calibration"}
      </div>
      <div style={{
        fontSize: showInPrint ? "7pt" : "11px",
        color: COLORS.muted,
        fontFamily: FONT_BODY,
        marginBottom: showInPrint ? "2mm" : "10px",
      }}>
        {designOnly
          ? "Modelled design settings for each active cabinet. Commissioning measurements are separate. Positions give cabinet centres from the left and front walls in mm. A dash indicates an unrecorded value."
          : <>Current effective calibration applied to each enabled subwoofer.
            {hasAnyTuning ? "" : " No calibration adjustments are currently applied."}</>}
      </div>
      <table style={{
        width: "100%",
        borderCollapse: "collapse",
        fontSize: showInPrint ? "8pt" : "12px",
        fontFamily: FONT_BODY,
      }}>
        <thead>
          <tr style={{ borderBottom: `1px solid ${COLORS.borderStrong}` }}>
            <th style={{
              textAlign: "left",
              padding: showInPrint ? "1.5mm 2mm" : "8px 12px",
              color: COLORS.muted,
              fontWeight: 600,
              fontSize: showInPrint ? "7pt" : "10px",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}>
              Subwoofer
            </th>
            <th style={{
              textAlign: "left",
              padding: showInPrint ? "1.5mm 2mm" : "8px 12px",
              color: COLORS.muted,
              fontWeight: 600,
              fontSize: showInPrint ? "7pt" : "10px",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}>
              Location
            </th>
            <th style={{
              textAlign: "right",
              padding: showInPrint ? "1.5mm 2mm" : "8px 12px",
              color: COLORS.muted,
              fontWeight: 600,
              fontSize: showInPrint ? "7pt" : "10px",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}>
              Delay
            </th>
            <th style={{
              textAlign: "right",
              padding: showInPrint ? "1.5mm 2mm" : "8px 12px",
              color: COLORS.muted,
              fontWeight: 600,
              fontSize: showInPrint ? "7pt" : "10px",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}>
              Gain
            </th>
            <th style={{
              textAlign: "right",
              padding: showInPrint ? "1.5mm 2mm" : "8px 12px",
              color: COLORS.muted,
              fontWeight: 600,
              fontSize: showInPrint ? "7pt" : "10px",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}>
              Phase
            </th>
            <th style={{
              textAlign: "center",
              padding: showInPrint ? "1.5mm 2mm" : "8px 12px",
              color: COLORS.muted,
              fontWeight: 600,
              fontSize: showInPrint ? "7pt" : "10px",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}>
              Polarity
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} style={{ borderBottom: `1px solid ${COLORS.border}` }}>
              <td style={{
                padding: showInPrint ? "1.5mm 2mm" : "8px 12px",
                color: COLORS.primary,
                fontWeight: 600,
              }}>
                {row.product}
              </td>
              <td style={{
                padding: showInPrint ? "1.5mm 2mm" : "8px 12px",
                color: COLORS.body,
              }}>
                {row.location}
              </td>
              <td style={{
                padding: showInPrint ? "1.5mm 2mm" : "8px 12px",
                color: COLORS.body,
                textAlign: "right",
                fontVariantNumeric: "tabular-nums",
              }}>
                {row.delay}
              </td>
              <td style={{
                padding: showInPrint ? "1.5mm 2mm" : "8px 12px",
                color: COLORS.body,
                textAlign: "right",
                fontVariantNumeric: "tabular-nums",
              }}>
                {row.gain}
              </td>
              <td style={{
                padding: showInPrint ? "1.5mm 2mm" : "8px 12px",
                color: COLORS.body,
                textAlign: "right",
                fontVariantNumeric: "tabular-nums",
              }}>
                {row.phase}
              </td>
              <td style={{
                padding: showInPrint ? "1.5mm 2mm" : "8px 12px",
                color: COLORS.body,
                textAlign: "center",
              }}>
                {row.polarity}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {crossoverLine && (
        <div style={{
          fontSize: showInPrint ? "7pt" : "11px",
          color: COLORS.body,
          fontFamily: FONT_BODY,
          marginTop: showInPrint ? "2mm" : "10px",
        }}>
          <span style={{ color: COLORS.muted }}>Crossover · </span>{crossoverLine}
        </div>
      )}
    </div>
  );
}