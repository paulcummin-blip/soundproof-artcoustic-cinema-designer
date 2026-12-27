import { parseWriterOutput, validateWriterOutput } from './writerOutputValidator.js';
import { proposalSentences } from './writerSalesPolishRules.js';

// Only an isolated, unsupported assertion can be dropped. No interpolation,
// no re-attribution and no change to the pack, citations or other sections.
export function removeUnsupportedBenefit(input, raw, validation) {
  const errors = validation?.violations;
  if (validation?.valid !== false || !errors?.length) return null;
  const { section, sentence } = errors[0];
  if (!section || typeof sentence !== 'string' || !sentence.endsWith('.') ||
      errors.some(v => v.code !== 'invented_benefit' || v.section !== section || v.sentence !== sentence)) return null;
  if (/[0-9%£$°±]|\b(?:primary|secondary|reference|option|version|recommend\w*|should|if|unless|may|could|might|except|subject to|however|although|but)\b/i.test(sentence)) return null;
  const draft = typeof raw === 'string' ? parseWriterOutput(raw).output : raw;
  if (!Array.isArray(draft?.sections)) return null;
  const matches = draft.sections.filter(s => s?.section === section);
  if (matches.length !== 1 || typeof matches[0].text !== 'string') return null;
  const target = matches[0], source = target.text;
  const parts = proposalSentences(source);
  const at = source.indexOf(sentence);
  if (parts.length < 2 || parts.at(-1) !== sentence || at < 1 ||
      at !== source.lastIndexOf(sentence) || !/[.!?]\s+$/.test(source.slice(0,at))) return null;
  const text = source.slice(0,at).trimEnd();
  if (text.split(/\s+/).length < 6) return null;
  const revised = {...draft, sections:draft.sections.map(s => s===target ? {...s,text} : s)};
  const output = typeof raw === 'string' ? JSON.stringify(revised) : revised;
  const checked = validateWriterOutput({input,output});
  return checked?.valid === true ? {output,checked} : null;
}
