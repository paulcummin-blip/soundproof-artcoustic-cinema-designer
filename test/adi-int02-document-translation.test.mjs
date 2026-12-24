import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import zlib from 'node:zlib';
import { FONT_RANGES, TRANSLATION_LANGUAGES, translationLocale, unsupportedCharacters } from '../base44/shared/international/documentTranslation/languages.js';
import { changedFacts, isTranslatable } from '../base44/shared/international/documentTranslation/protectedFacts.js';
import { missingQuantities } from '../base44/shared/international/documentTranslation/numberWords.js';
import { validateTranslation } from '../base44/shared/international/documentTranslation/validateTranslation.js';
import { readDocumentSource } from '../base44/shared/international/documentTranslation/documentSource.js';
import { documentTranslation, planBatches } from '../base44/shared/international/documentTranslation/service.js';
import { suggestedTerms } from '../base44/shared/international/documentTranslation/starterTerms.js';
import { buildIssuedDocumentRow } from '../src/components/library/issuedDocument/issuedDocumentRowPayload.js';
import { latestExportKey, supersessionKey } from '../src/components/library/librarySourceStatus.js';
import { GERMAN, TERMS, passagesOf, scriptedWriter, world } from './fixtures/translationFixtures.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const refused = (status, pattern) => (error) => { assert.equal(error.status, status, error.message); assert.match(error.message, pattern); return true; };

function session(type, { place = world(), access = place.dealer, writer = scriptedWriter() } = {}) {
  const passages = passagesOf(type);
  const call = async (action, body = {}, as = access) => documentTranslation({
    body: { action, locale: 'de', passages, ...body }, access: as, user: { id: 'user-1', full_name: 'Test Person' }, store: place.store, writer: writer.make,
    source: await readDocumentSource({ type, projectId: 'project-a', versionId: 'version-a', proposalId: 'proposal-a', caller: place.caller, access: as, readApproval: async () => place.layer }),
  });
  const translate = async () => {
    const { batches } = await call('open');
    for (let batch = 0; batch < batches; batch += 1) await call('translate', { batch });
    return call('assemble');
  };
  return { place, passages, writer, call, translate };
}
const idOf = (passages, start) => Object.keys(passages).find((id) => passages[id].startsWith(start));

for (const type of ['technical', 'proposal']) {
  test(`${type}: complete translation, approval and export`, async () => {
    const { place, passages, call, translate, writer } = session(type);
    const before = JSON.stringify(place.caller.ReportSnapshot.rows.concat(place.caller.Proposal.rows, place.caller.Project.rows));
    const draft = await translate();
    assert.deepEqual(draft.current.problems, {});
    assert.deepEqual(Object.keys(draft.current.sections), Object.keys(passages));
    await assert.rejects(call('export'), refused(409, /not been approved/));
    const approved = await call('approve', { revision_id: draft.current.id });
    assert.equal(approved.current.status, 'approved');
    const authorised = await call('export');
    assert.deepEqual(authorised.english, passages);
    for (const [id, english] of Object.entries(passages)) assert.equal(authorised.sections[id], GERMAN[english] ?? english);
    assert.deepEqual(writer.requests.map(({ kind }) => kind), ['translate', 'review']);
    assert.equal(JSON.stringify(place.caller.ReportSnapshot.rows.concat(place.caller.Proposal.rows, place.caller.Project.rows)), before, 'the English is never written');
    assert.ok(place.store.AdiTranslationRevision.rows.every((row) => row.account_id === 'dealer-a'));
  });
}

test('codes and figures alone are never sent to the provider', async () => {
  const { passages, translate, writer } = session('technical');
  await translate();
  const sent = new Set(writer.requests[0].items.map(({ english }) => english));
  for (const code of ['L3', 'P14', '114 dBC']) { assert.ok(Object.values(passages).includes(code)); assert.ok(!sent.has(code)); }
  assert.match(writer.requests[0].prompt, /APPROVED TERMS[\s\S]*Lautsprecher/);
});

