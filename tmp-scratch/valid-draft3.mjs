import { COMPARISON_FIXTURES } from '../base44/shared/adiWriter/comparisonFixtures.js';
import { runEvaluationCandidate } from '../base44/shared/adiWriter/writerEvaluationRunner.js';

const osprey = COMPARISON_FIXTURES[0];
const draft = {
  contract_version: 2,
  pack_fingerprint: osprey.pack.pack_fingerprint,
  sections: [
    { section: 'decision_summary', text: 'This cinema is built around a 120-inch acoustically transparent screen, with the centre loudspeaker behind the image and the left and right channels either side of it.', claim_ids: ['claim_osprey_image_scale'] },
    { section: 'spatial_resolution', text: 'The image fills the room from the centre seat, and the nine bed channels place sound around the row instead of in front of it.', claim_ids: ['claim_osprey_image_scale', 'claim_osprey_channel_count'] },
  ],
};
const record = await runEvaluationCandidate({ fixture: osprey, candidateId: 'A', providers: { gateway: async () => JSON.stringify(draft) } });
console.log('valid', record.valid, 'violations', JSON.stringify(record.violations).slice(0,800));
console.log('draft keys', Object.keys(record.draft || {}));
console.log('draft sections', JSON.stringify(record.draft?.sections)?.slice(0,400));
console.log('sections', JSON.stringify(record.sections)?.slice(0,400));
console.log('provenance', JSON.stringify(record.provenance)?.slice(0,400));
