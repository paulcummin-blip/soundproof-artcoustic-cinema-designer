// ADI-INT-01C. What a local-pricing request may contain. Pure: no access and no storage.

export const STATUSES = ['received', 'in_review', 'completed'];
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export class RequestError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const refuse = (message) => { throw new RequestError(message); };

// Each territory's currency: only the starting value of an editable field.
const TERRITORIES_BY_CURRENCY = {
  EUR: 'AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC MT NL PT SI SK SM', GBP: 'UK', USD: 'US EC SV PR', INR: 'IN', AUD: 'AU', CAD: 'CA', NZD: 'NZ',
  CHF: 'CH LI', DKK: 'DK', SEK: 'SE', NOK: 'NO', ISK: 'IS', PLN: 'PL', CZK: 'CZ', HUF: 'HU', RON: 'RO', RSD: 'RS', UAH: 'UA', TRY: 'TR', ALL: 'AL', BAM: 'BA', MKD: 'MK', GEL: 'GE', AMD: 'AM', AZN: 'AZ', KZT: 'KZ',
  AED: 'AE', SAR: 'SA', QAR: 'QA', KWD: 'KW', BHD: 'BH', OMR: 'OM', JOD: 'JO', LBP: 'LB', ILS: 'IL', EGP: 'EG', MAD: 'MA', TND: 'TN', ZAR: 'ZA', NGN: 'NG', KES: 'KE', GHS: 'GH', MUR: 'MU',
  JPY: 'JP', KRW: 'KR', CNY: 'CN', HKD: 'HK', TWD: 'TW', SGD: 'SG', MYR: 'MY', THB: 'TH', IDR: 'ID', PHP: 'PH', VND: 'VN', LKR: 'LK', BDT: 'BD', NPR: 'NP', PKR: 'PK', MVR: 'MV',
  MXN: 'MX', BRL: 'BR', ARS: 'AR', CLP: 'CL', COP: 'CO', PEN: 'PE', UYU: 'UY', CRC: 'CR', DOP: 'DO', PAB: 'PA', GTQ: 'GT', JMD: 'JM', BSD: 'BS', TTD: 'TT',
};
const names = new Intl.DisplayNames(['en-GB'], { type: 'region' });
export const TERRITORIES = Object.entries(TERRITORIES_BY_CURRENCY)
  .flatMap(([currency, codes]) => codes.split(' ').map((code) => ({ code, label: names.of(code === 'UK' ? 'GB' : code), currency })))
  .sort((a, b) => a.label.localeCompare(b.label, 'en'));

const text = (value, max) => String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max);
const line = (value, max) => text(value, max).replace(/\s+/g, ' ');

/** Only these fields are read. An account, distributor id or status sent by a browser is ignored. */
export function cleanRequest(input = {}) {
  const out = {
    company_name: line(input.company_name, 160), territory: line(input.territory, 3).toUpperCase(), contact_name: line(input.contact_name, 120),
    email: line(input.email, 200).toLowerCase(), currency: line(input.currency, 4).toUpperCase(), message: text(input.message, 4000) || null,
  };
  if (!out.company_name) refuse('Enter the distributor or company.');
  if (!TERRITORIES.some((t) => t.code === out.territory)) refuse('Choose a territory.');
  if (!out.contact_name) refuse('Enter a contact name.');
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(out.email)) refuse('Enter a valid email address.');
  if (!Intl.supportedValuesOf('currency').includes(out.currency)) refuse('Enter a valid three-letter currency code.');
  return out;
}

const startsWith = (bytes, ...signature) => signature.every((b, i) => bytes[i] === b);

/** The file is what its name says. Only its opening bytes are looked at: nothing in it is parsed or run. */
export function checkAttachment(fileName, bytes) {
  const name = line(fileName, 180).replace(/[\\/:*?"<>|]/g, '_');
  const type = /\.(xlsx|csv|pdf)$/i.exec(name)?.[1].toLowerCase();
  if (!type) refuse('Attach an XLSX, CSV or PDF file.');
  if (!bytes.length) refuse('That file is empty.');
  if (bytes.length > MAX_FILE_BYTES) throw new RequestError('Attach a file of up to 10 MB.', 413);
  const matches = type === 'pdf' ? startsWith(bytes, 0x25, 0x50, 0x44, 0x46, 0x2d)
    : type === 'xlsx' ? startsWith(bytes, 0x50, 0x4b, 0x03, 0x04)
      : !startsWith(bytes, 0x25, 0x50, 0x44, 0x46) && !startsWith(bytes, 0x50, 0x4b) && !bytes.subarray(0, 4096).includes(0);
  if (!matches) refuse(`That file is not a valid ${type.toUpperCase()} file.`);
  return name;
}

export async function sha256(data) {
  const hash = await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}