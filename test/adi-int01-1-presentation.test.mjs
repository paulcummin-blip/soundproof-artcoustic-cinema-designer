// ADI-INT-01.1 — international presentation and terminology.
// These are standing presentation requirements, so a failure here is a
// regression defect: the British English master itself is never changed by them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { languageLabel, MASTER_LOCALE } from '../src/components/i18n/languageLabels.js';
import { MASTER, clean, resolve } from '../base44/shared/international/policy.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
// ADI-INT-01.2 splits the page into focused components, so the page's
// presentation is read across the page and its own interface components.
const PAGE_FILES = [
  'src/pages/Language.jsx',
  'src/components/i18n/LanguageHeader.jsx',
  'src/components/i18n/ProjectSwitcher.jsx',
  'src/components/i18n/UnsavedChangesDialog.jsx',
  'src/components/i18n/languagePreferenceModel.js',
];
const readPage = () => PAGE_FILES.map(read).join('\n');
const COMMON = 'en-GB en-US en-AU en-CA fr-FR fr-CA fr-BE fr-CH de-DE de-AT de-CH es-ES es-MX es-AR it-IT nl-NL nl-BE da-DK sv-SE fi-FI nb-NO pt-PT pt-BR pl-PL ar-SA ar-AE he-IL ja-JP ko-KR zh-Hans-CN zh-Hant-TW zh-Hant-HK hi-IN tr-TR uk-UA'.split(' ');

test('the master language is described as English', () => {
  assert.equal(languageLabel('en-GB', COMMON), 'English');
  assert.equal(languageLabel('en-GB', []), 'English');
});

test('regional variants keep the distinction that identifies them', () => {
  assert.equal(languageLabel('en-US', COMMON), 'English (United States)');
  assert.equal(languageLabel('en-CA', COMMON), 'English (Canada)');
  assert.equal(languageLabel('fr-CA', COMMON), 'French (Canada)');
  assert.equal(languageLabel('pt-BR', COMMON), 'Portuguese (Brazil)');
  assert.equal(languageLabel('pt-PT', COMMON), 'Portuguese (Portugal)');
  assert.equal(languageLabel('zh-Hant-TW', COMMON), 'Traditional Chinese (Taiwan)');
});

test('a language with only one variant offered stays uncluttered', () => {
  assert.equal(languageLabel('it-IT', COMMON), 'Italian');
  assert.equal(languageLabel('ja-JP', COMMON), 'Japanese');
  assert.equal(languageLabel('fr-FR', ['fr-FR']), 'French');
});

test('no internal locale code is ever shown beside a selection', () => {
  for (const tag of COMMON) {
    const label = languageLabel(tag, COMMON);
    assert.equal(label.includes(tag), false, `${tag} leaked its code as ${label}`);
    assert.equal(/[a-z]{2}-[A-Z]{2}/.test(label), false, `${tag} leaked a code as ${label}`);
  }
  assert.equal(languageLabel('not a locale', COMMON), 'not a locale');
});

test('the page header carries no statement about the master language', () => {
  const page = readPage();
  assert.equal(page.includes('British English original'), false);
  assert.equal(page.includes('ADI always creates'), false);
  assert.ok(page.includes('Language &amp; region'));
  assert.ok(page.includes('<Languages size={18}/> Sound Proof'));
});

test('the supporting message describes the master language as English', () => {
  const page = readPage();
  assert.ok(page.includes('The application stays in English. To translate a Technical Report or Client Proposal, open the approved document and choose Translate.'));
  assert.equal(page.includes('remain in British English'), false);
});

test('preference selectors, inherited values and summaries say English, never a code', () => {
  const page = readPage();
  assert.ok(page.includes("default:'English'"));
  assert.equal(page.includes('English (United Kingdom)'), false);
  assert.equal(page.includes('({id})'), false, 'a locale code is appended to the option label');
  assert.ok(page.includes('languageLabel(tag,codes)'));
  assert.ok(page.includes('Use default · {inherited(k)}'));
});

test('technical language-code entry stays available', () => {
  const page = readPage();
  assert.ok(page.includes('Add a language or regional variant'));
  assert.ok(page.includes('placeholder="BCP 47 code, e.g. fr-CH"'));
});

test('Imperial is offered only where the server permits it (ADI-INT-01A.2)', () => {
  const page = readPage();
  assert.ok(page.includes("(k==='units'?(data.measurement?.systems||['metric'])"));
  assert.equal(page.includes("['imperial','Imperial']"), false);
  assert.ok(page.includes("return k==='units'?nameOf(data.measurement?.default||'metric'):'English';"));
});

test('the British English master and canonical locale are unchanged', () => {
  assert.equal(MASTER, 'en-GB');
  assert.equal(MASTER_LOCALE, 'en-GB');
  assert.deepEqual(clean({ units: 'metric' }, 'user'), { units: 'metric' });
  assert.deepEqual(resolve({}).effective, { workspace: 'en-GB', technical: 'en-GB', proposal: 'en-GB', speaker: 'en-GB', region: 'en-GB', units: 'metric' });
  assert.match(read('base44/shared/adiLanguage/adiLanguageIdentity.js'), /Write the original in British English \(en-GB\)/);
});

test('administration and local pricing are addressed to Sound Proof', () => {
  const doc = read('docs/ADI_INT_01_INTERNATIONAL.md');
  const register = read('docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md');
  for (const source of [doc, register]) {
    assert.ok(source.includes('Request local prices'));
    assert.ok(source.includes('Send to Sound Proof'));
    assert.ok(source.includes('Your request has been sent to Sound Proof.'));
    assert.ok(source.includes('Sound Proof will contact you when your local price list is available.'));
    assert.equal(source.includes('Send to Artcoustic'), false);
    assert.ok(source.includes('ADI-INT-01B'));
    assert.ok(source.includes('ADI-INT-01C'));
  }
  assert.ok(register.includes('ADI-INT-01.1'));
  assert.ok(doc.includes('Powered by Artcoustic Design Intelligence (ADI)'));
});