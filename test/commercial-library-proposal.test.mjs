import test from 'node:test';
import assert from 'node:assert/strict';
import { documentTypeForProposalType, PROPOSAL_DOCUMENT_TYPES, REPORT_DOCUMENT_TYPES } from '../src/components/library/issuedDocument/issuedDocumentTypes.js';
import { archiveGroupFor, LIBRARY_ARCHIVE_GROUP } from '../src/components/library/librarySourceStatus.js';
test('a single-design Client Proposal belongs to Proposals, including its archive', () => {
  const type = documentTypeForProposalType('system_summary');
  assert.equal(type, 'system_design_summary');
  assert.ok(PROPOSAL_DOCUMENT_TYPES.includes(type));
  assert.ok(!REPORT_DOCUMENT_TYPES.includes(type));
  assert.equal(archiveGroupFor(type), LIBRARY_ARCHIVE_GROUP.PROPOSALS);
  for (const k of ['project', 'visual', 'technical', 'speaker_design']) {
    assert.ok(REPORT_DOCUMENT_TYPES.includes(k));
    assert.ok(!PROPOSAL_DOCUMENT_TYPES.includes(k));
  }
});

