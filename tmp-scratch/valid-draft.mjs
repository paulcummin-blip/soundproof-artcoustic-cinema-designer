import { COMPARISON_FIXTURES } from '../base44/shared/adiWriter/comparisonFixtures.js';
import { runEvaluationCandidate } from '../base44/shared/adiWriter/writerEvaluationRunner.js';

const osprey = COMPARISON_FIXTURES[0];

const draft = {
  contract_version: 2,
  pack_fingerprint: osprey.pack.pack_fingerprint,
  sections: [
    { section: 'decision_summary', text: 'This cinema is built around a 120-inch acoustically transparent screen, with the centre loudspeaker behind the image and the left and right channels either side of it. Four SUB2-12 subwoofers carry the low frequency, two at the front of the room and two at the rear. Six overhead loudspeakers sit on the sloping ceiling sections, so the existing star ceiling stays exactly as it is. The room is 4.5 m long and 3.9 m wide.', claim_ids: ['claim_osprey_image_scale', 'claim_osprey_four_subs', 'claim_osprey_overheads'] },
    { section: 'spatial_resolution', text: 'The image fills the room. From the centre seat the picture is wide enough to sit inside rather than watch, and the nine bed channels place sound around the row instead of in front of it.', claim_ids: ['claim_osprey_image_scale', 'claim_osprey_channel_count'] },
    { section: 'dynamic_range', text: 'The screen channels reach 102 dBC and the surround and overhead channels reach 103 dBC at the reference position, so a quiet exchange and a full orchestral peak are reproduced by the same system without strain.', claim_ids: ['claim_osprey_p12', 'claim_osprey_p13'] },
    { section: 'timbre_matching', text: 'All three screen channels are the same Artcoustic EVOLVE 3-1, mounted at the same height, so a voice crossing the picture is reproduced by one loudspeaker design, with the three channels within plus or minus 0.5 dB of each other at the reference position.', claim_ids: ['claim_osprey_screen_matched', 'claim_osprey_p16'] },
    { section: 'system_products', text: 'The screen channels are three Artcoustic EVOLVE 3-1. Six EVOLVE 2-1 cover the side, rear and wide positions, and six ARCHITECT 2-1 are mounted overhead in three pairs.', claim_ids: ['claim_osprey_screen_matched', 'claim_osprey_surrounds', 'claim_osprey_overheads'] },
    { section: 'subwoofer_system', text: 'Four SUB2-12 subwoofers are deployed, two at the front of the room and two at the rear. Bass consistency across all five assessed seats is within 2.8 dB.', claim_ids: ['claim_osprey_four_subs', 'claim_osprey_p20'] },
  ],
};

const record = await runEvaluationCandidate({
  fixture: osprey,
  candidateId: 'A',
  providers: { gateway: async () => JSON.stringify(draft) },
});

console.log('valid:', record.valid);
console.log('skipped:', record.skipped, record.reason);
console.log('violations:', JSON.stringify(record.violations, null, 1).slice(0, 4000));
console.log('sections:', record.sections?.length);
console.log('keys:', Object.keys(record));
console.log('sections value:', JSON.stringify(record.sections)?.slice(0,300));
