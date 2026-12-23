/**
 * exportDiagnostics.js (shared, backend)
 * --------------------------------------
 * REPORT-04B. The server side of the compact export timing summary the browser
 * reports with its existing operation progress.
 *
 *   sanitizeExportDiagnostics(raw)  → a fixed-whitelist, bounded copy or null.
 *   diagnosticsOrder(summary)       → the monotonic ordering key of a summary.
 *   isStaleDiagnostics(record, d)   → true when a stored summary is as new or newer.
 *   writeExportDiagnostics(...)     → the ONE atomic, conditional write.
 *
 * The browser is not trusted: nothing it sends is stored except fixed-name keys
 * with clamped numbers and short identifier-safe strings. No report content, image,
 * PDF data, file name or URL can pass through this function.
 *
 * Ordering: a summary carries its run start time and a per-run sequence number. The
 * write is conditional on the stored key being lower, so a delayed update from the
 * same run, or from an older run, can never overwrite newer or terminal evidence.
 */

export const EXPORT_DIAGNOSTICS_MAX_BYTES = 7000;
const TERMINALS = new Set(['completed', 'failed', 'pending', 'superseded', 'abandoned']);
const MAX_STAGES = 48;

const clamp = (value, max = 3.6e6) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(max, Math.round(number))) : null;
};
const identifier = (value, max = 40) => String(value ?? '').replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, max);
const label = (value, max = 24) => String(value ?? '').replace(/[^a-zA-Z0-9 ._-]/g, '').slice(0, max);
const flag = (value) => (value === true ? true : value === false ? false : null);

function stageEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const entry = { n: clamp(raw.n, 1e5), ms: clamp(raw.ms), max: clamp(raw.max), blk: clamp(raw.blk), at: clamp(raw.at) };
  const run = clamp(raw.run);
  if (run !== null && run > 0) entry.run = run;
  return entry;
}

function sanitizeEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const n = identifier(raw.n);
  return n ? { n, at: clamp(raw.at) } : null;
}

/** REPORT-05B.1: one refused page's page-fit measurement. Element names only, never report content. */
function sanitizeFit(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const pg = clamp(raw.pg, 1e5);
  if (!pg) return null;
  return {
    pg,
    dir: identifier(raw.dir, 12),
    v10: clamp(raw.v10, 1e6), h10: clamp(raw.h10, 1e6),
    el: identifier(raw.el, 80), rel: identifier(raw.rel, 80),
    blk: identifier(raw.blk, 80), rblk: identifier(raw.rblk, 80),
    re10: clamp(raw.re10, 1e6), fw10: clamp(raw.fw10, 1e6), fh10: clamp(raw.fh10, 1e6),
  };
}

/**
 * REPORT-08C.1: the bounded per-drawing preparation evidence for the detailed
 * elevation sheets. Fixed keys and clamped numbers only; the identifier is a page
 * id, never drawing content, markup or image data.
 */
function sanitizeDrawing(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = identifier(raw.id, 32);
  if (!['pdf-elevation-front','pdf-elevation-left','pdf-elevation-right'].includes(id)) return null;
  const source = raw.src === 'cached' ? 'cached' : 'prepared';
  return {
    id,
    i: clamp(raw.i, 1e4),
    src: source,
    el: clamp(raw.el, 1e6),
    wr: clamp(raw.wr, 1e7),
    kb: clamp(raw.kb, 1e6),
    rw: clamp(raw.rw, 1e5),
    rh: clamp(raw.rh, 1e5),
    clone: clamp(raw.clone),
    ser: clamp(raw.ser),
    dec: clamp(raw.dec),
    cv: clamp(raw.cv),
    enc: clamp(raw.enc),
    inst: clamp(raw.inst),
    gap: clamp(raw.gap),
    ms: clamp(raw.ms),
  };
}

/**
 * REPORT-09B: how the elevation sheets' original artwork was published. Counts,
 * sizes, durations and fixed reason codes only; never an image, model or address.
 */
const ARTWORK_KEYS = ['v', 'el', 'ok', 'pl', 'im', 're', 'w', 'h', 'fb', 'sfb', 'prep', 'emb', 'asm', 'kb'];
const ARTWORK_REASONS = new Set(['source_unavailable', 'decode_failed', 'missing_dimensions', 'unsupported_aspect',
  'unsupported_filter', 'unsupported_clip', 'invalid_clip', 'group_opacity', 'transform_mismatch', 'stacking_order',
  'layout_mismatch', 'foreground_unmeasured', 'split_failed', 'sheet_not_prepared', 'embed_failed', 'unreadable']);
