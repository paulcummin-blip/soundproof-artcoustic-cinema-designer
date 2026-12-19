// LIBRARY-03A — the single entry point the library page uses to change library records.
// Every write is made by the administrator-only manageSpeakerLibrary function.

import { base44 } from "@/api/base44Client";
import { SPEC_FIELDS, specValues, normaliseMeta } from "../model/specificationFields";

export { SPEC_FIELDS };

export async function callLibrary(action, payload = {}) {
  try {
    const response = await base44.functions.invoke("manageSpeakerLibrary", { action, ...payload });
    return response?.data;
  } catch (error) {
    throw new Error(error?.response?.data?.error || error?.message || "The library could not complete that action.");
  }
}

const state = (s) => s?.library?.publication_state || null;

/** The draft, the published revisions (newest first) and any interrupted publication. */
export function readRevisions(allSpecs) {
  const specs = allSpecs || [];
  return {
    draft: specs.find((s) => state(s) === "draft") || null,
    publishing: specs.filter((s) => state(s) === "publishing"),
    published: specs
      .filter((s) => s.library?.revision_number && state(s) === "published")
      .sort((a, b) => b.library.revision_number - a.library.revision_number),
  };
}

/** The form's starting point: the open draft, otherwise the current approved specification. */
export function formFromSpec(spec) {
  const values = specValues(spec);
  const meta = normaliseMeta(spec?.library?.field_meta);
  const form = {};
  for (const prop of Object.keys(SPEC_FIELDS)) {
    form[prop] = {
      value: values[prop] === undefined ? "" : String(values[prop]),
      state: meta[prop]?.state || "value",
      source: meta[prop]?.source_reference || "",
    };
  }
  return form;
}

/** Only the fields the administrator actually changed, in the shape the server expects. */
export function buildPatch(form, base) {
  const values = {};
  const meta = {};
  for (const prop of Object.keys(SPEC_FIELDS)) {
    const now = form[prop];
    const was = base[prop];
    if (now.value === was.value && now.state === was.state && now.source === was.source) continue;
    meta[prop] = { state: now.state, source_reference: now.source };
    if (now.state === "value") values[prop] = now.value.trim() === "" ? null : now.value;
  }
  return { values, meta };
}

export const formatStamp = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)} · ${p(d.getHours())}:${p(d.getMinutes())}`;
};