test('protected facts: figures, units, prices, levels, products and names', () => {
  const check = (english, text, identities) => changedFacts(english, text, identities);
  const same = { missing: [], added: [] };
  assert.deepEqual(check('6.25 m, −6 dB and £48,500 at Level 3', 'Bei Level 3: 6.25 m, -6 dB und £48,500'), same);
  assert.deepEqual(check('5 metres', '5 mètres'), same);
  assert.deepEqual(check('from 20–30 Hz', 'von 20–30 Hz'), same);
  // Compounds joined by a hyphen are ordinary German, and the fact inside is unchanged.
  assert.deepEqual(check('RP22 target of Level 3, P14 at 114 dB, a Dolby Atmos layout with SUB3-12 subwoofers and Q8-5 speakers',
    'RP22-Ziel Level-3, P14-Wert 114-dB, Dolby-Atmos-Anordnung mit SUB3-12-Subwoofern und Q8-5-Lautsprechern'), same);
  assert.deepEqual(check('4K image, 7.1.4 layout, C-1 and VPL-XW7000', '4K-Bild, 7.1.4-Anordnung, C-1 und VPL-XW7000'), same);
  for (const [english, text] of [['6.25 m', '6,25 m'], ['114 dBC', '115 dBC'], ['Level 3', 'Level 4'], ['Spitfire Q8-5', 'Spitfire Q6-3'], ['£48,500', '€48,500'], ['RP22', 'RP23'], ['Dolby Atmos', 'Atmos'], ['12 dB', '12 Hz'], ['SOUND PROOF', 'SCHALLDICHT'], ['P14', 'P16'], ['7.1.4', '7.1.6']]) {
    const { missing, added } = check(english, text);
    assert.ok(missing.length + added.length, `${english} → ${text}`);
  }
  assert.equal(check('two seats', 'zwei Plätze, 98%').added.length, 1);
  assert.equal(check('For Mrs Example', 'Für Frau Beispiel', ['Mrs Example']).missing.length, 1);
  assert.equal(check('an architect chose it', 'ein Architekt wählte es').missing.length, 0);
  assert.equal(isTranslatable('Fictional House', ['Fictional House']), false);
  assert.equal(isTranslatable('Q8-5 114 dBC'), false);
});

test('quantities in words, in every supported language', () => {
  assert.deepEqual(missingQuantities('four subwoofers', 'drei Subwoofer', 'de'), ['four']);
  const four = { da: 'fire', de: 'vier', es: 'cuatro', fi: 'neljä', fr: 'quatre', it: 'quattro', nb: 'fire', nl: 'vier', pt: 'quatro', sv: 'fyra' };
  for (const language of Object.keys(TRANSLATION_LANGUAGES)) {
    assert.deepEqual(missingQuantities('four seats', four[language], language), []);
    assert.equal(Object.values(suggestedTerms(language)).filter(Boolean).length, 14);
    for (const term of Object.values(suggestedTerms(language))) assert.deepEqual(unsupportedCharacters(term), [], `${language}: ${term}`);
  }
});

test('omissions, additions, formatting, terminology, English and unsupported characters are refused', () => {
  const english = 'Three [[1]]Spitfire Q8-5[[/1]] loudspeakers stand behind the acoustic screen, and two SUB3-12 subwoofers support the lowest octave.';
  const good = GERMAN[english];
  const reasons = (text, extra = {}) => validateTranslation({ english, text, locale: 'de', terms: TERMS, ...extra }).join(' ');
  assert.equal(reasons(good), '');
  assert.match(reasons(''), /No translation/);
  assert.match(reasons(english), /still in English/);
  assert.match(reasons(good.replace('[[1]]', '')), /formatting/);
  assert.match(reasons(good.replace('[[1]]', '[[/1]]').replace(/\[\[\/1\]\](?=.*Laut)/, (tag, at) => (at > 10 ? '[[1]]' : tag))), /formatting/);
  assert.match(reasons(good.replace('Lautsprecher', 'Boxen')), /approved term “Lautsprecher”/);
  assert.match(reasons(good.replace(', und zwei SUB3-12 Subwoofer stützen die tiefste Oktave', '')), /Missing or changed: SUB3-12/);
  assert.match(reasons(`${good} Das macht dieses Heimkino zu einem der besten der Welt und steigert den Wert Ihres Hauses erheblich. Freunde und Familie werden begeistert sein und immer wieder kommen, um gemeinsam Filme zu erleben.`), /length/);
  assert.match(reasons(good.replace('stützen', 'stützén 音')), /no character for 音/);
  assert.match(reasons(good.replace('hinter', '<b>hinter</b>')), /Markup/);
  assert.match(validateTranslation({ english: 'L3', text: 'L4', locale: 'de' }).join(), /stays as it is/);
});

