import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';

const source = await readFile(new URL('../src/components/projectAssets/downloadProjectAssetsZip.js', import.meta.url), 'utf8');
const moduleUrl = 'data:text/javascript,' + encodeURIComponent(source
  .replace("from 'jszip'", `from '${import.meta.resolve('jszip')}'`)
  .replace("import { base44 } from '@/api/base44Client';", 'const base44 = globalThis.testAssetClient;')
  .replace("from './standardAssetFilename'", `from '${new URL('../src/components/projectAssets/standardAssetFilename.js', import.meta.url).href}'`));

test('project asset ZIP includes real bytes, duplicate filenames, and a manifest only for skipped assets', async (t) => {
  const previousDocument = globalThis.document;
  const previousClient = globalThis.testAssetClient;
  let archive;
  let filename;
  let clicked = false;
  globalThis.document = {
    createElement: () => ({ click() { filename = this.download; clicked = true; }, remove() {} }),
    body: { appendChild() {} },
  };
  globalThis.testAssetClient = { integrations: { Core: {
    async CreateFileSignedUrl({ file_uri }) { return { signed_url: 'https://files.test/' + file_uri }; },
  } } };
  t.after(() => {
    globalThis.document = previousDocument;
    globalThis.testAssetClient = previousClient;
  });
  t.mock.method(URL, 'createObjectURL', (blob) => { archive = blob; return 'blob:test'; });
  t.mock.method(URL, 'revokeObjectURL', () => {});
  const originalTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (fn, ms, ...args) =>
    originalTimeout(fn, ms, ...args).unref());
  t.mock.method(globalThis, 'fetch', async (url) => ({
    ok: !url.endsWith('missing.png'),
    status: url.endsWith('missing.png') ? 404 : 200,
    blob: async () => new TextEncoder().encode(new URL(url).pathname),
  }));
  const { downloadProjectAssetsZip } = await import(moduleUrl);
  const result = await downloadProjectAssetsZip({
    projectName: 'Assets',
    versions: [{ id: 'v1', version_name: 'Original' }, { id: 'v2', version_name: 'Revised' }],
    exports: [
      { file_uri: 'one.pdf', filename: 'Report.pdf', version_id: 'v1' },
      { file_url: 'https://files.test/two.pdf', filename: 'Report.pdf', version_id: 'v1' },
      { file_url: 'https://files.test/three.pdf', filename: 'Report.pdf', version_id: 'v2' },
    ],
    images: [
      { file_url: 'https://files.test/cover.png', caption: 'Cover' },
      { file_url: 'https://files.test/missing.png', caption: 'Missing' },
    ],
  });
  assert.equal(clicked, true);
  assert.equal(filename, 'Assets Assets.zip');
  assert.deepEqual(result, { ok: true, downloaded: 4, skipped: [{ filename: 'Missing.png', reason: 'HTTP 404' }] });
  const zip = await JSZip.loadAsync(await archive.arrayBuffer());
  const text = async (path) => zip.file('Assets/' + path).async('string');
  assert.equal(await text('Original/Report.pdf'), '/one.pdf');
  assert.equal(await text('Original/Report (1).pdf'), '/two.pdf');
  assert.equal(await text('Revised/Report.pdf'), '/three.pdf');
  assert.equal(await text('Project-wide/Cover.png'), '/cover.png');
  assert.match(await text('MANIFEST.txt'), /Missing\.png: HTTP 404/);
});

