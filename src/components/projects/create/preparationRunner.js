/**
 * preparationRunner.js — BRIEF-02A (dealer interface, pure)
 * ---------------------------------------------------------
 * The asynchronous "Create Brief with ADI" decision path.
 *
 * ADI answers some seconds after the request was sent. In those seconds the dealer
 * may type a project name, correct a measurement, edit the summary, close the
 * dialog or open a different one. The response is therefore applied against the
 * form AS IT IS WHEN THE ANSWER ARRIVES (never the copy captured at send time),
 * and a response that has been superseded or cancelled is discarded untouched.
 *
 * No React, no SDK: callers pass `invoke`, `getLatest` and the state sinks.
 */

import {
  mergeBriefAdditions,
  applyExtractedDimensions,
  DIMENSION_FORM_KEYS,
} from './briefPreparationMerge.js';

export const knownFromForm = (form) => {
  const out = {};
  for (const [field, key] of Object.entries(DIMENSION_FORM_KEYS)) {
    const n = Number(form?.[key]);
    out[field] = form?.[key] !== '' && form?.[key] != null && Number.isFinite(n) && n > 0 ? n : null;
  }
  return out;
};

/**
 * @param {object} deps
 * @param {(payload:object)=>Promise<object>} deps.invoke  calls manageClientBrief
 * @param {()=>{summary:object, form:object, sources:object}} deps.getLatest  current form state
 * @param {{summary:Function, formPatch:Function, sources:Function, evidence:Function}} deps.sinks
 */
export function createPreparationRunner({ invoke, getLatest, sinks }) {
  let generation = 0;
  return {
    /** Anything still in flight is discarded when it arrives (dialog closed or reopened). */
    cancel() { generation += 1; },

    /** @returns {Promise<{status:'DONE'|'FAILED'|'STALE', result?:object}>} */
    async prepare(text) {
      const mine = ++generation;
      const sent = getLatest();
      let res;
      try {
        res = await invoke({
          action: 'interpret',
          source: text,
          existing: sent.summary,
          known_dimensions: knownFromForm(sent.form),
        });
        if (!res || typeof res.additions !== 'object') throw new Error('EMPTY');
      } catch {
        return { status: mine === generation ? 'FAILED' : 'STALE' };
      }
      if (mine !== generation) return { status: 'STALE' };

      // Everything below uses what the dealer has NOW.
      const now = getLatest();
      sinks.summary((current) => mergeBriefAdditions(current, res.additions));

      const applied = applyExtractedDimensions({ form: now.form, sources: now.sources, dimensions: res.dimensions });
      const patch = { ...applied.formPatch };
      // Names are filled only where the dealer has not typed one, including while ADI was reading.
      if (!now.form?.name?.trim() && res.identity?.project_name) patch.name = res.identity.project_name;
      if (!now.form?.client_name?.trim() && res.identity?.client_name) patch.client_name = res.identity.client_name;
      if (!now.form?.project_reference?.trim() && res.identity?.project_reference) patch.project_reference = res.identity.project_reference;
      if (Object.keys(patch).length) sinks.formPatch(patch);
      sinks.sources(applied.sources);
      sinks.evidence((prev) => ({ ...prev, ...applied.evidence }));
      return { status: 'DONE', result: { ...res, appliedDimensions: applied.applied } };
    },
  };
}