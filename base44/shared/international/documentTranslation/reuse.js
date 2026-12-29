// Only final, previously approved translations can supply text. No approval, status,
// evidence or project data comes across with the wording.
import { STANDARD_ENGLISH } from './standardEnglish.js';
import { validateTranslation } from './validateTranslation.js';
import { libraryPlan } from './languageLibrary.js';
import { digest } from './documentSource.js';

const withoutMarkers = s => s.replace(/\[\[\/?\d+\/?\]\]/g,'').replace(/\s+/g,' ').trim();
// These are print templates. Only an identical complete heading can be reused.
// No number, rating or product is ever substituted into a prior translation.
const heading = /^(?:(?:Row|Seat|ROW) [1-9]\d?(?: - Seat [1-9]\d?)?|RP22 Parameter (?:[1-9]|1\d|2[01])|L[1-4] (?:Yes|No|N\/A)|(?:Below|no lower than) L[1-4]|Level [1-4] design assumption|(?:Does not achieve Level 1|Level 4 is assigned by Sound Proof for this parameter\.)|ASDR · Weight \d{1,2} · (?:Room contribution|Contribution) -?\d{1,3} points|Level [1-4] for (?:the speaker configuration|the angle between adjacent surround loudspeakers|level matching between the (?:screen channels|surround loudspeakers)|dynamic capability for the screen channels|LFE capability at the reference position|response variance across the (?:screen|surround and overhead) channels|bass extension in the room|bass consistency between seats)\.)$/;
const isStandard = text => {
  const plain = withoutMarkers(text);
  return STANDARD_ENGLISH.has(plain) || heading.test(plain);
};
const read = async (store, filter) => {
  const page = await store.AdiTranslationRevision.filter(filter, '-created_date', 12);
  const rows = Array.isArray(page) ? page : page?.items;
  if (!Array.isArray(rows)) throw Error('Translation history unavailable');
  return rows;
};
export async function approvedPassages({store, master, locale, revision, terms, identities, user, items, referenceOnly=false, projectOnly=false}) {
  if (!items.length || revision === 'none' || !user?.id) return {};
  const scope = {account_id: master.accountId, master_locale:'en-GB', document_type: master.type,
    locale, glossary_revision:revision, status:'approved'};
  const local = referenceOnly ? [] : await read(store, {...scope, project_id: master.projectId});
  // A personal reference catalogue, isolated even when multiple admins have no dealer.
  // Never return another project's records, metadata or arbitrary text to the browser.
  const library = !projectOnly && items.some(i=>isStandard(i.english))
    ? await read(store, {...scope, actor_id:user.id}) : [];
  const select = (rows, shared) => {
    const map = new Map();
    const seen = new Set();
    for (const row of rows) {
      if (Object.keys(scope).some(k=>row[k]!==scope[k]) || !row.approved_at || !row.id ||
          !row.document_id || !row.source_revision || !row.master_revision ||
          (shared ? row.actor_id!==user.id : row.project_id!==master.projectId)) continue;
      if (seen.has(row.document_id)) continue;
      seen.add(row.document_id);
      for (const [id, english] of Object.entries(row.master_sections || {})) {
        if (typeof english!=='string' || !english || row.review?.[id]?.length) continue;
        if (shared && !isStandard(english)) continue;
        if (projectOnly && row.provenance?.library?.[id]) continue;
        const copy=row.sections?.[id];
        if (typeof copy!=='string' || !copy.trim()) continue;
        if (map.has(english) && map.get(english)!==copy) map.set(english,null);
        else map.set(english,copy);
      }
    }
    return map;
  };
  const approved=select(local,false), reference=select(library,true);
  const matches={};
  for (const {id,english} of items) {
    const text=approved.has(english) ? approved.get(english) : reference.get(english);
    if (!text || validateTranslation({english,text,locale,terms,identities}).length) continue;
    matches[id]=text;
  }
  return matches;
}

// Advisory only. The spend guard counts the provider input and limits output separately.
// Forecast includes the editorial pass, structured response overhead and reasoning.
export function forecast(batches) {
  const items=batches.flat();
  const chars=items.reduce((n,item)=>n+item.english.length,0);
  const input=Math.ceil(chars*0.92 + items.length*28 + batches.length*1120);
  const output=Math.ceil(chars*0.39 + items.length*10 + batches.length*630);
  return {passages:items.length, characters:chars, batches:batches.length,
    estimated_pence: Math.ceil((8*input+40*output)*0.783/10000)};
}

