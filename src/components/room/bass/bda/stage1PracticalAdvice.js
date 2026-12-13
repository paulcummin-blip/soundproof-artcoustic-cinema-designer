// stage1PracticalAdvice.js
// ---------------------------------------------------------------------------
// ADI practical advice ACROSS presentation states (adi-practical-3).
//
// The simpler-layout preference compares arrangements only within the best
// presentation state, so a practical finding about an arrangement in a lower state
// (for example four subwoofers that give much more consistent low-frequency bass but
// do not yet meet a Primary criterion) would otherwise never reach the dealer. This
// reads the same practical evidence (stage1PracticalEvidence) for every arrangement
// in a lower state and records, against the arrangement ADI recommends, its leading
// practical benefit and its leading practical concern.
//
// OBSERVATION ONLY. It states what the evidence shows; it recommends nothing, changes
// no state, tier, rank, preference, qualification result or RP22 grade, and is never an
// RP22 requirement. Only meaningful differences (the existing provisional Artcoustic
// difference the preference already uses) are reported; nothing is estimated.
// ---------------------------------------------------------------------------

import { presentationStateOf } from "./stage1PresentationState";
import { comparePracticalEvidence, describePracticalDifferences, practicalStandings } from "./stage1PracticalJudgement";
import { MEANINGFUL_IMPROVEMENT_DB } from "./stage1SimplerLayoutPreference";

const STATE_ORDER = { recommended: 0, primary: 1, optimise: 2 };

// The most significant first: Primary seating, then the seating as a whole, then Secondary
// seating; the foundation before the upper bass; then the larger difference.
const bySignificance = (a, b) => a.standing.seat - b.standing.seat
  || a.standing.region - b.standing.region
  || b.standing.magnitudeDb - a.standing.magnitudeDb;

/**
 * @param {object[]} options  Stage 1 options after tiers were set
 * @param {object|null} simplerLayout  the preference already resolved for the same options
 * @returns {Array<{
 *   quantity: number, against: number,
 *   benefit: null | { id: string, deltaDb: number, hz: number|null },
 *   concern: null | { id: string, region: string|null, deltaDb: number|null, hz: number|null, seatCount: number }
 * }>} one entry per lower-state arrangement with a meaningful practical difference
 */
export function resolvePracticalNotes(options, simplerLayout = null) {
  const cards = (options || [])
    .filter((o) => o?.ready === true && o.recommendation?.evidence && Number.isFinite(o.quantity))
    .map((o) => ({ quantity: o.quantity, state: presentationStateOf(o), practical: o.practical || null }))
    .filter((c) => c.state in STATE_ORDER);
  if (cards.length < 2) return [];
  const topState = Math.min(...cards.map((c) => STATE_ORDER[c.state]));
  const top = cards.filter((c) => STATE_ORDER[c.state] === topState).sort((a, b) => a.quantity - b.quantity);
  const reference = top.find((c) => c.quantity === simplerLayout?.preferredQuantity) || top[0];
  if (!reference?.practical) return [];

  const notes = [];
  for (const card of cards.filter((c) => STATE_ORDER[c.state] > topState && c.practical)) {
    const comparison = comparePracticalEvidence(reference.practical, card.practical, MEANINGFUL_IMPROVEMENT_DB);
    const standings = practicalStandings(comparison);
    const lead = (kind) => standings.filter((x) => x.kind === kind).sort(bySignificance)[0] || null;
    const benefit = lead("benefit");
    // A broad cancellation (10 dB, 10 Hz) only this arrangement shows is the plainest concern.
    const detail = describePracticalDifferences(reference.practical, card.practical, MEANINGFUL_IMPROVEMENT_DB);
    const cancellation = (detail?.concerns || []).filter((c) => c.id.startsWith("cancellation.")).sort((a, b) => b.deltaDb - a.deltaDb)[0] || null;
    const region = lead("concern");
    const concern = cancellation
      ? { id: cancellation.id, region: cancellation.id.endsWith("foundation") ? "foundation" : "upperBass", deltaDb: cancellation.deltaDb, hz: cancellation.hz, seatCount: cancellation.seatIds?.length || 0 }
      : region ? { id: region.id, region: region.id === "consistency" ? null : region.region, deltaDb: region.deltaDb, hz: region.hz, seatCount: 0 } : null;
    if (!benefit) continue;
    notes.push({
      quantity: card.quantity, against: reference.quantity,
      benefit: { id: benefit.id, deltaDb: benefit.deltaDb, hz: benefit.hz },
      concern,
    });
  }
  return notes;
}