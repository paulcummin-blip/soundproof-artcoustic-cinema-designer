import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import {
  mergeBriefAdditions,
  applyExtractedDimensions,
  DIMENSION_FORM_KEYS,
} from '@/components/projects/create/briefPreparationMerge';

const CORRESPONDENCE_LIMIT = 60000;

const knownFromForm = (form) => {
  const out = {};
  for (const [field, key] of Object.entries(DIMENSION_FORM_KEYS)) {
    const n = Number(form[key]);
    out[field] = form[key] !== '' && Number.isFinite(n) && n > 0 ? n : null;
  }
  return out;
};

/**
 * "Create Brief with ADI". Preparing a brief sends the pasted text to ADI and
 * returns suggestions for the form; it creates no project, writes nothing to the
 * database and consumes no project credit. On any failure the entered text stays
 * exactly as it was.
 */
export function useBriefPreparation({ correspondence, summary, form, sources, onSummary, onFormPatch, onSources, onEvidence }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [prepared, setPrepared] = useState(false);

  const prepare = async () => {
    const text = correspondence.trim();
    if (!text || busy) return false;
    if (text.length > CORRESPONDENCE_LIMIT) {
      setError('This is more than ADI can read in one go. Split it into smaller parts, or write the brief manually.');
      return false;
    }
    setBusy(true);
    setError('');
    try {
      const res = (await base44.functions.invoke('manageClientBrief', {
        action: 'interpret',
        source: text,
        existing: summary,
        known_dimensions: knownFromForm(form),
      })).data;
      if (!res || typeof res.additions !== 'object') throw new Error('EMPTY');

      onSummary(mergeBriefAdditions(summary, res.additions));

      const applied = applyExtractedDimensions({ form, sources, dimensions: res.dimensions });
      const patch = { ...applied.formPatch };
      // Names are filled only where the dealer has not already typed one.
      if (!form.name?.trim() && res.identity?.project_name) patch.name = res.identity.project_name;
      if (!form.client_name?.trim() && res.identity?.client_name) patch.client_name = res.identity.client_name;
      if (!form.project_reference?.trim() && res.identity?.project_reference) patch.project_reference = res.identity.project_reference;
      if (Object.keys(patch).length) onFormPatch(patch);
      onSources(applied.sources);
      onEvidence((prev) => ({ ...prev, ...applied.evidence }));

      setResult({ ...res, appliedDimensions: applied.applied });
      setPrepared(true);
      return true;
    } catch {
      setError('ADI could not prepare the brief this time. Your correspondence is still here. Try again, or write the brief manually.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { busy, error, result, prepared, prepare, clearError: () => setError(''), markPrepared: () => setPrepared(true) };
}