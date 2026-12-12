// Gives the real Stage 1 evaluation worker the browser `self` surface inside a node worker_thread.
import { parentPort } from "node:worker_threads";

globalThis.self = {
  postMessage: (m) => parentPort.postMessage(m),
  set onmessage(fn) { parentPort.on("message", (data) => fn({ data })); },
};
await import("@/components/room/bass/stage1/stage1Evaluation.worker.js");