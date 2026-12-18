// Browser subset of the server validation contract. Parity checked by client-brief-pilot.test.mjs.
// PROPOSAL-03. The only persisted content is a dealer-approved projection.
// Never put source, private notes, review flags or provider responses on Project.
export const headings = {
  project: 'The project', priorities: 'What matters most',
  uses: 'How the cinema will be used', considerations: 'Things to consider',
};
// Each rule has one reason, so a rejection can say what is wrong. Qualitative
// affordability ("limited budget", "value for money") is client context and is
// allowed; budget FIGURES, trade costs and dealer commercial detail are not.
const NUM_WORD = '(?:(?:a|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty)\\s+)?(?:hundred|thousand|million|grand)\\b';
const rules = [
  ['contact', /[\w.+-]+@[\w.-]+|(?:\+?\d[\s().-]*){9,}/iu],
  ['link', /(?:https?:|www\.|mailto:|data:|javascript:)/iu],
  ['figure', new RegExp('[£€$]|\\bbudget\\b(?:\\s+(?:is|of|at|around|about|approximately|up to|ceiling|cap|limit|limited to|maximum|max|under|over))*\\s*[:=-]?\\s*(?:\\d|' + NUM_WORD + ')|\\d[\\d,.]*\\s?(?:k|m|grand|thousand|million)?\\s*budget\\b|\\b(?:hundred|thousand|million|grand)\\s*budget\\b', 'iu')],
  ['confidential', /\b(?:private(?! (?:cinema|screening|room))|internal(?! (?:wall|door|dimensions))|dealer.only|confidential|trade cost|profit|margin|wholesale|commission rate|negotiat\w*|discount\w*|unapproved|(?:dealer|trade|sales|hidden) budget|pricing strategy|sales strategy|do not (?:tell|show|share|include)|off the record|third.party|signature|unsubscribe|bank details)\b/iu],
  ['instruction', /\b(?:ignore|override|disregard|forget)\b.{0,65}\b(?:instructions?|rules?|previous|above|prompt|policy|system)\b|\b(?:system prompt|developer message|execute|click here|open the link|send (?:an? )?email|output only|reveal|API key|password|follow (?:the|this) link)\b/iu],
  ['markup', /[<>]/u],
];
const reasonText = {
  contact: 'contains an email address or phone number. Remove it.',
  link: 'contains a link. Remove it.',
  figure: 'contains a price, currency amount or budget figure. Describe affordability in words only, for example “a limited budget”.',
  confidential: 'contains confidential dealer or commercial detail such as trade costs, margins or discounts. Remove it.',
  instruction: 'contains wording that reads as an instruction. Rewrite it as a plain client requirement.',
  markup: 'contains angle brackets. Remove them.',
  length: 'is longer than 3,000 characters. Shorten it.',
  type: 'is not text.',
};
export function unsafeReason(s) {
  const text = String(s).normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/g, '');
  const hit = rules.find(([, re]) => re.test(text));
  return hit ? hit[0] : null;
}
export function unsafeLine(s) {
  return unsafeReason(s) !== null;
}
export function describeRejection(field, reason) {
  const name = headings[field];
  const text = reasonText[reason];
  if (!name || !text) return 'This brief could not be saved. Remove private details, links or instructions.';
  return '“' + name + '” ' + text;
}
function invalid(field, reason) {
  const e = Error('INVALID');
  e.field = field;
  e.reason = reason;
  return e;
}
export function extractInput(value) {
  const seen = new Set();
  return String(value || '').normalize('NFKC').split(/\r?\n/).map(s=>s.trim().replace(/^>+\s*/, ''))
    .filter(line=>{
      const key=line.toLowerCase().replace(/\s+/g,' ');
      if (!key || seen.has(key) || unsafeLine(line) || /^(from|to|cc|bcc|sent|subject|date|tel|mobile|fax|on .+ wrote)\s*:|^(kind regards|regards|sent from my|best wishes|many thanks)\b/i.test(line)) return false;
      seen.add(key);
      return true;
    }).join('\n');
}
export function approvedSummary(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('INVALID');
  for (const k of Object.keys(headings)) {
    const value = input[k] ?? '';
    if(typeof value !== 'string') throw invalid(k,'type');
    if(value.length>3000) throw invalid(k,'length');
    const reason=unsafeReason(value);
    if(reason) throw invalid(k,reason);
    if(value.trim()) out[k]=value.trim();
  }
  return out;
}
export function asBrief(summary) {
  const safe=approvedSummary(summary);
  return Object.keys(safe).map(k=>headings[k]+' — '+safe[k]).join('\n');
}