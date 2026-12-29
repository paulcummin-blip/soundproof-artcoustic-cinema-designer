import { operationBudget } from './documentBudget.js';
import { evaluateMonitorRun } from './oversight.js';
// COST-01C: numeric evidence only. No prompt, output, image, key or customer text.
// Published Astra standard text pricing, USD per million tokens (2026-12-28).
export const SPEND_LIMIT_PENCE = 50;
export const REFERENCE_FX = Object.freeze({ gbpPerUsd: 0.783, date: '2026-12-28' });
export const PRICE_DATE = '2026-12-28';
const MODEL = 'gpt-6.3-astra';
const count = v => Number.isSafeInteger(v) && v >= 0 ? v : null;
const rates = input => input > 272000 ? [16, .8, 20, 60] : [8, .4, 10, 40];
const list = p => Array.isArray(p) ? p : p?.items || [];
export function referenceFx(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n < 10 ? n : REFERENCE_FX.gbpPerUsd;
}
export function runtimeForSpend(req, body) {
  return testSpendEnabled(req) || /preview|sandbox|localhost/.test(req.headers.get('origin') || '') ? 'preview' : 'production';
}
export function reportSpendIdentity(snapshot) {
  return snapshot?.id ? ['snapshot', snapshot.id, snapshot.generated_at || null] : null;
}
export function proposalSpendIdentity(proposal, generations, retryId, attempt, fallback) {
  let root = retryId ? generations.find(x => x.generation_id === retryId) : null;
  const seen = new Set();
  while (root?.retry_of_generation_id && !seen.has(root.generation_id)) {
    seen.add(root.generation_id);
    const parent = generations.find(x => x.generation_id === root.retry_of_generation_id);
    if (!parent) return ['generation', root.retry_of_generation_id];
    root = parent;
  }
  if (root && Number(root.generation_number) === 1 && proposal.creation_request_id) return ['create', proposal.creation_request_id];
  return ['generation', root?.generation_id || retryId || attempt?.generation_id || fallback];
}
export function estimateDocumentSpend(rows, gbpPerUsd = REFERENCE_FX.gbpPerUsd) {
  let lowerUsd = 0, upperUsd = 0, unknown = 0, calls = 0;
  const seen = new Set();
  for (const row of rows) for (const call of row.calls || []) {
    if (call.provider_response_id && seen.has(call.provider_response_id)) continue;
    if (call.provider_response_id) seen.add(call.provider_response_id);
    calls++;
    const u = call.usage;
    const i = count(u?.input_tokens), o = count(u?.output_tokens);
    const c = count(u?.cached_input_tokens), w = count(u?.cache_write_tokens);
    if (call.requested_model !== MODEL || (call.returned_model && call.returned_model !== MODEL) || i === null || o === null || (c !== null && c > i) || (w !== null && w > i) || (c !== null && w !== null && c+w > i)) { unknown++; continue; }
    const [input, read, write, output] = rates(i);
    // Explicit cache mode without breakpoints does not request cache writes.
    // An explicit counter, when returned, takes precedence. Read counters that
    // are absent remain uncertain; do not treat missing usage as a free call.
    const writes = w ?? (call.explicit_no_breakpoints === true ? 0 : null);
    if (writes === null || c === null) {
      unknown++;
      lowerUsd += ((c ?? 0) * read + (writes ?? 0) * write + (i - (c ?? 0) - (writes ?? 0)) * (c === null ? read : input) + o * output) / 1e6;
      upperUsd += ((c ?? 0) * read + (writes ?? 0) * write + (i - (c ?? 0) - (writes ?? 0)) * (writes === null ? write : input) + o * output) / 1e6;
      continue;
    }
    const usd = ((i-c-writes)*input + c*read + writes*write + o*output)/1e6;
    lowerUsd += usd; upperUsd += usd; // output already includes reasoning tokens
  }
  const pence = lowerUsd * gbpPerUsd * 100;
  return { calls, unknown, complete: unknown === 0, lower_usd: lowerUsd, upper_usd: unknown ? null : upperUsd,
    lower_pence: pence, estimated_pence: unknown ? null : pence, exceeds_limit: pence > SPEND_LIMIT_PENCE + 1e-9,
    gbp_per_usd: gbpPerUsd, price_as_of: PRICE_DATE, fx_reference_date: REFERENCE_FX.date };
}
function safeCall(call) {
  return {
    requested_model: call.requested_model === MODEL ? MODEL : 'unknown',
    returned_model: call.returned_model == null ? null : call.returned_model === MODEL ? MODEL : 'unknown',
    provider_response_id: typeof call.provider_response_id === 'string' && /^[\w-]{1,160}$/.test(call.provider_response_id) ? call.provider_response_id : null,
    explicit_no_breakpoints: call.explicit_no_breakpoints === true,
    usage: call.usage ? Object.fromEntries(['input_tokens','output_tokens','cached_input_tokens','cache_write_tokens','reasoning_tokens'].map(k => [k,count(call.usage[k])])) : null,
  };
}
async function keyFor(metadata) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([metadata.runtimeEnvironment, metadata.projectId, metadata.documentType, metadata.identity])));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
}
// One append per writing operation, including refused or failed content. Monitoring
// failure never changes the report/proposal result; the server log contains no copy.
export async function observeDocumentSpend(base44, writer, metadata, work) {
  let result, recorded=false;
  const guard=typeof writer==='function' ? operationBudget({
    store:base44.asServiceRole.entities, metadata, writer, keyFor, estimate:estimateDocumentSpend,
    limit:SPEND_LIMIT_PENCE,fx:referenceFx(globalThis.Deno?.env?.get('SOUND_PROOF_USD_TO_GBP'))
  }) : null;
  if(guard) {
    writer.budgetCheck=guard.check;
    writer.reserveBudget=guard.reserve;
  }
  try { result = await work(); return result; }
  finally {
    if (guard) await writer.waitForUsage?.();
    if (writer.calls?.length) {
      try {
        const m = typeof metadata === 'function' ? metadata(result) : metadata;
        if (!m.identity || !m.projectId) throw new Error('missing_document_identity');
        const entry = await base44.asServiceRole.entities.DocumentApiSpend.create({
          document_key: await keyFor(m), document_type: m.documentType, stage: m.stage,
          project_id: m.projectId, version_id: m.versionId || null, account_id: m.accountId || null,
          runtime_environment: m.runtimeEnvironment, calls: writer.calls.map(safeCall),
          monitor_state: 'pending', observed_at: new Date().toISOString(),
        });
        recorded=Boolean(entry?.id);
        // The scheduled workflow is separate from an editor Test Data run.
        // Only assess this document here, never invoke the incident/email path.
        if (testSpendEnabled(m.testData) && m.runtimeEnvironment === 'preview' && entry?.document_key) {
          try { await reviewTestSpend(base44, m.testData, entry.document_key); }
          catch { console.error('[document-cost] Test Data review deferred'); }
        }
      } catch { console.error('[document-cost] usage ledger write failed; cost evidence incomplete'); }
    }
    if(guard) {
      try { await guard.finish(recorded); }
      catch { console.error('[document-cost] Cost hold pending reconciliation'); }
    }
  }
}
// Called inside Guardian's existing lease, never by dealer-facing code or an AI.
export async function monitorDocumentSpend(store, { gbpPerUsd = REFERENCE_FX.gbpPerUsd, limit = 50, allowed = async () => true } = {}) {
  const pending = await store.pending(limit);
  const groups = new Map();
  for (const row of pending) if (!groups.has(row.document_key)) groups.set(row.document_key, []);
  for (const row of pending) groups.get(row.document_key).push(row);
  let reviewed=0, alerted=0, incomplete=0;
  for (const [key, batch] of groups) {
    if (!await allowed()) break;
    const rows = await store.rows(key, batch[0].runtime_environment);
    if (!rows.length || (rows.length < 500 && batch.some(r=>!rows.some(saved=>saved.id===r.id)))) { incomplete++; continue; }
    const estimate = estimateDocumentSpend(rows, gbpPerUsd);
    // The bounded query must not claim a complete estimate at its cap.
    if (rows.length >= 500) { estimate.complete=false; estimate.estimated_pence=null; }
    if (!estimate.complete) incomplete++;
    if (estimate.exceeds_limit && !await store.alreadyAlerted(batch[0])) {
      const ok = await store.alert(batch[0], estimate);
      if (!ok) continue; // retain pending rows for retry on failed recording/delivery
      alerted++;
    }
    for (const row of batch) {
      await store.review(row, estimate);
      reviewed++;
    }
  }
  return { reviewed, alerted, incomplete };
}
export { list };