function sanitizeArtwork(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const art = {};
  for (const key of ARTWORK_KEYS) {
    const value = raw[key] === null || raw[key] === undefined ? null : clamp(raw[key]);
    if (value !== null) art[key] = value;
  }
  const why = Object.entries(raw.why && typeof raw.why === 'object' ? raw.why : {})
    .filter(([reason]) => ARTWORK_REASONS.has(reason)).slice(0, 8)
    .map(([reason, count]) => [reason, clamp(count, 1e4)]);
  if (why.length) art.why = Object.fromEntries(why);
  return Object.keys(art).length ? art : null;
}

/** @returns {Object|null} */
export function sanitizeExportDiagnostics(raw) {
  if (!raw || typeof raw !== 'object' || Number(raw.v) !== 1) return null;
  const run = identifier(raw.run, 60);
  const started = clamp(raw.started, 4e12);
  const seq = clamp(raw.seq, 1e5);
  if (!run || !started || seq === null) return null;

  const stages = {};
  Object.entries(raw.st && typeof raw.st === 'object' ? raw.st : {}).slice(0, MAX_STAGES).forEach(([key, value]) => {
    const safe = identifier(key);
    const entry = safe && stageEntry(value);
    if (entry) stages[safe] = entry;
  });

  const lt = raw.lt && typeof raw.lt === 'object' ? raw.lt : {};
  const top = {};
  Object.entries(lt.top && typeof lt.top === 'object' ? lt.top : {}).slice(0, 6).forEach(([key, value]) => {
    const safe = identifier(key);
    if (safe) top[safe] = clamp(value);
  });
  const longest = lt.longest && typeof lt.longest === 'object'
    ? {
      ms: clamp(lt.longest.ms),
      at: clamp(lt.longest.at),
      st: (Array.isArray(lt.longest.st) ? lt.longest.st : []).slice(0, 6).map((name) => identifier(name)).filter(Boolean),
    }
    : null;
  const env = raw.env && typeof raw.env === 'object' ? raw.env : {};
  const pre = raw.pre && typeof raw.pre === 'object' ? raw.pre : {};
  const slowest = raw.slowest && typeof raw.slowest === 'object' ? { p: clamp(raw.slowest.p, 1e5), ms: clamp(raw.slowest.ms) } : null;
  // REPORT-06: the periods in which the page did not paint. Stage names and
  // durations only, exactly like the long-task evidence beside it.
  const fgRaw = raw.fg && typeof raw.fg === 'object' ? raw.fg : {};
  const frameGapEntry = (entry) => {
    if (!entry || typeof entry !== 'object') return null;
    const ms = clamp(entry.ms);
    if (ms === null) return null;
    return {
      ms,
      at: clamp(entry.at),
      st: (Array.isArray(entry.st) ? entry.st : []).slice(0, 6).map((name) => identifier(name)).filter(Boolean),
    };
  };
  const frameGapTop = (Array.isArray(fgRaw.top) ? fgRaw.top : []).slice(0, 6).map(frameGapEntry).filter(Boolean);
  const frameGapWorst = frameGapEntry(fgRaw.worst);

  const summary = {
    v: 1,
    run,
    started,
    seq,
    terminal: TERMINALS.has(raw.terminal) ? raw.terminal : null,
    doc: label(raw.doc, 24) || 'technical_report',
    retry: raw.retry === true,
    wait_ms: clamp(raw.wait_ms),
    pages: clamp(raw.pages, 1e5),
    slowest,
    last_started: sanitizeEvent(raw.last_started),
    last_done: sanitizeEvent(raw.last_done),
    open: (Array.isArray(raw.open) ? raw.open : []).slice(0, 8).map((name) => identifier(name)).filter(Boolean),
    st: stages,
    lt: { ok: lt.ok === true, n: clamp(lt.n, 1e6), ms: clamp(lt.ms), max: clamp(lt.max), un: clamp(lt.un, 1e6), top, longest },
    fg: {
      ok: fgRaw.ok === true,
      n: clamp(fgRaw.n, 1e6),
      ms: clamp(fgRaw.ms),
      max: clamp(fgRaw.max),
      worst: frameGapWorst,
      top: frameGapTop,
    },
    env: { b: label(env.b, 24), v0: flag(env.v0), v1: flag(env.v1), hn: clamp(env.hn, 1e4), hms: clamp(env.hms) },
    pre: {
      iso_ready: flag(pre.iso_ready),
      iso_prior: flag(pre.iso_prior),
      iso_scene_ms: pre.iso_scene_ms === null ? null : clamp(pre.iso_scene_ms),
      iso_render_ms: pre.iso_render_ms === null ? null : clamp(pre.iso_render_ms),
      iso_encode_ms: pre.iso_encode_ms === null ? null : clamp(pre.iso_encode_ms),
    },
    cp: (Array.isArray(raw.cp) ? raw.cp : []).slice(0, 20).map((entry) => (
      Array.isArray(entry) ? [identifier(entry[0]), clamp(entry[1])] : null
    )).filter((entry) => entry && entry[0]),
  };

  const fit = (Array.isArray(raw.fit) ? raw.fit : []).slice(0, 3).map(sanitizeFit).filter(Boolean);
  if (fit.length) summary.fit = fit;

  const drawings = (Array.isArray(raw.dr) ? raw.dr : []).slice(0, 6).map(sanitizeDrawing).filter(Boolean);
  if (drawings.length) summary.dr = drawings;

  const artwork = sanitizeArtwork(raw.art);
  if (artwork) summary.art = artwork;

  // Stay compact whatever the browser sends: drop the optional detail first.
  if (JSON.stringify(summary).length > EXPORT_DIAGNOSTICS_MAX_BYTES) summary.cp = [];
  if (JSON.stringify(summary).length > EXPORT_DIAGNOSTICS_MAX_BYTES && summary.fg) summary.fg.top = [];
  if (JSON.stringify(summary).length > EXPORT_DIAGNOSTICS_MAX_BYTES && summary.dr) summary.dr = summary.dr.slice(0, 3);
  if (JSON.stringify(summary).length > EXPORT_DIAGNOSTICS_MAX_BYTES && summary.dr) delete summary.dr;
  if (JSON.stringify(summary).length > EXPORT_DIAGNOSTICS_MAX_BYTES) {
    summary.st = Object.fromEntries(Object.entries(summary.st).slice(0, 24));
  }
  if (JSON.stringify(summary).length > EXPORT_DIAGNOSTICS_MAX_BYTES) return null;
  return summary;
}

