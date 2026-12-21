import { buildProposalEvidence } from '/app/base44/shared/proposalEvidence/proposalEvidenceBuilder.js';
import { EVIDENCE_AT, option } from '/app/test/fixtures/proposalEvidenceFixtures.mjs';
import { buildDesignIntentWriterInput } from '/app/base44/shared/reportDesignIntent/buildDesignIntentWriterInput.js';
import { COMMERCIAL_SECTIONS } from '/app/base44/shared/reportDesignIntent/commercialNarrative.js';
import { validateWriterOutput } from '/app/base44/shared/proposalWriter/writerOutputValidator.js';

const pack = buildProposalEvidence({ versions: [option('a')], generatedAt: EVIDENCE_AT });
const input = buildDesignIntentWriterInput({ pack });
const CLAIM = (pack.allowed_claims||[])[0]?.claim_id;
const COPY = {
  design_intent: 'This room is built around a projection screen with a full height layer above the seating, and the front stage sits behind that screen so voices arrive from the picture itself.',
  spatial_resolution: 'Sound travels around the seats from the side walls and above them from the height channels, so the room carries the film rather than pointing it at the audience.',
  dynamic_range: '',
  timbre_matching: 'The screen channels use identical loudspeakers, so a voice moving left to right across the picture keeps the same character as it travels.',
  system_products: 'Each model in the schedule was chosen for the role it performs here, and the cabinet sizes follow the space available on each wall of this room.',
  subwoofer_system: 'Bass is delivered from both ends of the room, which keeps the low end even across the seating rather than loud in one place and thin in another.',
};
const draft = {
  contract_version: 2,
  pack_fingerprint: pack.pack_fingerprint,
  sections: COMMERCIAL_SECTIONS.map(e => ({ section: e.section, text: COPY[e.key], claim_ids: [CLAIM] })),
};
const v = validateWriterOutput({ input, output: draft });
console.log(JSON.stringify(v.violations, null, 1).slice(0, 2000));
