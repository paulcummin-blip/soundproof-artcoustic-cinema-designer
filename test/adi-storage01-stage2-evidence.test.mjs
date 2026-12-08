// ADI-STORAGE-01 — Stage 2 raw-transfer evidence in private file storage.
// Runs the REAL client persistence module against the REAL server gateway, with an
// in-memory entity layer (that enforces the documented record limit) and an
// in-memory private file store, using the measured multi-megabyte Stage 2 fixture.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { hasStage2ConfirmationCoverage } from '../src/components/room/bass/stage2/stage2ConfirmationCoverage.js';
import { performSharedEngineeringOperation } from '../base44/shared/sharedEngineeringPersistence.js';
import { isDefinitiveRecordTooLarge, definitiveNotCommitted, EvidenceStorageError } from '../base44/shared/stage2EvidenceStorage.js';
import { encodeEvidence, decodeEvidence } from '../src/components/room/bass/stage2/stage2EvidenceCodec.js';

const RECORD_LIMIT = 250 * 1024; // documented Elite maximum for a single record
// The share pilot is pinned to fixed identities, so the mock data uses them (mocks only;
// no live record is read or written).
const CR = '6afeca03dd5d3a51b1bf7d1b', OTHER = 'acct-other', PAUL_ACC = '6a82f6d2eab0f206c223f012';
const OWNER = '6b103d3c574489d675628ed6', PAUL = '6a830b2bf5c2a90e258e4ba5', STRANGER = 'u-stranger';
const P = '6b12c45c7f5ab82cda166a8b', V = '6b12c4770d47da831e47f3bd', P2 = 'p-owned', V2 = 'v-owned';
const TS = '2026-12-04T10:00:00.000Z';
const bytesOf = (v) => new TextEncoder().encode(JSON.stringify(v)).length;

// ── entity layer ─────────────────────────────────────────────────────────────
const matches = (r, q) => Object.entries(q).every(([k, v]) => (v && typeof v === 'object' && v.$in ? v.$in.includes(r[k]) : r[k] === v));
let seq = 0;
const tooLarge = (row) => {
  if (bytesOf(row) > RECORD_LIMIT) {
    throw Object.assign(new Error('too large'), { status: 413, response: { status: 413, data: { error: 'entity_record_too_large' } } });
  }
};
const table = (rows = []) => ({
  rows,
  filter: async (q = {}, sort, limit = 100, _skip, fields) => {
    const found = rows.filter(r => matches(r, q));
    if (sort === '-updated_date') found.sort((a, b) => String(b.updated_date || '').localeCompare(String(a.updated_date || '')));
    return found.slice(0, limit).map(row => structuredClone(fields
      ? Object.fromEntries(fields.filter(key => key in row).map(key => [key, row[key]])) : row));
  },
  create: async (d) => { const row = { id: `n${++seq}`, updated_date: TS, ...structuredClone(d) }; tooLarge(row); rows.push(row); return structuredClone(row); },
  update: async (id, d) => { const row = rows.find((r) => r.id === id); const next = { ...row, ...structuredClone(d) }; tooLarge(next); Object.assign(row, next); return structuredClone(row); },
  deleteMany: async (q) => { const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return { deleted: hit.length }; },
  updateMany: async (q, u) => { const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => Object.assign(r, u.$set)); return { updated: hit.length }; },
});
const build44 = ({ active = true, pending = null } = {}) => ({
  User: table([
    { id: OWNER, role: 'user', account_id: CR, is_verified: true, soundproof_access_enabled: true },
    { id: PAUL, role: 'user', account_id: PAUL_ACC, is_verified: true, soundproof_access_enabled: true },
    { id: STRANGER, role: 'user', account_id: OTHER, is_verified: true, soundproof_access_enabled: true },
  ]),
  AccountMembership: table([
    { id: '6b10396782a1085403b7d33c', user_id: OWNER, account_id: CR, status: 'active', access_level: 'FULL_ACCESS' },
    { id: '6a830ea1be5e4f5cc807b130', user_id: PAUL, account_id: PAUL_ACC, status: 'active', access_level: 'FULL_ACCESS' },
  ]),
  Account: table([CR, PAUL_ACC, OTHER].map((id) => ({ id, status: 'active', soundproof_eligible: true }))),
  Project: table([
    { id: P, account_id: CR, active_version_id: V, controlled_save: true, updated_date: TS },
    { id: P2, account_id: CR, active_version_id: V2, controlled_save: false, updated_date: TS },
  ]),
  ProjectVersion: table([
    { id: V, project_id: P, account_id: CR, controlled_save: true, updated_date: TS },
    { id: V2, project_id: P2, account_id: CR, controlled_save: false, updated_date: TS },
  ]),
  ProjectSharePilotGrant: table([{
    id: 'g1', created_date: '2026-12-01', project_id: P, version_id: V, owner_account_id: CR, owner_user_id: OWNER,
    recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active, generation: 1, revision: 0, fence: 3,
    holder: { actor: PAUL, session: 's1', fence: 3, expiresAt: Date.now() + 600000 }, pending,
  }]),
  ProjectAnalysisCache: table(), Stage1PlacementCache: table(), Stage2PlacementCache: table(),
  OptimiserRunHistory: table(), EngineeringCacheQuarantine: table(), MonitoredOperation: table(),
});
const memStorage = () => {
  const files = new Map();
  let n = 0;
  const s = {
    files, puts: 0, gets: 0, failPut: false, failGet: false, tamperGet: null,
    put: async (bytes) => {
      s.puts += 1;
      if (s.failPut) throw new Error('upload interrupted');
      const uri = `mp/private/test/${++n}`; files.set(uri, new Uint8Array(bytes)); return uri;
    },
    get: async (uri) => {
      s.gets += 1;
      if (s.failGet) throw new Error('fetch failed');
      const b = files.get(uri);
      if (!b) throw new Error('missing');
      return s.tamperGet ? s.tamperGet(new Uint8Array(b)) : new Uint8Array(b);
    },
  };
  return s;
};
const S = { db: null, session: null, storage: null, ctl: {} };
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const OWNER_S = { id: OWNER, role: 'user', account_id: CR };
const STRANGER_S = { id: STRANGER, role: 'user', account_id: OTHER };
const PAUL_CTL = { editing_session: 's1', editing_fence: 3 };
const gateway = (body, { project = P, version = V } = {}) => performSharedEngineeringOperation(S.db, {
  session: S.session, sharedEditingEnabled: true, sharePilotEnabled: true, storage: S.storage,
  body: { project_id: project, version_id: version, ...S.ctl, ...body },
});
globalThis.__gw = async (body) => {
  const r = await gateway(body);
  if (r.status >= 400) throw Object.assign(new Error(r.body.error), { response: { status: r.status, data: r.body } });
  return r.body;
};

