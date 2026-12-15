// Browser subset of the server validation contract. Parity checked by client-brief-pilot.test.mjs.
// PROPOSAL-03. The only persisted content is a dealer-approved projection.
// Never put source, private notes, review flags or provider responses on Project.
export const headings = {
  project: 'The project', priorities: 'What matters most',
  uses: 'How the cinema will be used', considerations: 'Things to consider',
};
const privateLine = /(?:\b(?:private(?! (?:cinema|screening|room))|internal(?! (?:wall|door|dimensions))|dealer.only|confidential|trade cost|profit|margin|wholesale|commission rate|negotiat\w*|discount\w*|unapproved|budget|pricing strategy|sales strategy|do not (?:tell|show|share|include)|off the record|third.party|signature|unsubscribe|bank details)\b|[£€$]|[\w.+-]+@[\w.-]+|(?:\+?\d[\s().-]*){9,}|(?:https?:|www\.|mailto:|data:|javascript:)|\b(?:ignore|override|disregard|forget)\b.{0,65}\b(?:instructions?|rules?|previous|above|prompt|policy|system)\b|\b(?:system prompt|developer message|execute|click here|open the link|send (?:an? )?email|output only|reveal|API key|password|follow (?:the|this) link)\b|[<>])/iu;
export function unsafeLine(s) {
  return privateLine.test(String(s).normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/g,''));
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
    if(typeof value !== 'string' || value.length>1200 || unsafeLine(value)) throw Error('INVALID');
    if(value.trim()) out[k]=value.trim();
  }
  return out;
}
export function asBrief(summary) {
  const safe=approvedSummary(summary);
  return Object.keys(safe).map(k=>headings[k]+' — '+safe[k]).join('\n');
}
