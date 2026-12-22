// about-sound-proof-mandatory.test.mjs
// ---------------------------------------------------------------------------
// ACCEPTANCE — About Sound Proof is a MANDATORY closing page of the Visual and
// Technical Reports, and is never exported blank or in a waiting state.
//
//   TEST 1  Published copy wins when it says something
//   TEST 2  The bundled fallback answers when nothing is published, or when the
//           read has not resolved yet (null / undefined / empty / whitespace)
//   TEST 3  The fallback is always available and never empty — synchronous
//   TEST 4  The report uses the app article without abbreviation
//   TEST 5  Both reports always render the page, last, and never wait for copy
//   TEST 6  The page keeps its single print identity, so no blank page is opened
// ---------------------------------------------------------------------------
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  resolveAboutSoundProofHtml,
  hasAboutSoundProofCopy,
} from '@/components/publicationContent/aboutSoundProofCopy';
import { DEFAULT_ABOUT_SOUND_PROOF_HTML } from '@/components/publicationContent/defaultContent';

const ROOT = path.resolve(process.cwd());
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const plainText = (html) => String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

const PUBLISHED = '<p>Published About copy for this dealer.</p>';

// ── TEST 1 — published copy wins ──────────────────────────────────────────
test('TEST 1 — the published copy is used when it says something', () => {
  assert.equal(resolveAboutSoundProofHtml(PUBLISHED), PUBLISHED);
  assert.equal(hasAboutSoundProofCopy(PUBLISHED), true);
});

// ── TEST 2 — the fallback answers when the read has not resolved ──────────
test('TEST 2 — an unresolved read falls back to the built-in copy, never to nothing', () => {
  for (const unresolved of [null, undefined, '', '   ', '\n\t']) {
    const resolved = resolveAboutSoundProofHtml(unresolved);
    assert.equal(resolved, DEFAULT_ABOUT_SOUND_PROOF_HTML,
      `an unresolved read (${JSON.stringify(unresolved)}) resolves to the built-in copy`);
    assert.ok(resolved.trim().length > 0, 'the page always has copy to print');
  }
});

// ── TEST 3 — the fallback is bundled, synchronous and never empty ─────────
test('TEST 3 — the built-in fallback is bundled with the app', () => {
  // The copy module imports the fallback directly rather than fetching it: the
  // value is in the bundle, so it is available synchronously at print time.
  const source = read('src/components/publicationContent/aboutSoundProofCopy.js');
  assert.ok(source.includes('import { DEFAULT_ABOUT_SOUND_PROOF_HTML } from "./defaultContent";'),
    'the copy is imported from the bundled registry');
  assert.ok(!/await|fetch\(|base44\./.test(source), 'resolving the copy is synchronous');
  assert.ok(!/Loading/i.test(source), 'the copy authority has no waiting state');

  // Calling it twice in a row yields the same complete copy — no state, no wait.
  assert.equal(resolveAboutSoundProofHtml(null), resolveAboutSoundProofHtml(undefined));
  assert.ok(DEFAULT_ABOUT_SOUND_PROOF_HTML.trim().length > 0);
  assert.ok(hasAboutSoundProofCopy(DEFAULT_ABOUT_SOUND_PROOF_HTML), true);
});

// ── TEST 4 — the fallback copy itself ────────────────────────────────────
test('TEST 4 — the report uses the complete app article, including its final paragraph', () => {
  const report = resolveAboutSoundProofHtml(null);
  assert.equal(report, DEFAULT_ABOUT_SOUND_PROOF_HTML);
  const published = DEFAULT_ABOUT_SOUND_PROOF_HTML.trim();
  assert.equal(resolveAboutSoundProofHtml(published), published);
  const text = plainText(report);
  assert.match(text, /Professional Home Cinema Engineering/);
  assert.match(text, /Our design philosophy/);
  assert.match(text, /That is why we developed Sound Proof\.$/);
  for (const path of ['src/pages/AboutSoundProof.jsx', 'src/components/report/technical/TechnicalAboutSoundProofSection.jsx']) {
    assert.ok(read(path).includes('usePublicationContent("about_sound_proof")'));
  }
});

// ── TEST 5 — both reports always render the page, last ───────────────────
test('TEST 5 — the page is never omitted from either report', () => {
  const visual = read('src/pages/RP22ClientReport.jsx');
  const technical = read('src/pages/RP22Report.jsx');
  const section = read('src/components/report/technical/TechnicalAboutSoundProofSection.jsx');

  // The combined report carries the technical closing sheet exactly once.
  assert.equal(visual.split('<TechnicalReportDocument ').length - 1, 1);
  assert.ok(!visual.includes('id: "about-sound-proof"'));
  assert.ok(read('src/components/report/technical/TechnicalReportDocument.jsx').includes('<TechnicalReportEmbedded '));
  assert.equal(technical.split('<TechnicalAboutSoundProofSection />').length - 1, 1);
  assert.ok(technical.lastIndexOf('<TechnicalAboutSoundProofSection />') > technical.lastIndexOf('<BassResponseGraphSection'));

  // Technical Report: the closing block always renders.
  assert.ok(technical.includes('<TechnicalAboutSoundProofSection />'), 'the Technical Report renders the page');
  assert.ok(!section.includes('return null'), 'the block is never skipped');

  // Neither report renders a waiting state for it.
  assert.ok(!/Loading/.test(section.split('export default')[1]), 'the block prints no loading state');
});

// ── TEST 6 — one print identity, so no blank page is opened ──────────────
test('TEST 6 — the page keeps its single print identity', () => {
  const wrapper = read('src/components/report/client/ClientReportPage.jsx');
  const section = read('src/components/report/technical/TechnicalAboutSoundProofSection.jsx');

  assert.ok(!wrapper.includes('<AboutSoundProofReportPage'), 'no duplicate page in the front section');
  assert.ok(section.includes('data-report-page-start="true"'), 'the Technical Report opens one page for it');
  assert.ok(
    (section.match(/id="pdf-about-sound-proof"/g) || []).length === 1,
    'exactly one page block carries the identity — nothing empty is laid out behind it',
  );
});