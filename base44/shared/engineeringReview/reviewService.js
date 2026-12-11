// reviewService.js
// ---------------------------------------------------------------------------
// Private Engineering Review (Phase 1): the server operations.
//
// ONE entry point, performEngineeringReviewOperation(service, ctx), used by the
// engineeringReview function and by the tests. It owns every access decision:
//
//   capture / attach_electronic   a signed-in dealer session with Sound Proof
//                                 access, for a project its OWN account owns
//                                 (or the platform administrator). The stored
//                                 Project and ProjectVersion decide ownership;
//                                 nothing the caller sends is trusted for it.
//   list / get / annotate         the verified platform administrator ONLY. A
//                                 dealer, an unverified login or an anonymous
//                                 call is refused before any record is read.
//
// Everything stored passes the whitelist in reviewEvidenceContract.js. This
// module reads and writes only the two review entities (service-only) and reads
// Project/ProjectVersion for ownership. It never writes to a project, version,
// engineering cache or dealer record, so it cannot affect a dealer's design,
// calculation or save.
// ---------------------------------------------------------------------------

import {
  REVIEW_LIMITS, REVIEW_SCHEMA_VERSION, REVIEW_STATUSES, ReviewContractError,
  sanitizeReviewPayload, sanitizeElectronicResult, computeSetKey, computeContentDigest,
  buildReviewSummary, validateAnnotation, aggregateReviewStatus, isProtectedFromRetention,
} from "./reviewEvidenceContract.js";
import { loadOwnedProjectVersion } from "../publishedEngineeringRead.js";

const SET_KEY = /^[a-f0-9]{64}$/;
const ID24 = /^[a-f0-9]{24}$/i;
const LIST_PAGE_MAX = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

const reply = (status, body) => ({ status, body });
const records = (result) => (Array.isArray(result) ? result : Array.isArray(result?.items) ? result.items : []);
const isoNow = (now) => (now ? now() : new Date()).toISOString();

export const hasSoundProofAccess = (access) =>
  access?.allowed === true && (access.isMasterAdmin === true || access.capabilities?.soundProof === true);
export const isVerifiedAdministrator = (access) => access?.allowed === true && access.isMasterAdmin === true;

// ── Reads ──────────────────────────────────────────────────────────────────

async function findSetsByKey(entities, setKey) {
  return records(await entities.EngineeringReviewSet.filter({ set_key: setKey }, { limit: 5 }));
}

async function findEvidenceByKey(entities, setKey) {
  return records(await entities.EngineeringReviewEvidence.filter({ set_key: setKey }, { limit: 5 }));
}

const byAge = (a, b) => String(a.created_date || "").localeCompare(String(b.created_date || "")) || String(a.id).localeCompare(String(b.id));

async function deleteSetAndEvidence(entities, set) {
  const evidence = await findEvidenceByKey(entities, set.set_key);
  for (const row of evidence) await entities.EngineeringReviewEvidence.delete(row.id);
  await entities.EngineeringReviewSet.delete(set.id);
}

/** What the list returns for one set: no evidence, no notes, no trail. */
export function toListRow(set) {
  return {
    id: set.id,
    set_key: set.set_key,
    project_id: set.project_id,
    version_id: set.version_id,
    project_name: set.project_name ?? null,
    client_name: set.client_name ?? null,
    dealer_name: set.dealer_name ?? null,
    version_name: set.version_name ?? null,
    captured_at: set.captured_at,
    has_stage2: set.has_stage2 === true,
    has_electronic: set.has_electronic === true,
    recommended_count: set.recommended_count ?? 0,
    no_quantity_qualifies: set.no_quantity_qualifies === true,
    summary: set.summary ?? null,
    review_status: set.review_status || "unreviewed",
    evidence_bytes: set.evidence_bytes ?? null,
    digest_mismatch_count: set.digest_mismatch_count ?? 0,
    reviewed_at: set.reviewed_at ?? null,
    updated_date: set.updated_date ?? null,
  };
}

// ── Retention ──────────────────────────────────────────────────────────────

/**
 * Keep the newest `perVersionUnreviewedCap` unreviewed sets of one version and
 * drop unreviewed sets older than the age limit. A set the administrator has
 * reviewed or annotated is never touched. Best effort: a failure here never
 * fails the capture that triggered it.
 */
export async function pruneUnreviewedForVersion(entities, { projectId, versionId, keepSetKey, now }) {
  const siblings = records(await entities.EngineeringReviewSet.filter(
    { project_id: projectId, version_id: versionId }, { sort: "-captured_at", limit: 200 },
  ));
  const cutoff = (now ? now() : new Date()).getTime() - REVIEW_LIMITS.unreviewedMaxAgeDays * DAY_MS;
  const unreviewed = siblings.filter((set) => !isProtectedFromRetention(set));
  const doomed = unreviewed.filter((set, index) =>
    set.set_key !== keepSetKey
    && (index >= REVIEW_LIMITS.perVersionUnreviewedCap || new Date(set.captured_at).getTime() < cutoff));
  for (const set of doomed) await deleteSetAndEvidence(entities, set);
  return doomed.length;
}

