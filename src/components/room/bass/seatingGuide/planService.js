import { STAGE1_FAMILY_POLICY_VERSION } from '@/components/room/bass/stage1/stage1FamilyRegistry';

// Preliminary arrangements, one result per job (quantity or chosen layout) and input identity. Held
// outside React so view changes reuse them, and remembered in this browser so a
// reopened project does not repeat the search. Never saved into a design.
export const PLAN_VERSION = `seat12a-1/${STAGE1_FAMILY_POLICY_VERSION}`;
const STORAGE_KEY = 'b44_bass_guide_plans_v1';
const LIMIT = 40;
const QUANTITIES = [2, 1, 4];
const listeners = new Set();
let results = null;
let version = 0;
let worker = null;
let workerBase = null;

function load() {
  if (results) return results;
  try { results = new Map(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY)) || []); }
  catch { results = new Map(); }
  return results;
}
function store(key, plan) {
  load().set(key, plan);
  while (results.size > LIMIT) results.delete(results.keys().next().value);
  try {
    // A failed or unqualified search is kept for this session only.
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify([...results].filter(([, p]) => p)));
  } catch { /* storage full or blocked */ }
  version += 1;
  listeners.forEach(listener => listener());
}

export const subscribePlans = listener => { listeners.add(listener); return () => listeners.delete(listener); };
export const planVersion = () => version;
/** undefined = not calculated yet; null = no buildable arrangement. */
export const getPlan = (base, quantity) => load().get(`${base}|${quantity}`);

export function requestPlans(base, selected, includeOthers) {
  // New room, listeners or physics: the previous search is obsolete.
  if (workerBase !== base) { worker?.terminate(); worker = null; workerBase = base; }
  // A chosen layout also needs its quantity's recommendation. The other
  // quantities start only once the selected one is fully mapped.
  const quantity = Number(String(selected).split('|')[0]);
  const quantities = [...new Set([selected, quantity, ...includeOthers ? QUANTITIES : []])]
    .filter(q => getPlan(base, q) === undefined);
  if (!quantities.length) return;
  if (!worker) {
    worker = new Worker(new URL('./preliminary.worker.js', import.meta.url), {type: 'module'});
    worker.onmessage = ({data}) => store(`${base}|${data.quantity}`, data.plan);
    worker.onerror = () => {
      worker?.terminate(); worker = null;
      [selected, ...QUANTITIES].forEach(q => { if (getPlan(base, q) === undefined) store(`${base}|${q}`, null); });
    };
  }
  const input = JSON.parse(base);
  delete input.version;
  delete input.scope;
  worker.postMessage({input, priority: selected, quantities});
}