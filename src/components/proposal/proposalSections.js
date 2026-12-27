/**
 * Section definitions for the Proposal Editor.
 * Dealers can hide and reorder but cannot add custom sections.
 *
 * PROPOSAL_SECTIONS below is the legacy set. It is no longer offered for new
 * reports, and is kept only so proposals saved before the two report types were
 * merged still open correctly.
 */

/**
 * The sections the document has WITHDRAWN.
 *
 * A retired section is not part of the document any more: it is not defined, not
 * ordered, not published, not printed and NEVER approved — nothing is left
 * hidden behind an approval the designer cannot see. It is named here for one
 * reason: a record stored before the change is recognised as withdrawn rather
 * than treated as an unknown type, and no surface has to test a section name by
 * hand. Such a record keeps its body and its own metadata exactly as they are —
 * nothing is migrated, rewritten or deleted.
 *
 * Mirrored on the backend in base44/shared/systemDesignSummarySections.js.
 */
export const RETIRED_SECTION_TYPES = Object.freeze(['appendix']);

/** Whether a section has been withdrawn from the document. */
export function isRetiredSectionType(type) {
  return RETIRED_SECTION_TYPES.includes(String(type || ''));
}

/**
 * The writer's own sections the document no longer shows. A draft written under
 * the earlier contract may still hold one; it is kept untouched in the record and
 * is never listed, previewed or printed. Mirrors RETIRED_WRITER_SECTION_IDS in
 * base44/shared/proposalWriter/writerContractSchema.js.
 */
export const RETIRED_WRITER_SECTIONS = Object.freeze(['appendix_notes']);

/** The copy sections a client or dealer is shown, with retired ones left out. */
export function visibleCopySections(sections) {
  return (Array.isArray(sections) ? sections : [])
    .filter((entry) => !RETIRED_WRITER_SECTIONS.includes(entry?.section));
}

/** The name a withdrawn section is read back by, where history has to be read. */
export const RETIRED_SECTION_LABELS = Object.freeze({ appendix: 'Appendix (retired)' });

export const PROPOSAL_SECTIONS = [
  { type: 'cover', key: 'cover', label: 'Cover', defaultTitle: 'Cover', canHide: false, canEditBody: false },
  { type: 'executive_summary', key: 'executive_summary', label: 'Executive Summary', defaultTitle: 'Executive Summary', canHide: true, canEditBody: true },
  { type: 'design_philosophy', key: 'design_philosophy', label: 'Design Philosophy', defaultTitle: 'Design Philosophy', canHide: true, canEditBody: true },
  { type: 'system_overview', key: 'system_overview', label: 'System Overview', defaultTitle: 'System Overview', canHide: true, canEditBody: true },
  { type: 'room_images', key: 'room_images', label: 'Room Images', defaultTitle: 'Room Images', canHide: true, canEditBody: true },
  { type: 'performance', key: 'performance', label: 'Performance', defaultTitle: 'Performance', canHide: true, canEditBody: true },
  { type: 'products', key: 'products', label: 'Products', defaultTitle: 'Products', canHide: true, canEditBody: true },
  { type: 'comparison', key: 'comparison', label: 'Comparison', defaultTitle: 'Comparison', canHide: true, canEditBody: true },
  { type: 'conclusion', key: 'conclusion', label: 'Conclusion', defaultTitle: 'Conclusion', canHide: true, canEditBody: true },
];

/**
 * Canonical section definitions for both current report types — the System
 * Design Summary and the System Design Comparison.
 * These are client-facing reports built around the three core RP22 design
 * structures. They are not general proposal documents, so they do not use the
 * legacy proposal section set above.
 */
export const SYSTEM_SUMMARY_SECTIONS = [
  { type: 'cover', key: 'cover', label: 'Cover', defaultTitle: 'Cover', canHide: false, canEditBody: false },
  { type: 'system_design_summary', key: 'system_design_summary', label: 'System Design Summary', defaultTitle: 'System Design Summary', canHide: true, canEditBody: true },
  { type: 'spatial_resolution', key: 'spatial_resolution', label: 'Spatial Resolution', defaultTitle: 'Spatial Resolution', canHide: true, canEditBody: true },
  { type: 'dynamic_range', key: 'dynamic_range', label: 'Dynamic Range', defaultTitle: 'Dynamic Range', canHide: true, canEditBody: true },
  { type: 'timbre_matching', key: 'timbre_matching', label: 'Timbre Matching', defaultTitle: 'Timbre Matching', canHide: true, canEditBody: true },
  { type: 'key_performance_highlights', key: 'key_performance_highlights', label: 'Key Performance Highlights', defaultTitle: 'Key Performance Highlights', canHide: true, canEditBody: true },
  { type: 'overall_design', key: 'overall_design', label: 'Overall Design', defaultTitle: 'Overall Design', canHide: true, canEditBody: true },
  { type: 'room_images', key: 'room_images', label: 'Project Images', defaultTitle: 'Project Images', canHide: true, canEditBody: true },
  // Mirrors base44/shared/systemDesignSummarySections.js: the approved writer's
  // own client-facing prose for the seating or layout alternatives the designer
  // marked. It exists only where the project states such alternatives.
  { type: 'presented_options', key: 'presented_options', label: 'Presented Options', defaultTitle: 'Presented Options', canHide: true, canEditBody: true },
];

