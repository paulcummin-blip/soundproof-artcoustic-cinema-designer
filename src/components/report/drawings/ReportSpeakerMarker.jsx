/**
 * ReportSpeakerMarker
 * -------------------
 * A loudspeaker drawn in a report illustration with the System Designer's own
 * artwork: the same rotated cabinet footprint, at the model's published
 * dimensions, in the orientation saved with the design.
 *
 * It exists so a report drawing never invents a second, generic loudspeaker
 * symbol. The geometry authority is unchanged: `SpeakerIcon` resolves the
 * cabinet size from the speaker registry for the model actually installed, and
 * this wrapper only supplies the report's own drawing scale and the design's
 * saved orientation.
 *
 * Analytical markers (role label, RSP, result circles) stay the caller's: this
 * component draws the loudspeaker and nothing else.
 */

import React from 'react';

import { SpeakerIcon } from '@/components/room/rv/RenderPrimitives';

/** The orientation saved with the design, in degrees. Absent reads as 0°. */
export function savedSpeakerYawDeg(speaker) {
  const candidates = [
    speaker?.rotationDeg,
    speaker?.yawDeg,
    speaker?.aim?.yawDeg,
    speaker?.aimYawDeg,
  ];
  for (const candidate of candidates) {
    const value = Number(candidate);
    if (Number.isFinite(value)) return value;
  }
  return 0;
}

export default function ReportSpeakerMarker({ speaker, x, y, scale }) {
  if (!speaker || !Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return null;
  if (!(Number(scale) > 0)) return null;

  return (
    <g data-report-speaker={speaker.role || ''} pointerEvents="none">
      <SpeakerIcon
        speaker={speaker}
        canvasX={Number(x)}
        canvasY_raw={Number(y)}
        yawDeg={savedSpeakerYawDeg(speaker)}
        scale={Number(scale)}
      />
    </g>
  );
}