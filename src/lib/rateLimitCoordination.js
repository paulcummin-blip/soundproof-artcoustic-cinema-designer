// Coordinate outstanding work only while a verified limit is active. No
// result or authorisation decision is cached here.
export function retryAfterMs(error, now = Date.now()) {
  const response = error?.originalError?.response ?? error?.response;
  const headers = response?.headers;
  const data = error?.response?.data ?? error?.data ?? response?.data;
  const value = data?.retry_after ?? headers?.get?.("retry-after") ??
    headers?.["retry-after"] ?? headers?.["Retry-After"];
  const raw = typeof value === "number" ? String(value) : value;
  if (typeof raw !== "string") return null;
  if (/^[0-9]{1,10}$/.test(raw)) return Number(raw) * 1000;
  if (!/^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(raw)) return null;
  const at = Date.parse(raw);
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

export function hasRateLimit(error) {
  const data = error?.response?.data ?? error?.data;
  return data?.rate_limited === true || (error?.response?.status ?? error?.status) === 429 ||
    error?.code === "RATE_LIMIT_WAIT";
}

const cancelled = () => Object.assign(new Error("Request scope changed or expired."), { name: "AbortError" });
const waiting = () => Object.assign(new Error("The service is rate limited. Your work is preserved. Try again shortly."), { code: "RATE_LIMIT_WAIT" });

export function createRequestCoordinator({
  scope, now = Date.now, schedule = setTimeout, cancel = clearTimeout, maxWaitMs = 15_000,
} = {}) {
  let generation = 0;
  let sharedUntil = 0;
  let active = false;
  let timer;
  const perAction = new Map();
  const queue = [];
  const blockedUntil = (action) => Math.max(sharedUntil, perAction.get(action) ?? 0);
  const isDeferred = (action) => active || queue.length > 0 || blockedUntil(action) > now();

  async function send(entry) {
    if (entry.generation !== generation || !entry.isCurrent() || now() >= entry.deadline) throw cancelled();
    try {
      return await entry.work();
    } catch (error) {
      const at = now();
      const delay = retryAfterMs(error, at);
      if (entry.generation === generation && delay != null && hasRateLimit(error)) {
        const data = error?.response?.data ?? error?.data;
        if (scope && data?.rate_limit_scope === scope) sharedUntil = Math.max(sharedUntil, at + delay);
        else perAction.set(entry.action, Math.max(perAction.get(entry.action) ?? 0, at + delay));
        pump();
      }
      throw error;
    }
  }

  function pump() {
    if (timer != null) cancel(timer);
    timer = null;
    const at = now();
    let next = Infinity;
    let ready = -1;
    for (let i = 0; i < queue.length; i++) {
      const entry = queue[i];
      if (!entry.isCurrent() || at >= entry.deadline || at >= entry.giveUp) {
        queue.splice(i--, 1);
        entry.reject(at < entry.deadline && at >= entry.giveUp ? waiting() : cancelled());
        continue;
      }
      const until = blockedUntil(entry.action);
      if (until <= at && (ready < 0 || entry.priority < queue[ready].priority)) ready = i;
      if (until > at) next = Math.min(next, until);
      next = Math.min(next, entry.deadline, entry.giveUp);
    }
    if (ready >= 0 && !active) {
      active = true;
      const [entry] = queue.splice(ready, 1);
      void send(entry).then(entry.resolve, entry.reject).finally(() => {
        active = false;
        pump();
      });
    } else if (Number.isFinite(next)) {
      timer = schedule(pump, Math.max(0, next - at));
    }
  }

  function run(action, work, { priority = 1, background = false, isCurrent = () => true, deadline = Infinity } = {}) {
    // A 25 s read limit was rejecting an unsent autosave at the generic
    // 15 s ceiling. Bound queued editing work by its original verified lease.
    const leaseBound = ["renew", "save", "holder", "release"].includes(action) && Number.isFinite(deadline);
    const giveUp = leaseBound ? deadline : now() + maxWaitMs;
    const entry = { action, work, priority, generation, isCurrent, deadline, giveUp };
    if (!isDeferred(action)) return send(entry);
    if (background) return Promise.resolve(null);
    if (leaseBound && blockedUntil(action) >= deadline) return Promise.reject(cancelled());
    if (blockedUntil(action) >= entry.giveUp) return Promise.reject(waiting());
    return new Promise((resolve, reject) => {
      queue.push({ ...entry, resolve, reject });
      pump();
    });
  }

  function reset() {
    generation++;
    sharedUntil = 0;
    perAction.clear();
    queue.splice(0).forEach(entry => entry.reject(cancelled()));
    pump();
  }
  const isCoolingDown = () => active || queue.length > 0 || sharedUntil > now() ||
    [...perAction.values()].some(until => until > now());
  return { run, reset, isCoolingDown };
}
