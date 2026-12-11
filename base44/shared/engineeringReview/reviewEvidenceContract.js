// reviewEvidenceContract.js
// ---------------------------------------------------------------------------
// Private Engineering Review (Phase 1): the evidence contract.
//
// The ONE authority for what an archived recommendation set may contain. The
// browser builds a compact payload from the recommendations the dealer was
// actually shown; the server runs it through `sanitizeReviewPayload` before
// anything is stored. The sanitiser is a WHITELIST: unknown keys are dropped,
// every number must be finite, every array is length-bounded and the whole
// payload is size-bounded, so the capture endpoint cannot be used to park
// arbitrary data in the store.
//
// Pure module: no entity access, no network, no acoustic maths. It re-states
// nothing: every value it keeps is copied verbatim from the evidence the
// presentation already used.
// ---------------------------------------------------------------------------

export const REVIEW_SCHEMA_VERSION = 1;
export const REVIEW_QUANTITIES = Object.freeze([1, 2, 4]);
export const REVIEW_STATUSES = Object.freeze(["unreviewed", "accepted", "challenged", "investigating"]);
export const REVIEW_TARGETS = Object.freeze(["set", "q1", "q2", "q4"]);

export const REVIEW_LIMITS = Object.freeze({
  maxPayloadBytes: 160 * 1024,
  maxElectronicBytes: 24 * 1024,
  maxSeats: 64,
  maxFrequencies: 200,
  maxStage2Options: 12,
  maxBlobNodes: 3000,
  maxBlobDepth: 7,
  maxBlobArray: 400,
  maxString: 1500,
  maxNoteChars: 4000,
  maxLogEntries: 40,
  maxElectronicPerSet: 3,
  // Retention. Reviewed sets (any status other than unreviewed, or any note) are
  // never pruned automatically.
  perVersionUnreviewedCap: 25,
  unreviewedMaxAgeDays: 365,
});

export class ReviewContractError extends Error {
  constructor(message) {
    super(message);
    this.name = "ReviewContractError";
    this.code = "INVALID_EVIDENCE";
  }
}
const bad = (message) => new ReviewContractError(message);

const ID24 = /^[a-f0-9]{24}$/i;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function text(value, max, { required = false } = {}) {
  if (value === null || value === undefined || value === "") {
    if (required) throw bad("A required text field is missing.");
    return null;
  }
  if (typeof value !== "string" || value.length > max) throw bad("A text field is invalid.");
  return value;
}

function finite(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value)) throw bad(`${label} must be a finite number.`);
  return value;
}

function finiteOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function boolOrNull(value) {
  return typeof value === "boolean" ? value : null;
}

function idString(value, label) {
  if (typeof value !== "string" || !ID24.test(value)) throw bad(`${label} is not a valid identifier.`);
  return value;
}

/**
 * Copy a JSON-like value, dropping anything that is not JSON data and bounding
 * depth, node count, array length and string length. Non-finite numbers become
 * null (the same as JSON.stringify). Returns undefined for a droppable value.
 */
export function cleanJson(value, state, depth = 0) {
  if (value === null) return null;
  const kind = typeof value;
  if (kind === "number") return Number.isFinite(value) ? value : null;
  if (kind === "boolean") return value;
  if (kind === "string") {
    if (value.length > REVIEW_LIMITS.maxString) throw bad("A text value is too long.");
    return value;
  }
  if (kind !== "object") return undefined;
  if (depth > REVIEW_LIMITS.maxBlobDepth) throw bad("Evidence is nested too deeply.");
  state.nodes += 1;
  if (state.nodes > REVIEW_LIMITS.maxBlobNodes) throw bad("Evidence contains too many entries.");
  if (Array.isArray(value)) {
    if (value.length > REVIEW_LIMITS.maxBlobArray) throw bad("An evidence list is too long.");
    return value.map((entry) => {
      const cleaned = cleanJson(entry, state, depth + 1);
      return cleaned === undefined ? null : cleaned;
    });
  }
  const out = {};
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (key.length > 120) throw bad("An evidence key is too long.");
    const cleaned = cleanJson(value[key], state, depth + 1);
    if (cleaned !== undefined) out[key] = cleaned;
  }
  return out;
}

