import { removeParameterCommentary } from '../clientNarrativeRegister.js';
import { removeAbsentFeatureFraming } from '../proposalWriter/absentFeatureFraming.js';
import { suppressExcludedNarrative } from '../proposalNarrativeExclusions.js';

// Use the same preparation on creation and read. Only recognise a saved result
// that matches the complete transformation of the frozen generation, byte for byte.
export function prepareGeneratedBody(html, excluded = []) {
  return removeParameterCommentary(removeAbsentFeatureFraming(
    suppressExcludedNarrative(html, { excluded }), {},
  ));
}

export function reconcileGeneratedBodies(sections, originals, current, steer) {
  const excluded = [...(steer?.excluded_topics || []), ...(steer?.excluded_topic_keys || [])];
  for (const row of sections) {
    const key = row.section_type;
    const source = originals.get(key);
    if (!source || row.last_user_edited_at || row.body === source) continue;
    const prepared = prepareGeneratedBody(source, excluded);
    if (!prepared || row.body !== prepared) continue;
    originals.set(key, prepared);
    if (current.get(key) === source) current.set(key, prepared);
  }
}
