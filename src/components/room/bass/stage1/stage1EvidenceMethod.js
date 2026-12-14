// stage1EvidenceMethod.js
// ---------------------------------------------------------------------------
// Which version of the Stage 1 assessment METHOD produced a recommendation's
// evidence. It is separate from QUALIFICATION_CRITERIA_VERSION: the qualification
// criteria (what qualifies) are unchanged by methodology refinements; this marks the
// evidence a recommendation is compared on.
//
//   adi-m005-1  Each seat's own response against the target (Primary response
//               quality) is recorded alongside its consistency with the RSP.
//   adi-electronic-1  The principal evidence is the demonstrated, electronically
//               optimised prediction (delay, gain, polarity, phase); the neutral
//               evidence and the settings are kept beside it (stage1ElectronicOptimisation).
//
// A saved recommendation whose evidence was produced by an earlier method is still
// valid engineering evidence for its own design: it is never discarded, and the
// design does not need to change. It is simply refreshed (its one recommended
// arrangement re-assessed at the stored resolution) when the design is opened, so
// the comparison between subwoofer quantities uses the same evidence for all of them.
//
// Bump this when a later methodology adds evidence the recommendation comparison reads.
// ---------------------------------------------------------------------------

// v2 preserves the neutral pressure reference at every occupied seat.
export const ADI_EVIDENCE_METHOD_VERSION = "adi-electronic-2";

/** True when the finalist's qualification evidence was produced by the current method. */
export function finalistMethodCurrent(finalist) {
  return finalist?.qualification?.methodVersion === ADI_EVIDENCE_METHOD_VERSION;
}