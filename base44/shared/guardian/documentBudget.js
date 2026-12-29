// Monetary calculations use the same tariff, exchange rate and inclusive output count
// as the ledger. The ledger remains independent of Guardian's monitoring switch.
export const BUDGET_MESSAGE='This document would exceed the 50p limit. Existing work has been kept.';
export class BudgetStop extends Error {
  constructor(message=BUDGET_MESSAGE) { super(message); this.name='BudgetStop'; this.status=409; }
}
const checkedRows=(page,limit)=>{
  const rows=Array.isArray(page)?page:page?.items;
  if(!Array.isArray(rows)||rows.length>=limit||page?.hasMore||page?.nextCursor) throw new BudgetStop('Document cost history could not be confirmed.');
  return rows;
};
const size=value=>new TextEncoder().encode(JSON.stringify(value)).length;

// For small requests a byte bound avoids an extra request. Count larger inputs,
// including the exact images, at the same provider before sending any paid work.
// The count endpoint receives no generation, tools or output instructions.
export async function outputAllowance({request,remaining,fx,fetchImpl,apiKey}) {
  const extra=size(request.text)+384;
  const one=fx/10000;
  let input=size(request.input)+extra;
  const allowance=()=>Math.min(request.max_output_tokens,Math.floor((remaining/one-input*8)/40));
  if(request.model!=='gpt-6.3-astra'||request.prompt_cache_options?.mode!=='explicit' || !Number.isFinite(remaining)||remaining<=0)
    throw new BudgetStop();
  if(allowance()<5000 || typeof request.input[0]?.content!=='string' || input>18000) {
    let counted;
    try {
      const response=await fetchImpl('https://api.openai.com/v1/responses/input_tokens',{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+apiKey},
        body:JSON.stringify({model:request.model,input:request.input}),signal:AbortSignal.timeout(15000)
      });
      if(response.ok) counted=(await response.json()).input_tokens;
    } catch { /* fail closed */ }
    if(!Number.isSafeInteger(counted)||counted<=0) throw new BudgetStop('Input cost could not be verified. No writing request was sent.');
    input=counted+extra;
  }
  // The short-context tariff ceases to apply beyond 272k, already well over 50p.
  const limit=allowance();
  if(!Number.isSafeInteger(limit)||limit<1024||input>272000) throw new BudgetStop();
  return limit;
}

export function operationBudget({store,metadata,writer,keyFor,estimate,limit,fx}) {
  let held=null, prior=null, requested=false;
  const lock=async()=>{
    if(prior!==null) return;
    const m=typeof metadata==='function'?metadata(undefined):metadata;
    if(!m?.identity||!m.projectId) throw new BudgetStop('This document could not be identified.');
    const document_key=await keyFor(m);
    const query={document_key,active:true};
    // Insert before checking, with no expiring lease during paid work. If simultaneous
    // contenders see each other they both stop. Never release a different owner's hold.
    held=await store.DocumentCostHold.create(query);
    if(!held?.id) throw new BudgetStop('The document cost check could not start.');
    const active=checkedRows(await store.DocumentCostHold.filter(query,'created_date',3),3);
    if(active.length!==1||active[0].id!==held.id) throw new BudgetStop('A cost check is already open for this document. Check its status before retrying.');
    const rows=checkedRows(await store.DocumentApiSpend.filter({document_key},'created_date',500),500);
    if(rows.some(r=>!r.calls?.length)) throw new BudgetStop('Previous document usage is incomplete.');
    const cost=estimate(rows,fx);
    if(!cost.complete) throw new BudgetStop('Previous document usage is incomplete. Review it before spending more.');
    prior=cost.estimated_pence;
  };
  const remaining=async()=>{
    try { await lock(); } catch(error) {
      if(error instanceof BudgetStop) throw error;
      throw new BudgetStop('Document cost could not be verified. No further writing was requested.');
    }
    const running=estimate([{calls:writer.calls}],fx);
    if(!running.complete) throw new BudgetStop('Usage could not be confirmed. Further writing has stopped.');
    return limit-prior-running.estimated_pence;
  };
  return {
    async check(projected) {
      if(projected>await remaining()) throw new BudgetStop();
    },
    async reserve(details) {
      const tokens=await outputAllowance({...details,remaining:await remaining(),fx});
      requested=true;
      return tokens;
    },
    async finish(recorded) {
      // Unknown outcomes cannot release space for another charge. Read-only actions
      // and zero-cost reuses have no hold to release.
      if(!held?.id || (requested && !recorded)) return;
      const result=await store.DocumentCostHold.updateMany({id:held.id,active:true},{ $set:{active:false} });
      if(result?.updated!==1) throw Error('Cost hold release unconfirmed');
    }
  };
}
