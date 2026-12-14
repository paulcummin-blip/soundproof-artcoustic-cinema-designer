// speakerDbComparisonCandidates.js
// ---------------------------------------------------------------------------
// The candidate list behind "Add speaker" on RP22 Speaker Capability — built
// from explicitly imported Excel records and published Speaker Database rows.
// Untouched legacy rows remain excluded; re-uploaded sheets are authoritative.
//
// Two sources, one list, one grading path:
//   1. Comparison-library rows PUBLISHED from the Speaker Database (readable by
//      every user — the frozen approval snapshot).
//   2. Speaker Database products not published yet — Draft, Awaiting Review or
//      Approved — shown to master admins only (SpeakerProduct /
//      SpeakerSpecification are admin-read), clearly labelled by status.
//
// Every candidate is mapped with the SAME buildComparisonRow and normalised with
// the SAME normalizeCompetitor the RP22 engine consumes, so the option list and
// the selected-row grade can never disagree. Nothing is invented and nothing is
// upgraded: an assumption can only ever hold a figure at C or below.
//
//   A  Manufacturer-measured capability  → normal P12/P13 pills
//   B  Calculated from published data    → pills labelled "Calculated"
//   C  ADI estimate from partial data    → pills labelled "ADI estimate"
//   D  Insufficient published data       → no grade is produced
//
// The label on each row states the PROVENANCE of the graded SPL figure
// (Manufacturer Measured / Manufacturer Calculated / Manufacturer Published
// (unstated) / Sound Proof Estimate), so a manufacturer-calculated figure can
// never read as published measured capability.
// ---------------------------------------------------------------------------

import { base44 } from "@/api/base44Client";
import { buildComparisonRow } from "@/components/admin/speaker-db/model-first/rp22ComparisonPublish.js";
import { normalizeCompetitor } from "@/components/utils/spl/competitorNormalization";
import { ASSUMED_SENSITIVITY_BASIS, applySensitivityBasisAssumption } from "@/components/utils/spl/sensitivityBasisAssumption";
import { installedSpaceAssumptionForRow } from "@/components/utils/spl/installedSpaceAssumption";
import { PEAK_ASSUMPTION_LABEL } from "@/components/utils/spl/peakPowerAssumption";
import { competitorIdentityKey } from "@/components/utils/spl/manufacturerIdentity";
import { selectComparisonLibraryRows } from "./competitorSpreadsheetImport.js";
import { classifyDataAdequacy } from "@/components/spl/dataAdequacyClassification.js";
import {
  documentTypeLabel,
  evidenceBadgeLabel,
  evidenceLabel,
  evidenceStatement,
  isTrustedEvidence,
} from "@/components/admin/speaker-db/secondaryEvidence/secondaryEvidencePolicy.js";
import { trustedSourceLine } from "@/components/utils/spl/trustedSecondarySources.js";
import {
  ADI_ESTIMATE_STATEMENT,
  CROSSOVER_ASSUMPTION,
  COMPARISON_PARITY_STATEMENT,
} from "@/components/utils/spl/comparisonAssumptions.js";

export const COMPARISON_CLASSES = {
  A: {
    confidence: "A",
    label: "Comparable",
    badgeLabel: "Comparable",
    basis: "Published",
    pill: null,
    tone: "#213428",
    meaning: "Published measured capability with a stated basis — graded normally.",
  },
  B: {
    confidence: "B",
    label: "Calculated from published data",
    badgeLabel: "Calculated",
    basis: "Calculated",
    pill: "Calculated",
    tone: "#2C5AA0",
    meaning: "Calculated capability — either a manufacturer-calculated SPL figure or one derived from the manufacturer's published sensitivity, impedance and power authority.",
  },
  C: {
    confidence: "C",
    label: "ADI estimate from partial data",
    badgeLabel: "ADI estimate",
    basis: "ADI estimate",
    pill: "ADI estimate",
    tone: "#9A6E00",
    meaning: "ADI estimate based on available manufacturer data — partial published data only.",
  },
  D: {
    confidence: "D",
    label: "Insufficient published data",
    badgeLabel: "Insufficient",
    basis: "Insufficient",
    pill: "Insufficient data",
    tone: "#B23A3A",
    meaning: "Not enough published data for a defensible P12/P13 estimate — no grade is produced.",
  },
};

