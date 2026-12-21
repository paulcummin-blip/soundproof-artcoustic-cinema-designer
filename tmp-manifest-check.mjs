import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { VALIDATOR_SOURCE_MANIFEST } from '/app/base44/shared/proposalWriter/validatorSourceManifest.js';
const bad = [];
for (const [path, expected] of Object.entries(VALIDATOR_SOURCE_MANIFEST)) {
  let actual = null;
  try { actual = createHash('sha256').update(readFileSync(`/app/${path}`)).digest('hex'); }
  catch { actual = 'MISSING_FILE'; }
  if (actual !== expected) bad.push({ path, expected, actual });
}
console.log(JSON.stringify(bad, null, 1));
