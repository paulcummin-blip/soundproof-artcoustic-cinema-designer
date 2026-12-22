import { COMPARISON_FIXTURES } from '../base44/shared/adiWriter/comparisonFixtures.js';
import { runEvaluationCandidate } from '../base44/shared/adiWriter/writerEvaluationRunner.js';
import { EVALUATION_CANDIDATES } from '../base44/shared/adiWriter/writerEvaluationCatalogue.js';
import { newRound, markRunning, recordCandidate, nextCandidateCode, roundProgress } from '../base44/shared/adiWriter/evaluationRound.js';
import { blindRound, anonymousExportDocument, aggregateScores } from '../base44/shared/adiWriter/blindAcceptance.js';

const osprey = COMPARISON_FIXTURES[0];
const draft = {
  contract_version: 2,
  pack_fingerprint: osprey.pack.pack_fingerprint,
  sections: [
    { section: 'decision_summary', text: 'This cinema is built around a 120-inch acoustically transparent screen, with the centre loudspeaker behind the image and the left and right channels either side of it. Four SUB2-12 subwoofers carry the low frequency, two at the front of the room and two at the rear. Six overhead loudspeakers sit on the sloping ceiling sections, so the existing star ceiling stays exactly as it is.', claim_ids: ['claim_osprey_image_scale', 'claim_osprey_four_subs', 'claim_osprey_overheads'] },
    { section: 'spatial_resolution', text: 'The image fills the room. From the centre seat the picture is wide enough to sit inside rather than watch, and the nine bed channels place sound around the row instead of in front of it.', claim_ids: ['claim_osprey_image_scale', 'claim_osprey_channel_count'] },
    { section: 'dynamic_range', text: 'The screen channels reach 102 dBC and the surround and overhead channels reach 103 dBC at the reference position, so a quiet exchange and a full orchestral peak are reproduced by the same system without strain.', claim_ids: ['claim_osprey_p12', 'claim_osprey_p13'] },
    { section: 'timbre_matching', text: 'All three screen channels are the same Artcoustic EVOLVE 3-1, mounted at the same height, so a voice crossing the picture is reproduced by one loudspeaker design, with the three channels within plus or minus 0.5 dB of each other at the reference position.', claim_ids: ['claim_osprey_screen_matched', 'claim_osprey_p16'] },
    { section: 'system_products', text: 'The screen channels are three Artcoustic EVOLVE 3-1. Six EVOLVE 2-1 cover the side, rear and wide positions, and six ARCHITECT 2-1 are mounted overhead in three pairs.', claim_ids: ['claim_osprey_screen_matched', 'claim_osprey_surrounds', 'claim_osprey_overheads'] },
    { section: 'subwoofer_system', text: 'Four SUB2-12 subwoofers are deployed, two at the front of the room and two at the rear. Bass consistency across all five assessed seats is within 2.8 dB.', claim_ids: ['claim_osprey_four_subs', 'claim_osprey_p20'] },
  ],
};

const mockFetch = async () => ({ ok: true, status: 200, json: async () => ({ id: 'resp_mock', model: 'gpt-mock-model', status: 'completed', output_text: JSON.stringify(draft), usage: { input_tokens: 1200, output_tokens: 800 } }) });
const providers = { gateway: async () => JSON.stringify(draft), openai: { apiKey: 'mock-key', fetchImpl: mockFetch, model: 'gpt-6.3-astra' } };

let round = newRound({ roundId: 'round-test-1', fixture: osprey, candidateIds: EVALUATION_CANDIDATES.map(c => c.id) });
console.log('order:', round.order.map(e => `${e.code}=${e.candidate_id}`).join(' '));
for (let step = 0; step < 12; step += 1) {
  const code = nextCandidateCode(round);
  if (!code) break;
  const entry = round.order.find(r => r.code === code);
  round = markRunning(round, code);
  const basis = entry.candidate_id === 'E' ? 'D' : entry.candidate_id === 'F' ? 'C' : null;
  const basisCode = basis ? round.order.find(r => r.candidate_id === basis)?.code : null;
  const basisResult = basisCode ? round.results[basisCode] : null;
  const record = await runEvaluationCandidate({
    fixture: osprey,
    candidateId: entry.candidate_id,
    providers,
    originalDraft: basisResult?.sections ? { sections: basisResult.sections } : null,
    originalValid: basisResult?.valid === true,
  });
  round = recordCandidate(round, code, record);
  console.log(code, entry.candidate_id, round.results[code].state, round.results[code].unavailable_reason, 'sections', round.results[code].sections?.length);
}
console.log('progress', roundProgress(round), 'calls', round.chargeable_calls);
const blinded = blindRound(round);
console.log('blinded JSON leaks?', /openai|gateway|astra|gpt|A|B|C|D|E|F/.test(JSON.stringify(blinded).replace(/[A-F]\b/g, '')));
const doc = anonymousExportDocument({ fixture: { id: 'osprey-house', summary: round.fixture_summary }, blinded, scoring: aggregateScores({ sheets: [], results: round.results }) });
console.log('export chars', doc.text.length, 'has sections', doc.text.includes('Subwoofer System'));
console.log(doc.text.slice(0, 400));