// Test Data exercises the same grouping, retry accounting and threshold as
// Guardian. The only write is a conditional review of a pending Test Data row.
// No production callback, incident or message can be reached from this store.
export function testSpendEnabled(req) {
  return req?.headers?.get('X-Data-Env') === 'dev';
}
export async function reviewTestSpend(base44, request, onlyKey = null) {
  if (!testSpendEnabled(request)) throw new Error('Test Data required');
  const E=base44.asServiceRole.entities;
  const spend=E.DocumentApiSpend;
  const permits=async()=>{
    const control=list(await E.GuardianControl.filter({record_key:'guardian'},'-created_date',1))[0] || null;
    return evaluateMonitorRun({control,available:true}).allowed;
  };
  if (!await permits()) return {blocked:true};
  const filter={runtime_environment:'preview',monitor_state:'pending',...(onlyKey?{document_key:onlyKey}:{})};
  const results=new Map();
  const store={
    pending: async limit=>list(await spend.filter(filter,'created_date',limit)),
    rows: async key=>list(await spend.filter({document_key:key,runtime_environment:'preview'},'created_date',500)),
    // No delivery is requested or counted in the Test Data environment.
    alreadyAlerted: async()=>true,
    review: async (row,cost)=>{
      const estimate={...cost,test_data:true,delivery:'test_only',operation_pence:estimateDocumentSpend([row],cost.gbp_per_usd).estimated_pence};
      await spend.updateMany({id:row.id,document_key:row.document_key,runtime_environment:'preview',monitor_state:'pending'},
        {$set:{monitor_state:'reviewed',reviewed_at:new Date().toISOString(),estimate}});
      results.set(row.document_key,{document:row.document_type,calls:cost.calls,pence:cost.estimated_pence,lowerPence:cost.lower_pence,unknown:cost.unknown,over:cost.exceeds_limit});
    },
  };
  const run=await monitorDocumentSpend(store,{allowed:permits,gbpPerUsd:referenceFx(globalThis.Deno?.env?.get('SOUND_PROOF_USD_TO_GBP'))});
  const pending=list(await spend.filter(filter,'created_date',1)).length>0;
  return {...run,pending,documents:[...results.values()]};
}
