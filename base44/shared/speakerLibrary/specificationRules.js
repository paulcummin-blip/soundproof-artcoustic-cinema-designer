// LIBRARY-03A — the rules for editing and revising a loudspeaker specification in the
// Speaker Data Library. Pure functions only: no entity access, no engineering calculation.
// The server (manageSpeakerLibrary) is the authority; the library page carries a mirror of
// the field table in src/components/speakerLibrary/model/specificationFields.js and a test
// asserts the two agree.

export const SENSITIVITY_BASES = ['1W/1m', '2.83V/1m', 'unknown'];
export const SPL_BASES = ['AES', 'IEC', 'continuous', 'peak', 'manufacturer unspecified', 'calculated', 'unknown'];
export const SPACES = ['free-space', 'half-space', 'in-room', 'unspecified'];

const num = (label, unit, min, max, sensitive = true) => ({ label, type: 'number', unit, min, max, sensitive });
const text = (label, sensitive = false) => ({ label, type: 'string', unit: '', sensitive });
// 'unknown' and 'unspecified' are the stored defaults for "not stated", never a chosen value:
// a field is marked Unknown or Not applicable through its state instead.
export const NOT_STATED = ['unknown', 'unspecified'];
const choice = (label, values, sensitive = true) => ({ label, type: 'enum', unit: '', values: values.filter((v) => !NOT_STATED.includes(v)), sensitive });

// The coverage-design essentials: dimensions, dispersion, sensitivity and its reference
// conditions, SPL, power, impedance and frequency range. Sensitive fields (everything that
// states performance) ask for a confirmation when published.
export const SPEC_FIELDS = {
  width_mm: num('Width', 'mm', 10, 5000, false),
  height_mm: num('Height', 'mm', 10, 5000, false),
  depth_mm: num('Depth', 'mm', 10, 5000, false),
  weight_kg: num('Weight', 'kg', 0.1, 500, false),
  cabinet_type: text('Enclosure'),
  mounting_type: text('Mounting'),
  sensitivity_db: num('Sensitivity', 'dB', 70, 110),
  sensitivity_basis: choice('Sensitivity reference', SENSITIVITY_BASES),
  sensitivity_band_conditions: text('Sensitivity conditions', true),
  nominal_impedance_ohm: num('Nominal impedance', 'Ω', 1, 32),
  minimum_impedance_ohm: num('Minimum impedance', 'Ω', 0.5, 32),
  power_handling_continuous_w: num('Power handling (continuous / rated)', 'W', 1, 10000),
  power_handling_peak_w: num('Power handling (peak)', 'W', 1, 20000),
  frequency_response_low_hz: num('Frequency range, low limit', 'Hz', 5, 1000),
  frequency_response_high_hz: num('Frequency range, high limit', 'Hz', 500, 100000),
  usable_lf_minus6db_hz: num('Usable low-frequency limit (−6 dB)', 'Hz', 5, 1000),
  horizontal_dispersion_deg: num('Nominal horizontal coverage', '°', 1, 360),
  vertical_dispersion_deg: num('Nominal vertical coverage', '°', 1, 360),
  max_continuous_spl_db: num('Maximum continuous SPL', 'dB', 70, 160),
  max_peak_spl_db: num('Maximum peak SPL', 'dB', 70, 170),
  max_spl_basis: choice('Maximum SPL basis', SPL_BASES),
  max_spl_test_conditions: text('Maximum SPL conditions', true),
  measurement_space: choice('SPL measurement space', SPACES),
};

export const STATES = ['value', 'unknown', 'not_applicable'];
export const MAX_SOURCE_LENGTH = 500;
export const MAX_REASON_LENGTH = 1000;

const isBlank = (v) => v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v));

