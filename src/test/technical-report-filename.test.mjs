// technical-report-filename.test.mjs
// ---------------------------------------------------------------------------
// ACCEPTANCE — Technical Report PDF filename.
//
//   TEST 1  The required concise filename, exactly
//   TEST 2  Required tokens present, forbidden tokens absent
//   TEST 3  An empty project reference is omitted
//   TEST 4  Illegal filename characters sanitised, readable hyphen separators
//   TEST 5  Consolidated export uses the same title for issuance
//   TEST 6  Stored downloads preserve the issued filename, including history
//   TEST 7  One shared filename helper across current documents and legacy Visual
// ---------------------------------------------------------------------------
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildProjectReportTitle,
  buildTechnicalReportTitle,
  buildVisualReportTitle,
  buildProposalReportTitle,
} from '../components/report/reportPdfTitle.js';
import { buildIssuedDocumentRow } from '../components/library/issuedDocument/issuedDocumentRowPayload.js';

const ROOT = path.resolve(process.cwd());
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');

// The reference is an optional filename segment; the dealer name is not.
const MARQUEE_DETAILS = { dealerName: 'Sound Proof', projectReference: '34 AR' };

// ── TEST 1 — the required filename ─────────────────────────────────────────
test('TEST 1 — the Technical Report filename matches the required format', () => {
  assert.equal(
    buildProjectReportTitle('Marquee Home', null, MARQUEE_DETAILS),
    'Sound Proof Technical Report - Marquee Home - 34 AR',
  );
});

// ── TEST 2 — required tokens present, forbidden tokens absent ──────────────
test('TEST 2 — required tokens present, forbidden tokens absent', () => {
  const filename = buildTechnicalReportTitle('Marquee Home', null, MARQUEE_DETAILS);

  for (const token of ['Sound Proof', 'Technical', 'Marquee Home']) {
    assert.ok(filename.includes(token), `includes ${token}`);
  }

  // No product name or repeated wording; carry the project reference exactly once.
  assert.equal(/artcoustic|cinema designer/i.test(filename), false, 'the product name is never written');
  assert.equal((filename.match(/34 AR/g) || []).length, 1, 'the project reference is written once');
  assert.equal((filename.match(/Sound Proof/g) || []).length, 1, 'the brand is stated once');
  assert.equal((filename.match(/Technical/g) || []).length, 1, 'the document type is stated once');

  assert.ok(!/base\s*44/i.test(filename), 'never names the platform');
  assert.ok(!filename.includes('SoundProof'), 'brand is always spaced "Sound Proof"');
  assert.ok(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(filename),
    'never an ID on its own');

  // Not a generic browser/app title.
  for (const generic of [
    'SoundProof',
    'Sound Proof Technical',
    'RP22Report',
    'Technical Report',
    'Document',
    'Untitled',
  ]) {
    assert.notEqual(filename, generic, `never the generic title "${generic}"`);
  }

  // The project name is present even when the project has no reference yet.
  const noReference = buildTechnicalReportTitle('Marquee Home', null, { dealerName: 'Ribble AV' });
  assert.ok(noReference.includes('Marquee Home') && noReference.includes('Technical'));
});

// ── TEST 3 — blank reference omitted cleanly ───────────────────────────────
test('TEST 3 — a blank project reference is omitted cleanly', () => {
  const expected = 'Sound Proof Technical Report - Marquee Home';

  for (const blank of [null, undefined, '', '   ']) {
    const filename = buildTechnicalReportTitle('Marquee Home', null, {
      dealerName: 'Sound Proof',
      projectReference: blank,
    });
    assert.equal(filename, expected, `reference ${JSON.stringify(blank)} is never written`);
    assert.ok(!filename.includes(' -  - '), 'no empty segment');
    assert.ok(!filename.endsWith('-') && !filename.endsWith(' '), 'no dangling separator');
    assert.ok(!filename.includes('null') && !filename.includes('undefined'));
  }

  // A dealer-less project still names the brand, the document type and the project.
  assert.equal(
    buildTechnicalReportTitle('Marquee Home', null, {}),
    'Sound Proof Technical Report - Marquee Home',
  );
});

// ── TEST 4 — sanitising and separators ─────────────────────────────────────
test('TEST 4 — illegal characters are sanitised and separators are readable hyphens', () => {
  const filename = buildTechnicalReportTitle(
    'Marquee: Home / "34 AR"?',
    null,
    { dealerName: 'Sound Proof <UK>', projectReference: '34|AR' },
  );

  assert.ok(!/[\\/:*?"<>|]/.test(filename), 'no illegal filename characters survive');
  assert.ok(filename.includes(' - '), 'segments are joined with spaced hyphens');
  assert.ok(filename.startsWith('Sound Proof Technical Report - '), 'fixed prefix intact');
});

test('TEST 5 — consolidated export carries the canonical title into the issued record', () => {
  const pipeline = read('src/components/report/client/useClientReportPdfExport.js');
  assert.match(pipeline, /const title = buildProjectReportTitle\(\s*projectName,\s*\{ number: versionNumber, name: versionName \},\s*\{ dealerName, clientName, projectReference \}/);
  assert.match(pipeline, /const reportIdentity = [\s\S]*?filename: title,/);
  assert.match(pipeline, /await storeProjectReportPublication\(\{\s*reportIdentity,/);
  const title = buildProjectReportTitle('Marquee Home', { name: 'Level 4' }, MARQUEE_DETAILS);
  const row = buildIssuedDocumentRow({ issued: { documentType: 'project', versionId: 'v4' }, filename: `${title}.pdf` });
  assert.equal(row.document_type, 'project');
  assert.equal(row.version_id, 'v4');
  assert.equal(row.filename, 'Sound Proof Technical Report - Marquee Home - 34 AR - Level 4.pdf');
});

test('TEST 6 — historical downloads retain the issued filename instead of renaming old PDFs', () => {
  const actions = read('src/components/library/issuedDocument/issuedDocumentActions.js');
  assert.match(actions, /anchor\.download = record\.filename \|\| 'document\.pdf'/);
  const legacy = buildIssuedDocumentRow({ issued: { documentType: 'visual' }, filename: 'Original Visual.pdf' });
  assert.equal(legacy.document_type, 'visual');
  assert.equal(legacy.filename, 'Original Visual.pdf');
});

// ── TEST 7 — one shared filename helper ────────────────────────────────────
test('TEST 7 — Technical, Visual and Proposal share one filename helper', () => {
  const helper = read('src/components/report/reportPdfTitle.js');
  assert.ok(helper.includes('const BRAND = "Sound Proof"'));
  assert.equal(/const PRODUCT\s*=/.test(helper), false, 'no product token is part of the format');

  const details = MARQUEE_DETAILS;
  assert.equal(
    buildVisualReportTitle('Marquee Home', null, details),
    'Sound Proof Visual - Marquee Home - 34 AR',
  );
  assert.equal(
    buildProposalReportTitle('Marquee Home', 'single', details),
    'Sound Proof Client Proposal - Marquee Home - 34 AR',
  );

  // Every document names itself with the same brand, the same separators and its
  // own document type, stated once.
  for (const [type, title] of [
    ['Technical Report', buildTechnicalReportTitle('Marquee Home', null, details)],
    ['Visual', buildVisualReportTitle('Marquee Home', null, details)],
    ['Client Proposal', buildProposalReportTitle('Marquee Home', 'single', details)],
  ]) {
    assert.equal(title, `Sound Proof ${type} - Marquee Home - 34 AR`, `${type} states one concise name`);
  }
});