// ── Stage 1 ────────────────────────────────────────────────────────────────

function sanitizeCoordinates(raw, max) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > max) throw bad("Subwoofer coordinates are invalid.");
  return raw.map((coord) => ({
    x: finite(coord?.x, "coordinate x"),
    y: finite(coord?.y, "coordinate y"),
    placement: coord?.placement === "rear" ? "rear" : "front",
  }));
}

function numberArray(raw, length, label) {
  if (!Array.isArray(raw) || raw.length !== length) throw bad(`${label} is invalid.`);
  return raw.map((value) => finite(value, label));
}

function sanitizeQualificationCurves(raw) {
  if (raw === null || raw === undefined) return null;
  const frequencies = raw.frequencies;
  const n = Array.isArray(frequencies) ? frequencies.length : 0;
  if (n < 3 || n > REVIEW_LIMITS.maxFrequencies) throw bad("Qualification curves are invalid.");
  const seats = Array.isArray(raw.seats) ? raw.seats : [];
  if (seats.length > REVIEW_LIMITS.maxSeats) throw bad("Too many seat curves.");
  return {
    frequencies: numberArray(frequencies, n, "frequencies"),
    rsp: numberArray(raw.rsp, n, "rsp curve"),
    seats: seats.map((seat) => {
      if (seat?.priority !== "primary" && seat?.priority !== "secondary") throw bad("A seat curve has no priority.");
      return {
        seatId: text(seat.seatId, 80, { required: true }),
        priority: seat.priority,
        spl: numberArray(seat.spl, n, "seat curve"),
      };
    }),
  };
}

function sanitizeFailures(raw) {
  if (raw === null || raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 50) throw bad("Qualification failures are invalid.");
  return raw.map((failure) => ({
    parameter: text(failure?.parameter, 40),
    group: text(failure?.group, 40),
    hz: finiteOrNull(failure?.hz),
  }));
}

/** An evidence key is JSON [fingerprintBase, quantity, finalistId, sources]. */
function assertEvidenceKey(key, quantity, stage1Fingerprint) {
  let parsed;
  try { parsed = JSON.parse(key); } catch { throw bad("An evidence key is unreadable."); }
  const base = String(stage1Fingerprint || "").split("|")[0];
  if (!Array.isArray(parsed) || parsed[0] !== base || Number(parsed[1]) !== quantity) {
    throw bad("An evidence key does not belong to this set.");
  }
}

function sanitizeStage1Option(raw, state, stage1Fingerprint, { nested = false } = {}) {
  const quantity = raw?.quantity;
  if (!REVIEW_QUANTITIES.includes(quantity)) throw bad("A Stage 1 option has an unsupported quantity.");
  const evidenceKey = text(raw.evidenceKey, 700, { required: true });
  assertEvidenceKey(evidenceKey, quantity, stage1Fingerprint);
  const out = {
    quantity,
    finalistId: text(raw.finalistId, 160),
    familyId: text(raw.familyId, 80),
    familyLabel: text(raw.familyLabel, 160),
    coordinates: sanitizeCoordinates(raw.coordinates, 4),
    evidenceKey,
    placementKind: raw.placementKind === "alternative" ? "alternative" : "practical",
    screening: raw.screening == null ? null : cleanJson(raw.screening, state),
    qualificationCurves: sanitizeQualificationCurves(raw.qualificationCurves),
    qualificationFailures: sanitizeFailures(raw.qualificationFailures),
    recommendation: raw.recommendation == null ? null : cleanJson(raw.recommendation, state),
  };
  if (!nested && raw.sideWallAlternative) {
    out.sideWallAlternative = sanitizeStage1Option(raw.sideWallAlternative, state, stage1Fingerprint, { nested: true });
  }
  return out;
}