export function valuesEqual(a, b) {
  if (isBlank(a) && isBlank(b)) return true;
  if (isBlank(a) || isBlank(b)) return false;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

/** Validates one raw value for one field. Returns { value } or { error }. */
export function parseValue(prop, raw) {
  const def = SPEC_FIELDS[prop];
  if (!def) return { error: `${prop} is not an editable specification field.` };
  if (def.type === 'number') {
    const n = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(/,/g, ''));
    if (!Number.isFinite(n)) return { error: `${def.label} must be a number.` };
    if (n < def.min || n > def.max) return { error: `${def.label} must be between ${def.min} and ${def.max} ${def.unit}.` };
    return { value: n };
  }
  const s = String(raw ?? '').trim();
  if (!s) return { error: `${def.label} cannot be empty. Use Unknown or Not applicable to leave it without a value.` };
  if (def.type === 'enum') {
    const match = def.values.find((v) => v.toLowerCase() === s.toLowerCase());
    return match ? { value: match } : { error: `${def.label} must be one of: ${def.values.join(', ')}.` };
  }
  if (s.length > 200) return { error: `${def.label} is too long.` };
  return { value: s };
}

/** The stored specification values for the editable fields only. */
export function specValues(spec) {
  const out = {};
  for (const prop of Object.keys(SPEC_FIELDS)) {
    const v = spec?.[prop];
    if (!isBlank(v) && !(SPEC_FIELDS[prop].type === 'enum' && NOT_STATED.includes(String(v)))) out[prop] = v;
  }
  return out;
}

const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

function sanitizeResolution(r) {
  if (!r || typeof r !== 'object') return null;
  const dispositions = {};
  for (const [k, v] of Object.entries(r.runtime_dispositions || {})) {
    if (v === 'intentional_override' || v === 'outstanding') dispositions[String(k).slice(0, 80)] = v;
  }
  return {
    selected_from: r.selected_from === 'new' ? 'new' : 'existing',
    selected_source: clip(r.selected_source, 80) || null,
    selected_value: r.selected_value ?? null,
    candidates: (Array.isArray(r.candidates) ? r.candidates : []).slice(0, 30).map((c) => ({
      source: clip(c?.source, 80), label: clip(c?.label, 120), variant: clip(c?.variant, 80) || null, value: c?.value ?? null,
    })),
    source_reference: clip(r.source_reference, MAX_SOURCE_LENGTH),
    reason: clip(r.reason, MAX_REASON_LENGTH),
    runtime_dispositions: dispositions,
    resolved_by: clip(r.resolved_by, 120) || null,
    resolved_at: clip(r.resolved_at, 40) || null,
  };
}

export function normaliseMeta(m) {
  const meta = {};
  for (const [prop, raw] of Object.entries(m || {})) {
    if (!SPEC_FIELDS[prop] || !raw || typeof raw !== 'object') continue;
    meta[prop] = {
      state: STATES.includes(raw.state) ? raw.state : 'value',
      source_reference: clip(raw.source_reference, MAX_SOURCE_LENGTH),
      verified: raw.verified === true,
      resolution: sanitizeResolution(raw.resolution),
    };
  }
  return meta;
}

/**
 * Applies a patch to a base { values, meta }. A patch value of null clears the value.
 * Choosing Unknown or Not applicable clears the value and records the state.
 */
