// Reviewed extracts from docs/ADI_KNOWLEDGE.md. Only editorial context.
// No raw customer text, project figures or unverified product names enter this block.
import { catalogueProductsInText } from '../proposalProductCatalogue.js';

export function selectAdiKnowledge({sections, signals: s, stated = {}}) {
  if (!s || !sections.length) return [];
  const general = sections.some(id => ['decision_summary','overall_design','key_performance_highlights'].includes(id));
  const relevant = (...ids) => general || ids.some(id => sections.includes(id));
  const products = (stated.models || []).flatMap(name => catalogueProductsInText(name));
  const subs = products.some(p => p.kind === 'subwoofer') && stated.subwoofers > 0;
  const arrays = products.some(p => p.array === true);
  const picks = [];
  function offer(id, topic, applies, text) {
    if (applies && picks.length < 3 && !picks.some(p => p.topic === topic))
      picks.push({id, topic, text});
  }
  const voice = relevant('timbre_matching','spatial_resolution');
  const bass = relevant('timbre_matching','dynamic_range','what_changes');
  const kit = relevant('what_changes','what_stays_same','presented_options');
  offer('K-A01-03','voice',voice && s.dialogue_priority,
    'Following a quiet exchange matters whatever the display. Explain the actual centre arrangement. Loudness alone cannot prove intelligibility.');
  offer('K-B14-01','fit',kit && s.architectural_priority,
    'If dimensions and mounting are confirmed, explain what space a shallow cabinet leaves for the interior. Check clearance before suggesting a fit.');
  offer('K-A08-01','bass',bass && s.exceptional_bass_consistency,
    'Explain what consistent bass means across the assessed seats. Depth and maximum level need separate evidence.');
  offer('K-B07-02','bass',bass && s.multiple_subwoofers && s.bass_priority,
    'Separate bass sources let the designer explore positions independently of the picture. Explain the actual placement. Quantity alone proves no improvement.');
  offer('K-A05-01','contrast',relevant('dynamic_range') && s.strong_dynamic_range,
    'A film can cut from conversation to a sudden orchestral peak. Output capability speaks to the peak. Quiet detail also depends on background noise.');
  offer('K-B04-02','array',arrays && relevant('spatial_resolution','what_changes','presented_options'),
    'For confirmed arrays only, driver orientation helps shape where sound is directed. Discuss actual coverage only with model and seat evidence. Never generalise across the system.');
  offer('K-A04-01','position',relevant('spatial_resolution') && s.strong_spatial_resolution,
    'Describe movement via positions actually present around the listener. Tie any placement benefit to its assessed scope.');
  offer('K-A10-03','audience',general && s.multiple_seating_rows && s.family_shared_use,
    'Explain a decision that serves the shared audience. Assessments across rows do not establish identical experiences.');
  offer('K-C01-05','enclosure',subs && bass && (s.architectural_priority || s.bass_priority || s.compact_room),
    'Artcoustic subwoofers use sixth-order bandpass construction. Usually leave that term out. Explain placement freedom only with verified dimensions and positions. No performance follows from enclosure type alone.');
  offer('K-A08-03','bass',bass && s.multiple_subwoofers,
    'Extra bass positions can help manage differences between seats. Only the seat results establish consistency.');
  offer('K-A11-01','picture',general && s.front_projection_screen && s.large_screen,
    'Explain the scale of the picture from the seating. Projection screen size always means image width.');
  offer('K-B02-01','fit',kit && products.length && (s.long_listening_distance || s.compact_room || s.large_screen),
    'Consider screen width, listening distance and space when explaining model choice. Only attribute a reason the designer recorded.');
  // REPORT-08E. The published capability already has the equalisation demand and
  // the safety margin deducted, so the gap to the target is not spare output.
  // Offered last so it can never displace the bass context a design already needs.
  offer('K-A07-05','reserve',bass && subs && (s.multiple_subwoofers || s.strong_bass_output),
    'A published capability is assessed after the equalisation demand and safety margin are deducted. Never describe the gap to the target as spare headroom, and never suggest the output capability is available at the extension frequency.');
  return picks;
}