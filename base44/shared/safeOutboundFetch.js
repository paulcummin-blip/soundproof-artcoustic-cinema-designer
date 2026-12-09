// safeOutboundFetch.js
// ---------------------------------------------------------------------------
// Destination validation for server-side fetches of URLs that originate outside
// the app (an admin-typed product URL, or a link found on a manufacturer page).
//
// Every hop, including each redirect, must be http(s) on a standard port, carry
// no credentials, and resolve ONLY to public addresses. Private, loopback,
// link-local (including the 169.254.169.254 cloud metadata address), carrier-
// grade NAT, documentation, multicast and reserved ranges are refused, for both
// IPv4 and IPv6 (including IPv4-mapped / NAT64 / 6to4 forms).
//
// KNOWN LIMITATION: the runtime's fetch() performs its own DNS lookup and
// cannot be pinned to the address validated here, so a hostile DNS server that
// answers differently between the check and the connection (DNS rebinding)
// cannot be ruled out by application code alone. This guard removes direct,
// redirect-based and literal-address access; it does not claim to close that
// narrow window. Enforcing it fully requires an egress policy at the platform.
// ---------------------------------------------------------------------------

const MAX_REDIRECTS = 5;
const ALLOWED_PORTS = new Set(['', '80', '443']);
const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.lan', '.home.arpa'];

export class UnsafeDestinationError extends Error {
  constructor(message, code = 'UNSAFE_DESTINATION') {
    super(message);
    this.name = 'UnsafeDestinationError';
    this.code = code;
  }
}

function parseIPv4(text) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  return parts.every((n) => n >= 0 && n <= 255) ? parts : null;
}

export function isPublicIPv4(text) {
  const p = parseIPv4(text);
  if (!p) return false;
  const [a, b, c] = p;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 192 && b === 168) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  if (a >= 224) return false;
  return true;
}

function expandIPv6(text) {
  let value = text.toLowerCase().split('%')[0];
  const tail = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(value);
  if (tail) {
    const v4 = parseIPv4(tail[1]);
    if (!v4) return null;
    const hex = (v4[0] * 256 + v4[1]).toString(16) + ':' + (v4[2] * 256 + v4[3]).toString(16);
    value = value.slice(0, value.length - tail[1].length) + hex;
  }
  const halves = value.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return null;
  const groups = halves.length === 1 ? head : [...head, ...Array(missing).fill('0'), ...rest];
  const nums = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  return nums.length === 8 && nums.every((n) => Number.isInteger(n)) ? nums : null;
}

export function isPublicIPv6(text) {
  const g = expandIPv6(text);
  if (!g) return false;
  const embeddedV4 = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  if (g.every((n) => n === 0)) return false; // ::
  if (g.slice(0, 7).every((n) => n === 0) && g[7] === 1) return false; // ::1
  if (g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff) return isPublicIPv4(embeddedV4(g[6], g[7])); // ::ffff:a.b.c.d
  if (g.slice(0, 6).every((n) => n === 0)) return false; // IPv4-compatible ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((n) => n === 0)) return isPublicIPv4(embeddedV4(g[6], g[7])); // NAT64
  if (g[0] === 0x2002) return isPublicIPv4(embeddedV4(g[1], g[2])); // 6to4
  if ((g[0] & 0xfe00) === 0xfc00) return false; // unique local
  if ((g[0] & 0xffc0) === 0xfe80) return false; // link-local
  if ((g[0] & 0xffc0) === 0xfec0) return false; // site-local
  if ((g[0] & 0xff00) === 0xff00) return false; // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentation
  if (g[0] === 0x2001 && g[1] === 0) return false; // Teredo
  return true;
}

export function isPublicAddress(address) {
  return address.includes(':') ? isPublicIPv6(address) : isPublicIPv4(address);
}

async function defaultResolve(hostname) {
  if (typeof Deno === 'undefined' || typeof Deno.resolveDns !== 'function') {
    throw new UnsafeDestinationError('Destination validation is not available on this runtime.', 'VALIDATION_UNAVAILABLE');
  }
  const answers = [];
  let lookupFailed = 0;
  for (const type of ['A', 'AAAA']) {
    try {
      answers.push(...(await Deno.resolveDns(hostname, type)));
    } catch (err) {
      if (err?.name === 'PermissionDenied' || err?.name === 'NotCapable') {
        throw new UnsafeDestinationError('Destination validation is not available on this runtime.', 'VALIDATION_UNAVAILABLE');
      }
      lookupFailed += 1; // NXDOMAIN / no records of this type
    }
  }
  if (lookupFailed === 2 || answers.length === 0) {
    throw new UnsafeDestinationError(`Could not resolve ${hostname}.`, 'UNRESOLVABLE');
  }
  return answers;
}

/** Throws UnsafeDestinationError unless the URL is a public http(s) destination. */
export async function assertPublicDestination(rawUrl, { resolve = defaultResolve } = {}) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new UnsafeDestinationError('Not a valid URL.', 'INVALID_URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UnsafeDestinationError('Only http and https addresses are allowed.', 'BAD_SCHEME');
  }
  if (url.username || url.password) {
    throw new UnsafeDestinationError('Addresses with embedded credentials are not allowed.', 'CREDENTIALS');
  }
  if (!ALLOWED_PORTS.has(url.port)) {
    throw new UnsafeDestinationError('Only standard web ports are allowed.', 'BAD_PORT');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!host) throw new UnsafeDestinationError('Missing host.', 'INVALID_URL');
  if (host === 'localhost' || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) {
    throw new UnsafeDestinationError('Internal host names are not allowed.', 'INTERNAL_HOST');
  }
  const isLiteral = host.includes(':') || parseIPv4(host) !== null;
  const addresses = isLiteral ? [host] : await resolve(host);
  if (!addresses.length || !addresses.every(isPublicAddress)) {
    throw new UnsafeDestinationError('That address points to a non-public network destination.', 'NON_PUBLIC_ADDRESS');
  }
  return url;
}

/**
 * fetch() that validates the destination and every redirect hop. Same signature
 * as fetch(url, init); redirects are followed here (never by the runtime).
 */
export async function safeFetch(rawUrl, init = {}, { resolve, fetchImpl = fetch, maxRedirects = MAX_REDIRECTS } = {}) {
  let current = String(rawUrl);
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const url = await assertPublicDestination(current, { resolve });
    const response = await fetchImpl(url.href, { ...init, redirect: 'manual' });
    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      try { await response.body?.cancel(); } catch { /* best effort */ }
      current = new URL(response.headers.get('location'), url).href;
      continue;
    }
    return response;
  }
  throw new UnsafeDestinationError('Too many redirects.', 'TOO_MANY_REDIRECTS');
}