// ── the REAL client persistence module over that gateway ─────────────────────
const stub = `
export const engineeringEntity = (name, p, v) => ({
  filter: async (q, sort, limit) => (await globalThis.__gw({ entity: name, op: 'filter', project_id: p, version_id: (q && q.version_id) || v, query: q, sort, limit })).records,
  create: async (data) => (await globalThis.__gw({ entity: name, op: 'create', project_id: p, version_id: v, data })).record,
  update: async (id, data) => (await globalThis.__gw({ entity: name, op: 'update', project_id: p, version_id: v, id, data })).record,
});
export const readStage2Candidates = (p, v, fields) => globalThis.__gw({
  entity: 'Stage2PlacementCache', op: 'filter', project_id: p, version_id: v,
  sort: '-updated_date', limit: 5, fields, candidate_metadata: true,
});
export const readStage2Candidate = (p, v, id, revision, variant) => globalThis.__gw({
  entity: 'Stage2PlacementCache', op: 'read_evidence', project_id: p, version_id: v, id,
  include_record: true, expected_revision: revision, variant,
});
`;
const bundled = await build({
  entryPoints: ['src/components/room/bass/stage2/stage2PlacementPersistence.js'],
  bundle: true, write: false, format: 'cjs', platform: 'node', alias: { '@': './src' },
  plugins: [{ name: 'gateway-stub', setup(b) {
    b.onResolve({ filter: /engineeringEntityAccess$/ }, () => ({ path: 'gateway', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: stub, loader: 'js' }));
  } }],
});
const mod = { exports: {} };
new Function('module', 'exports', bundled.outputFiles[0].text)(mod, mod.exports);
const { syncStage2PlacementCache, readStage2PlacementCache, isRawTransferCacheValid, isStage2CacheValid } = mod.exports;

// ── fixture ──────────────────────────────────────────────────────────────────
const fx = JSON.parse(readFileSync(new URL('./_live-smoke-data.json', import.meta.url), 'utf8')).stage2;
const rawTransfers = fx.raw_transfers;
const results = { four_sub_result: fx.four_sub_result, overall_best: fx.overall_best, b_evaluated: fx.b_evaluated };
const FP = fx.current_fingerprint, PFP = fx.placement_fingerprint;
const readCache = (project, version, fingerprint = FP, placementFingerprint = PFP) =>
  readStage2PlacementCache(project, version, { fingerprint, placementFingerprint });
const hydrateStage2PlacementCache = async (project, version, _confirmation = FP, placementFingerprint = PFP) =>
  (await readStage2PlacementCache(project, version, { placementFingerprint })).cache;
const sync = (project, version, id) => syncStage2PlacementCache(project, version, FP, results, PFP, rawTransfers, id);
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const report = {};

