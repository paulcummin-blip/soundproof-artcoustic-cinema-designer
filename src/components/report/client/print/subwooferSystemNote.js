/**
 * subwooferSystemNote.js
 * ----------------------
 * REPORT-08E. The subwoofer system stated once, on the page that assesses its
 * output and extension.
 *
 * The page above already prints the model, the quantity and the deployment in
 * its schedule, so the note beneath it states the system once — the products,
 * where they are, and one factual sentence about the published engineering
 * result. The product name and quantity are never repeated in the sentence that
 * explains the result.
 *
 * DEPLOYMENT IS READ, NEVER INFERRED. A side is stated only where the report's
 * own product schedule states it: "SUB2-12 × 2 (front)" says front, a bare
 * "SUB2-12 × 4" says nothing about where the cabinets are and gets no
 * deployment line at all. Front and rear are never assumed to be equal, and a
 * quantity is never used to guess a side.
 *
 * The statement itself is presentation of published results only. It states
 * that the system is predicted to meet its selected output target after the
 * equalisation demand and the safety margin the P14 authority applies, and that
 * the response extends to the published −3 dB point. It never states, names or
 * implies the numerical difference between the target and the capability: that
 * difference is not spare playback headroom, because the capability already
 * carries the equalisation demand and the margin (permanent requirement,
 * register section 4). It also never suggests that the P14 output capability is
 * available at the P18 extension frequency.
 *
 * Pure: no React, no SDK. Nothing is recalculated or re-graded.
 */

import { artcousticLabel, capitalCountWord } from '@/components/report/technical/productJustification/productFacts';

const MINUS = '\u2212';

/**
 * The system's products and, where the schedule states it, its deployment.
 *
 * @param {ReturnType<import('@/components/report/technical/productJustification/productFacts').buildProductFacts>} facts
 * @returns {{ productsLine: string|null, deploymentLine: string|null, count: number }}
 */
export function subwooferSystemLines(facts) {
  const subs = facts?.subs;
  if (!subs || !subs.count) return { productsLine: null, deploymentLine: null, count: 0 };

  // One entry per model, at its total quantity: "Artcoustic SUB2-12 × 4", or
  // "Artcoustic SUB2-12 × 2 · Artcoustic SUB4-12 × 2" for a mixed system.
  const productsLine = subs.items
    .map((item) => `${artcousticLabel(item.name)} × ${item.count}`)
    .join(' · ');

  const sided = (Array.isArray(subs.groups) ? subs.groups : []).filter((group) => group.side);
  const deploymentLine = sided.length
    ? sided.map((group) => {
        const count = group.models.reduce((sum, model) => sum + model.count, 0);
        if (group.models.length === 1) return `${capitalCountWord(count)} ${group.side}`;
        return `${capitalCountWord(count)} ${group.side} (${group.models.map((model) => `${model.name} × ${model.count}`).join(', ')})`;
      }).join(' · ')
    : null;

  return { productsLine: productsLine || null, deploymentLine, count: subs.count };
}

/**
 * One factual sentence about the published engineering result, or null when the
 * page has no published P14 or P18 result to state.
 *
 * @param {{ bassPerformance?: Object, count?: number }} input
 * @returns {string|null}
 */
export function bassSystemStatement({ bassPerformance, count = 0 } = {}) {
  const p14 = bassPerformance?.p14 || null;
  const p18 = bassPerformance?.p18 || null;

  const hz = Number(p18?.achievedHz);
  const extension = Number.isFinite(hz) && hz > 0
    ? `the predicted in-room response extends to ${Math.floor(hz)} Hz at the ${MINUS}3 dB point`
    : null;

  const subject = count === 1 ? 'The specified subwoofer is' : 'The specified subwoofers are';
  let output = null;
  if (p14?.pass === true) {
    output = `${subject} predicted to meet the selected output target at the reference position after allowing for equalisation demands and the applicable safety margin`;
  } else if (p14?.pass === false) {
    output = `${subject} predicted to fall short of the selected output target at the reference position`;
  }

  if (output && extension) return `${output}, and ${extension}.`;
  if (output) return `${output}.`;
  if (extension) return `${extension.charAt(0).toUpperCase()}${extension.slice(1)}.`;
  return null;
}