export function applyPatch(base, patch, { editor, at } = {}) {
  const values = { ...(base.values || {}) };
  const meta = JSON.parse(JSON.stringify(normaliseMeta(base.meta)));
  const errors = [];
  const patchValues = patch?.values || {};
  const patchMeta = patch?.meta || {};
  for (const prop of new Set([...Object.keys(patchValues), ...Object.keys(patchMeta)])) {
    if (!SPEC_FIELDS[prop]) { errors.push(`${prop} is not an editable specification field.`); continue; }
    const incoming = patchMeta[prop] ? normaliseMeta({ [prop]: patchMeta[prop] })[prop] : null;
    const current = meta[prop] || { state: 'value', source_reference: '', verified: false, resolution: null };
    const next = { ...current, ...(incoming || {}) };
    if (incoming?.resolution) next.resolution = { ...incoming.resolution, resolved_by: editor || incoming.resolution.resolved_by, resolved_at: at || incoming.resolution.resolved_at };
    if (next.state !== 'value') {
      delete values[prop];
      next.verified = false;
    } else if (prop in patchValues) {
      if (isBlank(patchValues[prop])) delete values[prop];
      else {
        const parsed = parseValue(prop, patchValues[prop]);
        if (parsed.error) { errors.push(parsed.error); continue; }
        values[prop] = parsed.value;
      }
    }
    if (next.state === 'value' && isBlank(values[prop]) && !next.resolution) {
      if (!incoming?.state || incoming.state === 'value') { delete meta[prop]; continue; }
    }
    meta[prop] = next;
  }
  return { values, meta, errors };
}

const stateOf = (revision, prop) => {
  if (!isBlank(revision.values[prop])) return 'value';
  return revision.meta?.[prop]?.state && revision.meta[prop].state !== 'value' ? revision.meta[prop].state : 'missing';
};

/** The changes between two { values, meta } revisions, field by field. */
export function diffRevisions(parent, next, { defaultSource = '' } = {}) {
  const entries = [];
  for (const prop of Object.keys(SPEC_FIELDS)) {
    const def = SPEC_FIELDS[prop];
    const prevMeta = parent.meta?.[prop] || {};
    const nextMeta = next.meta?.[prop] || {};
    const valueChanged = !valuesEqual(parent.values[prop], next.values[prop]);
    const stateChanged = stateOf(parent, prop) !== stateOf(next, prop);
    const verificationChanged = (prevMeta.verified === true) !== (nextMeta.verified === true);
    const resolutionChanged = Boolean(nextMeta.resolution) && nextMeta.resolution?.resolved_at !== prevMeta.resolution?.resolved_at;
    if (!valueChanged && !stateChanged && !verificationChanged && !resolutionChanged) continue;
    entries.push({
      field: prop,
      label: def.label,
      unit: def.unit,
      sensitive: def.sensitive,
      kind: valueChanged || stateChanged ? 'value' : resolutionChanged ? 'resolution' : 'verification',
      previous_value: parent.values[prop] ?? null,
      new_value: next.values[prop] ?? null,
      previous_state: stateOf(parent, prop),
      new_state: stateOf(next, prop),
      source_reference: nextMeta.source_reference || defaultSource || '',
      verification: nextMeta.verified === true ? 'verified' : 'unverified',
      resolution: nextMeta.resolution || null,
    });
  }
  return entries;
}

/** Why a revision cannot be published yet. An empty list means it can. */
export function publishErrors(entries, { reason, confirmSensitive }) {
  const errors = [];
  if (!entries.length) return ['There are no changes to publish.'];
  if (!clip(reason, MAX_REASON_LENGTH)) errors.push('Enter the reason for the change.');
  const unsourced = entries.filter((e) => e.kind === 'value' && e.new_state === 'value' && !e.source_reference);
  if (unsourced.length) errors.push(`Add a source reference for: ${unsourced.map((e) => e.label).join(', ')}.`);
  const sensitive = entries.filter((e) => e.sensitive && e.kind !== 'verification');
  if (sensitive.length && confirmSensitive !== true) {
    errors.push(`Confirm the engineering-sensitive changes: ${sensitive.map((e) => e.label).join(', ')}.`);
  }
  return errors;
}

export function stampEntries(entries, { editor, at, reason }) {
  return entries.map((e) => ({ ...e, editor, at, reason: clip(reason, MAX_REASON_LENGTH) }));
}

/** Revision numbers belong to published library revisions; imported records count as zero. */
export function nextRevisionNumber(specs) {
  return 1 + Math.max(0, ...specs.map((s) => Number(s?.library?.revision_number) || 0));
}

export const clipText = clip;