// ── 1. Ordinary owned project, measured fixture ──────────────────────────────
S.db = build44(); S.session = OWNER_S; S.storage = memStorage();
const inlineBytes = bytesOf({ ...results, raw_transfers: rawTransfers });
assert.ok(inlineBytes > 6_000_000 && inlineBytes > RECORD_LIMIT, 'the old inline record is far over the record limit');
let t0 = performance.now();
assert.ok(await sync(P2, V2), 'owned project: sync succeeds');
report.syncMs = Math.round(performance.now() - t0);
let row = S.db.Stage2PlacementCache.rows[0];
report.entityRecordBytes = bytesOf(row);
report.fileStoredBytes = row.raw_transfers_ref.stored_bytes;
report.fileRawBytes = row.raw_transfers_ref.raw_bytes;
assert.ok(report.entityRecordBytes < RECORD_LIMIT / 2, `metadata record ${report.entityRecordBytes} B sits well under ${RECORD_LIMIT}`);
assert.equal(row.raw_transfers, null);
assert.equal(row.raw_transfers_ref.entry_count, Object.keys(rawTransfers).length);
assert.equal(row.cache_accepted_op_id, row.cache_op_id, 'accepted in the same write for an uncontrolled project');
assert.equal(row.raw_transfers_ref.cache_op_id, row.cache_op_id);
assert.equal(row.raw_transfers_ref.account_id, CR);
assert.equal(row.raw_transfers_ref.placement_fingerprint, PFP);
assert.equal(row.raw_transfers_sha256, row.raw_transfers_ref.sha256);
assert.equal(S.storage.puts, 1);
assert.equal(S.storage.gets, 1, 'verified by readback before the row was written');

t0 = performance.now();
let hydrated = await hydrateStage2PlacementCache(P2, V2);
report.restoreMs = Math.round(performance.now() - t0);
assert.ok(sameJson(hydrated.raw_transfers, rawTransfers), 'lossless: every transfer, curve and seat identity is identical');
assert.equal(Object.keys(hydrated.raw_transfers).length, 10);
for (const [id, rt] of Object.entries(rawTransfers)) {
  assert.ok(sameJson(hydrated.raw_transfers[id].perSeatRawCurves, rt.perSeatRawCurves));
  assert.ok(sameJson(hydrated.raw_transfers[id].perSourcePerSeatComplexTransfers, rt.perSourcePerSeatComplexTransfers));
  assert.ok(sameJson(hydrated.raw_transfers[id].seatIds, rt.seatIds));
  assert.ok(sameJson(hydrated.raw_transfers[id].rspRawCurve, rt.rspRawCurve));
}
assert.equal(hydrated.current_fingerprint, FP);
assert.equal(hydrated.placement_fingerprint, PFP);
assert.ok(isRawTransferCacheValid(hydrated, PFP), 'valid evidence restores with no recalculation');
assert.ok(!isRawTransferCacheValid(hydrated, 'other-fp'), 'a different placement fingerprint is not reused');
assert.ok(!JSON.stringify(hydrated).includes('mp/private'), 'no file URI reaches the client');
// same validity verdict as an equivalent legacy inline record
const legacyEquivalent = { ...hydrated, raw_transfers_ref: null };
assert.equal(isStage2CacheValid(hydrated, FP), isStage2CacheValid(legacyEquivalent, FP));

// Canonical restoration verifies coverage on the server. Only an explicit
// continuation fetches the complete lossless transfer map.
const selection = { entity: 'Stage2PlacementCache', op: 'read_evidence', id: row.id,
  include_record: true, expected_revision: row.updated_date };
const canonical = await gateway({ ...selection, variant: 'canonical' }, { project: P2, version: V2 });
assert.equal(canonical.status, 200);
assert.equal(canonical.body.confirmation_coverage, hasStage2ConfirmationCoverage({ ...row, raw_transfers: rawTransfers }));
assert.equal(canonical.body.payload, undefined);
assert.equal(canonical.body.record.raw_transfers, undefined);
assert.equal(canonical.body.record.raw_transfers_ref, undefined);
assert.equal(canonical.body.record.four_sub_result.bestFinalist.finalistId, row.four_sub_result.bestFinalist.finalistId);
assert.equal(canonical.body.record.four_sub_result.bestFinalist.finalOptimisedBassResponse, undefined);
if (canonical.body.confirmation_coverage) {
  const passive = await readStage2PlacementCache(P2, V2, { fingerprint: FP, placementFingerprint: PFP, restoreRaw: false });
  assert.equal(passive.status, 'loaded');
  assert.ok(isStage2CacheValid(passive.cache, FP));
  assert.equal(passive.cache.raw_transfers, null);
}
const continuation = await gateway({ ...selection, variant: 'raw' }, { project: P2, version: V2 });
assert.equal(continuation.body.record.four_sub_result, undefined);
assert.ok(sameJson(await decodeEvidence(continuation.body), rawTransfers));
assert.ok(!JSON.stringify(continuation.body).includes('mp/private'));
const badRevision = await gateway({ ...selection, variant: 'canonical', expected_revision: 'older' }, { project: P2, version: V2 });
assert.equal(badRevision.status, 409);
S.storage.tamperGet = bytes => { bytes[0] ^= 1; return bytes; };
assert.equal((await gateway({ ...selection, variant: 'canonical' }, { project: P2, version: V2 })).status, 422);
S.storage.tamperGet = null;

