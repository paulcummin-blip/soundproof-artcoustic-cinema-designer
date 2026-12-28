import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOpenAiRequest } from '../base44/shared/adiWriter/openAiProvider.js';
import { premiumWriter } from '../base44/shared/adiWriter/premiumWriter.js';

const prompt = 'Frozen synthetic evidence for a test, not customer data.';

test('COST-01: Astra one-shot calls do not create implicit cache writes', () => {
  const request = buildOpenAiRequest({ prompt, model: 'gpt-6.3-astra' });
  assert.deepEqual(request.prompt_cache_options, { mode: 'explicit' });
  assert.deepEqual(request.input, [{ role: 'user', content: prompt }]);
  assert.deepEqual(request.reasoning, { effort: 'high' });
  assert.deepEqual(request.text, { format: { type: 'json_object' } });
  assert.equal(request.max_output_tokens, 16000);
  assert.equal(buildOpenAiRequest({ prompt, model: 'gpt-6.2-sol' }).prompt_cache_options, undefined);
});

test('COST-01: premium writing records usage and leaves content, model, reasoning and privacy unchanged', async () => {
  const sent = [];
  const writer = premiumWriter('synthetic-test-key', { fetchImpl: async (_url, req) => {
    sent.push(JSON.parse(req.body));
    return new Response(JSON.stringify({
      id: 'resp_mock', model: 'gpt-6.3-astra', status: 'completed',
      output_text: JSON.stringify({ text: 'Synthetic accepted copy' }),
      usage: { input_tokens: 1200, input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
        output_tokens: 20, output_tokens_details: { reasoning_tokens: 5 } },
    }), { status: 200 });
  }});
  assert.equal(await writer({ prompt }), 'Synthetic accepted copy');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].model, 'gpt-6.3-astra');
  assert.deepEqual(sent[0].reasoning, { effort: 'high' });
  assert.deepEqual(sent[0].prompt_cache_options, { mode: 'explicit' });
  assert.equal(sent[0].store, false);
  assert.ok(sent[0].input[0].content.startsWith(prompt));
  assert.equal(writer.calls[0].usage.cached_input_tokens, 0);
  assert.equal(writer.calls[0].usage.cache_write_tokens, 0);
  assert.equal(writer.calls[0].provider_response_id, 'resp_mock');
  assert.equal(writer.calls[0].request_prompt_chars, prompt.length);
  assert.ok(!JSON.stringify(writer.calls).includes(prompt));
  assert.ok(!JSON.stringify(writer.calls).includes('synthetic-test-key'));
});

test('COST-01: absent provider cache counters are unknown, not zero', async () => {
  const writer = premiumWriter('synthetic-test-key', { fetchImpl: async () => new Response(JSON.stringify({
    model: 'gpt-6.3-astra', status: 'completed', output_text: '{"text":"x"}',
    usage: { input_tokens: 10, output_tokens: 2 },
  }), { status: 200 }) });
  await writer({ prompt });
  assert.equal(writer.calls[0].usage.cached_input_tokens, null);
  assert.equal(writer.calls[0].usage.cache_write_tokens, null);
});
