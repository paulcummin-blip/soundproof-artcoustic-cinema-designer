import { COMPARISON_FIXTURES } from '../base44/shared/adiWriter/comparisonFixtures.js';
import { prepareCandidate } from '../base44/shared/adiWriter/writerEvaluationRunner.js';
import { validateWriterOutput } from '../base44/shared/proposalWriter/writerOutputValidator.js';
import { commercialSectionsFromDraft } from '../base44/shared/reportDesignIntent/commercialNarrative.js';
import { evaluationCandidate } from '../base44/shared/adiWriter/writerEvaluationCatalogue.js';

const osprey = COMPARISON_FIXTURES[0];
const prepared = prepareCandidate({ pack: osprey.pack, candidate: evaluationCandidate('A'), designContext: osprey.designContext });
console.log('sections requested:', JSON.stringify(prepared.input.sections || prepared.input.contract?.sections)?.slice(0,400));
const draft = { contract_version: 2, pack_fingerprint: osprey.pack.pack_fingerprint, sections: [{ section: 'decision_summary', text: 'Hello there.', claim_ids: ['claim_osprey_image_scale'] }] };
const v = validateWriterOutput({ input: prepared.input, output: JSON.stringify(draft) });
console.log('valid', v.valid);
console.log('output', JSON.stringify(v.output)?.slice(0,600));
console.log('fromDraft', JSON.stringify(commercialSectionsFromDraft(v.output ?? draft)).slice(0,400));