// A status-only update never disturbs the stored evidence.
const before = structuredClone(row.raw_transfers_ref);
await gateway({ entity: 'Stage2PlacementCache', op: 'update', id: row.id, data: { status: 'complete' } }, { project: P2, version: V2 });
assert.deepEqual(S.db.Stage2PlacementCache.rows[0].raw_transfers_ref, before);

// Re-sync supersedes: a new file, the row points only at it, the old file is unreferenced.
const oldUri = row.raw_transfers_ref.file_uri;
assert.ok(await sync(P2, V2, row.id));
row = S.db.Stage2PlacementCache.rows[0];
assert.notEqual(row.raw_transfers_ref.file_uri, oldUri);
assert.equal(S.db.Stage2PlacementCache.rows.length, 1);
assert.ok(sameJson((await hydrateStage2PlacementCache(P2, V2)).raw_transfers, rawTransfers));

// ── 2. Legacy inline record stays readable, no migration ─────────────────────
const small = { G: { finalistId: 'G', quantity: 2, perSeatRawCurves: [[1, 2]] } };
S.db.Stage2PlacementCache.rows.push({ id: 'legacy', project_id: P2, version_id: V2, account_id: CR, status: 'complete', current_fingerprint: 'lf', placement_fingerprint: 'lp', raw_transfers: small, stage2_cache_version: hydrated.stage2_cache_version, updated_date: '2020-01-01' });
S.db.Stage2PlacementCache.rows.splice(0, 1); // only the legacy row
const getsBefore = S.storage.gets;
const legacy = await hydrateStage2PlacementCache(P2, V2, 'lf', 'lp');
assert.deepEqual(legacy.raw_transfers, small);
assert.ok(isRawTransferCacheValid(legacy, 'lp'));
assert.equal(S.storage.gets, getsBefore, 'no file read for a legacy record');

// ── 3. Missing / corrupt / mismatched / incomplete evidence fails safely ─────
const fresh = async () => { S.db = build44(); S.session = OWNER_S; S.storage = memStorage(); assert.ok(await sync(P2, V2)); return S.db.Stage2PlacementCache.rows[0]; };
const expectUnavailable = async (label) => {
  const read = await readCache(P2, V2);
  assert.ok(['stale', 'unavailable'].includes(read.status), label);
  assert.equal(read.cache, null, `${label}: no eligible evidence returned`);
};
row = await fresh(); S.storage.files.delete(row.raw_transfers_ref.file_uri); await expectUnavailable('missing file');
row = await fresh(); S.storage.tamperGet = (b) => { b[b.length >> 1] ^= 0xff; return b; }; await expectUnavailable('corrupt file');
row = await fresh(); S.storage.tamperGet = (b) => b.subarray(0, b.length - 10); await expectUnavailable('truncated file');
row = await fresh(); S.storage.failGet = true; await expectUnavailable('storage unreachable');
for (const [label, patch] of [
  ['wrong placement fingerprint on row', (r) => { r.placement_fingerprint = 'forged'; }],
  ['wrong project in reference', (r) => { r.raw_transfers_ref.project_id = 'elsewhere'; }],
  ['wrong version in reference', (r) => { r.raw_transfers_ref.version_id = 'elsewhere'; }],
  ['wrong account in reference', (r) => { r.raw_transfers_ref.account_id = OTHER; }],
  ['wrong operation in reference', (r) => { r.raw_transfers_ref.cache_op_id = 'other-op'; }],
  ['wrong digest on row', (r) => { r.raw_transfers_sha256 = 'f'.repeat(64); }],
  ['wrong schema version', (r) => { r.raw_transfers_ref.schema_version = 99; }],
  ['wrong format', (r) => { r.raw_transfers_ref.format = 'json'; }],
  ['wrong stored length', (r) => { r.raw_transfers_ref.stored_bytes -= 1; }],
]) {
  row = await fresh(); patch(S.db.Stage2PlacementCache.rows[0]); await expectUnavailable(label);
}
// an incomplete evidence payload (valid gzip, fewer entries than recorded) is rejected by the client verifier
{
  const ok = await encodeEvidence({ a: { x: 1 }, b: { x: 2 } });
  const { base64ToBytes, sha256Hex } = await import('../src/components/room/bass/stage2/stage2EvidenceCodec.js');
  const meta = { encoding: 'gzip+base64', payload: ok, sha256: await sha256Hex(base64ToBytes(ok)) };
  const rawLen = new TextEncoder().encode(JSON.stringify({ a: { x: 1 }, b: { x: 2 } })).length;
  assert.deepEqual(await decodeEvidence({ ...meta, raw_bytes: rawLen, entry_count: 2 }), { a: { x: 1 }, b: { x: 2 } });
  await assert.rejects(decodeEvidence({ ...meta, raw_bytes: rawLen, entry_count: 3 }), /INCOMPLETE/);
  await assert.rejects(decodeEvidence({ ...meta, raw_bytes: rawLen + 1, entry_count: 2 }), /LENGTH/);
  await assert.rejects(decodeEvidence({ ...meta, sha256: '0'.repeat(64), raw_bytes: rawLen, entry_count: 2 }), /DIGEST/);
}