// The comparison assumptions (ADI estimate statement, 100 Hz crossover
// convention, parity statement) live in utils/spl/comparisonAssumptions.js —
// pure constants with no SDK import, so tests and every surface that states
// the assumptions import the same values. Re-exported here so existing
// importers of this module are unaffected.
export {
  ADI_ESTIMATE_STATEMENT,
  CROSSOVER_ASSUMPTION,
  COMPARISON_PARITY_STATEMENT,
};

// Controlled assumptions — each one is stated wherever the comparison is shown.
// The installed-speaker normalisation assumption lives in
// utils/spl/installedSpaceAssumption.js so candidate review, the Speaker Database
// review list and this comparison panel all state the same thing at confidence C.

const hasValue = (value) => value !== null && value !== undefined && String(value).trim() !== "";

// The ADI sensitivity-basis treatment lives in
// utils/spl/sensitivityBasisAssumption.js so the Speaker Database readiness list
// applies exactly the same rule.

/**
 * Classify one comparison row (the mapped shape the RP22 engine consumes).
 * @returns {object} { record, classKey, assumptions, eligible }
 */
export function classifyComparisonRow(row) {
  const { row: assumptionRow, assumed: assumedSensitivityBasis } = applySensitivityBasisAssumption(row);
  const record = normalizeCompetitor(assumptionRow);

  const assumptions = [CROSSOVER_ASSUMPTION];
  if (assumedSensitivityBasis) assumptions.push(ASSUMED_SENSITIVITY_BASIS);
  const spaceAssumption = installedSpaceAssumptionForRow(record);
  if (spaceAssumption.applied) assumptions.push(spaceAssumption.note);
  // The peak-to-continuous assumption is a controlled assumption and must be
  // stated alongside the others, so the info panel shows it explicitly.
  if (record.provisional_peak_assumed === true) assumptions.push(PEAK_ASSUMPTION_LABEL);

  const eligible = record.p12_p13_eligible === true;
  const gradedFromPublished = record.halfspace_published_max_continuous_spl_db_1m != null;

  let confidence = eligible ? record.data_confidence : "INSUFFICIENT";
  // A capability that rests on a treated basis is an estimate — never A or B.
  if (eligible && assumedSensitivityBasis && !gradedFromPublished) confidence = "C";
  // A provisional peak-to-continuous estimate is always C (ADI estimate).
  if (eligible && record.provisional_peak_assumed === true) confidence = "C";

  const classKey = confidence === "A" || confidence === "B" || confidence === "C" ? confidence : "D";
  return { record, classKey, assumptions, eligible };
}

function valuesUsedText(record) {
  const impedance = record.sensitivity_impedance_used_ohm ?? record.rated_impedance_ohm;
  return [
    hasValue(record.sensitivity_value_db)
      ? `Sensitivity ${record.sensitivity_value_db} dB @ ${record.sensitivity_reference || "basis unstated"}`
      : null,
    hasValue(impedance) ? `Impedance ${impedance} Ω` : null,
    hasValue(record.published_max_continuous_spl_db_1m)
      ? `Published max continuous SPL ${record.published_max_continuous_spl_db_1m} dB`
      : null,
    record.power_authority_w != null
      ? `Power authority ${record.power_authority_w} W (${record.power_authority || "unstated"})`
      : null,
  ].filter(Boolean).join(" · ") || "No usable published values";
}

/**
 * Build one selectable comparison candidate.
 * @param {object} params { row, id, productId, specificationId, approvalStatus,
 *   published, priceRecordId, sourceLabel, product }
 */
