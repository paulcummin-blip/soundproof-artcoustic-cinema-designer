import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  isPublicIPv4,
  isPublicIPv6,
  assertPublicDestination,
  safeFetch,
  UnsafeDestinationError,
} from '../base44/shared/safeOutboundFetch.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const PUBLIC = '93.184.216.34';
const dns = (table) => async (host) => {
  if (!(host in table)) throw new UnsafeDestinationError('no such host', 'UNRESOLVABLE');
  return table[host];
};
const refused = (p, code) => assert.rejects(p, (e) => e instanceof UnsafeDestinationError && (!code || e.code === code));

test('IPv4: private, loopback, link-local, metadata and reserved ranges are refused', () => {
  for (const ip of ['0.0.0.0', '10.1.2.3', '127.0.0.1', '127.255.0.9', '169.254.169.254', '172.16.0.1', '172.31.255.255',
    '192.168.1.1', '100.64.0.1', '100.127.255.255', '192.0.2.1', '198.18.0.1', '198.51.100.7', '203.0.113.9', '224.0.0.1', '255.255.255.255']) {
    assert.equal(isPublicIPv4(ip), false, ip);
  }
});

test('IPv4: ordinary public addresses are allowed', () => {
  for (const ip of ['93.184.216.34', '8.8.8.8', '172.15.0.1', '172.32.0.1', '100.63.0.1', '1.1.1.1']) {
    assert.equal(isPublicIPv4(ip), true, ip);
  }
});

test('IPv6: loopback, unique-local, link-local, metadata-style and embedded private IPv4 are refused', () => {
  for (const ip of ['::', '::1', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'fec0::1', 'ff02::1', '2001:db8::1',
    '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:169.254.169.254', '::ffff:a9fe:a9fe', '64:ff9b::7f00:1', '2002:7f00:1::1', '::127.0.0.1', 'fd00:ec2::254']) {
    assert.equal(isPublicIPv6(ip), false, ip);
  }
  assert.equal(isPublicIPv6('2606:4700:4700::1111'), true);
  assert.equal(isPublicIPv6('::ffff:8.8.8.8'), true);
});

test('literal addresses are judged without DNS, including encoded forms the URL parser normalises', async () => {
  const resolve = dns({});
  for (const u of ['http://127.0.0.1/', 'http://localhost/', 'http://169.254.169.254/latest/meta-data/',
    'http://2130706433/', 'http://0x7f.1/', 'http://0177.0.0.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/',
    'http://10.0.0.5/', 'http://192.168.0.1/']) {
    await refused(assertPublicDestination(u, { resolve }), undefined);
  }
});

test('scheme, credentials, port and internal host names are refused', async () => {
  const resolve = dns({ 'example.com': [PUBLIC] });
  await refused(assertPublicDestination('file:///etc/passwd', { resolve }), 'BAD_SCHEME');
  await refused(assertPublicDestination('ftp://example.com/x', { resolve }), 'BAD_SCHEME');
  await refused(assertPublicDestination('http://user:pw@example.com/', { resolve }), 'CREDENTIALS');
  await refused(assertPublicDestination('http://example.com:6379/', { resolve }), 'BAD_PORT');
  await refused(assertPublicDestination('http://metadata.google.internal/', { resolve }), 'INTERNAL_HOST');
  await refused(assertPublicDestination('http://printer.local/', { resolve }), 'INTERNAL_HOST');
  await refused(assertPublicDestination('not a url', { resolve }), 'INVALID_URL');
});

test('a public name that resolves to ANY non-public address is refused (resolved-address check)', async () => {
  const resolve = dns({
    'evil.example': ['127.0.0.1'],
    'mixed.example': [PUBLIC, '10.0.0.8'],
    'v6.example': ['::1'],
    'metadata.example': ['169.254.169.254'],
    'good.example': [PUBLIC, '2606:4700:4700::1111'],
  });
  for (const h of ['evil', 'mixed', 'v6', 'metadata']) {
    await refused(assertPublicDestination(`https://${h}.example/`, { resolve }), 'NON_PUBLIC_ADDRESS');
  }
  const ok = await assertPublicDestination('https://good.example/product', { resolve });
  assert.equal(ok.hostname, 'good.example');
});