// ── 4. Caller cannot forge the server-owned reference or digest ──────────────
S.db = build44(); S.session = OWNER_S; S.storage = memStorage();
let r = await gateway({ entity: 'Stage2PlacementCache', op: 'create', data: {
  current_fingerprint: 'f', placement_fingerprint: 'pf', raw_transfers_ref: { file_uri: 'mp/private/forged', sha256: 'x' },
  raw_transfers_sha256: 'forged', cache_op_id: 'forged', cache_accepted_op_id: 'forged',
} }, { project: P2, version: V2 });
assert.equal(r.status, 200);
row = S.db.Stage2PlacementCache.rows[0];
assert.ok(!row.raw_transfers_ref && !row.raw_transfers_sha256, 'no forged reference survives');
assert.notEqual(row.cache_op_id, 'forged');

// ── 5. Authorisation: owner, stranger, other dealer, revoked collaborator ────
row = await fresh();
const readEv = (session, project = P2, version = V2, id = row.id) => { S.session = session; return gateway({ entity: 'Stage2PlacementCache', op: 'read_evidence', id }, { project, version }); };
assert.equal((await readEv(OWNER_S)).status, 200);
assert.equal((await readEv(STRANGER_S)).status, 403, 'another dealer cannot retrieve the payload');
assert.equal((await readEv({ id: 'nobody', role: 'user', account_id: '' })).status, 403);
S.session = STRANGER_S;
assert.equal((await gateway({ entity: 'Stage2PlacementCache', op: 'filter', query: {} }, { project: P2, version: V2 })).status, 403);
// a row of another project cannot be read through this project's scope
S.db.Stage2PlacementCache.rows.push({ ...structuredClone(row), id: 'foreign-account', account_id: OTHER });
assert.equal((await readEv(OWNER_S, P2, V2, 'foreign-account')).status, 404, 'a row stamped with another account is never served');
assert.equal((await readEv(OWNER_S, P2, 'wrong-version')).status, 403);
{
  const resp = await readEv(OWNER_S);
  assert.ok(!JSON.stringify(resp.body).includes('mp/private'), 'response carries no file URI or URL');
  assert.deepEqual(Object.keys(resp.body).sort(), ['encoding', 'entry_count', 'payload', 'placement_fingerprint', 'raw_bytes', 'schema_version', 'sha256']);
}

// ── 6. Authorised shared project (collaborator holds editing control) ────────
S.db = build44(); S.storage = memStorage(); S.session = PAUL_S; S.ctl = PAUL_CTL;
{
  const probe = await gateway({ entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'probe', placement_fingerprint: 'pf', raw_transfers_gz: await encodeEvidence({ a: { v: 1 } }) } });
  assert.equal(probe.status, 200, JSON.stringify(probe.body));
  S.db.Stage2PlacementCache.rows.length = 0;
}
t0 = performance.now();
assert.ok(await sync(P, V), 'collaborator write with editing control succeeds');
report.sharedSyncMs = Math.round(performance.now() - t0);
row = S.db.Stage2PlacementCache.rows[0];
assert.equal(row.account_id, CR, 'originating dealer account');
assert.equal(row.cache_accepted_op_id, row.cache_op_id, 'accepted only after verified settlement');
assert.equal(S.db.ProjectSharePilotGrant.rows[0].pending, null, 'admission settled');
assert.ok(bytesOf(row) < RECORD_LIMIT / 2);
let h = await hydrateStage2PlacementCache(P, V);
assert.ok(sameJson(h.raw_transfers, rawTransfers));
S.session = OWNER_S; S.ctl = {};
h = await hydrateStage2PlacementCache(P, V);
assert.ok(sameJson(h.raw_transfers, rawTransfers), 'the owner restores the collaborator-written evidence');
// revoked collaborator
S.db.ProjectSharePilotGrant.rows[0].active = false;
S.session = PAUL_S; S.ctl = PAUL_CTL;
assert.equal((await gateway({ entity: 'Stage2PlacementCache', op: 'read_evidence', id: row.id })).status, 403, 'revoked collaborator cannot read evidence');
assert.equal((await gateway({ entity: 'Stage2PlacementCache', op: 'filter', query: {} })).status, 403);
assert.equal(await hydrateStage2PlacementCache(P, V), null, 'revoked collaborator restores nothing');
S.db.ProjectSharePilotGrant.rows[0].active = true;
// collaborator without control cannot write
S.ctl = { editing_session: 'wrong', editing_fence: 3 };
const putsAtRefusal = S.storage.puts;
r = await gateway({ entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'x', placement_fingerprint: 'y', raw_transfers_gz: await encodeEvidence({ a: { v: 1 } }) } });
assert.ok([403, 409].includes(r.status));
assert.equal(S.storage.puts, putsAtRefusal, 'a refused write uploads nothing');

