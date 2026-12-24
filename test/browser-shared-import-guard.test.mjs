import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const files = (dir, pattern) => readdirSync(path.join(root, dir), { recursive: true })
  .map((name) => path.join(dir, name))
  .filter((name) => pattern.test(name) && !name.includes('.test.'));
const read = (name) => readFileSync(path.join(root, name), 'utf8');
const BACKEND_IMPORT = /(?:from\s*|import\s*\(?\s*)['"][^'"]*base44\/(?:shared|functions)\//;

test('no browser file imports a backend file directly', () => {
  const offenders = files('src', /\.(jsx?|tsx?)$/).filter((name) => BACKEND_IMPORT.test(read(name)));
  assert.deepEqual(offenders, [], 'the preview server answers these with 403; use the root shared/ re-export');
});

test('every shared re-export the browser uses is bundled for the preview', () => {
  const config = read('vite.config.js');
  const browserCode = files('src', /\.(jsx?|tsx?)$/).map(read).join('\n');
  const missing = files('shared', /\.js$/)
    .filter((name) => BACKEND_IMPORT.test(read(name)))
    .map((name) => name.replace(/^shared\//, '').replace(/\.js$/, ''))
    .filter((name) => new RegExp(`['"][^'"]*shared/${name}(?:\\.js)?['"]`).test(browserCode))
    .filter((name) => !config.includes(`"${name}"`));
  assert.deepEqual(missing, []);
});