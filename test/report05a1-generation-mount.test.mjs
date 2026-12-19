/**
 * REPORT-05A.1 — the Technical Report generation component must MOUNT.
 *
 * INC-261219-Z3O6U6: GenerateClientReport passed `handleBackToProject` to useGenerationScreen
 * before the const was declared, so every render threw "Cannot access 'handleBackToProject'
 * before initialization". Source-text assertions cannot see that, so this test bundles the real
 * RP22ClientReport.jsx, mounts the real GenerateClientReport inside a router and renders it.
 *
 * Only the page's own imports are replaced, with inert stand-ins (a hook returns an inert value,
 * a component renders nothing). The page body — the code whose ordering was wrong — is the real
 * file, and the real useGenerationScreen hook runs and records exactly what it was given.
 *
 * A second test proves the harness detects the defect: it re-creates the original ordering in
 * memory and requires the mount to fail with the initialisation error.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const pagePath = path.join(src, 'pages', 'RP22ClientReport.jsx');
const outDir = path.join(root, 'node_modules', '.report05a1-mount');
const REAL = new Set(['react', 'react-dom', 'react-router-dom']);
const REAL_MODULES = new Set(['@/components/report/client/generation/useGenerationScreen']);

const STUB_SOURCE = `
function make() {
  const target = function () {};
  const proxy = new Proxy(target, {
    get(_t, key) {
      if (key === Symbol.toPrimitive) return () => '';
      if (key === Symbol.iterator) return function* () {};
      if (key === '$$typeof' || key === 'then') return undefined;
      return proxy;
    },
    apply: () => proxy,
    construct: () => proxy,
  });
  return proxy;
}
export const inert = make();
export const Nothing = () => null;
`;

function parseImports(source) {
  const byModule = new Map();
  const re = /^import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/gm;
  let match;
  while ((match = re.exec(source))) {
    const [, clause, spec] = match;
    const entry = byModule.get(spec) || { names: new Set(), defaults: new Set() };
    const named = clause.match(/\{([\s\S]*?)\}/);
    if (named) {
      for (const part of named[1].split(',')) {
        const exported = part.trim().split(/\s+as\s+/)[0].trim();
        if (exported) entry.names.add(exported);
      }
    }
    const head = clause.replace(/\{[\s\S]*?\}/, '').replace(/,/g, ' ').trim();
    for (const token of head.split(/\s+/)) {
      if (!token || token.startsWith('*') || token === 'as') continue;
      entry.defaults.add(token);
    }
    byModule.set(spec, entry);
  }
  return byModule;
}

const isComponentName = (name) => /^[A-Z][A-Za-z0-9]*$/.test(name) && !/^[A-Z0-9_]+$/.test(name);
const stubFor = (name) => (isComponentName(name) ? 'Nothing' : 'inert');

function stubModuleText(entry) {
  const lines = [STUB_SOURCE.replace('export const inert', 'const inert').replace('export const Nothing', 'const Nothing')];
  const exported = [];
  for (const name of entry.names) { lines.push(`export const ${name} = ${stubFor(name)};`); exported.push(name); }
  const [firstDefault] = [...entry.defaults];
  lines.push(`export default ${stubFor(firstDefault || 'x')};`);
  return lines.join('\n');
}

function resolveAlias(spec) {
  const base = path.join(src, spec.slice(2));
  for (const candidate of [base, `${base}.js`, `${base}.jsx`, path.join(base, 'index.js'), path.join(base, 'index.jsx')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  throw new Error(`cannot resolve ${spec}`);
}

async function bundlePage(pageSource, tag) {
  const imports = parseImports(pageSource);
  const recorder = path.join(outDir, 'recordingHook.js');
  fs.mkdirSync(outDir, { recursive: true });
  const realHook = resolveAlias('@/components/report/client/generation/useGenerationScreen');
  fs.writeFileSync(recorder, [
    `import real from ${JSON.stringify(pathToFileURL(realHook).href.replace('file://', ''))};`,
    'export default function useGenerationScreen(args) {',
    '  globalThis.__generationScreenArgs = args;',
    '  return real(args);',
    '}',
  ].join('\n'));

  const plugin = {
    name: 'page-imports',
    setup(b) {
      b.onResolve({ filter: /.*/ }, (args) => {
        if (args.kind === 'entry-point') return null;
        if (args.importer !== pagePath) {
          return args.path.startsWith('@/') ? { path: resolveAlias(args.path) } : null;
        }
        if (REAL.has(args.path)) return { path: args.path, external: true };
        if (REAL_MODULES.has(args.path)) return { path: recorder };
        return { path: args.path, namespace: 'stub' };
      });
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({
        contents: stubModuleText(imports.get(args.path) || { names: new Set(), defaults: new Set() }),
        loader: 'js',
      }));
      b.onLoad({ filter: /RP22ClientReport\.jsx$/ }, () => ({
        contents: `${pageSource}\nexport { GenerateClientReport };`,
        loader: 'jsx',
      }));
    },
  };

  const outfile = path.join(outDir, `page-${tag}.mjs`);
  await build({
    entryPoints: [pagePath],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    logLevel: 'silent',
    plugins: [plugin],
    external: ['react', 'react-dom', 'react-router-dom'],
  });
  return outfile;
}