export function buildCandidate({
  row,
  id,
  productId = null,
  specificationId = null,
  approvalStatus = "",
  published = false,
  priceRecordId = null,
  sourceLabel = "Speaker Database",
  product = null,
}) {
  const { record, classKey, assumptions, eligible } = classifyComparisonRow(row);
  const klass = COMPARISON_CLASSES[classKey];
  const candidateId = id || `speakerdb:${productId || specificationId || record.model}`;
  const withId = { ...record, id: candidateId };
  const statusLabel = published ? "Published" : (approvalStatus || "Draft");
  const manufacturer = withId.manufacturer || product?.manufacturer_name || "";
  const model = withId.model || product?.model || "";

  // Admin-approved secondary evidence: the numbers are usable for comparison but
  // the badge must say so, and never as published measured manufacturer evidence.
  const secondary = withId.evidence_source === "secondary" || withId.secondary_evidence
    ? (withId.secondary_evidence || {})
    : null;
  const secondaryCapped = Boolean(secondary) && secondary.is_official !== true;
  const trustedSecondary = secondaryCapped && isTrustedEvidence(secondary);
  // ONE data-adequacy vocabulary everywhere: FULL DATA / GOOD DATA / INCOMPLETE
  // DATA, classified by the same authority the admin Manage Competitor
  // Speakers table and the readiness list use. The badge can never disagree
  // with the admin table again.
  const adequacy = classifyDataAdequacy(record);
  const badgeLabel = adequacy.label;
  // The basis label states where the graded SPL figure came from. An approved
  // secondary document keeps its own wording; otherwise the row carries the
  // provenance the normalizer resolved for the figure.
  const provenanceLabel = eligible ? String(record.spl_evidence_label || "").trim() : "";
  const basisLabel = secondaryCapped
    ? (secondary.basis || klass.basis)
    : (provenanceLabel || klass.basis);
  const evidenceSourceLine = trustedSecondary ? trustedSourceLine(secondary.host || secondary.url) : "";

  return {
    id: candidateId,
    record: withId,
    manufacturer,
    model,
    productId,
    specificationId,
    // The comparison row that holds this speaker's retail price, or null when no
    // price has ever been set for it. Prices are presentation only: this is never
    // read by the SPL engine or by any grade.
    priceRecordId,
    classKey,
    confidence: klass.confidence,
    label: klass.label,
    badgeLabel,
    adequacy,
    adequacyKey: adequacy.key,
    basisLabel,
    splEvidenceSource: record.spl_evidence_source || "",
    splEvidenceLabel: record.spl_evidence_label || "",
    splEvidenceStatement: record.spl_evidence_statement || "",
    pillLabel: adequacy.key === "INCOMPLETE" ? "LIMITED DATA" : null,
    tone: klass.tone,
    meaning: klass.meaning,
    statusLabel,
    published,
    publicationState: published ? 'published' : 'draft',
    sourceLabel,
    assumptions,
    valuesUsed: valuesUsedText(withId),
    comparable: eligible && classKey !== "D",
    parityNote: COMPARISON_PARITY_STATEMENT,
    adiStatement: classKey === "C" && !secondaryCapped ? ADI_ESTIMATE_STATEMENT : null,
    secondaryEvidence: secondaryCapped
      ? {
        ...secondary,
        trusted: trustedSecondary,
        evidence_label: evidenceLabel(secondary),
        source_line: evidenceSourceLine,
        document_type_label: documentTypeLabel(secondary.document_type),
      }
      : null,
    secondaryStatement: secondaryCapped ? evidenceStatement(secondary) : null,
    sourceUrl: withId.source_url || product?.official_product_url || "",
    datasheetUrl: withId.datasheet_url || product?.official_pdf_url || "",
    // Manufacturer · model only. The evidence-quality label belongs on the
    // selected row (badgeLabel) and is never repeated in the dropdown.
    optionLabel: `${manufacturer} · ${model}`,
  };
}

/**
 * Manufacturer A–Z, then model A–Z within each manufacturer. The list order is
 * deterministic — every load renders the same sequence — so the dropdown reads
 * as an alphabetical reference rather than by evidence status. Evidence quality
 * is unchanged and is still shown on the selected row's own quality label.
 */
export function sortComparisonCandidates(candidates) {
  // Locale-pinned so the order is identical on every machine and every load.
  const compare = (a, b) => String(a || "").localeCompare(String(b || ""), "en", { sensitivity: "base" });
  // Models use natural alphanumeric order (SCL-2, SCL-2XL, SCL-9XL, SCL-10), so
  // digit runs compare by value rather than character by character.
  const compareModel = (a, b) => String(a || "").localeCompare(String(b || ""), "en", { sensitivity: "base", numeric: true });
  return [...candidates].sort((a, b) =>
    compare(a.manufacturer, b.manufacturer)
    || compareModel(a.model, b.model)
    || compare(a.id, b.id));
}

