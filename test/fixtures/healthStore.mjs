// In-memory stand-in for the platform entity layer, rich enough for the real System Health
// recorder, the real projectSharePilot handler and the real watchdog: equality, $in, $nin,
// $ne, $gt, $lt, $or and dotted paths in queries; $set, $inc and $addToSet in updateMany.
// Test-only. It never touches a real database and never sends a real email.

const at = (row, path) => String(path).split('.').reduce((v, k) => (v == null ? undefined : v[k]), row);

export function matches(row, query = {}) {
  return Object.entries(query).every(([key, cond]) => {
    if (key === '$or') return cond.some((q) => matches(row, q));
    const value = at(row, key);
    if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
      if ('$in' in cond) return cond.$in.includes(value);
      if ('$nin' in cond) return Array.isArray(value) ? !cond.$nin.some((x) => value.includes(x)) : !cond.$nin.includes(value);
      if ('$ne' in cond) return value !== cond.$ne;
      if ('$gte' in cond || '$lte' in cond) return value != null &&
        (!('$gte' in cond) || String(value) >= String(cond.$gte)) && (!('$lte' in cond) || String(value) <= String(cond.$lte));
      if ('$gt' in cond) return value != null && String(value) > String(cond.$gt);
      if ('$lt' in cond) return value != null && String(value) < String(cond.$lt);
      return JSON.stringify(value) === JSON.stringify(cond);
    }
    // A missing field and null are the same "unset" state, as on the platform.
    return (value ?? null) === (cond ?? null);
  });
}

function table(name, log) {
  const rows = new Map();
  let counter = 0;
  const sorted = (items, sort) => {
    if (!sort) return items;
    const field = String(sort).replace(/^-/, '');
    const dir = String(sort).startsWith('-') ? -1 : 1;
    return [...items].sort((a, b) => (String(a[field] ?? '') < String(b[field] ?? '') ? -dir : String(a[field] ?? '') > String(b[field] ?? '') ? dir : 0));
  };
  return {
    rows,
    async filter(query = {}, a, b) {
      log?.(name, 'filter');
      const options = typeof a === 'object' && a ? a : { sort: a, limit: b };
      const found = sorted([...rows.values()].filter((r) => matches(r, query)), options.sort);
      const limited = options.limit ? found.slice(0, options.limit) : found;
      return typeof a === 'object' && a ? { items: limited } : limited;
    },
    async list() { return [...rows.values()]; },
    async get(id) { return rows.get(id) || null; },
    async create(data) {
      log?.(name, 'create');
      counter += 1;
      const id = data.id || `${name.toLowerCase()}-${String(counter).padStart(4, '0')}-${Math.random().toString(36).slice(2, 8)}`;
      const now = new Date().toISOString();
      const row = { ...data, id, created_date: now, updated_date: now };
      rows.set(id, row);
      return row;
    },
    async update(id, patch) {
      log?.(name, 'update');
      const row = { ...rows.get(id), ...patch, updated_date: new Date().toISOString() };
      rows.set(id, row);
      return row;
    },
    async updateMany(query, op) {
      log?.(name, 'updateMany');
      let updated = 0;
      for (const [id, row] of rows) {
        if (!matches(row, query)) continue;
        const next = { ...row, ...(op.$set || {}) };
        for (const [k, n] of Object.entries(op.$inc || {})) next[k] = (Number(next[k]) || 0) + n;
        for (const [k, v] of Object.entries(op.$addToSet || {})) next[k] = [...new Set([...(next[k] || []), v])];
        next.updated_date = new Date().toISOString();
        rows.set(id, next);
        updated += 1;
      }
      return { updated };
    },
    async delete(id) { rows.delete(id); },
  };
}

/**
 * @param names  entity names to create
 * @returns a client shaped like the SDK client the shared modules receive, plus `emails`
 *          (every message handed to SendEmail) and `calls` (every entity request made).
 */
export function createHealthClient(names = [], { recipients = ['admin@test.invalid'], alertsEnabled = true, failEmail = false } = {}) {
  const calls = [];
  const log = (entity, op) => calls.push(`${entity}.${op}`);
  const entities = {};
  for (const name of new Set([
    'IncidentOccurrence', 'SystemHealthIncident', 'SystemConfig', 'Project', 'Account', 'ProjectVersion', ...names,
  ])) entities[name] = table(name, log);
  entities.SystemConfig.rows.set('cfg', {
    id: 'cfg', system_health: { alerts_enabled: alertsEnabled, alert_recipients: recipients },
  });
  const emails = [];
  const integrations = { Core: { SendEmail: async (message) => {
    if (failEmail) throw new Error('mail provider unavailable');
    emails.push(message);
    return { ok: true };
  } } };
  const client = { entities, integrations, asServiceRole: { entities, integrations }, auth: { me: async () => null } };
  return { client, entities, emails, calls };
}

export const incidents = (entities) => [...entities.SystemHealthIncident.rows.values()];
export const occurrences = (entities) => [...entities.IncidentOccurrence.rows.values()];