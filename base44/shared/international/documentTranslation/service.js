// ADI-INT-02. The document translation workflow: create in batches, review and edit against
// the English, approve, and authorise a PDF. Every decision is made here, from the accepted
// English this server read, never from what the browser says about it.
import {
  readApprovedTranslation, readTerminology, readTranslation, readTranslationHistory, readTranslationParts,
  recordTerminology, saveTranslationPart, saveTranslationRevision,
} from '../archive.js';
import { TRANSLATION_LANGUAGES, baseLanguage, normaliseTypography, translationLocale } from './languages.js';
import { TranslationError, buildMaster } from './documentSource.js';
import { isTranslatable } from './protectedFacts.js';
import { suggestedTerms } from './starterTerms.js';
import { TRANSLATION_PROMPT_VERSION, UNCHECKED, reviewTranslations, translateBatch } from './translationWriter.js';
import { validateTranslation } from './validateTranslation.js';

import { translationPlan } from './reuse.js';

const BATCH = { characters: 4000, passages: 40 };
const EDITS_PER_SAVE = 60;
const refuse = (status, message) => { throw new TranslationError(status, message); };

/** The passages that carry wording, in document order, in batches one request can finish. */
export function planBatches(sections, identities) {
  const batches = [];
  let size = 0;
  for (const [id, english] of Object.entries(sections)) {
    if (!isTranslatable(english, identities)) continue;
    const current = batches.at(-1);
    if (!current || current.length >= BATCH.passages || size + english.length > BATCH.characters) { batches.push([]); size = 0; }
    batches.at(-1).push({ id, english });
    size += english.length;
  }
  return batches;
}

function problemsOf({ master, sections, review = {}, locale, terms, identities }) {
  const problems = {};
  for (const [id, english] of Object.entries(master.sections)) {
    const facts = validateTranslation({ english, text: sections[id], locale, terms, identities });
    const reasons = facts.length ? facts : review[id] || [];
    if (reasons.length) problems[id] = reasons;
  }
  return problems;
}

