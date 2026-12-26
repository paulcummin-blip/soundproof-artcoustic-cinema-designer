// REPORT-06D — the Method page is one approved A4 sheet (register section 22).
// Node has no layout engine, so this guards the wording and the fitted spacing;
// the sheet itself is confirmed in the composed review and the exported PDF.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('the approved Method wording is unchanged', () => {
  const source = read('src/components/proposal/print/proposalPackAuthority.js');
  const block = source.slice(source.indexOf('export const METHOD_PAGE'), source.indexOf('* The seating-style page'));
  assert.equal(createHash('sha256').update(block).digest('hex'), '77f3848aa9fbfd5ce9826e8b5bfa37ad95788f947d6bd7712db7be16eaa53ac5');
  for (const phrase of ['Deep blacks retain their shadow detail', 'blue snooker ball']) assert.ok(block.includes(phrase));
});

test('the Method page keeps its fitted spacing and margins', () => {
  const styles = read('src/components/proposal/print/ProposalPackStyles.jsx');
  for (const rule of [/padding-top: 2\.4mm;\s+margin-top: 2\.6mm;/, /margin: 0 0 1\.4mm !important;/, /padding-top: 3\.2mm;\s+margin-top: 2\.6mm;/]) {
    assert.match(styles, rule);
  }
  assert.match(read('src/components/proposal/export/ProposalPrintStyles.jsx'), /pp-page--method \{\s+padding-top: 18mm;\s+padding-bottom: 16mm;/);
});