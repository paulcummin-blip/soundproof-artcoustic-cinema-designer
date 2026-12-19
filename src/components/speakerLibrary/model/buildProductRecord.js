// LIBRARY-02 — assembles one product's complete library record from the existing sources.
// Read-only: nothing here writes to, replaces or reconciles any source.

import { crossoverLimitsForModel } from "@/components/room/bass/crossoverAuthority";
import { gatherProductSources, matchDatabase } from "./catalogue";
import { FIELDS } from "./fields";
import { resolveFieldStatus, fieldEvidence } from "./candidates";
import { buildEngineeringValues } from "./engineeringValues";
import { buildDatasets } from "./datasets";

function evaluateFields(ctx) {
  return FIELDS.map((field) => {
    const candidates = field.get(ctx).flat().filter(Boolean);
    return {
      id: field.id,
      label: field.label,
      unit: field.unit,
      group: field.group,
      reason: field.reason || null,
      status: resolveFieldStatus(candidates, { descriptive: Boolean(field.descriptive) }),
      evidence: fieldEvidence(candidates),
      candidates,
    };
  });
}

function summarise(specifications, datasets) {
  const count = (status) => specifications.filter((f) => f.status === status).length;
  return {
    fields: specifications.length,
    missing: count("missing"),
    conflicting: count("conflicting"),
    role_specific: count("role_specific"),
    available: specifications.filter((f) => f.status !== "missing").length,
    unverified: specifications.filter((f) => f.status !== "missing" && f.evidence !== "manufacturer").length,
    datasets_available: datasets.filter((d) => d.availability === "available").length,
    datasets_measured: datasets.filter((d) => d.availability === "available" && d.evidence === "measured").length,
    datasets_unavailable: datasets.filter((d) => d.availability !== "available").length,
  };
}

export function buildProductRecord(product, sources, dbData) {
  const database = matchDatabase(product, dbData);
  const ctx = {
    variants: product.variants,
    ...gatherProductSources(product, sources),
    spec: database.spec,
    crossoverLimits: product.isSubwoofer ? null : crossoverLimitsForModel(product.key),
  };
  const specifications = evaluateFields(ctx);
  const engineering = buildEngineeringValues(product, ctx, sources);
  const datasets = buildDatasets(product, ctx);
  return {
    product,
    database,
    specifications,
    engineering,
    datasets,
    completeness: summarise(specifications, datasets),
  };
}