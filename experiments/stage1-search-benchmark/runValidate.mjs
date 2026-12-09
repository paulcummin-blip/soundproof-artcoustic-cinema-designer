// Launcher for validate.mjs (registers the app's alias/JSX loader).
// Usage: node experiments/stage1-search-benchmark/runValidate.mjs <out.jsonl> [rooms] [quantities]
import { register } from "node:module";
register("../../test/_alias-loader.mjs", import.meta.url);
await import("./validate.mjs");