export async function documentTranslation({ body, access, user, source, store, writer, now = () => new Date().toISOString() }) {
  if (body.action === 'languages') return { languages: TRANSLATION_LANGUAGES };
  const locale = translationLocale(body.locale);

  if (body.action === 'terms' || body.action === 'save_terms') {
    if (access.isMasterAdmin !== true) refuse(403, 'Only a Sound Proof administrator can change terminology.');
    if (body.action === 'save_terms') {
      const terms = {};
      for (const [english, translation] of Object.entries(body.terms || {}).slice(0, 200)) {
        if (english.trim() && String(translation).trim()) terms[english.trim().slice(0, 80)] = normaliseTypography(translation).slice(0, 120);
      }
      if (!Object.keys(terms).length) refuse(400, 'Add at least one term.');
      await recordTerminology(store, access, locale, terms);
      return { terms, approved: true };
    }
    const approved = await readTerminology(store, locale);
    return { terms: approved?.terms || suggestedTerms(baseLanguage(locale)), approved: Boolean(approved) };
  }

  const master = await buildMaster(source, body.passages);
  const glossary = await readTerminology(store, locale);
  const terms = glossary?.terms || {};
  const revision = glossary?.revision || 'none';
  const { identities } = source;
  const prepare = () => translationPlan({master,store,user,locale,revision,terms,identities,planBatches,
    readParts: (key,count) => readTranslationParts(store,key,locale,revision,count)});
  const checkedPlan = async () => {
    const job=await prepare();
    if (body.plan && body.plan!==job.plan) refuse(409, 'The source or approved translations changed. Reopen the document to refresh the estimate.');
    return job;
  };
  const present = (row) => row && {
    id: row.id, status: row.status, sections: row.sections, created_date: row.created_date, actor_name: row.actor_name || null,
    terminology_changed: row.glossary_revision !== revision,
    problems: problemsOf({ master, sections: row.sections, review: row.review, locale, terms, identities }),
  };
  const latest = async () => (await readTranslation(store, master, locale))?.row || null;
  const state = async () => {
    const [row, history] = await Promise.all([latest(), readTranslationHistory(store, master, locale)]);
    const {parts,batches,plan,cost}=row ? {parts:[],batches:[],plan:null,cost:null} : await prepare();
    return {
      plan, cost, master_revision: master.revision, terminology_approved: Boolean(glossary), batches: batches.length,
      pending: parts.flatMap((part, index) => (part ? [] : [index])),
      current: present(row),
      history: history.map((item) => ({ ...item, current_english: item.master_revision === master.revision })),
    };
  };
  const author = { actorId: user.id, actor_name: user.full_name || null, source_revision: source.revision };

  switch (body.action) {
    case 'open': return state();

    case 'estimate': {
      if (access.isMasterAdmin!==true) refuse(403, 'Only a Sound Proof administrator can compare translation costs.');
      // Ignore completed parts for this comparison. The price for opening an
      // existing approval is zero. Never write a revision or start a writer here.
      const simulate = referenceOnly => translationPlan({master,store,user,locale,revision,terms,identities,
        planBatches,referenceOnly,readParts:async(key,count)=>Array(count).fill(null)});
      const repeat=await simulate(false);
      const comparison=await simulate(true);
      const cold = await translationPlan({master,store,user:null,locale,revision,terms,identities,
        planBatches,readParts:async(key,count)=>Array(count).fill(null)});
      return {repeat:repeat.cost, similar:comparison.cost, cold:cold.cost, existing:Boolean(await latest())};
    }
    case 'revision': {
      const [row] = await readTranslationHistory(store, master, locale, body.revision_id);
      if (!row) refuse(404, 'That revision was not found.');
      return { id: row.id, status: row.status, created_date: row.created_date, english: row.master_sections, sections: row.sections };
    }

    case 'translate': {
      if (!glossary) refuse(409, `Approve the ${TRANSLATION_LANGUAGES[baseLanguage(locale)]} terminology first.`);
      if (await latest()) return {batch:body.batch,done:true};
      const {parts,batches,partMaster,cost}=await checkedPlan();
      if (!Number.isSafeInteger(body.batch)) refuse(400, 'Invalid translation part.');
      const items = batches[body.batch];
      if (!items) refuse(400, 'That part of the document was not found.');
      // A finished batch is reused, so a retry or a second tab never pays for it again.
      const done = parts[body.batch];
      if (done) return { batch: body.batch, done: true };
      if (cost.estimated_pence > cost.limit_pence) refuse(409,'Estimated translation cost exceeds 50p. No new translation was started.');
      const write = writer();
      if (write.budgetCheck) {
        await write.budgetCheck(cost.estimated_pence);
        // The preceding operation may have completed between quoting and locking.
        const fresh=await readTranslationParts(store,partMaster,locale,revision,body.batch+1);
        if (fresh[body.batch]) return {batch:body.batch,done:true};
      }
      const result = await translateBatch({ write, items, locale, terms, identities, document: master.type });
      await saveTranslationPart(store, partMaster, locale, { ...author, index: body.batch, glossaryRevision: revision, ...result,
        provenance: { ...write.identity, prompt_version: TRANSLATION_PROMPT_VERSION, calls: write.calls } });
      return { batch: body.batch, done: true };
    }

    case 'assemble': {
      if (await latest()) return state();
      const {parts,matches}=await checkedPlan();
      if (!glossary || parts.some((part) => !part)) refuse(409, 'The translation is not finished yet.');
      const translated = Object.assign({}, matches, ...parts.map((part) => part.sections));
      await saveTranslationRevision(store, master, locale, { ...author, status: 'draft', glossaryRevision: revision,
        sections: Object.fromEntries(Object.entries(master.sections).map(([id, english]) => [id, translated[id] ?? (isTranslatable(english, identities) ? '' : english)])),
        provenance: { reused_passages: Object.keys(matches).length },
        review: Object.assign({}, ...parts.map((part) => part.review)), part_ids: parts.map((part) => part.id) });
      return state();
    }

    case 'edit': {
      const row = await latest();
      if (!row || row.id !== body.revision_id) refuse(409, 'A newer version of this translation was saved. Reopen it before editing.');
      const changes = Object.entries(body.changes || {}).map(([id, text]) => [id, normaliseTypography(text)])
        .filter(([id, text]) => id in master.sections && text !== row.sections[id]);
      if (changes.length > EDITS_PER_SAVE) refuse(400, `Save up to ${EDITS_PER_SAVE} edits at a time.`);
      const sections = { ...row.sections, ...Object.fromEntries(changes) };
      const review = { ...row.review };
      const ids = new Set(changes.map(([id]) => id));
      for (const id of Object.keys(review)) if (review[id].includes(UNCHECKED) && ids.size < EDITS_PER_SAVE) ids.add(id);
      if (!ids.size) return state();
      const check = [];
      for (const id of ids) {
        delete review[id];
        const english = master.sections[id];
        if (!isTranslatable(english, identities)) continue;
        // An edit the fact check refuses still needs its editorial check once corrected.
        if (validateTranslation({ english, text: sections[id], locale, terms, identities }).length) review[id] = [UNCHECKED];
        else check.push({ id, english, translation: sections[id] });
      }
      if (!changes.length && !check.length) return state();
      const write = check.length ? writer() : null;
      if (write) Object.assign(review, await reviewTranslations(write, { locale, items: check }));
      await saveTranslationRevision(store, master, locale, { ...author, status: 'draft', glossaryRevision: revision, sections, review,
        previous_revision_id: row.id, edited_passages: changes.map(([id]) => id),
        ...(write ? { provenance: { ...write.identity, prompt_version: TRANSLATION_PROMPT_VERSION, calls: write.calls } } : {}) });
      return state();
    }

    case 'approve': {
      const row = await latest();
      if (!row || row.id !== body.revision_id) refuse(409, 'A newer version of this translation was saved. Review it before approving.');
      if (row.status === 'approved' && row.glossary_revision === revision) return state();
      if (!glossary) refuse(409, 'The terminology has not been approved.');
      const problems = problemsOf({ master, sections: row.sections, review: row.review, locale, terms, identities });
      if (Object.keys(problems).length) refuse(409, `${Object.keys(problems).length} passages still need attention.`);
      await saveTranslationRevision(store, master, locale, { ...author, status: 'approved', glossaryRevision: revision, sections: row.sections,
        review: {}, previous_revision_id: row.id, approved_at: now() });
      return state();
    }

    // Asked immediately before a PDF is made, and again before it is stored.
    case 'export': {
      const row = await readApprovedTranslation(store, master, locale);
      if (!row) refuse(409, 'The English document has changed, or this translation has not been approved. Review it before creating the PDF.');
      if (row.glossary_revision !== revision) refuse(409, 'The approved terminology has changed. Approve this translation again.');
      if (Object.keys(problemsOf({ master, sections: row.sections, locale, terms, identities })).length) refuse(409, 'This translation needs attention before a PDF can be created.');
      return { revision_id: row.id, master_revision: master.revision, locale, sections: row.sections, english: master.sections };
    }
    default: return refuse(400, 'Unknown action.');
  }
}