test('an invented claim found by the editorial check is corrected once, or stays open and blocks approval', async () => {
  const passages = passagesOf('technical');
  const target = idOf(passages, 'The Level 4 target');
  const changed = (persistent) => scriptedWriter({
    translations: (item) => (item.id === target && (persistent || !item.correct_this) ? 'Das Ziel Level 4 wird in der hinteren Reihe erreicht.' : GERMAN[item.english]),
    issues: (items) => items.filter(({ translation, id }) => id === target && !translation.includes('nicht')).map(({ id }) => ({ id, problem: 'A shortfall is reported as achieved.' })),
  });
  const fixed = session('technical', { writer: changed(false) });
  assert.deepEqual((await fixed.translate()).current.problems, {});
  assert.deepEqual(fixed.writer.requests.map(({ kind }) => kind), ['translate', 'review', 'translate', 'review']);
  const open = session('technical', { writer: changed(true) });
  const state = await open.translate();
  assert.deepEqual(state.current.problems, { [target]: ['A shortfall is reported as achieved.'] });
  await assert.rejects(open.call('approve', { revision_id: state.current.id }), refused(409, /1 passages/));
});

test('an editorial check that did not run never counts as a pass', async () => {
  let down = true;
  const { call, translate } = session('technical', { writer: scriptedWriter({ fail: (kind) => kind === 'review' && down }) });
  const state = await translate();
  assert.ok(Object.values(state.current.problems).every(([reason]) => /has not been completed/.test(reason)));
  await assert.rejects(call('approve', { revision_id: state.current.id }), refused(409, /still need attention/));
  down = false;
  assert.deepEqual((await call('edit', { revision_id: state.current.id, changes: {} })).current.problems, {});
});

test('editing makes a new revision, is checked, and cannot overwrite a newer one', async () => {
  const { place, passages, call, translate } = session('technical');
  const draft = await translate();
  const id = idOf(passages, 'Your cinema');
  const frozen = structuredClone(place.store.AdiTranslationRevision.rows);
  const edited = await call('edit', { revision_id: draft.current.id, changes: { [id]: 'Ihr Kino auf einen Blick' } });
  assert.equal(edited.current.sections[id], 'Ihr Kino auf einen Blick');
  await assert.rejects(call('edit', { revision_id: draft.current.id, changes: { [id]: 'Veraltet' } }), refused(409, /newer version/));
  await assert.rejects(call('approve', { revision_id: draft.current.id }), refused(409, /newer version/));
  const wrong = await call('edit', { revision_id: edited.current.id, changes: { [idOf(passages, 'The room')]: 'Der Raum misst 7 m.', [idOf(passages, 'L3')]: 'L4' } });
  assert.equal(Object.keys(wrong.current.problems).length, 2);
  await assert.rejects(call('approve', { revision_id: wrong.current.id }), refused(409, /2 passages/));
  assert.deepEqual(place.store.AdiTranslationRevision.rows.slice(-frozen.length), frozen, 'earlier revisions are untouched');
  const earlier = await call('revision', { revision_id: draft.current.id });
  assert.deepEqual(earlier.english, passages);
  assert.equal(earlier.sections[id], 'Ihr Heimkino im Überblick');
  assert.equal(wrong.history.filter(({ status }) => status === 'draft').length, 3);
});

test('a changed fact that is later corrected still needs its editorial check', async () => {
  let down = false;
  const { passages, call, translate } = session('technical', { writer: scriptedWriter({ fail: (kind) => kind === 'review' && down }) });
  const draft = await translate();
  const id = idOf(passages, 'The room');
  const wrong = await call('edit', { revision_id: draft.current.id, changes: { [id]: 'Der Raum misst 7 m.' } });
  down = true;
  const corrected = await call('edit', { revision_id: wrong.current.id, changes: { [id]: GERMAN[passages[id]] } });
  assert.match(corrected.current.problems[id][0], /has not been completed/);
});

test('a changed English source makes the approval stale, and keeps the earlier original readable', async () => {
  for (const type of ['technical', 'proposal']) {
    const { place, passages, call, translate } = session(type);
    const draft = await translate();
    await call('approve', { revision_id: draft.current.id });
    await call('export');
    // One changed label on the page.
    const page = { ...passages, [idOf(passages, type === 'technical' ? 'Left surround' : 'Next steps')]: 'A different label' };
    await assert.rejects(call('export', { passages: page }), refused(409, /English document has changed/));
    // A changed accepted source, with the page unchanged.
    if (type === 'technical') place.caller.ReportSnapshot.rows[0].payload.design_intent.context_revision = 'changed';
    else place.layer.document_revision = 'd2';
    await assert.rejects(call('export'), refused(409, /English document has changed/));
    const state = await call('open');
    assert.equal(state.current, null);
    assert.ok(state.history.every((item) => item.current_english === false));
    assert.deepEqual((await call('revision', { revision_id: draft.current.id })).english, passages);
  }
});

