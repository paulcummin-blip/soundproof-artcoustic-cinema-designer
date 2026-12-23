// territoryMeasurement.js
//
// ADI-INT-01A. The ONE authority that decides which measurement systems an
// account may use. Determined solely by the account's commercial territory,
// which the server resolves from the verified account record
// (resolveAccountAccess -> account.territory). It is never determined by
// application language, document language, browser language, device settings,
// IP address, physical location, a client-supplied territory or pricing currency.
//
// Metric is the engineering authority everywhere. Imperial is an input and
// presentation alternative, granted only to territories on the positive list
// below. An unresolved or unknown territory is metric only: imperial is never
// assumed and a territory is never silently granted.

export const METRIC = "metric";
export const IMPERIAL = "imperial";
export const METRIC_AND_IMPERIAL = "both";

const METRIC_ONLY = Object.freeze([METRIC]);
const METRIC_OR_IMPERIAL = Object.freeze([METRIC, IMPERIAL]);
const METRIC_DOCUMENT = Object.freeze([METRIC]);
const IMPERIAL_DOCUMENT = Object.freeze([METRIC, IMPERIAL, METRIC_AND_IMPERIAL]);

/**
 * POSITIVE LIST. A territory appears here only by explicit commercial approval,
 * and adding one is the single change needed to enable it everywhere.
 */
const IMPERIAL_AUTHORISED = new Set([
  "IN", // India — priority territory, January 2027 rollout
  "US", // United States
]);

/** Territories whose newly configured users default to imperial (explicitly approved only). */
const IMPERIAL_BY_DEFAULT = new Set([
  "US",
]);

/**
 * European territories, including non-EU European territories. Informational:
 * none of them is on the positive list, so all are metric only.
 */
const EUROPEAN = new Set([
  "UK", "GB", "IE", "DE", "FR", "ES", "IT", "NL", "BE", "LU", "AT", "CH",
  "DK", "SE", "NO", "FI", "IS", "PT", "PL", "CZ", "SK", "HU", "RO", "BG",
  "GR", "HR", "SI", "EE", "LV", "LT", "MT", "CY", "RS", "UA", "TR",
  "AD", "MC", "SM", "LI", "VA",
]);

/** Normalise a stored territory code; null when absent or not a code. */
export function normaliseTerritory(value) {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  if (!/^[A-Z]{2,3}$/.test(code)) return null;
  return code === "GB" ? "UK" : code;
}

export function isMeasurementSystem(value) {
  return value === METRIC || value === IMPERIAL;
}

export function isDocumentMeasurement(value) {
  return value === METRIC || value === IMPERIAL || value === METRIC_AND_IMPERIAL;
}

/**
 * The complete measurement policy for a territory. Every consumer reads this
 * one shape; nothing else decides what is available.
 */
export function measurementPolicy(territory) {
  const code = normaliseTerritory(territory);
  const imperial = Boolean(code) && IMPERIAL_AUTHORISED.has(code);
  return Object.freeze({
    territory: code,
    imperialAuthorised: imperial,
    european: Boolean(code) && EUROPEAN.has(code),
    systems: imperial ? METRIC_OR_IMPERIAL : METRIC_ONLY,
    default: imperial && IMPERIAL_BY_DEFAULT.has(code) ? IMPERIAL : METRIC,
    documentOptions: imperial ? IMPERIAL_DOCUMENT : METRIC_DOCUMENT,
  });
}

export function isImperialAuthorised(territory) {
  return measurementPolicy(territory).imperialAuthorised;
}

/** A stored personal system coerced to one this territory permits. */
export function permittedSystem(territory, value) {
  const policy = measurementPolicy(territory);
  if (!isMeasurementSystem(value)) return policy.default;
  return policy.systems.includes(value) ? value : policy.default;
}

/** A stored document measurement coerced to one this territory permits. */
export function permittedDocumentMeasurement(territory, value) {
  const policy = measurementPolicy(territory);
  if (!isDocumentMeasurement(value)) return METRIC;
  return policy.documentOptions.includes(value) ? value : METRIC;
}