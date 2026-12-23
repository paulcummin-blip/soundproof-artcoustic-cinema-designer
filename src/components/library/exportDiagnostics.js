/**
 * exportDiagnostics.js
 * --------------------
 * REPORT-04B. Automatic, compact timing evidence for ONE Technical Report export,
 * so a slow or failed export can be diagnosed from System Health without browser
 * developer tools.
 *
 * What it is:
 *   - an in-memory recorder: elapsed time per named export stage, the last stage
 *     started, the last stage completed and the stages still open;
 *   - an optional main-thread observer (the browser Long Tasks API) that is kept
 *     SEPARATE from elapsed time: a long stage is "waiting" evidence, only a long
 *     task that overlaps the stage is "blocked" evidence;
 *   - a handful of bounded checkpoints that send the current compact summary to the
 *     existing operation progress reporting BEFORE potentially expensive work, so a
 *     failure inside that work still leaves evidence of where it started.
 *
 * What it is not: a second monitoring system. It writes nothing itself, calls no
 * network API of its own (the caller supplies `send`), makes no AI call, and changes
 * no export behaviour. Every public function is fail-open: a diagnostics fault is
 * swallowed and can never prevent, delay (beyond one bounded yield) or fail a report.
 *
 * Never records report content, images, PDF data, file names or signed URLs: only
 * fixed stage names, counts and durations.
 */

import { compactFit } from './pageFitEvidence.js';

export const DIAGNOSTICS_SCHEMA_VERSION = 1;
/** Explicit checkpoints that send a snapshot. Progress-attached snapshots are extra and already rate limited. */
export const MAX_CHECKPOINT_SENDS = 14;
const MAX_INTERVALS = 160;
const MAX_TASKS = 120;
const MAX_STAGE_KEYS = 48;
const MAX_CHECKPOINT_LOG = 20;
const MAX_RUN_MS = 15 * 60 * 1000;
/**
 * REPORT-06. A gap between two frames at or above this is a period in which the
 * page did not paint: the elapsed counter and every other live display stood
 * still for that long. It is the blocking evidence available in every browser,
 * including Safari, which does not implement the Long Tasks API.
 */
export const FRAME_GAP_MS = 250;
const MAX_FRAME_GAPS = 40;
/** The companion document (Speaker Design) is summarised by these coarse stages only. */
const COMPANION_STAGES = new Set(['raster_all', 'assemble', 'upload', 'verify', 'register']);

const defaultClock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const round = (value) => Math.round(Number(value) || 0);
const safeKey = (name) => String(name || 'unknown').replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 40) || 'unknown';

/* ── Preparation done before an export starts (the illustration) ──────────── */

const preparation = {};

/** Record how long a piece of preparation took, independent of any export in flight. */
export function notePreparation(name, data) {
  try {
    preparation[safeKey(name)] = { ...data, done: defaultClock() };
  } catch { /* diagnostics never fail the page */ }
}

export function readPreparation(name) {
  return preparation[safeKey(name)] || null;
}

export function clearPreparation() {
  Object.keys(preparation).forEach((key) => delete preparation[key]);
}

/* ── Environment ──────────────────────────────────────────────────────────── */

/** "Chrome 131", "Safari 17", "Firefox 130"… Family and major version only. */
export function browserFamily(ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  const text = String(ua || '');
  const pick = (pattern, label) => {
    const match = pattern.exec(text);
    return match ? `${label} ${match[1]}` : null;
  };
  return pick(/Edg(?:e|A|iOS)?\/(\d+)/, 'Edge')
    || pick(/OPR\/(\d+)/, 'Opera')
    || pick(/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox')
    || pick(/(?:Chrome|CriOS)\/(\d+)/, 'Chrome')
    || pick(/Version\/(\d+)[^ ]* .*Safari/, 'Safari')
    || 'Unknown';
}

/**
 * REPORT-08C.1. The bounded per-drawing evidence for the detailed elevation
 * sheets. Fixed keys, clamped numbers and a fixed identifier only — never drawing
 * content, SVG markup, image data or a customer name.
 */
const MAX_DRAWINGS = 6;
function compactDrawings(value) {
  const clampNumber = (raw) => {
    const number = Number(raw);
    return Number.isFinite(number) ? Math.max(0, Math.round(number)) : null;
  };
  return (Array.isArray(value) ? value : []).slice(0, MAX_DRAWINGS).map((entry) => {
    if (!entry || typeof entry !== 'object') return null;
    const id = String(entry.id || '').replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 32);
    if (!/^pdf-elevation-(front|left|right)$/.test(id)) return null;
    return {
      id,
      i: clampNumber(entry.i),
      src: entry.src === 'cached' ? 'cached' : 'prepared',
      el: clampNumber(entry.el),
      wr: clampNumber(entry.wr),
      kb: clampNumber(entry.kb),
      rw: clampNumber(entry.rw),
      rh: clampNumber(entry.rh),
      clone: clampNumber(entry.clone),
      ser: clampNumber(entry.ser),
      dec: clampNumber(entry.dec),
      cv: clampNumber(entry.cv),
      enc: clampNumber(entry.enc),
      inst: clampNumber(entry.inst),
      gap: clampNumber(entry.gap),
      ms: clampNumber(entry.ms),
    };
  }).filter(Boolean);
}

