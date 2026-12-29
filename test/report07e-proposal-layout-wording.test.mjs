import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scopeAdjectiveInText, seatScopeInText } from '../base44/shared/proposalWriter/writerVocabulary.js';
import { scopedClaimIssue } from '../base44/shared/proposalWriter/writerOutputTextRules.js';
import { runProposalCopyGeneration } from '../base44/shared/proposalGeneration/proposalGenerationRunner.js';
import { EVIDENCE_AT, option } from './fixtures/proposalEvidenceFixtures.mjs';
import { validDraft } from './fixtures/proposalWriterFixtures.mjs';

const issue = (sentence, claims = []) => scopedClaimIssue({ sentence, scope: seatScopeInText(sentence), claims });
const layout = 'We’ve made good use of the length of the room';
for (const sentence of [
  layout + ' by leaving generous space behind the seating.',
  layout + ' by keeping the seating well clear of the rear wall.',
]) {
  test('Cinema B first pass — ' + sentence, async () => {
    let calls = 0;
    const attempt = await runProposalCopyGeneration({
      proposal: { id:'p', account_id:'owner', project_id:'project', proposal_type:'system_summary', selected_version_ids:['a'] },
      readEvidence: async () => [option('a')], automaticRedraft:true, flag:{ enabled:true }, now:EVIDENCE_AT,
      invokeLLM: async req => {
        assert.equal(++calls, 1);
        const input = JSON.parse(req.prompt.split('\n').find(line => line.startsWith('{') && line.includes('"evidence_pack"') && line.includes('"contract_version"')));
        const draft = validDraft(input);
        draft.sections.find(s => s.section === 'what_changes').text = 'The surround loudspeakers are positioned alongside the seats.';
        draft.sections.find(s => s.section === 'decision_summary').text = sentence;
        return draft;
      }
    });
    assert.equal(attempt.valid, true, JSON.stringify(attempt.record.correction?.initial_validation?.violations));
    assert.equal(calls, 1);
  });
}

for (const grade of ['Good', 'Great', 'Excellent']) {
  test(grade + ' describing the layout cannot mask a seat rating', () => {
    const opening = 'The seating makes ' + grade.toLowerCase() + ' use of the available space';
    assert.equal(scopeAdjectiveInText(opening), null);
    assert.equal(issue(opening), null);
    for (const rating of ['Good', 'Great', 'Excellent']) {
      const mixed = opening + ' and gives ' + rating.toLowerCase() + ' sound at every seat.';
      assert.equal(scopeAdjectiveInText(mixed), rating);
      assert.ok(issue(mixed, [{ level:'L1' }]));
      assert.ok(issue(rating + ' sound across the room makes good use of the space.', [{ level:'L1' }]));
      assert.ok(issue(rating + ' bass consistency across the seating area.', []));
    }
  });
}
test('Unrated consistency still needs evidence and a supported grade still passes', () => {
  assert.ok(issue(layout + ' and provide consistent bass across every seat.'));
  assert.equal(issue('Good sound across the seating area.', [{ level:'L2' }]), null);
  assert.ok(issue('Good sound across the seating area.', [{ level:'L3' }]));
  assert.ok(issue('Good performance at the secondary seats.', []));
  assert.ok(issue('Excellent sound at the primary seats.', []));
});