// ── 7. Late, duplicate and superseded writes cannot become eligible ──────────
S.db = build44(); S.storage = memStorage(); S.session = PAUL_S; S.ctl = PAUL_CTL;
assert.ok(await sync(P, V));
row = S.db.Stage2PlacementCache.rows[0];
const accepted = { op: row.cache_op_id, uri: row.raw_transfers_ref.file_uri };
const ev = () => gateway({ entity: 'Stage2PlacementCache', op: 'read_evidence', id: row.id });
assert.equal((await ev()).status, 200);
// (a) unaccepted row: no acceptance evidence
S.db.Stage2PlacementCache.rows[0].cache_accepted_op_id = null;
assert.equal((await ev()).status, 409, 'unaccepted'); assert.equal(await hydrateStage2PlacementCache(P, V), null);
S.db.Stage2PlacementCache.rows[0].cache_accepted_op_id = accepted.op;
// (b) quarantined operation
S.db.EngineeringCacheQuarantine.rows.push({ id: 'q1', project_id: P, version_id: V, cache_entity: 'Stage2PlacementCache', operation_id: accepted.op, stamped: true });
assert.equal((await ev()).status, 409, 'quarantined'); assert.equal(await hydrateStage2PlacementCache(P, V), null);
S.db.EngineeringCacheQuarantine.rows.length = 0;
// (c) STEP-3: an unrelated pending authoritative operation neither bars nor releases an accepted cache
S.db.ProjectSharePilotGrant.rows[0].pending = { id: 'unrelated-save', actor: PAUL, fence: 3, plan: { writes: [] } };
assert.equal((await ev()).status, 200, 'pending authoritative operation does not bar accepted evidence');
S.db.ProjectSharePilotGrant.rows[0].pending = null;
// (d) a late upload by an abandoned operation never touches the accepted cache
const putsBefore = S.storage.puts;
await S.storage.put(new Uint8Array([1, 2, 3])); // late upload: an orphan, unreferenced
assert.equal(S.storage.puts, putsBefore + 1);
assert.deepEqual([S.db.Stage2PlacementCache.rows[0].cache_op_id, S.db.Stage2PlacementCache.rows[0].raw_transfers_ref.file_uri], [accepted.op, accepted.uri]);
assert.ok(sameJson((await hydrateStage2PlacementCache(P, V)).raw_transfers, rawTransfers));
// (e) a duplicate row that is not accepted is ignored; the accepted one wins
S.db.Stage2PlacementCache.rows.push({ ...structuredClone(S.db.Stage2PlacementCache.rows[0]), id: 'dup', cache_op_id: 'dup-op', cache_accepted_op_id: null, updated_date: '2999-01-01' });
assert.ok(sameJson((await hydrateStage2PlacementCache(P, V)).raw_transfers, rawTransfers));
S.db.Stage2PlacementCache.rows.pop();
// (f) a superseding write replaces the reference atomically; only its own file is read
assert.ok(await sync(P, V, row.id));
const superseded = S.db.Stage2PlacementCache.rows[0];
assert.notEqual(superseded.cache_op_id, accepted.op);
assert.notEqual(superseded.raw_transfers_ref.file_uri, accepted.uri);
assert.ok(sameJson((await hydrateStage2PlacementCache(P, V)).raw_transfers, rawTransfers));

