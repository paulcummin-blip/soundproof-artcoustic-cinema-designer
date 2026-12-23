// One active read per mounted display. Queue a post-action read behind an
// older request, since the older response may predate a token change.
export function commercialPoll({read, apply, clear, loading, projects, valid, report,
  win = window, doc = document, net = navigator}) {
  let stopped = false, busy = false, queued = false, ready = false, retry = false, timer;
  const visible = () => doc.visibilityState === 'visible' && net.onLine !== false;
  const schedule = () => {
    win.clearTimeout(timer);
    if (!stopped && !busy && visible()) timer = win.setTimeout(tick, retry ? 15000 : 60000);
  };
  async function run(manual = false) {
    if (stopped) return;
    if (manual) queued = true;
    if (busy || !visible()) return;
    win.clearTimeout(timer);
    const background = projects && ready && !queued && !retry;
    busy = true;
    queued = false;
    if (!background) loading(true);
    try {
      const response = await read(background, retry);
      if (stopped || queued) return;
      if (!valid(response?.data)) {
        report('Incomplete commercial display response.');
        clear();
        ready = false;
      } else {
        apply(response.data);
        ready = true;
      }
      retry = false;
    } catch (error) {
      if (stopped || queued) return;
      if (background && error?.quietPoll === true) {
        // Keep the last verified display only until the next checked read.
        retry = true;
      } else {
        clear();
        ready = false;
        retry = false;
      }
    } finally {
      busy = false;
      if (!stopped) {
        loading(false);
        if (queued && visible()) void run(true);
        else schedule();
      }
    }
  }
  function tick() { void run(); }
  function resume() {
    win.clearTimeout(timer);
    if (visible()) tick();
  }
  win.addEventListener('online', resume);
  win.addEventListener('offline', resume);
  doc.addEventListener('visibilitychange', resume);
  tick();
  return {
    refresh: () => run(true),
    stop() {
      stopped = true;
      win.clearTimeout(timer);
      win.removeEventListener('online', resume);
      win.removeEventListener('offline', resume);
      doc.removeEventListener('visibilitychange', resume);
    }
  };
}
