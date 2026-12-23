/**
 * exportTimingBrief.js
 * --------------------
 * REPORT-04B. Turns the compact export timing summary stored with a failed Technical
 * Report export into plain lines for the diagnostic brief. Pure and read-only.
 *
 * It separates three different things that are easy to confuse:
 *   - WAITING: the stage took a long time (elapsed time);
 *   - BLOCKED: a browser long task overlapped that stage (the page was frozen);
 *   - UNKNOWN: the browser does not report long tasks, so blocking cannot be judged.
 */

const seconds = (ms) => (ms == null ? 'unknown' : `${(ms / 1000).toFixed(1)} s`);

export function describeExportTiming(d) {
  if (!d || typeof d !== 'object') return [];
  const stages = Object.entries(d.st || {}).sort((a, b) => (b[1].ms + (b[1].run || 0)) - (a[1].ms + (a[1].run || 0)));
  const lines = [
    `Export timing (${d.doc || 'technical_report'}${d.retry ? ', storage retry' : ''}; outcome ${d.terminal || 'not finished'}):`,
    `  Designer waiting time: ${seconds(d.wait_ms)}${d.pages != null ? ` · ${d.pages} pages` : ''}${d.slowest ? ` · slowest page ${d.slowest.p} (${seconds(d.slowest.ms)})` : ''}`,
    `  Last stage started: ${d.last_started ? `${d.last_started.n} at ${seconds(d.last_started.at)}` : 'none recorded'}`,
    `  Last stage completed: ${d.last_done ? `${d.last_done.n} at ${seconds(d.last_done.at)}` : 'none recorded'}`,
    `  Stages still open: ${d.open?.length ? d.open.join(', ') : 'none'}`,
  ];
  if (d.st?.drawing_prepare || d.dr?.length) {
    const timing = name => seconds(d.st?.[name]?.ms);
    lines.push(`  Elevations ${timing('drawing_prepare')} · SVG styles ${timing('clone_style_copy')} · drawing raster ${timing('drawing_raster')} · upload ${timing('upload')} · registration ${timing('register')}`);
    for (const r of d.dr || []) {
      lines.push(`  ${r.id} ${r.src} ${r.ms} ms · ${r.el} elements → ${r.rw}×${r.rh} PNG` +
        (r.src === 'cached' ? '' : ` · ${r.wr} styles · ${r.kb} KiB SVG · clone/serialize/decode/draw/encode/install (ms) ${r.clone}/${r.ser}/${r.dec}/${r.cv}/${r.enc}/${r.inst}`));
    }
  }
  // REPORT-09B: how the original speaker artwork was carried into the PDF.
  if (d.art) {
    const a = d.art;
    lines.push(`  Original artwork: ${a.ok ?? 0} of ${a.el ?? 0} elevation sheets · ${a.pl ?? 0} placements from ${a.im ?? 0} images (${a.re ?? 0} reused), largest ${a.w ?? 0}×${a.h ?? 0} px`);
    lines.push(`  Artwork prepared ${seconds(a.prep)} · embedded ${seconds(a.emb)} · PDF assembly ${seconds(a.asm)} · PDF ${a.kb == null ? 'size unknown' : `${(a.kb / 1024).toFixed(1)} MB`}`);
    if (a.fb || a.sfb) {
      const why = Object.entries(a.why || {}).map(([reason, count]) => `${reason} ${count}`).join(', ');
      lines.push(`  Artwork kept in the flattened drawing: ${a.fb || 0} placements, ${a.sfb || 0} sheets (${why || 'no reason recorded'})`);
    }
  }
  // REPORT-05B.1: a refused page-fit, with the element names the measurement found (never report copy).
  (Array.isArray(d.fit) ? d.fit : []).forEach((entry) => {
    const foot = entry.v10 > 0 ? `${(entry.v10 / 10).toFixed(1)} mm past the foot${entry.el ? ` (${entry.el}${entry.blk ? ` in ${entry.blk}` : ''})` : ''}` : null;
    const edge = entry.h10 > 0 ? `${(entry.h10 / 10).toFixed(1)} mm past the right edge${entry.rel ? ` (${entry.rel}${entry.rblk ? ` in ${entry.rblk}` : ''})` : ''}` : null;
    lines.push(`  Page fit refused, page ${entry.pg}: ${[foot, edge].filter(Boolean).join('; ') || 'no distance recorded'}${entry.fw10 ? `; page area ${(entry.fw10 / 10).toFixed(1)} x ${(entry.fh10 / 10).toFixed(1)} mm` : ''}`);
  });
  if (stages.length) {
    lines.push('  Slowest stages:');
    stages.slice(0, 6).forEach(([name, s]) => {
      lines.push(`    ${name}: ${seconds(s.ms)}${s.run ? ` (+${seconds(s.run)} still running)` : ''}${d.lt?.ok ? `, page blocked ${seconds(s.blk)}` : ''}`);
    });
  }
  lines.push(d.lt?.ok
    ? `  Browser long tasks: ${d.lt.n} (longest ${seconds(d.lt.max)}, total ${seconds(d.lt.ms)})${d.lt.longest?.st?.length ? `; longest overlapped ${d.lt.longest.st.join(', ')}` : ''}`
    : '  Browser long tasks: not reported by this browser.');
  // REPORT-06: the periods in which the page did not paint at all. This is the
  // blocking evidence that exists in every browser, including Safari, where the
  // Long Tasks API is unavailable.
  if (d.fg?.ok) {
    const worst = d.fg.worst;
    lines.push(`  Page not painting: ${d.fg.n === 0
      ? 'no pause of 0.25 s or more'
      : `${d.fg.n} pauses, longest ${seconds(d.fg.max)}${worst ? ` from ${seconds(worst.at)}${worst.st?.length ? ` during ${worst.st.join(', ')}` : ''}` : ''}, ${seconds(d.fg.ms)} in total`}`);
  } else {
    lines.push('  Page not painting: not observed (frame timing unavailable in this browser).');
  }
  lines.push(`  Browser: ${d.env?.b || 'Unknown'} · tab hidden for ${seconds(d.env?.hms)}${d.env?.hn ? ` (${d.env.hn} visibility changes)` : ''}`);
  if (d.pre && (d.pre.iso_ready !== null || d.pre.iso_render_ms != null)) {
    lines.push(`  Illustration: ${d.pre.iso_ready === null ? 'readiness unknown' : d.pre.iso_ready ? 'ready before export' : 'not ready at export start'}`
      + (d.pre.iso_render_ms != null ? `; render ${seconds(d.pre.iso_render_ms)}, encode ${seconds(d.pre.iso_encode_ms)}` : ''));
  }
  return lines;
}