// ── 8. Interrupted storage: nothing committed, work not blocked, no stale cache ──
for (const mode of ['failPut', 'failGet', 'badBytes']) {
  S.db = build44(); S.storage = memStorage(); S.session = PAUL_S; S.ctl = PAUL_CTL;
  if (mode === 'badBytes') S.storage.tamperGet = (b) => b.subarray(0, b.length - 1);
  else S.storage[mode] = true;
  r = await gateway({ entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'f', placement_fingerprint: 'pf', raw_transfers_gz: await encodeEvidence({ a: { v: 1 } }) } });
  assert.equal(r.status, 502, mode); assert.match(r.body.error, /^EVIDENCE_/);
  assert.equal(S.db.Stage2PlacementCache.rows.length, 0, `${mode}: no row without verified evidence`);
  assert.equal(S.db.ProjectSharePilotGrant.rows[0].pending, null, `${mode}: nothing is ever left pending`);
  S.storage[mode] = false; S.storage.tamperGet = null;
  r = await gateway({ entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'f2', placement_fingerprint: 'pf', raw_transfers_gz: await encodeEvidence({ a: { v: 1 } }) } });
  assert.equal(r.status, 200, `${mode}: the next write is admitted`);
}
// a crashed process leaves nothing pending and no row: the replaceable cache is simply rebuilt
{
  S.db = build44(); S.storage = memStorage(); S.session = PAUL_S; S.ctl = PAUL_CTL;
  S.storage.put = async () => new Promise(() => {}); // never returns: process dies mid-upload
  const hung = gateway({ entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'f', placement_fingerprint: 'pf', raw_transfers_gz: await encodeEvidence({ a: { v: 1 } }) } });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(S.db.ProjectSharePilotGrant.rows[0].pending, null, 'no admission was taken, so no recovery is needed');
  assert.equal(S.db.Stage2PlacementCache.rows.length, 0);
  void hung;
}

// ── 9. Definitive record-size rejection ──────────────────────────────────────
const refusal = (extra = {}) => Object.assign(new Error('x'), { status: 413, response: { status: 413, data: { error: 'entity_record_too_large' } }, ...extra });
assert.ok(isDefinitiveRecordTooLarge(refusal()));
assert.ok(isDefinitiveRecordTooLarge({ originalError: { response: { status: 413, data: { code: 'entity_record_too_large' } } } }));
for (const bad of [
  { status: 413 }, { response: { status: 413, data: {} } }, { response: { status: 413, data: 'entity_record_too_large' } },
  { response: { status: 500, data: { error: 'entity_record_too_large' } } }, { code: 'ERR_NETWORK' },
  { code: 'ETIMEDOUT' }, { message: 'entity_record_too_large' }, new Error('timeout'), null, undefined,
  { response: { status: 413, data: { error: 'payload_too_large' } } },
]) assert.equal(isDefinitiveRecordTooLarge(bad), false, JSON.stringify(bad));
assert.equal(definitiveNotCommitted(new EvidenceStorageError('EVIDENCE_UPLOAD_FAILED')), 'EVIDENCE_UPLOAD_FAILED');
assert.equal(definitiveNotCommitted(refusal()), 'RECORD_TOO_LARGE');
assert.equal(definitiveNotCommitted(new Error('ambiguous')), null);

// controlled: a definitively refused cache write is released and does not block saves
S.db = build44(); S.storage = memStorage(); S.session = PAUL_S; S.ctl = PAUL_CTL;
const realCreate = S.db.Stage2PlacementCache.create;
S.db.Stage2PlacementCache.create = async () => { throw refusal(); };
r = await gateway({ entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'big' } });
assert.deepEqual([r.status, r.body.error], [413, 'RECORD_TOO_LARGE']);
assert.equal(S.db.ProjectSharePilotGrant.rows[0].pending, null, 'nothing is left pending');
assert.equal(S.db.Stage2PlacementCache.rows.length, 0);
const op = S.db.MonitoredOperation.rows.find((m) => m.error_code === 'RECORD_TOO_LARGE');
assert.equal(op?.data_committed, false);
S.db.Stage2PlacementCache.create = realCreate;
assert.equal((await gateway({ entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'ok' } })).status, 200, 'the next write is not blocked');
assert.equal(S.db.ProjectSharePilotGrant.rows[0].pending, null);
// the fence still applies: another session cannot use the release path
S.db.Stage2PlacementCache.create = async () => { throw refusal(); };
S.ctl = { editing_session: 'other', editing_fence: 3 };
r = await gateway({ entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'z' } });
assert.ok([403, 409].includes(r.status) && r.body.error !== 'RECORD_TOO_LARGE');
S.ctl = PAUL_CTL;

// ambiguous failures stay uncertain and keep every protection
for (const [label, error] of [
  ['network', Object.assign(new Error('net'), { code: 'ERR_NETWORK' })],
  ['timeout', Object.assign(new Error('t'), { code: 'ETIMEDOUT' })],
  ['bare 413', Object.assign(new Error('x'), { response: { status: 413, data: {} } })],
  ['429', Object.assign(new Error('x'), { response: { status: 429, data: {} } })],
  ['500', Object.assign(new Error('x'), { response: { status: 500, data: { error: 'entity_record_too_large' } } })],
]) {
  S.db = build44(); S.session = PAUL_S; S.ctl = PAUL_CTL; S.storage = memStorage();
  S.db.Stage2PlacementCache.create = async () => { throw error; };
  r = await gateway({ entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'u' } });
  assert.deepEqual([r.status, r.body.error], [409, 'WRITE_UNCERTAIN'], label);
  assert.equal(S.db.ProjectSharePilotGrant.rows[0].pending, null, `${label}: a replaceable cache write leaves nothing pending`);
}
// authoritative (non placement-cache) writes are never released by this classification
S.db = build44(); S.session = PAUL_S; S.ctl = PAUL_CTL; S.storage = memStorage();
S.db.ProjectAnalysisCache.create = async () => { throw refusal(); };
r = await gateway({ entity: 'ProjectAnalysisCache', op: 'create', data: { current_fingerprint: 'a' } });
assert.deepEqual([r.status, r.body.error], [409, 'WRITE_UNCERTAIN']);
assert.ok(S.db.ProjectSharePilotGrant.rows[0].pending, 'ProjectAnalysisCache stays protected');
// ordinary owned project: a clear refusal and nothing stored
S.db = build44(); S.session = OWNER_S; S.ctl = {}; S.storage = memStorage();
S.db.Stage2PlacementCache.create = async () => { throw refusal(); };
r = await gateway({ entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'u' } }, { project: P2, version: V2 });
assert.deepEqual([r.status, r.body.error], [413, 'RECORD_TOO_LARGE']);

