import { guidePlan } from '@/components/room/bass/seatingGuide/guideField';

// Acoustic fields, keyed by the complete physical setup, calculated by a small
// pool of identical evaluators. Order: seat checks, the displayed arrangement,
// then the other quantities. Same points and maths as a single worker.
const FIELD_LIMIT = 96;
const SEAT_LIMIT = 600;
const listeners = new Set();
const fields = new Map();
const jobs = new Map();
const seatDepths = new Map();
const failed = new Set();
const keyVersions = new Map();
let wanted = [];
let background = [];
let seatTask = null;
let workers = null;
let version = 0;
let taskId = 0;

export const subscribeFields = listener => { listeners.add(listener); return () => listeners.delete(listener); };
export const fieldVersion = key => keyVersions.get(key) ?? 0;
export const getField = key => fields.get(key);
export const fieldFailed = key => failed.has(key);
export const getSeatDepth = (key, position) => seatDepths.get(`${key}|${JSON.stringify(position)}`);
const emit = key => { keyVersions.set(key, ++version); bounded(keyVersions, 512); listeners.forEach(listener => listener()); };
const bounded = (map, limit) => { while (map.size > limit) map.delete(map.keys().next().value); };

function createWorker() {
  const slot = {task: null, worker: null};
  slot.worker = new Worker(new URL('./guide.worker.js', import.meta.url), {type: 'module'});
  slot.worker.onmessage = ({data}) => {
    const task = slot.task;
    if (!task || data.id !== task.id) return;
    slot.task = null;
    if (data.values) task.done(data.values);
    else { failed.add(task.setupKey); jobs.delete(task.setupKey); emit(task.setupKey); }
    pump();
  };
  slot.worker.onerror = () => {
    const task = slot.task;
    slot.task = null;
    if (task) { failed.add(task.setupKey); jobs.delete(task.setupKey); emit(task.setupKey); }
    slot.worker.terminate();
    workers = workers.filter(other => other !== slot);
  };
  return slot;
}

function fieldTask(setupKey) {
  if (fields.get(setupKey)?.complete || failed.has(setupKey)) return null;
  let job = jobs.get(setupKey);
  if (!job) {
    const plan = guidePlan(JSON.parse(setupKey));
    job = {plan, pass: 0, next: 0, inflight: 0};
    jobs.set(setupKey, job);
  }
  const {points, step} = job.plan.passes[job.pass];
  if (job.next >= points.length) return null; // waiting for this pass to return
  const chunk = points.slice(job.next, job.next + job.plan.batchSize);
  job.next += chunk.length;
  job.inflight += 1;
  return {setupKey, includeFocusSamples: true, points: chunk.map(({x, y, z}) => ({x, y, z})), done: values => {
    if (jobs.get(setupKey) !== job) return;
    job.plan.apply(chunk, values);
    job.inflight -= 1;
    if (job.inflight || job.next < points.length) return;
    fields.delete(setupKey);
    fields.set(setupKey, job.plan.field(step));
    bounded(fields, FIELD_LIMIT);
    job.pass += 1;
    job.next = 0;
    if (job.pass >= job.plan.passes.length) jobs.delete(setupKey);
    emit(setupKey);
  }};
}

function nextTask(allowBackground) {
  if (seatTask) { const task = seatTask; seatTask = null; return task; }
  for (const key of wanted) {
    const task = fieldTask(key);
    if (task) return task;
  }
  if (allowBackground) for (const key of background) {
    const task = fieldTask(key);
    if (task) return {...task,background:true};
  }
  return null;
}

function pump() {
  if (!workers?.length) {
    const size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
    workers = Array.from({length: size}, createWorker);
  }
  for (const slot of workers) {
    if (slot.task) continue;
    // Prepare standard placements earlier, while reserving capacity for live seat checks.
    const backgroundLimit = Math.max(1, Math.min(2, workers.length - 1));
    const task = nextTask(workers.filter(other => other.task?.background).length < backgroundLimit);
    if (!task) return;
    slot.task = {...task, id: ++taskId};
    slot.worker.postMessage({id: taskId, setupKey: task.setupKey, points: task.points, includeFocusSamples: task.includeFocusSamples});
  }
}

export function wantFields(keys, speculative = []) {
  wanted = [...new Set(keys)];
  background = [...new Set(speculative)].filter(key=>!wanted.includes(key));
  for (const key of jobs.keys()) if (!wanted.includes(key)&&!background.includes(key)) jobs.delete(key);
  if (wanted.length||background.length) pump();
}

/** Exact listener checks. Only the latest request waits; known seats are reused. */
export function checkSeats(setupKey, positions) {
  const missing = positions.filter(p => !getSeatDepth(setupKey, p));
  if (!missing.length) return;
  seatTask = {setupKey, points: missing, done: values => {
    values.forEach((value, i) => seatDepths.set(`${setupKey}|${JSON.stringify(missing[i])}`, value));
    bounded(seatDepths, SEAT_LIMIT);
    emit(setupKey);
  }};
  pump();
}