// ── Dealer operations ──────────────────────────────────────────────────────

function ownershipFailure(error) {
  if (error?.code === "FORBIDDEN") return reply(403, { error: "FORBIDDEN" });
  if (error?.code === "PROJECT_NOT_FOUND" || error?.code === "VERSION_NOT_FOUND") return reply(404, { error: error.code });
  return null;
}

async function capture(service, { access, session, body, now }) {
  const { entities } = service;
  const { payload, bytes } = sanitizeReviewPayload(body.payload);
  let owned;
  try {
    owned = await loadOwnedProjectVersion(service, payload.project_id, payload.version_id, access);
  } catch (error) {
    const failure = ownershipFailure(error);
    if (failure) return failure;
    throw error;
  }
  const { project, version } = owned;

  const setKey = await computeSetKey(payload);
  const digest = await computeContentDigest(payload);

  const existing = await findSetsByKey(entities, setKey);
  if (existing.length) {
    const first = [...existing].sort(byAge)[0];
    if (first.digest !== digest) {
      await entities.EngineeringReviewSet.update(first.id, { digest_mismatch_count: (first.digest_mismatch_count || 0) + 1 });
      return reply(200, { ok: true, result: "exists_different_content", set_key: setKey });
    }
    return reply(200, { ok: true, result: "exists", set_key: setKey });
  }

  const listing = buildReviewSummary(payload);
  // Evidence first: a listing row never points at evidence that does not exist.
  const evidence = await entities.EngineeringReviewEvidence.create({
    set_key: setKey,
    project_id: payload.project_id,
    version_id: payload.version_id,
    evidence: payload,
    electronic_results: [],
    evidence_bytes: bytes,
  });
  let set;
  try {
    set = await entities.EngineeringReviewSet.create({
      set_key: setKey,
      schema_version: REVIEW_SCHEMA_VERSION,
      project_id: payload.project_id,
      version_id: payload.version_id,
      account_id: String(project.account_id || "") || null,
      project_name: project.name || null,
      client_name: project.client_name || null,
      dealer_name: project.dealer_name || null,
      version_name: version.version_name || null,
      captured_at: isoNow(now),
      captured_by_user_id: session?.id || null,
      stage1_fingerprint: payload.stage1.fingerprint,
      stage2_fingerprint: payload.stage2?.fingerprint || null,
      digest,
      digest_mismatch_count: 0,
      evidence_bytes: bytes,
      has_stage2: listing.has_stage2,
      has_electronic: false,
      recommended_count: listing.recommended_count,
      no_quantity_qualifies: listing.no_quantity_qualifies,
      summary: listing.summary,
      review_status: "unreviewed",
      reviews: {},
      review_log: [],
      reviewed_at: null,
      reviewed_by: null,
    });
  } catch (error) {
    await entities.EngineeringReviewEvidence.delete(evidence.id).catch(() => {});
    throw error;
  }

  // Two captures of the same set can race. The oldest record wins; the other
  // removes itself, so one set key is never stored twice.
  const all = records(await entities.EngineeringReviewSet.filter({ set_key: setKey }, { limit: 5 }));
  if (all.length > 1) {
    const winner = [...all].sort(byAge)[0];
    if (winner.id !== set.id) {
      await entities.EngineeringReviewSet.delete(set.id).catch(() => {});
      await entities.EngineeringReviewEvidence.delete(evidence.id).catch(() => {});
      return reply(200, { ok: true, result: "exists", set_key: setKey });
    }
  }

  let pruned = 0;
  try {
    pruned = await pruneUnreviewedForVersion(entities, { projectId: payload.project_id, versionId: payload.version_id, keepSetKey: setKey, now });
  } catch { /* retention is best effort */ }
  return reply(200, { ok: true, result: "created", set_key: setKey, pruned });
}

async function attachElectronic(service, { access, body }) {
  const { entities } = service;
  if (typeof body.set_key !== "string" || !SET_KEY.test(body.set_key)) return reply(400, { error: "INVALID_REQUEST" });
  const result = sanitizeElectronicResult(body.result);
  const [set] = await findSetsByKey(entities, body.set_key);
  if (!set) return reply(404, { error: "SET_NOT_FOUND" });
  try {
    // Ownership is judged from the stored set's own project and version.
    await loadOwnedProjectVersion(service, set.project_id, set.version_id, access);
  } catch (error) {
    const failure = ownershipFailure(error);
    if (failure) return failure;
    throw error;
  }
  const [evidence] = await findEvidenceByKey(entities, body.set_key);
  if (!evidence) return reply(404, { error: "EVIDENCE_NOT_FOUND" });
  const current = Array.isArray(evidence.electronic_results) ? evidence.electronic_results : [];
  if (current.some((row) => row?.plan_key === result.plan_key)) return reply(200, { ok: true, result: "exists", set_key: body.set_key });
  const next = [...current, result].slice(-REVIEW_LIMITS.maxElectronicPerSet);
  await entities.EngineeringReviewEvidence.update(evidence.id, { electronic_results: next });
  if (set.has_electronic !== true) await entities.EngineeringReviewSet.update(set.id, { has_electronic: true });
  return reply(200, { ok: true, result: "attached", set_key: body.set_key });
}

