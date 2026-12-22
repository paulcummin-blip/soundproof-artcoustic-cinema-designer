import { buildProjectRelevance } from '../adiLanguage/projectRelevance.js';
/**
 * buildDesignIntentWriterInput.js (shared)
 * ----------------------------------------
 * THE Project Report's commercial narrative writer input: the existing Astra
 * writer input with its contract SCOPED to the sections the report asks ADI to
 * write.
 *
 * The full writer input is built first, by the one Phase 2 builder, so the pack,
 * the contract, the interpretation, the designer's brief, the writing rules, the
 * allowed and blocked claims and the grounding rule all arrive exactly as a
 * proposal's would. Nothing about the writing rules changes here.
 *
 * ADI-LANG-02: the scope is now SIX sections written in one request — the Design
 * Intent and the five commercial sections that follow it — rather than the Design
 * Intent alone. The section set, the word limits and the output schema are stated
 * for all six, the report's own brief is attached to each, and the scope rule and
 * the coordination rule travel with them. The validator reads the section set from
 * the input the writer was GIVEN, so a draft is validated against exactly the
 * agreement it was issued with and no second authority is needed.
 *
 * The fingerprint is recomputed with the same content authority the builder uses,
 * so a scoped input is identified exactly as the pack it came from is, and a saved
 * narrative can always be traced to the agreement it was written under.
 *
 * Pure: no React, no SDK, no runtime-specific APIs. No GPT call is made here.
 */

import { buildWriterInput } from '../proposalWriter/writerInputBuilder.js';
import { proposalEvidenceFingerprint } from '../proposalEvidence/proposalEvidenceBuilder.js';
import { writerGeometryBlock } from './reportGeometryContext.js';
import { writerVisualBlock } from './reportVisualContext.js';
import {
  DESIGN_INTENT_BRIEF_VERSION,
} from './designIntentBrief.js';
import {
  COMMERCIAL_COORDINATION_RULE,
  COMMERCIAL_NARRATIVE_SCOPE_RULE,
  COMMERCIAL_NARRATIVE_VERSION,
  COMMERCIAL_SECTIONS,
  DESIGN_INTENT_SECTION,
  commercialSectionRequirements,
} from './commercialNarrative.js';

/**
 * Build the section-scoped writer input for one Project Report commercial
 * narrative.
 *
 * @param {Object} input
 * @param {Object} input.pack — the frozen report evidence pack the writer reads
 * @param {Object|null} [input.designContext] — the verified ADI interpretation and
 *   the designer's recorded intent, carried as instructions and never as copy
 * @param {string} [input.promptVersion]
 * @param {string} [input.reportLabel] — the report identity the scope states
 * @param {Object|null} [input.geometryContext] — the frozen report geometry context
 *   (buildReportGeometryContext output): where the seating actually sits in the room
 *   that produced the saved report and its drawings. It is carried BESIDE the pack,
 *   where the writer reads its design context — never inside the frozen evidence —
 *   and it is omitted entirely when none is supplied, so an input built without one
 *   is unchanged, fingerprint included.
 * @param {Object|null} [input.visualContext] — the frozen report visual context
 *   (buildReportVisualContext output): the Project Library pictures this design is
 *   represented by, chosen by the shared selection authority. It is carried BESIDE
 *   the pack as the writer's one block of visual context, and it is omitted entirely
 *   when none is supplied, so an input built without one is unchanged, fingerprint
 *   included. The pictures themselves are attached to the provider request; this
 *   block states what they are for and what they may never be used for.
 * @returns {Object} the writer input, carrying its own content fingerprint
 */
export function buildDesignIntentWriterInput({
  pack,
  designContext = null,
  promptVersion = undefined,
  reportLabel = 'Project Report',
  geometryContext = null,
  visualContext = null,
  recordedDesignReasons = null,
  projectContext = null,
} = {}) {
  const full = buildWriterInput({
    pack,
    ...(promptVersion ? { promptVersion } : {}),
    designContext,
  });

  const { input_fingerprint: _ignored, ...core } = full;
  // The report's own saved geometry, where the caller holds it. It states no
  // result and no level and it is design context only, but it is the only way the
  // seating decision can be explained in THIS room's own terms: the frozen pack
  // carries the published results, not the seat coordinates behind them.
  const geometryBlock = geometryContext?.available === true ? writerGeometryBlock(geometryContext) : null;
  // THE PROJECT LIBRARY'S OWN PICTURES, where the designer's selection produced a
  // usable set: the one place the writer is told what it is looking at, and what
  // it may never read out of a photograph. Visual context only — it adds no fact,
  // changes no rule, and states no figure, level, product or result.
  const visualBlock = writerVisualBlock(visualContext);

  // THE SIX SECTIONS the report asks for, each with its own report brief, word
  // limit and optionality. A section with no eligible observation for this design
  // comes back empty and is left out of the document.
  const sections = commercialSectionRequirements(core.section_requirements);
  const productSection = sections.find(s => s.section === 'system_products');
  const { front_stage_models = [], array_models = [] } = buildProjectRelevance(core).stated;
  const frontArrays = front_stage_models.filter(model => array_models.includes(model));
  if (productSection && frontArrays.length) {
    productSection.requirement += ' Confirmed screen-channel array models: ' + frontArrays.join(', ') + '.';
    const q=core.product_sheet_guidance?.specifications?.find(row=>row.model==='Q4-3');
    if(q && frontArrays.some(model => /^(?:artcoustic )?(?:spitfire )?q ?4-3$/i.test(model)) && q.drivers.includes('3” woofer')) {
      productSection.requirement += ' The Spitfire Q4-3 uses a fixed quasi line array of three-inch drivers.';
    }
  }
  const labels = Object.fromEntries(sections.map((entry) => [entry.section, entry.title]));
  const limits = Object.fromEntries(sections.map((entry) => [entry.section, entry.word_limit]));

  const scoped = {
    ...core,
    ...(geometryBlock ? { design_geometry_context: geometryBlock } : {}),
    ...(visualBlock ? { design_visual_context: visualBlock } : {}),
    // The scope, stated where the writer reads its contract: the six commercial
    // sections of this report, written together, and nothing else in the draft.
    design_intent_scope: {
      report: reportLabel,
      brief_version: DESIGN_INTENT_BRIEF_VERSION,
      narrative_version: COMMERCIAL_NARRATIVE_VERSION,
      section: DESIGN_INTENT_SECTION,
      sections: COMMERCIAL_SECTIONS.map((entry) => ({
        section: entry.section,
        label: entry.label,
        target_words: entry.target,
        optional: entry.optional,
      })),
      rule: COMMERCIAL_NARRATIVE_SCOPE_RULE,
      coordination: COMMERCIAL_COORDINATION_RULE,
      ...(Array.isArray(recordedDesignReasons) ? { required_saved_reasons: recordedDesignReasons.filter(reason => typeof reason === 'string' && reason.trim()) } : {}),
      ...(typeof projectContext === 'string' && projectContext.trim() ? { project_context: projectContext.trim() } : {}),
    },
    section_structure: {
      ...(core.section_structure || {}),
      labels,
    },
    word_limits: limits,
    section_requirements: sections,
    output: {
      ...(core.output || {}),
      sections: sections.map((entry) => ({ ...entry })),
    },
  };

  return { ...scoped, input_fingerprint: proposalEvidenceFingerprint(scoped) };
}

export default buildDesignIntentWriterInput;