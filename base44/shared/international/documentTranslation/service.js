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

import { digest } from './documentSource.js';
import { libraryPlan, writeLibrary, assertReferences } from './languageLibrary.js';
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

export async function documentTranslation({ body, access, user, source, store, writer, languageWriter, now = () => new Date().toISOString() }) {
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
  const useLibrary=Boolean(languageWriter);
  const savedTerms=await readTerminology(store,locale);
  const defaults=suggestedTerms(baseLanguage(locale));
  // Each regional locale gets its own catalogue. Changing the built-in vocabulary
  // or saving a local glossary invalidates older bindings.
  const glossary=savedTerms || (useLibrary ? {terms:defaults,revision:'built-in-'+await digest([locale,defaults])} : null);
  const terms = glossary?.terms || {};
  const revision = glossary?.revision || 'none';
  const { identities } = source;
  const prepare = () => translationPlan({master,store,user,locale,revision,terms,identities,planBatches,useLibrary,
    readParts: (key,count) => readTranslationParts(store,key,locale,revision,count)});
  const checkedPlan = async () => {
    const job=await prepare();
    if (body.plan && body.plan!==job.plan) refuse(409, 'The source or approved translations changed. Reopen the document to refresh the estimate.');
    return job;
  };
  const checkRefs = row=>assertReferences({store,locale,revision,terms,master,links:row?.provenance?.library});
  const present = (row) => row && {
    id: row.id, automatic:row.provenance?.automatic===true, status: row.status, sections: row.sections, created_date: row.created_date, actor_name: row.actor_name || null,
    terminology_changed: row.glossary_revision !== revision,
    problems: problemsOf({ master, sections: row.sections, review: row.review, locale, terms, identities }),
  };
  const latest = async () => (await readTranslation(store, master, locale))?.row || null;
  const state = async () => {
    const [row, history] = await Promise.all([latest(), readTranslationHistory(store, master, locale)]);
    let outdated=false;
    if(row?.provenance?.library){
      try{await checkRefs(row)}catch(error){if(!(error instanceof TranslationError))throw error;outdated=true}
    }
    const {parts,batches,plan,cost}=row ? {parts:[],batches:[],plan:null,cost:null} : await prepare();
    return {
      plan, cost:cost && access.isMasterAdmin!==true?{...cost,library:{passages:cost.library.passages,reused:cost.library.reused,batches:cost.library.batches}}:cost,
      library_enabled:useLibrary,library_changed:outdated,master_revision: master.revision, terminology_approved: Boolean(glossary), batches: batches.length,
      pending: parts.flatMap((part, index) => (part ? [] : [index])),
      current: present(row),
      history: history.map((item) => ({ ...item, current_english: item.master_revision === master.revision })),
    };
  };
  const author = { actorId: user.id, actor_name: user.full_name || null, source_revision: source.revision };

  // Only material that has passed both the factual and independent editorial
  // checks can become automatically usable. Never attribute a human sign-off.
  async function saveChecked(data){
    const automatic=useLibrary && Boolean(glossary) && !Object.keys(problemsOf({master,sections:data.sections,
      review:data.review,locale,terms,identities})).length;
    if(automatic)await checkRefs(data);
    await saveTranslationRevision(store,master,locale,{...author,...data,glossaryRevision:revision,
      status:automatic?'approved':'draft',provenance:{...data.provenance,automatic},
      ...(automatic?{approved_at:now(),actor_name:'Automated translation checks'}:{})});
  }
  switch (body.action) {
    case 'open': return state();

    case 'library':
    case 'amend_library': {
      if(!useLibrary||access.isMasterAdmin!==true)refuse(403,'Only a Sound Proof administrator can manage shared wording.');
      const {entries,total}=await libraryPlan({store,locale,revision,terms,type:master.type,identities,
        items:planBatches(master.sections,identities).flat()});
      if(body.action==='library')return {entries,total,revision};
      const entry=entries.find(e=>e.key===body.key);
      if(!entry?.text||!entry.version||body.glossary!==revision||entry.version!==body.version)refuse(409,'Reopen the library before editing.');
      if(body.withdraw!==true && (typeof body.text!=='string'||identities.some(name=>name&&
        normaliseTypography(body.text).toLowerCase().includes(name.toLowerCase())&&!entry.english.toLowerCase().includes(name.toLowerCase()))))
        refuse(400,'Use only standard wording without names or project details.');
      return writeLibrary({store,locale,revision,terms,type:master.type,keys:[entry],makeWriter:languageWriter,
        replace:{version:body.version,text:body.text,withdraw:body.withdraw===true}});
    }
    case 'prepare_language': {
      if(!useLibrary||!glossary)refuse(409,'Language setup unavailable.');
      const job=await checkedPlan();
      if(job.cost.estimated_pence>50)refuse(409,'The private translation would exceed 50p.');
      if(!job.setup.length)return {added:0,calls:0};
      if(!body.plan)refuse(409,'Please refresh the translation first.');
      const keys=job.setup[0].map(({id,english})=>({key:id,english}));
      const result=await writeLibrary({store,locale,revision,terms,type:master.type,keys,makeWriter:languageWriter});
      return access.isMasterAdmin===true?result:{added:result.added};
    }
    case 'refresh_library': {
      const row=await latest();
      if(!useLibrary||!row||body.revision_id!==row.id)refuse(409,'Reopen this translation first.');
      const linked=row.provenance?.library||{};
      const items=Object.keys(linked).map(id=>({id,english:master.sections[id]}));
      const fresh=await libraryPlan({store,locale,revision,terms,type:master.type,identities,items});
      if(fresh.missing.length){
        const batch=planBatches(Object.fromEntries(fresh.missing.map(i=>[i.key,i.english])),[])[0];
        await writeLibrary({store,locale,revision,terms,type:master.type,keys:batch.map(i=>({key:i.id,english:i.english})),makeWriter:languageWriter});
        return {...await state(),refresh_remaining:fresh.missing.length-batch.length};
      }
      if(Object.keys(fresh.links).length!==items.length)refuse(409,'The template has changed. Refresh the English document.');
      const sections={...row.sections,...fresh.matches},review={...row.review};
      for(const id of Object.keys(fresh.links))delete review[id];
      await saveChecked({sections,review,previous_revision_id:row.id,provenance:{library:fresh.links}});
      return state();
    }
    case 'estimate': {
      if (access.isMasterAdmin!==true) refuse(403, 'Only a Sound Proof administrator can compare translation costs.');
      // Ignore completed parts for this comparison. The price for opening an
      // existing approval is zero. Never write a revision or start a writer here.
      const simulate = referenceOnly => translationPlan({master,store,user,locale,revision,terms,identities,
        planBatches,referenceOnly,useLibrary,readParts:async(key,count)=>Array(count).fill(null)});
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
      const {parts,batches,partMaster,cost,setup}=await checkedPlan();
      if(setup.length)refuse(409,'Prepare the missing standard wording first.');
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
      const {parts,matches,links,setup}=await checkedPlan();
      if(setup.length)refuse(409,'Standard wording has not finished checking.');
      if (!glossary || parts.some((part) => !part)) refuse(409, 'The translation is not finished yet.');
      const translated = Object.assign({}, matches, ...parts.map((part) => part.sections));
      await saveChecked({
        sections: Object.fromEntries(Object.entries(master.sections).map(([id, english]) => [id, translated[id] ?? (isTranslatable(english, identities) ? '' : english)])),
        provenance: { reused_passages: Object.keys(matches).length, library:links },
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
      await saveChecked({sections, review,
        previous_revision_id: row.id, edited_passages: changes.map(([id]) => id),
        provenance:{...row.provenance,library:Object.fromEntries(Object.entries(row.provenance?.library||{}).filter(([id])=>!changes.some(([key])=>key===id))),
          ...(write?{...write.identity,prompt_version:TRANSLATION_PROMPT_VERSION,calls:write.calls}:{})} });
      return state();
    }

    case 'approve': {
      const row = await latest();
      if (!row || row.id !== body.revision_id) refuse(409, 'A newer version of this translation was saved. Review it before approving.');
      await checkRefs(row);
      if (row.status === 'approved' && row.glossary_revision === revision) return state();
      if (!glossary) refuse(409, 'The terminology has not been approved.');
      const problems = problemsOf({ master, sections: row.sections, review: row.review, locale, terms, identities });
      if (Object.keys(problems).length) refuse(409, `${Object.keys(problems).length} passages still need attention.`);
      await saveTranslationRevision(store, master, locale, { ...author, status: 'approved', glossaryRevision: revision, sections: row.sections,
        review: {}, previous_revision_id: row.id, provenance:row.provenance||{}, approved_at: now() });
      return state();
    }

    // Asked immediately before a PDF is made, and again before it is stored.
    case 'export': {
      const row = await readApprovedTranslation(store, master, locale);
      if(useLibrary && row && (await latest())?.id!==row.id)refuse(409,'The current translation still needs checking.');
      if (!row) refuse(409, 'The English document has changed, or this translation has not been approved. Review it before creating the PDF.');
      if (row.glossary_revision !== revision) refuse(409, 'The approved terminology has changed. Approve this translation again.');
      await checkRefs(row);
      if (Object.keys(problemsOf({ master, sections: row.sections, locale, terms, identities })).length) refuse(409, 'This translation needs attention before a PDF can be created.');
      return { revision_id: row.id, master_revision: master.revision, locale, sections: row.sections, english: master.sections };
    }
    default: return refuse(400, 'Unknown action.');
  }
}