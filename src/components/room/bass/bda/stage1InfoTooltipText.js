// stage1InfoTooltipText.js
// Text of the existing "i" information tooltip beside "Choose Subwoofer Layout".
// Presentation only: it quotes the existing provisional qualification constants
// and changes no criterion or calculation.

import {
  PROVISIONAL_P20_LIMIT_DB,
  QUALIFICATION_BAND_START_HZ,
  QUALIFICATION_BAND_END_HZ,
} from "@/components/room/bass/stage1/stage1AcousticQualification";
import { p19LimitWholeDb } from "./stage1QualificationDisplay";

export function stage1InfoTooltipText() {
  return [
    "Graphs show predicted placement response for occupied seating, including bounded model-independent electronic adjustments where supported. They do not show product-specific SPL or final calibrated performance.",
    `Seat markers are a provisional Stage 1 assessment (${QUALIFICATION_BAND_START_HZ}–${QUALIFICATION_BAND_END_HZ} Hz, model-independent). A bold outline marks a Primary seat.`,
    `Good consistency: the seat stays within ±${PROVISIONAL_P20_LIMIT_DB} dB of the RSP after a shared correction. This seat limit is an Artcoustic provisional criterion, not an RP22 grade. The RSP itself must stay within RP22 P19 Level 1 (±${p19LimitWholeDb()} dB) of the target.`,
    "Seat tooltips identify results outside the limit. Values are displayed to the nearest whole dB; assessment uses unrounded values.",
  ].join("\n\n");
}