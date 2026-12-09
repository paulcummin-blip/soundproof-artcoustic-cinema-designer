// Isolated, in-memory Stage 1 placement-search benchmark (launcher).
// Registers the app's alias/JSX loader, then runs bench.mjs.
// Usage: node experiments/stage1-search-benchmark/run.mjs <room> <quantities, e.g. 1,2,4> <out.jsonl>
// Reads room fixtures from /tmp/bench_rooms_raw.json. Writes nothing to the app,
// its entities or its caches.
import { register } from "node:module";
register("../../test/_alias-loader.mjs", import.meta.url);
await import("./bench.mjs");