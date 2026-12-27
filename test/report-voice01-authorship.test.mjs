// REPORT-VOICE-01: every document writing request is authored as the design company.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { premiumWriter, PREMIUM_WRITER } from '../base44/shared/adiWriter/premiumWriter.js';
import { reportWriter } from '../base44/shared/reportDesignIntent/reportWriter.js';
import { DESIGNER_AUTHORSHIP_RULE } from '../base44/shared/adiLanguage/designerAuthorship.js';

const wire = (sent) => async (_url, init) => {
  sent.push(init.body);
  return { ok: true, status: 200, json: async () => ({ model: PREMIUM_WRITER.model, status: 'completed', output_text: '{"text":"ok"}' }) };
};
const carried = (body) => JSON.stringify(JSON.parse(body)).includes(JSON.stringify(DESIGNER_AUTHORSHIP_RULE).slice(1, -1));

test('both report writers carry the authorship instruction', async () => {
  const sent = [];
  await premiumWriter('k', { fetchImpl: wire(sent) })({ prompt: 'proposal' });
  await reportWriter('k', wire(sent))({ prompt: 'technical' });
  assert.equal(sent.length, 2);
  assert.ok(sent.every(carried));
});

test('translation and product commentary opt out; every other writing route does not', async () => {
  const sent = [];
  await premiumWriter('k', { fetchImpl: wire(sent), authorship: false })({ prompt: 'translate' });
  assert.equal(carried(sent[0]), false);
  for (const name of ['generateProposal', 'generateProposalCopy', 'regenerateProposalSection', 'improveAdiWording', 'appendProposalEdit', 'generateReportDesignIntent']) {
    assert.doesNotMatch(fs.readFileSync(`base44/functions/${name}/entry.ts`, 'utf8'), /authorship:\s*false/);
  }
});