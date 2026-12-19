/**
 * overviewContribution.js
 * -----------------------
 * REPORT-04. For the Project & System Overview page: one short line per product
 * group stating which published RP22 results that group contributes to, read
 * straight from the published engineering snapshot.
 *
 * A result belongs to the room and system design as a whole. The line therefore
 * links a product group to the parameters it takes part in, and never states a
 * rating for the product itself.
 */

import { readReportParameter } from '@/components/report/reportParameterEvidence';
import { publishedLevel } from './productNarrative';

/** The parameters each product group takes part in. */
export const GROUP_PARAMETERS = Object.freeze({
  lcr: [12, 4, 16],
  surrounds: [13, 5, 6, 17],
  overheads: [13, 8, 9, 10, 17],
  subs: [14, 18, 19, 20],
});

const levelTag = (level) => (level.fail ? 'Fail' : `L${level.n}`);

/** The scored, published results a group takes part in, in a fixed order. */
export function groupResults(engineeringSummary, ids) {
  return ids
    .map((id) => ({ id, level: publishedLevel(engineeringSummary, id) }))
    .filter((entry) => entry.level);
}

/** Footnote stating how the levels on the product card are to be read. */
export const CONTRIBUTION_NOTE = 'Each level is the published result for this room and system design (seat-scoped parameters show the lowest seat). No product carries an RP22 rating of its own.';

/**
 * @param {{ engineeringSummary: object|null, groups: Array<'lcr'|'surrounds'|'overheads'|'subs'|'acousticTreatment'> }} input
 * @returns {Record<string, string>} a line per group that has one
 */
export function buildOverviewContributions({ engineeringSummary, groups }) {
  const lines = {};
  if (!engineeringSummary) return lines;
  groups.forEach((group) => {
    if (group === 'acousticTreatment') {
      const room = engineeringSummary?.roomResultsByParameter?.[21];
      if (room?.assumed === true) {
        const stated = readReportParameter(engineeringSummary, 21).level;
        const tag = /^L[1-4]$/.test(String(stated)) ? ` Level ${String(stated).slice(1)}` : '';
        lines.acousticTreatment = `P21 early reflections is held as a${tag} design assumption and is not calculated from this product.`;
      }
      return;
    }
    const results = groupResults(engineeringSummary, GROUP_PARAMETERS[group] || []);
    if (results.length) {
      lines[group] = `Takes part in ${results.map((entry) => `P${entry.id} ${levelTag(entry.level)}`).join(' · ')}.`;
    }
  });
  return lines;
}