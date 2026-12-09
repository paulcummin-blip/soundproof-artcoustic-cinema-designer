// stage1AcousticRanking.js
// ---------------------------------------------------------------------------
// Cross-quantity acoustic ranking of the Stage 1 recommendation cards.
//
// ONE ordering, on UNROUNDED evidence: worse of RSP and Primary deviation, then
// Primary deviation, then Secondary deviation (compareBestAvailable). Nothing
// else enters it. Subwoofer quantity is not a ranking factor and no quantity
// is favoured, including as a tie-break: cost is not a function of quantity
// (one large subwoofer can cost more than four smaller ones), so ADI makes no
// assumption about budget or about fewer subwoofers being preferable.
//
// Equivalence is stated, never used to reorder. Two arrangements are
// "acoustically equivalent at the precision shown" when every row the dealer
// sees (RSP, Primary, Secondary) displays the same whole-dB value. That is the
// precision of the evidence presented, not an engineering tolerance, so it
// introduces no threshold. Equivalent arrangements share a rank.
//
// Pure and read-only: it ranks existing qualification evidence and changes no
// criterion, threshold, RP22 grade or calculation.
// ---------------------------------------------------------------------------

import { bestAvailableScore, compareBestAvailable } from "../stage1/stage1AcousticQualification";
import { floorDb } from "./stage1QualificationDisplay";

const shownKey = (evidence) => [
  floorDb(evidence?.p19?.deviationDb),
  evidence?.p20?.primary ? floorDb(evidence.p20.primary.worstDb) : "none",
  evidence?.p20?.secondary ? floorDb(evidence.p20.secondary.worstDb) : "none",
].join("|");

/**
 * Rank arrangements acoustically.
 *
 * @param {Array<{quantity:number, evidence:object|null}>} entries
 *   evidence is the verdict evidence ({ p19, p20 }) of a fully assessed card.
 * @returns {Map<number,{rank:number, score:object, equivalentQuantities:number[]}>}
 *   rank 1 is the best group; entries without usable evidence are absent.
 */
export function rankAcousticEvidence(entries) {
  const scored = (Array.isArray(entries) ? entries : [])
    .map((e) => ({ quantity: e?.quantity, evidence: e?.evidence, score: bestAvailableScore(e?.evidence) }))
    .filter((e) => e.score)
    // Unrounded order. An exact tie keeps input order, which never reaches a
    // label: exact ties display identically and share one rank below.
    .sort((a, b) => compareBestAvailable(a.score, b.score));

  const groups = new Map();
  scored.forEach((e) => {
    const key = shownKey(e.evidence);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  });

  const out = new Map();
  [...groups.values()].forEach((members, index) => {
    members.forEach((m) => {
      out.set(m.quantity, {
        rank: index + 1,
        score: m.score,
        equivalentQuantities: members.filter((o) => o !== m).map((o) => o.quantity).sort((a, b) => a - b),
      });
    });
  });
  return out;
}