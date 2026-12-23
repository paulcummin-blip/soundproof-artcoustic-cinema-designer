// Pipeline lossless page compression with DOM capture. A failed worker has no
// storage side effect. The caller retains its original rasters for fallback.
export function startReportAssembly(paper, signal, createWorker = () =>
  new Worker(new URL('./reportAssembly.worker.js', import.meta.url), {type:'module'})) {
  if (signal.aborted) return null;
  let worker;
  try { worker = createWorker(); } catch { return null; }
  const queue = new Map();
  let next = 0, closed = false, resolve, expected = null, artworkMs = null;
  const result = new Promise(done => { resolve = done; });
  function close(blob = null) {
    if (closed) return;
    closed = true;
    signal.removeEventListener('abort', cancel);
    worker.terminate();
    queue.clear();
    resolve(blob);
  }
  function cancel() { close(); }
  signal.addEventListener('abort', cancel, {once:true});
  worker.onerror = worker.onmessageerror = cancel;
  worker.onmessage = ({data}) => {
    if (expected === null || data?.count !== expected || !(data.buffer instanceof ArrayBuffer) ||
        data.buffer.byteLength < 5 || new DataView(data.buffer).getUint32(0) !== 0x25504446) return cancel();
    artworkMs = data.artworkMs ?? null;
    close(new Blob([data.buffer], {type:'application/pdf'}));
  };
  function send(message) {
    try { worker.postMessage(message); } catch { cancel(); }
  }
  return {
    push(index, raster) {
      if (closed || !raster?.dataUrl || index < next || queue.has(index)) return;
      queue.set(index, raster);
      while (!closed && queue.has(next)) {
        const raster = queue.get(next);
        queue.delete(next);
        send({index:next++, raster, paper});
      }
    },
    finish(rasters) {
      if (!closed) {
        // Include any recovered page, in original order.
        rasters.forEach((raster, index) => this.push(index, raster));
        expected = rasters.length;
        if (next !== expected) cancel();
        else send({index:next, end:true});
      }
      return result;
    },
    artworkMs: () => artworkMs,
    cancel,
  };
}