/** REPORT-09B. Numbers and fixed reason codes only; later stages add their own measurements. */
const ARTWORK_KEYS = ['v', 'el', 'ok', 'pl', 'im', 're', 'w', 'h', 'fb', 'sfb', 'prep', 'emb', 'asm', 'kb'];
function mergeArtwork(current, value) {
  const next = { ...(current || {}), why: { ...(current?.why || {}) } };
  for (const key of ARTWORK_KEYS) {
    if (Number.isFinite(value?.[key])) next[key] = Math.max(0, Math.round(value[key]));
  }
  for (const [reason, count] of Object.entries(value?.why || {}).slice(0, 8)) {
    if (/^[a-z_]{1,32}$/.test(reason) && Number.isFinite(count)) next.why[reason] = Math.round(count);
  }
  return next;
}

function defaultObserver(onEntries) {
  if (typeof PerformanceObserver === 'undefined'
    || !PerformanceObserver.supportedEntryTypes?.includes('longtask')) return null;
  const observer = new PerformanceObserver((list) => onEntries(list.getEntries()));
  observer.observe({ type: 'longtask' });
  return { takeRecords: () => observer.takeRecords(), disconnect: () => observer.disconnect() };
}

function defaultVisibility() {
  if (typeof document === 'undefined') return { isVisible: () => true, subscribe: () => () => {} };
  return {
    isVisible: () => document.visibilityState !== 'hidden',
    subscribe: (listener) => {
      document.addEventListener('visibilitychange', listener);
      return () => document.removeEventListener('visibilitychange', listener);
    },
  };
}

/** One bounded macrotask so a just-issued checkpoint request is dispatched before heavy synchronous work. */
function defaultYield() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * REPORT-06. Frame-gap observation: the page is asked for a frame every frame, and
 * the interval between two frames is the period in which it could not paint. It
 * only observes — it schedules nothing beyond the next frame, changes no export
 * behaviour and stops with the recorder. A hidden tab never paints, so time spent
 * hidden is never counted as a gap.
 */
