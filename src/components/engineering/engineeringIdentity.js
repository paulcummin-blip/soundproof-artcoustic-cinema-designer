/**
 * engineeringIdentity
 * -------------------
 * The two durable identities stamped into a publication's existing provenance
 * object, so an unchanged saved design is recognised across browsers, sessions
 * and editing-authority transitions without any browser state.
 *
 *  - engineering_inputs_fingerprint: the EXISTING engineering fingerprint logic
 *    with the frozen report-facts block switched off. It hashes only the facts
 *    that feed the acoustic assessment. Derived placement noise (millimetre
 *    drift in auto-placed speakers) and presentation values never enter it.
 *  - report_facts_fingerprint: the identity and commercial facts that Technical
 *    Reports, Speaker Design and Client Proposals print from the frozen copy
 *    (project identity, pricing, room elements, layout). Derived placed-speaker
 *    coordinates are deliberately excluded.
 *
 * Neither changes the publication key, the engineering fingerprint or any
 * calculation. Pure: no React, no network.
 */

import {
  computeEngineeringFingerprint,
  fingerprint64,
} from '@/components/proposal/engineeringAuthority/engineeringFingerprint';

export const REPORT_FACTS_FINGERPRINT_VERSION = 1;

const text = (value) => {
  if (value == null) return null;
  const s = String(value).trim();
  return s && s !== '—' && s !== '-' ? s : null;
};

function roundDeep(value, decimals = 3) {
  if (value == null) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const f = 10 ** decimals;
    return Math.round(value * f) / f;
  }
  if (Array.isArray(value)) return value.map((item) => roundDeep(item, decimals));
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, roundDeep(v, decimals)]));
  }
  return value;
}

/** The engineering inputs only: the existing fingerprint without the frozen report facts. */
export function computeEngineeringInputsFingerprint(designState, versions = {}) {
  if (!designState) return null;
  const { publicationContractVersion, bassFingerprint, ...stamps } = versions || {};
  return computeEngineeringFingerprint(designState, stamps);
}

/**
 * Projector geometry the reports print. The projector is a room element of
 * type 'projector' carrying the saved lens centre (y_lens_m / x_lens_m /
 * z_lens_m) and cabinet depth (body_depth_m). It is display-only and never
 * feeds the acoustic calculation, so it belongs in the REPORT facts (not the
 * engineering inputs), and a projector move is a report-facts change that
 * refreshes the publication through the same-key compatibility path.
 *
 * roomElements already carries the projector in the layout block below; this
 * explicit extraction keeps projector geometry represented in report facts
 * unambiguously, surviving any future room-element shape change.
 */
function projectorFacts(roomElements) {
  if (!Array.isArray(roomElements)) return null;
  const projector = roomElements.find((el) => el && el.type === 'projector');
  if (!projector) return null;
  return {
    y_lens_m: roundDeep(projector.y_lens_m, 3),
    x_lens_m: roundDeep(projector.x_lens_m, 3),
    z_lens_m: roundDeep(projector.z_lens_m, 3),
    body_depth_m: roundDeep(projector.body_depth_m, 3),
  };
}

/** Pricing as the reports consume it. Null when the price calculation is absent. */
function pricingFacts(priceData) {
  if (!priceData || typeof priceData !== 'object') return null;
  return {
    baseTotal: roundDeep(priceData.baseTotal, 2),
    finalTotal: roundDeep(priceData.displayTotal ?? priceData.finalTotal, 2),
    difficultyMultiplier: roundDeep(priceData.difficultyMultiplier, 4),
    incompletePriceCount: roundDeep(priceData.incompletePriceCount ?? 0, 0),
    priceMode: text(priceData.priceMode),
    territoryCode: text(priceData.territoryCode),
    currency: text(priceData.currency),
    priceListAvailable: priceData.priceListAvailable === true,
    breakdown: roundDeep(priceData.breakdown ?? [], 2),
    // Absent for the UK, so existing report identities are unchanged.
    ...(priceData.internationalPricing ? { tax: [priceData.internationalPricing.tax_treatment, priceData.internationalPricing.tax_label, priceData.internationalPricing.tax_rate] } : {}),
  };
}

/**
 * Stable presentation/commercial identity of the facts the reports freeze.
 * `designState` is the publication design state; `priceData` is the settled
 * price calculation frozen into the same snapshot.
 */
export function computeReportFactsFingerprint(designState, priceData) {
  if (!designState) return null;
  const canonical = {
    v: REPORT_FACTS_FINGERPRINT_VERSION,
    identity: {
      name: text(designState.name),
      clientName: text(designState.clientName),
      projectReference: text(designState.projectReference),
      versionName: text(designState.versionName),
    },
    commercial: {
      priceMode: text(designState.priceMode),
      showPrices: designState.showPrices === true,
      difficultyMultiplier: roundDeep(designState.difficultyMultiplier, 4),
      manualExtras: roundDeep(designState.manualExtras ?? [], 2),
      pricing: pricingFacts(priceData),
    },
    layout: {
      dolbyLayout: text(designState.dolbyLayout),
      viewingPriority: text(designState.viewingPriority),
      roomElements: roundDeep(designState.roomElements ?? [], 3),
      projector: projectorFacts(designState.roomElements),
    },
  };
  return `rpt:v${REPORT_FACTS_FINGERPRINT_VERSION}:${fingerprint64(canonical)}`;
}

/**
 * Whether the facts are fully loaded. A comparison made before project identity
 * or pricing has settled would read temporary defaults as a change.
 */
export function reportFactsHydrated({ identityLoaded, designState, priceData }) {
  return identityLoaded === true
    && !!text(designState?.name) && designState?.name !== 'Untitled Room'
    && !!text(designState?.versionName)
    && !!priceData && typeof priceData === 'object'
    && priceData.priceMapLoading !== true;
}