async function mountGenerationPage(outfile) {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.__generationScreenArgs = undefined;
  const React = (await import('react')).default;
  const { MemoryRouter } = await import('react-router-dom');
  const renderer = (await import('react-test-renderer')).default;
  const { GenerateClientReport } = await import(`${pathToFileURL(outfile).href}?run=${Date.now()}`);
  let tree;
  renderer.act(() => {
    tree = renderer.create(
      React.createElement(MemoryRouter, { initialEntries: ['/RP22ClientReport?projectId=project-1&autoStore=1'] },
        React.createElement(GenerateClientReport, { reportIntent: { autoStore: true }, onStored: () => {} })),
    );
  });
  tree.unmount();
  return globalThis.__generationScreenArgs;
}

const pageSource = fs.readFileSync(pagePath, 'utf8');

test('the real GenerateClientReport mounts and hands the generation screen every input, initialised', async () => {
  const args = await mountGenerationPage(await bundlePage(pageSource, 'current'));
  assert.ok(args, 'useGenerationScreen was never reached: the page did not render');
  assert.equal(typeof args.onBack, 'function', 'onBack must be the initialised handler');
  assert.equal(typeof args.onStored, 'function');
  for (const key of ['projectId', 'publication', 'progressStore', 'retryMissing', 'reportReady', 'reportFullyReady', 'adiRunning']) {
    assert.notEqual(args[key], undefined, `generation input "${key}" is undefined`);
  }
  assert.equal(args.projectId, 'project-1');
  // The recorded handler is the page's own navigation handler, safe to call.
  assert.doesNotThrow(() => args.onBack());
});

test('the harness detects the original defect: onBack read before its declaration fails the mount', async () => {
  const handler = /  \/\/ Declared before the generation screen below[\s\S]*?  const handleBackToProject = \(\) => \{[\s\S]*?\n  \};\n\n/;
  const block = pageSource.match(handler);
  assert.ok(block, 'could not locate the handler block to re-create the defect');
  const broken = pageSource
    .replace(handler, '')
    .replace('  // The one action flow for both not-ready states', `  const handleBackToProject = () => {\n    if (!projectId) return;\n    navigate(\`/RoomDesigner?projectId=\${projectId}\`);\n  };\n\n  // The one action flow for both not-ready states`);
  assert.notEqual(broken, pageSource);
  await assert.rejects(
    async () => mountGenerationPage(await bundlePage(broken, 'broken')),
    (error) => error instanceof ReferenceError && /handleBackToProject|before initialization/.test(error.message),
  );
});

test('every input passed to useGenerationScreen is declared before that call (no other initialisation-order defect)', () => {
  const callIndex = pageSource.indexOf('useGenerationScreen({');
  const callEnd = pageSource.indexOf('\n  });', callIndex);
  const call = pageSource.slice(callIndex, callEnd);
  const before = pageSource.slice(0, callIndex);
  const identifiers = new Set(call.match(/\b[a-zA-Z_][A-Za-z0-9_]*\b/g));
  const ignored = new Set(['useGenerationScreen', 'heading', 'message', 'retryLabel', 'onRetry', 'true', 'false', 'null', 'const', 'id', 'saved', 'saving',
    'saveFailed', 'regenerate', 'status', 'state', 'ready', 'name', 'versionId', 'account_id', 'message', 'failed', 'versionNumber']);
  const declared = (id) => new RegExp(`(const|let|function|var)\\s+(\\{[^}]*\\b${id}\\b[^}]*\\}|\\[[^\\]]*\\b${id}\\b[^\\]]*\\]|${id}\\b)|^import[^;]*\\b${id}\\b`, 'm').test(before);
  const props = new Set([...call.matchAll(/^\s{4}([a-zA-Z_]+):/gm)].map((m) => m[1]));
  const used = [...call.matchAll(/(?:^|[^.\w])([a-z][A-Za-z0-9_]*)\b(?!\s*:)/g)].map((m) => m[1]);
  const undeclared = [...new Set(used)].filter((id) =>
    !ignored.has(id) && !props.has(id) && /^[a-z]/.test(id) && !declared(id)
    && !['reportSnapshot', 'authority', 'readiness', 'illustration', 'projectDetails', 'exportIntegrity', 'completedBassAuthority'].includes(id));
  assert.deepEqual(undeclared.filter((id) => !identifiers.has(id)), []);
  assert.deepEqual(undeclared, [], `declared after use: ${undeclared.join(', ')}`);
});