test('the English must be accepted, current and really on the page', async () => {
  const report = session('technical');
  await assert.rejects(report.call('open', { passages: { s0001: 'Technical Report', s0002: 'Something else entirely.' } }), refused(409, /does not match the accepted English/));
  await assert.rejects(report.call('open', { passages: { x: 'text' } }), refused(400, /could not be read/));
  report.place.caller.ReportSnapshot.rows[0].payload.design_intent.status = 'refused';
  await assert.rejects(report.call('open'), refused(409, /no accepted wording/));
  report.place.caller.ReportSnapshot.rows[0].payload.design_intent.status = 'accepted';
  report.place.caller.ProjectVersion.rows[0].published_fingerprint = 'moved';
  await assert.rejects(report.call('open'), refused(409, /design has changed/));
  const proposal = session('proposal');
  proposal.place.layer.approval.all_approved = false;
  await assert.rejects(proposal.call('open'), refused(409, /Approve every section/));
  proposal.place.layer = { ...proposal.place.layer, approval: { all_approved: true }, document_validation: { valid: false } };
  await assert.rejects(proposal.call('open'), refused(409, /pass its checks/));
});

test('another account sees nothing, and shared projects are not translated', async () => {
  const place = world();
  const { translate, call } = session('technical', { place });
  const draft = await translate();
  await assert.rejects(call('open', {}, place.stranger), refused(404, /not found/));
  await assert.rejects(call('revision', { revision_id: draft.current.id }, place.stranger), refused(404, /not found/));
  await assert.rejects(session('proposal', { place }).call('open', {}, place.stranger), refused(404, /not found/));
  // Another document's revision is not reachable through a document the caller does own.
  await assert.rejects(session('proposal', { place }).call('revision', { revision_id: draft.current.id }), refused(404, /not found/));
  await assert.rejects(readDocumentSource({ type: 'technical', projectId: 'project-shared', versionId: 'version-a', caller: place.caller, access: place.dealer }), refused(409, /shared for editing/));
  await assert.rejects(readDocumentSource({ type: 'speaker', projectId: 'project-a', caller: place.caller, access: place.dealer }), refused(400, /Technical Report or a Client Proposal/));
  const failing = { ...place.caller, Project: { get: async () => { throw Object.assign(new Error('busy'), { status: 429 }); } } };
  await assert.rejects(readDocumentSource({ type: 'technical', projectId: 'project-a', caller: failing, access: place.dealer }), /busy/, 'a failed read is not reported as absent');
});

test('terminology is administrator-only, required, and re-opens approvals when it changes', async () => {
  const place = world();
  const { call, translate } = session('technical', { place });
  const draft = await translate();
  await call('approve', { revision_id: draft.current.id });
  await assert.rejects(call('save_terms', { terms: { a: 'b' } }), refused(403, /administrator/));
  await assert.rejects(call('terms'), refused(403, /administrator/));
  await call('save_terms', { terms: { ...TERMS, subwoofer: 'Tieftöner' } }, place.admin);
  await assert.rejects(call('export'), refused(409, /terminology has changed/));
  const state = await call('open');
  assert.equal(state.current.terminology_changed, true);
  assert.ok(Object.values(state.current.problems).flat().some((reason) => /Tieftöner/.test(reason)));
  assert.equal(place.store.AdiTerminologyRevision.rows.length, 2, 'the earlier terminology is kept');
  place.store.AdiTerminologyRevision.rows.length = 0;
  await assert.rejects(call('translate', { batch: 0 }), refused(409, /terminology first/));
});

test('finished parts are reused and an interrupted translation resumes', async () => {
  let down = true;
  const { place, call, writer } = session('technical', { writer: scriptedWriter({ fail: (kind) => kind === 'translate' && down }) });
  await assert.rejects(call('translate', { batch: 0 }), /unavailable/);
  assert.equal(place.store.AdiTranslationRevision.rows.length, 0);
  await assert.rejects(call('assemble'), refused(409, /not finished/));
  down = false;
  await call('translate', { batch: 0 });
  const paid = writer.requests.length;
  await call('translate', { batch: 0 });
  assert.equal(writer.requests.length, paid, 'a finished part is never paid for twice');
  assert.deepEqual((await call('open')).pending, []);
  const first = await call('assemble');
  assert.equal((await call('assemble')).current.id, first.current.id);
});

test('long documents are divided without losing or reordering a passage', () => {
  const sections = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`s${String(i + 1).padStart(4, '0')}`, `Passage about the room, item ${i}. `.repeat((i % 9) + 1)]));
  const batches = planBatches(sections, []);
  assert.deepEqual(batches.flat().map(({ id }) => id), Object.keys(sections));
  assert.ok(batches.every((batch) => batch.length <= 40));
});