function defaultFrameGap(onGap, isVisible) {
  if (typeof requestAnimationFrame !== 'function') return null;
  let last = null;
  let id = null;
  let stopped = false;
  const tick = (time) => {
    if (stopped) return;
    if (!isVisible()) {
      last = null;
      id = requestAnimationFrame(tick);
      return;
    }
    if (last !== null) {
      const gap = time - last;
      if (gap >= FRAME_GAP_MS) onGap(gap, last);
    }
    last = time;
    id = requestAnimationFrame(tick);
  };
  id = requestAnimationFrame(tick);
  return {
    stop: () => {
      stopped = true;
      if (id !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
      id = null;
    },
  };
}

const newRunId = () => {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch { /* fall through */ }
  return `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
};

/* ── Recorder ─────────────────────────────────────────────────────────────── */

/**
 * @param {Object} options
 * @param {(snapshot: Object, checkpoint: string) => any} [options.send] — fire-and-forget transport
 * @param {string} [options.documentKind]
 * @param {boolean} [options.retry]
 * @param {boolean|null} [options.isometricReadyAtStart]
 * Test seams: now, epoch, observer, visibility, yieldFn, ua.
 */
export function createExportDiagnostics({
  send = null,
  documentKind = 'technical_report',
  retry = false,
  isometricReadyAtStart = null,
  now = defaultClock,
  epoch = () => Date.now(),
  observer = defaultObserver,
  frameGap = defaultFrameGap,
  visibility = defaultVisibility(),
  yieldFn = defaultYield,
  ua,
} = {}) {
  const t0 = now();
  const startedEpoch = epoch();
  const run = newRunId();
  let seq = 0;
  let finished = false;
  let sends = 0;
  let lastSnapshot = null;

  const stages = new Map();
  const intervals = [];
  const open = new Set();
  const checkpointLog = [];
  let lastStarted = null;
  let lastDone = null;
  let pages = null;
  let slowest = null;
  // REPORT-05B.1: the page-fit measurement of a refused export (page, direction, distance, element names).
  let fit = null;
  // REPORT-08C.1: the bounded per-drawing preparation evidence for the detailed
  // elevation sheets (identity, element and style-write counts, markup size, raster
  // size and each preparation stage's duration). Numbers and fixed identifiers only.
  let drawings = [];
  // REPORT-09B: how the elevation sheets' original artwork was published.
  let artwork = null;

  /* long tasks */
  const tasks = [];
  const longTasks = { supported: false, n: 0, ms: 0, max: 0, un: 0, longest: null };
  let longTaskObserver = null;
  const ingest = (entries) => {
    for (const entry of entries || []) {
      const duration = Number(entry?.duration) || 0;
      const start = Number(entry?.startTime) || 0;
      longTasks.n += 1;
      longTasks.ms += duration;
      if (duration > longTasks.max) {
        longTasks.max = duration;
        longTasks.longest = [start, start + duration];
      }
      if (tasks.length < MAX_TASKS) tasks.push([start, start + duration]);
      else longTasks.un += 1;
    }
  };
  try {
    longTaskObserver = observer(ingest) || null;
    longTasks.supported = Boolean(longTaskObserver);
  } catch {
    longTaskObserver = null;
    longTasks.supported = false;
  }

  /* visibility */
  const startedVisible = (() => { try { return visibility.isVisible(); } catch { return true; } })();
  let hiddenSince = startedVisible ? null : t0;
  let hiddenMs = 0;
  let hiddenChanges = startedVisible ? 0 : 1;
  let unsubscribeVisibility = () => {};
  try {
    unsubscribeVisibility = visibility.subscribe(() => {
      const visible = visibility.isVisible();
      if (!visible && hiddenSince === null) { hiddenSince = now(); hiddenChanges += 1; }
      if (visible && hiddenSince !== null) { hiddenMs += now() - hiddenSince; hiddenSince = null; hiddenChanges += 1; }
    }) || (() => {});
  } catch { /* unsupported */ }

  /* frame gaps — the blocking evidence that does not need the Long Tasks API */
  const frameGaps = { supported: false, n: 0, ms: 0, max: 0, worst: null, top: [] };
  const openStageNames = () => {
    const names = [];
    for (const token of open) if (!names.includes(token.key)) names.push(token.key);
    return names;
  };
  let frameMonitor = null;
  const ingestGap = (duration, startedAt) => {
    const ms = round(duration);
    // The stages open when the page stopped painting: this names the work the
    // pause fell inside without recording any document content.
    const entry = { ms, at: round(startedAt - t0), st: openStageNames() };
    frameGaps.n += 1;
    frameGaps.ms += ms;
    if (ms > frameGaps.max) frameGaps.max = ms;
    if (!frameGaps.worst || ms > frameGaps.worst.ms) frameGaps.worst = entry;
    frameGaps.top.push(entry);
    frameGaps.top.sort((a, b) => b.ms - a.ms);
    if (frameGaps.top.length > MAX_FRAME_GAPS) frameGaps.top.length = MAX_FRAME_GAPS;
  };
  try {
    frameMonitor = frameGap(ingestGap, () => {
      try { return visibility.isVisible(); } catch { return true; }
    }) || null;
    frameGaps.supported = Boolean(frameMonitor);
  } catch {
    frameMonitor = null;
    frameGaps.supported = false;
  }

  const family = (() => { try { return browserFamily(ua); } catch { return 'Unknown'; } })();
  const iso = readPreparation('isometric');
  const watchdog = setTimeout(() => { finish('abandoned'); }, MAX_RUN_MS);
  if (watchdog?.unref) watchdog.unref();

  function begin(name, scope = 'primary') {
    if (finished) return null;
    let key = safeKey(name);
    if (scope === 'companion') {
      if (!COMPANION_STAGES.has(key)) return null;
      key = `sd.${key}`;
    }
    const token = { key, start: now(), done: false, interval: null, rec: api };
    if (intervals.length < MAX_INTERVALS) {
      token.interval = [key, token.start, null];
      intervals.push(token.interval);
    }
    open.add(token);
    lastStarted = { n: key, t: token.start };
    return token;
  }

  function end(token) {
    if (!token || token.done || finished) return;
    token.done = true;
    const t = now();
    const duration = Math.max(0, t - token.start);
    open.delete(token);
    if (token.interval) token.interval[2] = t;
    let stage = stages.get(token.key);
    if (!stage) {
      if (stages.size >= MAX_STAGE_KEYS) return;
      stage = { n: 0, ms: 0, max: 0, at: round(token.start - t0) };
      stages.set(token.key, stage);
    }
    stage.n += 1;
    stage.ms += duration;
    stage.max = Math.max(stage.max, duration);
    lastDone = { n: token.key, t };
  }

  function overlapByStage(tNow) {
    const result = new Map();
    if (tasks.length === 0) return result;
    for (const [key, start, stop] of intervals) {
      const finish = stop === null ? tNow : stop;
      let sum = 0;
      for (const [taskStart, taskEnd] of tasks) {
        const overlap = Math.min(finish, taskEnd) - Math.max(start, taskStart);
        if (overlap > 0) sum += overlap;
      }
      if (sum > 0) result.set(key, (result.get(key) || 0) + sum);
    }
    return result;
  }

  function stagesOverlapping(start, stop, tNow) {
    const names = [];
    for (let i = intervals.length - 1; i >= 0; i -= 1) {
      const [key, s, e] = intervals[i];
      const finish = e === null ? tNow : e;
      if (Math.min(finish, stop) - Math.max(s, start) > 0 && !names.includes(key)) names.push(key);
      if (names.length >= 6) break;
    }
    return names;
  }

  function snapshot(terminal = null) {
    try { if (longTaskObserver) ingest(longTaskObserver.takeRecords()); } catch { /* ignore */ }
    const tNow = now();
    seq += 1;
    const blocked = overlapByStage(tNow);
    const st = {};
    for (const [key, stage] of stages) {
      st[key] = { n: stage.n, ms: round(stage.ms), max: round(stage.max), blk: round(blocked.get(key) || 0), at: stage.at };
    }
    const openNames = [];
    for (const token of open) {
      const entry = st[token.key] || (st[token.key] = { n: 0, ms: 0, max: 0, blk: round(blocked.get(token.key) || 0), at: round(token.start - t0) });
      entry.run = Math.max(entry.run || 0, round(tNow - token.start));
      if (!openNames.includes(token.key)) openNames.push(token.key);
    }
    const topBlocked = {};
    [...blocked.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).forEach(([key, ms]) => { topBlocked[key] = round(ms); });
    const hidden = hiddenMs + (hiddenSince !== null ? tNow - hiddenSince : 0);
    const visibleNow = (() => { try { return visibility.isVisible(); } catch { return true; } })();
    const result = {
      v: DIAGNOSTICS_SCHEMA_VERSION,
      run,
      started: startedEpoch,
      seq,
      terminal: terminal || null,
      doc: documentKind,
      retry: retry === true,
      wait_ms: round(tNow - t0),
      pages,
      slowest,
      last_started: lastStarted ? { n: lastStarted.n, at: round(lastStarted.t - t0) } : null,
      last_done: lastDone ? { n: lastDone.n, at: round(lastDone.t - t0) } : null,
      open: openNames.slice(0, 8),
      st,
      lt: {
        ok: longTasks.supported,
        n: longTasks.n,
        ms: round(longTasks.ms),
        max: round(longTasks.max),
        un: longTasks.un,
        top: topBlocked,
        longest: longTasks.longest
          ? {
            ms: round(longTasks.longest[1] - longTasks.longest[0]),
            at: round(longTasks.longest[0] - t0),
            st: stagesOverlapping(longTasks.longest[0], longTasks.longest[1], tNow),
          }
          : null,
      },
      // REPORT-06: the periods in which the page did not paint while the export ran.
      fg: {
        ok: frameGaps.supported,
        n: frameGaps.n,
        ms: round(frameGaps.ms),
        max: round(frameGaps.max),
        worst: frameGaps.worst,
        top: frameGaps.top.slice(0, 6),
      },
      env: { b: family, v0: startedVisible, v1: visibleNow, hn: hiddenChanges, hms: round(hidden) },
      pre: {
        iso_ready: isometricReadyAtStart,
        iso_prior: iso ? iso.done <= t0 : null,
        iso_scene_ms: iso ? round(iso.scene_ms) : null,
        iso_render_ms: iso ? round(iso.render_ms) : null,
        iso_encode_ms: iso ? round(iso.encode_ms) : null,
      },
      cp: checkpointLog.slice(),
      ...(fit ? { fit } : {}),
      ...(drawings.length ? { dr: drawings } : {}),
      ...(artwork ? { art: artwork } : {}),
    };
    lastSnapshot = result;
    return result;
  }

  function dispatch(name) {
    if (finished || !send || sends >= MAX_CHECKPOINT_SENDS) return;
    sends += 1;
    if (checkpointLog.length < MAX_CHECKPOINT_LOG) checkpointLog.push([safeKey(name), round(now() - t0)]);
    try {
      const outcome = send(snapshot(null), safeKey(name));
      if (outcome && typeof outcome.catch === 'function') outcome.catch(() => {});
    } catch { /* a failed diagnostic send is never an export failure */ }
  }

  /** Begin a stage, send a checkpoint, and yield once so the request leaves before heavy work. */
  async function checkpoint(name, scope = 'primary') {
    const token = begin(name, scope);
    if (token && scope === 'primary') {
      dispatch(name);
      try { await yieldFn(); } catch { /* ignore */ }
    }
    return token;
  }

  /** A checkpoint with no stage and no yield (for use after work completes). */
  function progress(name, scope = 'primary') {
    if (scope !== 'primary') return;
    dispatch(name);
  }

  function note(key, value, scope = 'primary') {
    if (scope !== 'primary' || finished) return;
    if (key === 'pages' && Number.isFinite(Number(value))) pages = round(value);
    if (key === 'fit') {
      const compact = compactFit(value);
      fit = compact.length ? compact : null;
    }
    if (key === 'artwork') {
      artwork = mergeArtwork(artwork, value);
      return;
    }
    if (key === 'drawings') {
      const compact = compactDrawings(value);
      if (compact.length) drawings = compact;
    }
  }

  function pageDone(page, ms, scope = 'primary') {
    if (scope !== 'primary' || finished) return;
    const duration = round(ms);
    if (!slowest || duration > slowest.ms) slowest = { p: round(page), ms: duration };
  }

  /** The current summary, to attach to an existing progress report. */
  function attach() {
    if (finished) return null;
    try { return snapshot(null); } catch { return null; }
  }

  function finish(outcome = 'completed') {
    if (finished) return lastSnapshot;
    let result = null;
    try { result = snapshot(outcome); } catch { result = lastSnapshot; }
    finished = true;
    clearTimeout(watchdog);
    try { longTaskObserver?.disconnect?.(); } catch { /* ignore */ }
    try { frameMonitor?.stop?.(); } catch { /* ignore */ }
    try { unsubscribeVisibility(); } catch { /* ignore */ }
    if (active === api) {
      if (result?.st?.drawing_prepare) latestDrawingRun = result;
      active = null;
    }
    try { console.info('[ReportExport] diagnostics', result); } catch { /* ignore */ }
    return result;
  }

  const api = { begin, end, checkpoint, progress, note, pageDone, attach, finish, snapshot, isFinished: () => finished };
  return api;
}

/* ── Process-wide active recorder + no-op-safe facade ─────────────────────── */

let active = null;
let latestDrawingRun = null;
export function readLatestDrawingRun() { return latestDrawingRun; }

/** Create the recorder for one export and make it the active one. */
export function beginExportDiagnostics(options) {
  try {
    if (active) active.finish('superseded');
    active = createExportDiagnostics(options);
    return active;
  } catch {
    active = null;
    return null;
  }
}

export function activeExportDiagnostics() {
  return active;
}

const quietly = (fn, fallback = null) => { try { return fn(); } catch { return fallback; } };

/**
 * Called from the export pipeline. Every method is a harmless no-op when no export
 * is being recorded, and swallows its own faults; callers' work and errors pass
 * through unchanged.
 */
export const diag = {
  begin: (name, scope) => quietly(() => active?.begin(name, scope)),
  end: (token) => quietly(() => { token?.rec?.end(token); }),
  checkpoint: async (name, scope) => {
    try { return (await active?.checkpoint(name, scope)) || null; } catch { return null; }
  },
  progress: (name, scope) => quietly(() => active?.progress(name, scope)),
  note: (key, value, scope) => quietly(() => active?.note(key, value, scope)),
  pageDone: (page, ms, scope) => quietly(() => active?.pageDone(page, ms, scope)),
  async span(name, fn, scope = 'primary', { checkpoint = false } = {}) {
    let token = null;
    try {
      token = checkpoint ? await active?.checkpoint(name, scope) : active?.begin(name, scope);
    } catch { token = null; }
    try {
      return await fn();
    } finally {
      quietly(() => { token?.rec?.end(token); });
    }
  },
  spanSync(name, fn, scope = 'primary') {
    const token = quietly(() => active?.begin(name, scope));
    try {
      return fn();
    } finally {
      quietly(() => { token?.rec?.end(token); });
    }
  },
};