/** Monotonic ordering key: later run first, then later snapshot within the run. */
export function diagnosticsOrder(summary) {
  if (!summary) return 0;
  return Number(summary.started) * 1000 + Math.min(Number(summary.seq) || 0, 999);
}

/** The stored ordering key of a MonitoredOperation record. */
export function storedDiagnosticsOrder(record) {
  const direct = Number(record?.diag_order);
  if (Number.isFinite(direct) && direct > 0) return direct;
  return diagnosticsOrder(record?.export_diagnostics);
}

/** True when the record already holds this snapshot or a newer one. */
export function isStaleDiagnostics(record, summary) {
  return Boolean(summary) && storedDiagnosticsOrder(record) >= diagnosticsOrder(summary);
}

/** The evidence that stands once `summary` has been offered to `record`. */
export function effectiveDiagnostics(record, summary) {
  if (summary && !isStaleDiagnostics(record, summary)) return summary;
  return record?.export_diagnostics || null;
}

/**
 * The single conditional write. Applied only when no newer snapshot is stored, so
 * concurrent or delayed requests cannot overwrite newer or terminal evidence.
 * Fail-open: a diagnostics write never throws and never decides an operation.
 */
export async function writeExportDiagnostics(entities, record, summary) {
  if (!summary || !record?.id) return false;
  const order = diagnosticsOrder(summary);
  try {
    await entities.MonitoredOperation.updateMany(
      // A new record stores diag_order as null (present, not absent), which neither $exists:false nor
      // $lt can match: without the null branch no snapshot was ever persisted on the operation.
      { id: record.id, $or: [{ diag_order: { $exists: false } }, { diag_order: null }, { diag_order: { $lt: order } }] },
      { $set: { export_diagnostics: summary, diag_order: order } },
    );
    return true;
  } catch (error) {
    console.error(`[exportDiagnostics] write skipped: ${error?.message || error}`);
    return false;
  }
}