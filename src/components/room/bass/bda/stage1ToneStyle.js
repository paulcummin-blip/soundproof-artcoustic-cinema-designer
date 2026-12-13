// stage1ToneStyle.js
// ---------------------------------------------------------------------------
// One colour language for the Stage 1 acoustic figures, based on ABSOLUTE
// performance rather than which arrangement happens to be best:
//
//   excellent   very good      Artcoustic green
//   acceptable  meets limits   standard black
//   outside     beyond limits  muted on-brand red
//
// DISPLAY ONLY. No threshold is introduced. "Outside" is the existing
// qualification result (a failed criterion); "excellent" uses the existing RP22
// grading functions (RP22 Level 3 or better, i.e. under 4 dB once floored),
// already the authority for P19 and P20; everything else that passes is
// "acceptable".
// ---------------------------------------------------------------------------

import { gradeP19, gradeP20 } from "@/components/utils/rp22/bassGradingAuthority";

export const TONE = Object.freeze({ EXCELLENT: "excellent", ACCEPTABLE: "acceptable", OUTSIDE: "outside" });

// Literal class strings so the build keeps them.
export const TONE_TEXT = {
  excellent: "text-[#3F6B52]",
  acceptable: "text-[#1B1A1A]",
  outside: "text-[#9C4A42]",
};

const VERY_GOOD_LEVEL = 3;

/**
 * @param {"pass"|"fail"|"info"|string} status  the existing result for the figure
 * @param {"rsp"|"primaryResponse"|"primary"|"secondary"} id
 * @param {number|null} rawDb  the unrounded deviation recorded in the evidence
 * @returns {"excellent"|"acceptable"|"outside"|null}
 */
export function toneForFigure(status, id, rawDb) {
  if (status === "fail") return TONE.OUTSIDE;
  if (status !== "pass" && status !== "info") return null;
  const value = Number(rawDb);
  if (rawDb === null || rawDb === undefined || rawDb === "" || !Number.isFinite(value)) return TONE.ACCEPTABLE;
  // Seat-vs-target and RSP-vs-target use the P19 grading; seat-vs-RSP the P20 grading.
  const grade = id === "primary" || id === "secondary" ? gradeP20(Math.abs(value)) : gradeP19(Math.abs(value));
  return grade >= VERY_GOOD_LEVEL ? TONE.EXCELLENT : TONE.ACCEPTABLE;
}