function sanitizeStage1(raw, state) {
  if (!raw || typeof raw !== "object") throw bad("Stage 1 evidence is missing.");
  const fingerprint = text(raw.fingerprint, 400, { required: true });
  const options = Array.isArray(raw.options) ? raw.options : [];
  if (options.length < 1 || options.length > REVIEW_QUANTITIES.length) throw bad("Stage 1 options are invalid.");
  const cleaned = options.map((option) => sanitizeStage1Option(option, state, fingerprint));
  if (new Set(cleaned.map((o) => o.quantity)).size !== cleaned.length) throw bad("Stage 1 quantities repeat.");
  return {
    fingerprint,
    candidate_count: Number.isInteger(raw.candidate_count) && raw.candidate_count >= 0 ? raw.candidate_count : null,
    criteria_version: text(raw.criteria_version, 80),
    options: cleaned,
  };
}

// ── Stage 2 ────────────────────────────────────────────────────────────────

const RP22_NUMERIC_KEYS = Object.freeze([
  "p14TargetDb", "p14TargetLevel", "p14AchievedDb", "p14AchievedLevel", "p14ShortfallDb", "p14HeadroomDb",
  "achievedP18Hz", "p18AchievedLevel",
  "achievedP19Level", "achievedP19VariationDb", "achievedP20Level", "achievedP20VariationDb",
  "assessmentStartHz", "assessmentEndHz", "transitionHz",
]);
const RP22_BOOLEAN_KEYS = Object.freeze(["requestedP14Pass", "limited", "p14Limited", "p18Limited"]);

function sanitizePerSeat(raw) {
  if (raw === null || raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > REVIEW_LIMITS.maxSeats) throw bad("Per-seat evidence is invalid.");
  return raw.map((seat) => ({
    seatId: text(seat?.seatId, 80, { required: true }),
    isPrimary: boolOrNull(seat?.isPrimary),
    variationDbRaw: finiteOrNull(seat?.variationDbRaw),
    wholeDbDeviation: finiteOrNull(seat?.wholeDbDeviation),
    level: finiteOrNull(seat?.level),
    worstFrequencyHz: finiteOrNull(seat?.worstFrequencyHz),
  }));
}

function sanitizeRp22(raw) {
  if (raw === null || raw === undefined) return null;
  const out = {};
  for (const key of RP22_NUMERIC_KEYS) out[key] = finiteOrNull(raw[key]);
  for (const key of RP22_BOOLEAN_KEYS) out[key] = boolOrNull(raw[key]);
  out.p14TargetBasis = text(raw.p14TargetBasis, 40);
  out.perSeatP19 = sanitizePerSeat(raw.perSeatP19);
  out.perSeatP20 = sanitizePerSeat(raw.perSeatP20);
  return out;
}

function sanitizeLevelSummary(raw) {
  if (raw === null || raw === undefined) return null;
  return { level: finiteOrNull(raw.level), variationDb: finiteOrNull(raw.variationDb) };
}

function sanitizeStage2Option(raw, state) {
  const quantity = raw?.quantity;
  if (!REVIEW_QUANTITIES.includes(quantity)) throw bad("A Stage 2 option has an unsupported quantity.");
  return {
    quantity,
    finalistId: text(raw.finalistId, 160),
    familyId: text(raw.familyId, 80),
    coordinates: sanitizeCoordinates(raw.coordinates, 4),
    model: text(raw.model, 80),
    bottomHeightM: finiteOrNull(raw.bottomHeightM),
    p19: sanitizeLevelSummary(raw.p19),
    p20Primary: sanitizeLevelSummary(raw.p20Primary),
    p20Secondary: sanitizeLevelSummary(raw.p20Secondary),
    valid: raw.valid === true,
    terminal: raw.terminal === true,
    physicalRejection: raw.physicalRejection === true,
    placementKind: raw.placementKind === "alternative" ? "alternative" : "practical",
    isSideOrMixed: raw.isSideOrMixed === true,
    improvement: raw.improvement == null ? null : cleanJson(raw.improvement, state),
    compromises: raw.compromises == null ? [] : cleanJson(raw.compromises, state),
    rp22: sanitizeRp22(raw.rp22),
  };
}