// ── Administrator operations ───────────────────────────────────────────────

async function list(entities, { body }) {
  const query = {};
  if (body.review_status !== undefined && body.review_status !== null && body.review_status !== "") {
    if (!REVIEW_STATUSES.includes(body.review_status)) return reply(400, { error: "INVALID_REQUEST" });
    query.review_status = body.review_status;
  }
  if (body.project_id) {
    if (!ID24.test(String(body.project_id))) return reply(400, { error: "INVALID_REQUEST" });
    query.project_id = body.project_id;
  }
  const limit = Math.max(1, Math.min(LIST_PAGE_MAX, Number.isInteger(body.limit) ? body.limit : LIST_PAGE_MAX));
  const options = { sort: "-captured_at", limit };
  if (typeof body.cursor === "string" && body.cursor) options.cursor = body.cursor;
  const page = await entities.EngineeringReviewSet.filter(query, options);
  const out = { items: records(page).map(toListRow), has_more: page?.has_more === true, next_cursor: page?.next_cursor || null };
  if (!options.cursor) {
    const counts = await Promise.all(REVIEW_STATUSES.map((status) => entities.EngineeringReviewSet.count({ review_status: status })));
    out.counts = Object.fromEntries(REVIEW_STATUSES.map((status, index) => [status, counts[index]]));
  }
  return reply(200, out);
}

async function get(entities, { body }) {
  if (typeof body.set_key !== "string" || !SET_KEY.test(body.set_key)) return reply(400, { error: "INVALID_REQUEST" });
  const [set] = await findSetsByKey(entities, body.set_key);
  if (!set) return reply(404, { error: "SET_NOT_FOUND" });
  const [evidence] = await findEvidenceByKey(entities, body.set_key);
  return reply(200, {
    set,
    evidence: evidence?.evidence ?? null,
    electronic_results: Array.isArray(evidence?.electronic_results) ? evidence.electronic_results : [],
  });
}

async function annotate(entities, { session, body, now }) {
  if (typeof body.set_key !== "string" || !SET_KEY.test(body.set_key)) return reply(400, { error: "INVALID_REQUEST" });
  const [set] = await findSetsByKey(entities, body.set_key);
  if (!set) return reply(404, { error: "SET_NOT_FOUND" });
  const quantities = (set.summary?.quantities || []).map((q) => q.quantity);
  const { target, status, note } = validateAnnotation(body, quantities);
  // A note is never silently overwritten by a stale screen.
  if (typeof body.expected_updated_date === "string" && set.updated_date && body.expected_updated_date !== set.updated_date) {
    return reply(409, { error: "CONFLICT", set });
  }
  const at = isoNow(now);
  const by = session?.email || session?.full_name || session?.id || "administrator";
  const reviews = { ...(set.reviews || {}), [target]: { status, note, updated_at: at, updated_by: by } };
  const reviewLog = [...(Array.isArray(set.review_log) ? set.review_log : []), {
    at, by, target, status, note_excerpt: note.slice(0, 400),
  }].slice(-REVIEW_LIMITS.maxLogEntries);
  await entities.EngineeringReviewSet.update(set.id, {
    reviews,
    review_status: aggregateReviewStatus(reviews),
    review_log: reviewLog,
    reviewed_at: at,
    reviewed_by: by,
  });
  const [fresh] = await findSetsByKey(entities, body.set_key);
  return reply(200, { ok: true, set: fresh || set });
}

// ── Entry point ────────────────────────────────────────────────────────────

const DEALER_ACTIONS = new Set(["capture", "attach_electronic"]);
const ADMIN_ACTIONS = new Set(["list", "get", "annotate"]);

/**
 * @param {{entities: object}} service — the service-role client
 * @param {{access: object, session: object, body: object, now?: Function}} ctx
 * @returns {Promise<{status: number, body: object}>}
 */
export async function performEngineeringReviewOperation(service, ctx) {
  const { access, body } = ctx;
  if (!ctx.session?.id || !access) return reply(401, { error: "UNAUTHENTICATED" });
  const action = body?.action;
  const isDealer = DEALER_ACTIONS.has(action);
  const isAdmin = ADMIN_ACTIONS.has(action);
  if (!isDealer && !isAdmin) return reply(400, { error: "INVALID_REQUEST" });
  // Authorisation is decided before any record is read.
  if (isAdmin && !isVerifiedAdministrator(access)) return reply(403, { error: "FORBIDDEN" });
  if (isDealer && !hasSoundProofAccess(access)) return reply(403, { error: "FORBIDDEN" });

  try {
    const { entities } = service;
    if (action === "capture") return await capture(service, ctx);
    if (action === "attach_electronic") return await attachElectronic(service, ctx);
    if (action === "list") return await list(entities, ctx);
    if (action === "get") return await get(entities, ctx);
    return await annotate(entities, ctx);
  } catch (error) {
    if (error instanceof ReviewContractError) return reply(400, { error: error.code, message: error.message });
    return reply(500, { error: "ENGINEERING_REVIEW_FAILED", message: error?.message || "The operation could not be completed." });
  }
}