// Reuse can leave a handful of short captions in a final paid batch. Only move
// independent captions, never split or reorder prose. The original IDs restore
// the printed order. Accept a change only if it removes an entire round trip.
export function compactBatches(groups, pack) {
  const items=groups.flat();
  if (groups.length<3 || items.length>80) return groups;
  const size=batch=>batch.reduce((n,item)=>n+item.english.length,0);
  if (size(items)>8000) return groups;
  const short=i=>i.english.length<=60 && !/[.!?]$/.test(i.english.trim());
  const prose=items.filter(i=>!short(i));
  const captions=items.filter(short).sort((a,b)=>b.english.length-a.english.length);
  // Try each boundary in the prose. Fill spare space with the longest captions
  // first, then restore document order within each of the two requests.
  const splits=Array.from({length:prose.length+1},(_,i)=>i);
  const distance=i=>Math.abs(size(prose.slice(0,i))-size(prose.slice(i)));
  for(const split of splits.sort((a,b)=>distance(a)-distance(b))) {
    const pair=[prose.slice(0,split),prose.slice(split)];
    if(pair.some(b=>b.length>40 || size(b)>4000)) continue;
    for(const item of captions) {
      const options=pair.filter(b=>b.length<40 && size(b)+item.english.length<=4000);
      if(!options.length) break;
      options.sort((a,b)=>size(a)-size(b))[0].push(item);
    }
    if(pair[0].length+pair[1].length!==items.length) continue;
    const result=pair.map(batch=>items.filter(item=>batch.includes(item)));
    if(result.every(batch=>pack(batch).length===1)) return result;
  }
  return groups;
}

export async function translationPlan({master, store, user, locale, revision, terms, identities, planBatches, readParts, referenceOnly=false, useLibrary=false}) {
  const initial=planBatches(master.sections,identities);
  const old=initial.length ? await readParts(master,initial.length) : [];
  // Existing interrupted translations keep their original numbering. For a new job
  // the part key also binds the exact set of approved matches, including their text.
  const personal=old.some(Boolean)?{}:await approvedPassages({master,store,user,locale,revision,terms,identities,items:initial.flat(),referenceOnly,projectOnly:useLibrary});
  const shared=useLibrary && !old.some(Boolean) ? await libraryPlan({store,locale,revision,terms,identities,type:master.type,
    items:initial.flat().filter(i=>!personal[i.id])}) : {matches:{},missing:[],links:{},total:0};
  const setup=planBatches(Object.fromEntries(shared.missing.map(({key,english})=>[key,english])),[]);
  const missing=new Set(shared.missing.map(i=>i.english));
  const matches={...personal,...shared.matches};
  const count=Object.keys(matches).length;
  const pending=initial.flat().filter(i=>!matches[i.id]&&!missing.has(i.english));
  const labels=pending.filter(i=>STANDARD_ENGLISH.has(i.english) && i.english.length<=40 && !/[0-9.!?]/.test(i.english));
  const pack=items=>planBatches(Object.fromEntries(items.map(i=>[i.id,i.english])),identities);
  const priorBatches=(count||missing.size) && labels.length>=20
    ? [...pack(labels),...pack(pending.filter(i=>!labels.includes(i)))]
    : count||missing.size ? pack(pending) : initial;
  const key=groups=>digest([master.revision,locale,revision,matches,groups.map(b=>b.map(i=>i.id)),
    ...(useLibrary?[shared.links,shared.missing.map(i=>i.key)]:[])]);
  let batches=priorBatches;
  let plan=await key(batches);
  let partMaster=count ? {...master,revision:plan} : master;
  let parts=count && batches.length ? await readParts(partMaster,batches.length) : count?[]:old;
  if((count||missing.size) && !parts.some(Boolean) && batches.length>1) {
    const compact=compactBatches(batches,pack);
    if(compact.length<batches.length) {
      batches=compact;
      plan=await key(batches);
      partMaster={...master,revision:plan};
      parts=await readParts(partMaster,batches.length);
    }
  }
  return {matches,partMaster,parts,batches,plan,setup,links:shared.links,cost:{
    library:{...forecast(setup),reused:Object.keys(shared.matches).length,spent:shared.total},...forecast(batches.filter((b,i)=>!parts[i])),
    reused:count,standard:useLibrary?Object.keys(shared.matches).length:initial.flat().filter(i=>matches[i.id] && isStandard(i.english)).length,
    completed:parts.filter(Boolean).length, limit_pence:50}};
}