function sanitizeStage2(raw, state) {
  if (!raw || typeof raw !== "object") return null;
  const options = Array.isArray(raw.options) ? raw.options : [];
  if (options.length > REVIEW_LIMITS.maxStage2Options) throw bad("Too many Stage 2 options.");
  return {
    fingerprint: text(raw.fingerprint, 600, { required: true }),
    model: text(raw.model, 80),
    p14_target_key: text(raw.p14_target_key, 80),
    options: options.map((option) => sanitizeStage2Option(option, state)),
  };
}

// ── Design context ─────────────────────────────────────────────────────────

function sanitizeDesign(raw) {
  if (!raw || typeof raw !== "object") throw bad("Design context is missing.");
  const room = raw.room || {};
  const widthM = finite(room.widthM, "room width");
  const lengthM = finite(room.lengthM, "room length");
  const heightM = finite(room.heightM, "room height");
  if (widthM <= 0 || lengthM <= 0 || heightM <= 0) throw bad("Room dimensions are invalid.");
  const seats = Array.isArray(raw.seats) ? raw.seats : [];
  if (seats.length < 1 || seats.length > REVIEW_LIMITS.maxSeats) throw bad("Seating is invalid.");
  return {
    room: { widthM, lengthM, heightM },
    rsp: raw.rsp ? { x: finite(raw.rsp.x, "rsp x"), y: finite(raw.rsp.y, "rsp y") } : null,
    seats: seats.map((seat) => ({
      id: text(seat?.id, 80, { required: true }),
      x: finite(seat?.x, "seat x"),
      y: finite(seat?.y, "seat y"),
      z: finiteOrNull(seat?.z),
      rowNumber: finiteOrNull(seat?.rowNumber),
      priority: seat?.priority === "secondary" ? "secondary" : "primary",
    })),
    sub_model: text(raw.sub_model, 80),
    p14_target_key: text(raw.p14_target_key, 80),
    amplifier_power_per_sub_w: finiteOrNull(raw.amplifier_power_per_sub_w),
  };
}

function byteLength(value) {
  return new TextEncoder().encode(value).length;
}

/**
 * Validate and whitelist a review payload. Throws ReviewContractError.
 * Returns { payload, bytes } where payload is exactly what may be stored.
 */
export function sanitizeReviewPayload(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw bad("The evidence payload is missing.");
  if (raw.schema !== REVIEW_SCHEMA_VERSION) throw bad("The evidence schema is not supported.");
  const state = { nodes: 0 };
  const payload = {
    schema: REVIEW_SCHEMA_VERSION,
    project_id: idString(raw.project_id, "project_id"),
    version_id: idString(raw.version_id, "version_id"),
    stage1: sanitizeStage1(raw.stage1, state),
    stage2: raw.stage2 == null ? null : sanitizeStage2(raw.stage2, state),
    design: sanitizeDesign(raw.design),
  };
  const bytes = byteLength(JSON.stringify(payload));
  if (bytes > REVIEW_LIMITS.maxPayloadBytes) throw bad("The evidence payload is too large.");
  return { payload, bytes };
}

/** Whitelist one electronic optimisation result (attached after capture). */
export function sanitizeElectronicResult(raw) {
  if (!raw || typeof raw !== "object") throw bad("The electronic result is missing.");
  const state = { nodes: 0 };
  const blob = (value) => (value == null ? null : cleanJson(value, state));
  const out = {
    plan_key: text(raw.plan_key, 700, { required: true }),
    saved_at: text(raw.saved_at, 40),
    outcome: text(raw.outcome, 80),
    candidate_kind: text(raw.candidate_kind, 60),
    decision_applied: boolOrNull(raw.decision_applied),
    target: blob(raw.target),
    layout_counts: blob(raw.layout_counts),
    baseline: blob(raw.baseline),
    calibration: blob(raw.calibration),
    combined: blob(raw.combined),
    applied_levers: raw.applied_levers == null ? [] : blob(raw.applied_levers),
  };
  if (byteLength(JSON.stringify(out)) > REVIEW_LIMITS.maxElectronicBytes) throw bad("The electronic result is too large.");
  return out;
}