test('legitimate public manufacturer pages still fetch, on default and explicit standard ports', async () => {
  const resolve = dns({ 'www.artcoustic.com': [PUBLIC] });
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push([url, init.redirect]); return new Response('<html>ok</html>', { status: 200 }); };
  const res = await safeFetch('https://www.artcoustic.com/products/x', { headers: { a: 'b' } }, { resolve, fetchImpl });
  assert.equal(res.status, 200);
  assert.deepEqual(calls, [['https://www.artcoustic.com/products/x', 'manual']]);
  await safeFetch('http://www.artcoustic.com:80/', {}, { resolve, fetchImpl });
  await safeFetch('https://www.artcoustic.com:443/', {}, { resolve, fetchImpl });
});

test('redirects are followed manually and every hop is validated', async () => {
  const resolve = dns({ 'a.example': [PUBLIC], 'b.example': [PUBLIC], 'evil.example': ['10.0.0.1'] });
  const redirect = (to) => new Response(null, { status: 302, headers: { location: to } });
  const seen = [];
  const chain = async (url) => {
    seen.push(url);
    if (url === 'https://a.example/') return redirect('/next');
    if (url === 'https://a.example/next') return redirect('https://b.example/final');
    return new Response('done', { status: 200 });
  };
  const res = await safeFetch('https://a.example/', {}, { resolve, fetchImpl: chain });
  assert.equal(await res.text(), 'done');
  assert.deepEqual(seen, ['https://a.example/', 'https://a.example/next', 'https://b.example/final']);

  for (const target of ['http://169.254.169.254/latest/meta-data/', 'http://127.0.0.1:80/', 'https://evil.example/', 'http://[::1]/', 'file:///etc/passwd']) {
    let reached = [];
    const toInternal = async (url) => { reached.push(url); return url === 'https://a.example/' ? redirect(target) : new Response('SECRET', { status: 200 }); };
    await refused(safeFetch('https://a.example/', {}, { resolve, fetchImpl: toInternal }));
    assert.deepEqual(reached, ['https://a.example/'], `must never request ${target}`);
  }
});

test('redirect loops are bounded', async () => {
  const resolve = dns({ 'a.example': [PUBLIC] });
  const loop = async () => new Response(null, { status: 301, headers: { location: 'https://a.example/' } });
  await refused(safeFetch('https://a.example/', {}, { resolve, fetchImpl: loop }), 'TOO_MANY_REDIRECTS');
});

test('validation fails closed when the runtime cannot resolve DNS', async () => {
  const resolve = async () => { throw new UnsafeDestinationError('n/a', 'VALIDATION_UNAVAILABLE'); };
  await refused(assertPublicDestination('https://www.artcoustic.com/', { resolve }), 'VALIDATION_UNAVAILABLE');
});

test('speaker discovery entry points use the guarded fetch and never a raw fetch of an external URL', () => {
  assert.match(read('base44/functions/discoverSpeakerDocuments/entry.ts'), /safeFetch\(productUrl/);
  assert.doesNotMatch(read('base44/functions/discoverSpeakerDocuments/entry.ts'), /\bawait fetch\(/);
  assert.doesNotMatch(read('base44/functions/discoverSpeakerDocuments/entry.ts'), /redirect:\s*'follow'/);
  for (const f of ['base44/shared/officialDocumentHarvest.js', 'base44/shared/speakerSourceReading.js']) {
    const src = read(f);
    assert.match(src, /safeFetch/);
    assert.doesNotMatch(src, /\bawait fetch\(/, f);
    assert.doesNotMatch(src, /redirect:\s*'follow'/, f);
  }
  assert.match(read('base44/functions/discoverSpeakerDocuments/entry.ts'), /user\.role !== 'admin'/);
});

test('PDF.js: the only getDocument path disables isEvalSupported (CVE-2024-4367)', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const e of readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) { walk(rel); continue; }
      if (!/\.(jsx?|tsx?|mjs)$/.test(e.name)) continue;
      const src = read(rel);
      if (/\.getDocument\s*\(/.test(src)) offenders.push(rel);
    }
  };
  walk('src'); walk('base44');
  assert.deepEqual(offenders.filter((f) => !f.startsWith('src/test')), ['src/components/education/pdfThumbnail.js']);
  const src = read('src/components/education/pdfThumbnail.js');
  const call = src.slice(src.indexOf('pdfjsLib.getDocument('));
  assert.match(call.slice(0, 400), /isEvalSupported:\s*false/);
  assert.match(read('package.json'), /"pdfjs-dist":\s*"\^3\.11\.174"/);
});