test('only languages the document font can set are offered', () => {
  // The WOFF2 character map of the embedded font, read from the font itself.
  const font = Buffer.from(/base64,([A-Za-z0-9+/=]+)/.exec(read('src/components/library/reportCaptureFont.js'))[1], 'base64');
  let at = 48, offset = 0, table;
  const number = () => { let value = 0; for (;;) { const byte = font[at++]; value = value * 128 + (byte & 127); if (!(byte & 128)) return value; } };
  for (let index = 0; index < font.readUInt16BE(12); index += 1) {
    const flags = font[at++], known = flags & 63, version = flags >> 6;
    if (known === 63) at += 4;
    const length = number();
    const stored = (known === 10 || known === 11 ? version === 0 : version !== 0) ? number() : length;
    if (known === 0) table = [offset, stored];
    offset += stored;
  }
  const map = zlib.brotliDecompressSync(font.subarray(at)).subarray(table[0], table[0] + table[1]);
  const characters = new Set();
  for (let index = 0; index < map.readUInt16BE(2); index += 1) {
    const start = map.readUInt32BE(8 + index * 8);
    assert.equal(map.readUInt16BE(start), 4);
    const count = map.readUInt16BE(start + 6) / 2;
    for (let segment = 0; segment < count; segment += 1) {
      for (let code = map.readUInt16BE(start + 16 + count * 2 + segment * 2); code <= map.readUInt16BE(start + 14 + segment * 2) && code < 65535; code += 1) characters.add(code);
    }
  }
  for (const [from, to] of FONT_RANGES) for (let code = from; code <= to; code += 1) assert.ok(characters.has(code), code.toString(16));
  const alphabets = 'æøåÆØÅäöüßÄÖÜñáéíóúüÑ¿¡äöåàâçèéêëîïôùûüÿœŒ«»’àèéìíòóùëïéãõçâêôáíúåäö„“”‚‘–—…€';
  assert.deepEqual(unsupportedCharacters(alphabets), []);
  for (const tag of ['de', 'de-AT', 'fr-CA', 'pt-BR']) assert.equal(translationLocale(tag), tag);
  for (const tag of ['pl', 'el', 'ru', 'ar', 'ja', 'zh-Hant', 'en-US', 'en-GB', 'de-Cyrl', 'nonsense!']) assert.throws(() => translationLocale(tag));
});

test('a translated PDF is stored apart from the English original', () => {
  const issued = { projectId: 'p', documentType: 'translated_proposal', versionId: 'v', sourceRecordId: 'revision', translation: { locale: 'de', document_id: 'proposal', master_revision: 'm' } };
  const row = buildIssuedDocumentRow({ issued, filename: 'a.pdf', fileUri: 'private' });
  assert.deepEqual(row.translation, issued.translation);
  // The approval check for an English proposal looks for exports naming the proposal itself.
  assert.notEqual(row.source_record_id, 'proposal');
  assert.equal('translation' in buildIssuedDocumentRow({ issued: { ...issued, translation: undefined }, filename: 'a.pdf' }), false);
  const french = { ...row, translation: { ...row.translation, locale: 'fr' } };
  for (const key of [latestExportKey, supersessionKey]) assert.notEqual(key(row), key(french));
  assert.equal(supersessionKey(row), supersessionKey({ ...row, source_record_id: 'later-revision' }));
  assert.equal(supersessionKey({ document_type: 'project', version_id: 'v', source_record_id: 's' }), 'project::v::s');
});

test('records are append-only and service-only, and the feature is reachable from both documents', () => {
  const entity = JSON.parse(read('base44/entities/AdiTranslationRevision.jsonc'));
  for (const rule of ['read', 'create', 'update', 'delete']) assert.equal(entity.rls[rule].user_condition.role, '__service_role_only__');
  const server = ['archive.js', 'documentTranslation/service.js', 'documentTranslation/documentSource.js'].map((file) => read(`base44/shared/international/${file}`)).join('\n');
  assert.doesNotMatch(server, /\.(update|updateMany|bulkUpdate|delete|deleteMany)\(/);
  assert.match(read('src/components/report/client/StoredTechnicalReport.jsx'), /translate=1/);
  assert.match(read('src/components/proposal/editor/ReviewStudio.jsx'), /<TranslateProposalButton/);
  assert.match(read('src/pages/ProposalEditor.jsx'), /<TranslateProposalButton/);
  const report = read('src/pages/RP22ClientReport.jsx');
  for (const guard of [/autoIntentEnabled = !translating/, /ready: !translating/, /enabled: !translating/]) assert.match(report, guard);
});