// ── Identity ───────────────────────────────────────────────────────────────

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value === undefined ? null : value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
}

export async function sha256Hex(input) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(input)));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Distinct set identity: project, version, Stage 1 and Stage 2 fingerprints. */
export function computeSetKey(payload) {
  return sha256Hex([
    `v${REVIEW_SCHEMA_VERSION}`,
    payload.project_id,
    payload.version_id,
    payload.stage1.fingerprint,
    payload.stage2?.fingerprint || "",
  ].join("\u0001"));
}

export function computeContentDigest(payload) {
  return sha256Hex(canonicalJson({ stage1: payload.stage1, stage2: payload.stage2, design: payload.design }));
}

/** Electronic results are deduplicated by their plan key. */
export function electronicIdentity(result) {
  return sha256Hex(result.plan_key);
}

// ── Listing summary ────────────────────────────────────────────────────────

export function buildReviewSummary(payload) {
  const quantities = payload.stage1.options.map((option) => {
    const rec = option.recommendation || null;
    return {
      quantity: option.quantity,
      family: option.familyLabel || option.familyId || null,
      verdict: rec?.status || null,
      tier: rec?.tier || null,
      worst_deviation_db: finiteOrNull(rec?.worstDeviationDb),
    };
  });
  const recommendedCount = quantities.filter((q) => q.verdict === "recommended").length;
  const seats = payload.design.seats;
  return {
    summary: {
      room: payload.design.room,
      seat_count: seats.length,
      primary_seat_count: seats.filter((s) => s.priority === "primary").length,
      stage1_candidate_count: payload.stage1.candidate_count,
      quantities,
      stage2: payload.stage2
        ? { model: payload.stage2.model, option_count: payload.stage2.options.length, p14_target_key: payload.stage2.p14_target_key }
        : null,
    },
    recommended_count: recommendedCount,
    no_quantity_qualifies: recommendedCount === 0,
    has_stage2: Boolean(payload.stage2),
  };
}

// ── Review state ───────────────────────────────────────────────────────────

const STATUS_PRIORITY = Object.freeze({ challenged: 3, investigating: 2, accepted: 1, unreviewed: 0 });

/** Aggregate of the per-target reviews: challenged > investigating > accepted. */
export function aggregateReviewStatus(reviews) {
  let best = "unreviewed";
  for (const review of Object.values(reviews || {})) {
    const status = review?.status;
    if ((STATUS_PRIORITY[status] ?? 0) > STATUS_PRIORITY[best]) best = status;
  }
  return best;
}

/**
 * A set is protected from automatic retention once the administrator has touched
 * it: any status other than unreviewed, any note, or any entry in its review
 * trail (so a set that was reviewed and then reset is still never pruned).
 */
export function isProtectedFromRetention(set) {
  if (set?.review_status && set.review_status !== "unreviewed") return true;
  if (Array.isArray(set?.review_log) && set.review_log.length > 0) return true;
  return Object.values(set?.reviews || {}).some((review) => review?.status !== "unreviewed" || String(review?.note || "").trim());
}

export function validateAnnotation({ target, status, note }, quantities) {
  if (!REVIEW_TARGETS.includes(target)) throw bad("The review target is not valid.");
  if (target !== "set" && !(quantities || []).includes(Number(target.slice(1)))) throw bad("That quantity is not part of this set.");
  if (!REVIEW_STATUSES.includes(status)) throw bad("The review status is not valid.");
  const cleanNote = note == null ? "" : String(note);
  if (cleanNote.length > REVIEW_LIMITS.maxNoteChars) throw bad("The note is too long.");
  return { target, status, note: cleanNote };
}