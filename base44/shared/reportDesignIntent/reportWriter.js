import { callOpenAiProvider } from '../adiWriter/openAiProvider.js';

export const REPORT_MODEL = 'gpt-6.3-astra';

// All report schemas require every declared field. Close nested review objects
// as well as the six-section draft for Responses structured output.
function strict(schema) {
  if (!schema) return null;
  if (schema.type === 'array') return { ...schema, items: strict(schema.items) };
  if (schema.type !== 'object') return schema;
  const properties = Object.fromEntries(Object.entries(schema.properties).map(([k,v]) => [k, strict(v)]));
  return { ...schema, properties, additionalProperties: false };
}

export function reportWriter(apiKey, fetchImpl = fetch) {
  return async request => {
    const result = await callOpenAiProvider({
      apiKey, fetchImpl, model: REPORT_MODEL, reasoningEffort: 'high',
      prompt: request.prompt, imageUrls: request.file_urls, store: false,
      strictSchema: strict(request.response_json_schema),
    });
    if (!result.received) throw Error('Report writer unavailable (' + (result.status || 'no response') + ').');
    if (result.provider?.returned_model !== REPORT_MODEL) throw Error('Unexpected report writer model.');
    return result.output;
  };
}
