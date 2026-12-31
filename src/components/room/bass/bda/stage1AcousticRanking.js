// stage1AcousticRanking.js
// ---------------------------------------------------------------------------
// Cross-quantity acoustic ranking of the Stage 1 recommendation cards.
//
// UAT-08D: use the shared seat-led preliminary judgement. Quantity and cost
// never rank an arrangement; the RSP is supporting evidence.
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

import { bestAvailableScore } from "../stage1/stage1AcousticQualification";
import { roundDb } from "./stage1QualificationDisplay";
import { comparableCancellations, orderPreliminaryLayouts } from "./stage1CancellationJudgement";

const shownKey = (evidence) => [
  roundDb(evidence?.p19?.deviationDb),
  roundDb(evidence?.responseQuality?.primary?.worstDb),
  roundDb(evidence?.responseQuality?.secondary?.worstDb),
  evidence?.p20?.primary ? roundDb(evidence.p20.primary.worstDb) : "none",
  evidence?.p20?.secondary ? roundDb(evidence.p20.secondary.worstDb) : "none",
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
  const list = (Array.isArray(entries) ? entries : []).map(e => ({ ...e, score: bestAvailableScore(e?.evidence) })).filter(e => e.score);
  const byOption = new Map(list.map(e => [e.option || e, e]));
  const scored = orderPreliminaryLayouts([...byOption.keys()]).map(option => byOption.get(option));

  const groups = [];
  scored.forEach((e) => {
    const key = shownKey(e.evidence);
    const group = groups.find(([otherKey, members]) => otherKey === key &&
      members.every(m => comparableCancellations(m.option || m, e.option || e)));
    if (group) group[1].push(e);
    else groups.push([key, [e]]);
  });

  const out = new Map();
  groups.forEach(([, members], index) => {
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