/** Every section definition, from both report types. */
export const ALL_SECTION_DEFS = [...PROPOSAL_SECTIONS, ...SYSTEM_SUMMARY_SECTIONS];

/**
 * The section set for a report type. Mirrors the section vocabulary the
 * backend generators use, so the editor shows exactly the sections a report
 * was generated with.
 */
export function getSectionsForProposalType(proposalType) {
  // Both current report types share the System Design structure. Only legacy
  // 'single' proposals use the old ten-section set.
  return proposalType === 'single' ? PROPOSAL_SECTIONS : SYSTEM_SUMMARY_SECTIONS;
}

/**
 * The section titles a COMPARISON report uses in place of the single-system
 * ones.
 *
 * A comparison is not describing one system: it presents multiple SYSTEM
 * OPTIONS and explains how they differ, so two of its sections are named for
 * what they actually do. A single-version report keeps its own titles and is
 * never renamed.
 *
 * The backend mirrors this map in
 * base44/shared/systemDesignSummarySections.js (the two cannot import from each
 * other) and a test asserts the two agree word for word.
 */
export const COMPARISON_SECTION_TITLES = Object.freeze({
  system_design_summary: 'System Options Summary',
  key_performance_highlights: 'Key Differences',
});

/**
 * The title one section carries for a report type. Only a comparison renames a
 * section: every other report type keeps the title it was generated with.
 */
export function resolveSectionTitle(sectionType, title, proposalType) {
  if (proposalType === 'system_summary') {
    if (sectionType === 'system_design_summary' && title === 'System Design Summary') return 'Designed for Your Room';
    if (sectionType === 'overall_design' && title === 'Overall Design') return 'The Result';
  }
  if (proposalType !== 'comparison') return title;
  return COMPARISON_SECTION_TITLES[sectionType] || title;
}

/** The editor's own name for one section, for the report type being edited. */
export function getSectionLabel(sectionType, proposalType) {
  if (proposalType === 'system_summary' && sectionType === 'system_design_summary') return 'Designed for Your Room';
  if (proposalType === 'system_summary' && sectionType === 'overall_design') return 'The Result';
  if (proposalType === 'comparison' && COMPARISON_SECTION_TITLES[sectionType]) {
    return COMPARISON_SECTION_TITLES[sectionType];
  }
  // A withdrawn section is never offered for editing. Where history has to be
  // read back by name it is named as withdrawn, never as live copy.
  if (isRetiredSectionType(sectionType)) return RETIRED_SECTION_LABELS[sectionType] || sectionType;
  return getSectionDef(sectionType)?.label || sectionType;
}

export const NARRATIVE_GOALS = [
  { value: 'luxury_cinema', label: 'Luxury Cinema', description: 'Premium home cinema experience' },
  { value: 'family_media_room', label: 'Family Media Room', description: 'Accessible family entertainment' },
  { value: 'reference_performance', label: 'Reference Performance', description: 'Audiophile-grade accuracy' },
  { value: 'best_value', label: 'Best Value', description: 'Cost-conscious quality' },
  { value: 'future_proof', label: 'Future Proof', description: 'Investment in upgradeability' },
];

export const REGENERATION_ACTIONS = [
  { value: 'rewrite', label: 'Rewrite', icon: 'PenLine' },
  { value: 'refine', label: 'Refine', icon: 'RefreshCw' },
  { value: 'expand', label: 'Expand', icon: 'Plus' },
  { value: 'shorten', label: 'Shorten', icon: 'Minus' },
  { value: 'technical', label: 'Technical', icon: 'Wrench' },
  { value: 'client_friendly', label: 'Client Friendly', icon: 'Home' },
];

export function getSectionDef(type) {
  return ALL_SECTION_DEFS.find((s) => s.type === type) || null;
}

export function getDefaultSections() {
  return SYSTEM_SUMMARY_SECTIONS.map((s, i) => ({
    section_type: s.type,
    section_key: s.key,
    title: s.defaultTitle,
    body: '',
    dealer_notes: '',
    order_index: i,
    is_enabled: true,
    locked: false,
  }));
}