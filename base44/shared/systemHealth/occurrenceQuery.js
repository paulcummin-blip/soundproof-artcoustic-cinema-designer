const BATCH_SIZE = 200;
const PAGE_SIZE = 25;
const ID = /^[a-f0-9]{24}$/;
const KEY = /^[a-zA-Z0-9_.:-]{1,128}$/;
const FIELDS = {
  account_id: ID, project_id: ID, version_id: ID, operation: KEY,
  frontend_build_id: KEY, backend_release_id: KEY,
  severity: /^(critical|high|medium|low)$/,
};
const ROW_FIELDS = ['id', 'incident_id', 'incident_reference', 'timestamp', 'operation', 'severity',
  'error_code', 'runtime_environment', 'test_run_id', 'account_id', 'project_id', 'version_id', 'frontend_build_id', 'backend_release_id'];

export function occurrenceFilter(input) {
  const start = Date.parse(input.start);
  const end = Date.parse(input.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return null;
  const query = { timestamp: { $gte: new Date(start).toISOString(), $lt: new Date(end).toISOString() } };
  for (const [field, pattern] of Object.entries(FIELDS)) {
    const value = input[field];
    if (!value) continue;
    if (typeof value !== 'string' || !pattern.test(value)) return null;
    query[field] = value;
  }
  return query;
}

async function dealerCounts(entity, ids) {
  const accountIds = [...ids];
  let affectedDealers = 0;
  let known = 0;
  for (let start = 0; start < accountIds.length; start += 100) {
    const batch = accountIds.slice(start, start + 100);
    const accounts = await entity.filter({ id: { $in: batch } }, '-id', batch.length, 0, ['id', 'account_type']);
    for (const account of accounts) {
      if (account.account_type) known++;
      if (account.account_type === 'dealer') affectedDealers++;
    }
  }
  return { affectedDealers, unknownAccountType: accountIds.length - known };
}

export async function queryOccurrences(entity, accountEntity, query, page) {
  const distinct = { account_id: new Set(), project_id: new Set() };
  const missing = { account_id: 0, project_id: 0, version_id: 0, frontend_build_id: 0, backend_release_id: 0 };
  const rows = [];
  const offset = (page - 1) * PAGE_SIZE;
  let total = 0;
  let cursor;
  while (true) {
    const batch = await entity.filter(cursor ? { ...query, id: { $lt: cursor } } : query, '-id', BATCH_SIZE, 0, ROW_FIELDS);
    const items = Array.isArray(batch) ? batch : batch?.items;
    if (!Array.isArray(items)) throw new Error('Unexpected occurrence response');
    if (!items.length) break;
    for (const item of items) {
      if (!ID.test(item.id) || (cursor && item.id >= cursor)) throw new Error('Occurrence pagination did not advance');
      cursor = item.id;
      if (total >= offset && rows.length < PAGE_SIZE) {
        rows.push(Object.fromEntries(ROW_FIELDS.map(field => [field, item[field] ?? null])));
      }
      for (const [field, ids] of Object.entries(distinct)) if (item[field]) ids.add(item[field]);
      for (const field of Object.keys(missing)) if (!item[field]) missing[field]++;
      total++;
    }
    if (total >= 20000) throw new RangeError('Select a narrower date range or add a filter to get exact counts.');
  }
  const dealers = await dealerCounts(accountEntity, distinct.account_id);
  return { rows, total, missing, page, pageSize: PAGE_SIZE, ...dealers,
    affectedAccounts: distinct.account_id.size, affectedProjects: distinct.project_id.size };
}
