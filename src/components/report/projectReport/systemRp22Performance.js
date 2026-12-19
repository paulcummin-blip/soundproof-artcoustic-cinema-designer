/**
 * systemRp22Performance.js
 * ------------------------
 * REPORT-04A. The RP22 PERFORMANCE column of the Project Report's System &
 * Products schedule: for each product category, the RP22 parameters it takes
 * part in, each with the level the design's published engineering result states.
 *
 * A parameter belongs to the room and system design as a whole, so the level is
 * the design's own published result, read through the same authoritative reader
 * the report's highlights and the rest of the System & Products page use
 * (`parameter` → readPublishedParameter). For seat-dependent parameters that is
 * the established project-level result the publication already states: no seat
 * is chosen, nothing is averaged and nothing is recalculated. It is never an
 * independent rating of the product.
 *
 * A parameter the design does not state a level for (not applicable, or not yet
 * assessed) is left out rather than invented.
 */

import { parameter } from './adiHighlightStories';

/** The RP22 parameters each schedule role takes part in. P13 and P17 are shared by surrounds and overheads. */
export const ROLE_RP22_PARAMETERS = Object.freeze({
  lcr: [4, 12, 16],
  surrounds: [6, 13, 17],
  overheads: [10, 13, 17],
  subwoofers: [14, 18, 19, 20],
});

/**
 * @param {object|null} engineeringSummary the published engineering summary for the version
 * @param {string} roleKey a schedule row key
 * @returns {Array<{ id: number, label: string, level: string }>} stated results only, in fixed order
 */
export function rp22PerformanceFor(engineeringSummary, roleKey) {
  const ids = ROLE_RP22_PARAMETERS[String(roleKey || '').toLowerCase()] || [];
  return ids
    .map((id) => ({ id, row: parameter(engineeringSummary, id) }))
    .filter(({ row }) => row && row.level)
    .map(({ id, row }) => ({ id, label: `P${id}`, level: row.level }));
}

/** Every role's results, keyed by schedule row key. */
export function buildRp22Performance(engineeringSummary) {
  return Object.keys(ROLE_RP22_PARAMETERS).reduce((all, key) => {
    all[key] = rp22PerformanceFor(engineeringSummary, key);
    return all;
  }, {});
}