/**
 * Every comparison candidate available for the "Add speaker" list.
 * @param {object} params { includeUnpublished } include Speaker Database products
 *   that are not published yet — master admin only (admin-read entities).
 */
export async function loadComparisonCandidates({ includeUnpublished = false } = {}) {
  const rows = await base44.entities.CompetitorSpeaker.list("manufacturer", 500);
  const live = (rows || []).filter((r) => r.active !== false);
  // Explicitly imported Excel rows and approved database snapshots share the
  // same candidate builder and grader. An Excel row wins a matching identity.
  const publishedRows = selectComparisonLibraryRows(live);

  // Every candidate is resolved to the exact row that holds its price, so the
  // price list and the selection list cannot drift apart. A published row is its
  // own price record; a Speaker Database product that is not published yet is
  // resolved to the price row already held for its identity, and reports none
  // when no price has ever been set for it.
  const priceRowByProductId = new Map();
  const priceRowByIdentity = new Map();
  const holdsPrice = (row) => row?.retail_price_inc_vat !== null
    && row?.retail_price_inc_vat !== undefined
    && String(row.retail_price_inc_vat).trim() !== "";

  for (const row of rows || []) {
    if (row.source_product_id && !priceRowByProductId.has(row.source_product_id)) {
      priceRowByProductId.set(row.source_product_id, row);
    }
    if (row.active === false) continue;
    const key = competitorIdentityKey(row);
    if (!key) continue;
    const held = priceRowByIdentity.get(key);
    if (!held || (holdsPrice(row) && !holdsPrice(held))) priceRowByIdentity.set(key, row);
  }

  const priceRowForProduct = (product) => {
    if (!product) return null;
    return priceRowByProductId.get(product.id)
      || priceRowByIdentity.get(competitorIdentityKey({
        manufacturer: product.manufacturer_name,
        model: product.model,
      }))
      || null;
  };

  const candidates = publishedRows.map((row) => buildCandidate({
    row,
    id: row.id,
    productId: row.source_product_id || null,
    specificationId: row.source_specification_id || null,
    approvalStatus: row.approval_status || "Approved",
    published: true,
    priceRecordId: row.id,
    sourceLabel: row.publish_source === "spreadsheet" ? "Excel import" : "Speaker Database · published",
  }));

  if (!includeUnpublished) return sortComparisonCandidates(candidates);

  const [products, specs] = await Promise.all([
    base44.entities.SpeakerProduct.list("model", 500),
    base44.entities.SpeakerSpecification.list("-created_date", 500),
  ]);
  const specList = specs || [];
  const specById = new Map(specList.map((s) => [s.id, s]));
  const publishedProductIds = new Set(publishedRows.map((r) => r.source_product_id).filter(Boolean));
  const publishedKeys = new Set(publishedRows.map((r) => competitorIdentityKey(r)));

  for (const product of products || []) {
    if (publishedProductIds.has(product.id)) continue;
    if (publishedKeys.has(competitorIdentityKey({ manufacturer: product.manufacturer_name, model: product.model }))) continue;

    const specification = specById.get(product.current_specification_id)
      || specList.find((s) => s.product_id === product.id && s.is_current)
      || specList.find((s) => s.product_id === product.id)
      || null;
    // Mapped exactly as the publish path maps it; the candidate is not persisted,
    // so it is not marked published. A price already held for this speaker is
    // carried onto the candidate, so a price set before the speaker was published
    // still reads against it.
    const priceRow = priceRowForProduct(product);
    const row = specification
      ? { ...buildComparisonRow({ product, specification, manufacturerName: product.manufacturer_name }), published: false }
      : { manufacturer: product.manufacturer_name || "", model: product.model || "" };
    if (priceRow) row.retail_price_inc_vat = priceRow.retail_price_inc_vat ?? null;

    candidates.push(buildCandidate({
      row,
      id: `speakerdb:${product.id}`,
      productId: product.id,
      specificationId: specification?.id || null,
      approvalStatus: specification?.approval_status || "Draft",
      published: false,
      priceRecordId: priceRow?.id || null,
      sourceLabel: `Speaker Database · ${specification?.approval_status || "Draft"} (admin only)`,
      product,
    }));
  }

  return sortComparisonCandidates(candidates);
}