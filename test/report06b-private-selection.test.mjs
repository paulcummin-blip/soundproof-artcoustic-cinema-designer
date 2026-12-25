import test from 'node:test';
import assert from 'node:assert/strict';
import { eligiblePhotos } from '../src/components/documentWorkflow/reportPhotoSelection.js';
import { mentionsCost } from '../src/components/proposal/proposalVoice.js';

test('A report can only select visible private pictures for this project and design', () => {
  const common = { id:'shared', project_id:'p', scope:'project', file_url:'sp-photo:'+'1'.repeat(24)+'.png' };
  const rows = [common, ...[
    {id:'selected',scope:'version',version_id:'v'},
    {id:'alternative',scope:'version',version_id:'w'},
    {project_id:'another-project'}, {scope:'version'}, {scope:'other'},
    {file_url:'https://example.com/legacy.png'}, {usage:'do_not_use'}, {comparison_enabled:true},
    {archived:true}, {proposal_importance:'Do Not Use'}, {image_purpose:'seating_option'},
  ].map(fields => ({ ...common, ...fields }))];
  const snapshot = JSON.stringify(rows);
  assert.deepEqual(eligiblePhotos(rows,'p','v').map(r=>r.id), ['shared','selected']);
  assert.deepEqual(eligiblePhotos(rows,'p','w').map(r=>r.id), ['shared','alternative']);
  assert.deepEqual(eligiblePhotos(rows,'p',null), []);
  assert.equal(JSON.stringify(rows), snapshot);
});

test('Client copy checks commercial language without treating engineering figures as prices', () => {
  for (const value of ['appearance, space and cost.', '£5,000', 'price', 'pricing', 'within budget', 'more expensive', 'value for money', 'investment', 'cost-effective'])
    assert.ok(mentionsCost(value), value);
  for (const value of ['A 160-inch screen', '102 dBC', 'The rustle of a costume', 'The lowest notes give the score its weight.'])
    assert.ok(!mentionsCost(value), value);
});