// ── 10. Oversized evidence is refused up front; storage unavailable fails clearly ─
S.db = build44(); S.session = OWNER_S; S.ctl = {}; S.storage = null;
r = await gateway({ entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'f', placement_fingerprint: 'pf', raw_transfers_gz: await encodeEvidence({ a: { v: 1 } }) } }, { project: P2, version: V2 });
assert.deepEqual([r.status, r.body.error], [503, 'EVIDENCE_STORAGE_UNAVAILABLE']);
S.storage = memStorage();
r = await gateway({ entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'f', placement_fingerprint: 'pf', raw_transfers_gz: 'not-gzip-at-all' } }, { project: P2, version: V2 });
assert.deepEqual([r.status, r.body.error], [400, 'INVALID_EVIDENCE']);
assert.equal(S.db.Stage2PlacementCache.rows.length, 0);

// ── 11. Record limit is what protected the old format ────────────────────────
S.db = build44(); S.session = OWNER_S; S.storage = memStorage();
await assert.rejects(S.db.Stage2PlacementCache.create({ ...results, raw_transfers: rawTransfers }), (e) => e.response.status === 413);

console.log('ADI-STORAGE-01 measurements', JSON.stringify({ ...report, inlineRecordBytes: inlineBytes, recordLimitBytes: RECORD_LIMIT }));
console.log('ADI-STORAGE-01 tests passed');

// The discovery response remains compact even with historical ineligible payloads.
row = await fresh();
const original = structuredClone(row);
for (let n = 1; n <= 4; n++) {
  S.db.Stage2PlacementCache.rows.push({
    ...original, id: 'newer-' + n, updated_date: '2026-12-05T10:00:0' + n + '.000Z',
    current_fingerprint: 'another-confirmation-' + n, placement_fingerprint: 'another-placement-' + n,
  });
}
const candidates = await gateway({
  entity: 'Stage2PlacementCache', op: 'filter', sort: '-updated_date', limit: 5, candidate_metadata: true,
  fields: ['id', 'updated_date', 'status', 'current_fingerprint', 'placement_fingerprint'],
}, { project: P2, version: V2 });
assert.equal(candidates.body.records.length, 5);
assert.ok(!JSON.stringify(candidates.body).includes('four_sub_result'));
assert.ok(!JSON.stringify(candidates.body).includes('raw_transfers'));
const beforeSelect = S.storage.gets;
assert.ok(isRawTransferCacheValid(await hydrateStage2PlacementCache(P2, V2), PFP));
assert.equal(S.storage.gets - beforeSelect, 1, 'only the compatible candidate fetches private evidence');

const newer = S.db.Stage2PlacementCache.rows.at(-1);
Object.assign(newer, original, {
  id: 'newer-exact', updated_date: '2026-12-06T10:00:00.000Z',
  raw_transfers_ref: { ...original.raw_transfers_ref, sha256: 'corrupt' },
});
const beforeFallback = S.storage.gets;
assert.ok(isRawTransferCacheValid(await hydrateStage2PlacementCache(P2, V2), PFP));
assert.ok(S.storage.gets - beforeFallback <= 2, 'the older exact record is checked after definitive invalidity');

newer.raw_transfers_ref = original.raw_transfers_ref;
S.storage.failGet = true;
const beforeThrottle = S.storage.gets;
const unavailable = await readCache(P2, V2);
assert.equal(unavailable.status, 'unavailable');
assert.equal(S.storage.gets - beforeThrottle, 1, 'a temporary failure does not try older evidence');
assert.equal((await readCache('unknown', 'version')).status, 'denied');
S.storage.failGet = false;
S.db.Stage2PlacementCache.rows.length = 0;
assert.equal((await readCache(P2, V2)).status, 'missing');
console.log('PASS Stage 2 compact selection, corrupt fallback, unavailable preference, isolation and missing evidence');