import test from 'node:test';
import assert from 'node:assert/strict';
import { completeFixture } from './fixtures/completeDocumentFixtures.mjs';
import { readCompleteDocument } from '../base44/shared/proposalEdit/readCompleteDocument.js';
import { resolveSectionApproval } from '../base44/shared/proposalApproval/sectionApprovalAuthority.js';
import {
  PROPOSAL_ISSUED_TYPES, SHARED_ISSUED_TYPES, requireIssuableProposal,
} from '../base44/shared/sharedProposalIssuance.js';
import { readIssuedDocumentRecords } from '../base44/shared/issuedDocumentRead.js';

const FP = 'eng:v1:test';
const identity = { project_id: 'project', version_id: 'vA', account_id: 'dealer' };

function setup({ type = 'comparison', approve = true } = {}) {
  const f = completeFixture();
  const proposal = { ...f.proposal, id: 'prop', ...identity, version_id: 'vA', proposal_type: type,
    selected_version_ids: ['vA'], engineering_snapshot: { available: true, identity: { projectId: 'project', versionId: 'a', engineeringFingerprint: FP }, system: {} } };
  const sections = f.sections.map(s => ({ ...s, proposal_id: 'prop', metadata: {} }));
  const tables = {
    Proposal: [proposal], ProposalSection: sections, ProposalGeneration: f.generationRecords.map(g => ({ ...g, proposal_id: 'prop' })),
    ProposalEdit: f.editRecords, ProposalAsset: [],
  };
  const service = { entities: Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, {
    filter: async query => rows.filter(row => Object.entries(query).every(([k, v]) => row[k] === v)),
  }])) };
  // The fixture's frozen evidence covers two designs. Document validation is
  // read against that evidence; the single-design identity rules are the gate's own.
  const readDocument = (entities, p) => readCompleteDocument(entities, { ...p, selected_version_ids: ['a', 'b'], version_id: undefined });
  return { f, proposal, sections, tables, service, readDocument, approveAll: async () => {
    const doc = await readDocument(service.entities, proposal);
    const resolved = resolveSectionApproval({ sections: doc.sections, publishedSections: doc.document_sections });
    for (const row of resolved.sections.filter(r => r.requires_approval)) {
      const stored = sections.find(s => s.id === row.section_id || s.section_type === row.section_type);
      stored.metadata = { approval: { status: 'approved', approved_at: '2026-12-08T10:00:00Z', approved_by: 'Dealer', fingerprint: row.fingerprint } };
    }
  } };
}
const row = (over = {}) => ({ document_type: 'comparison', source_record_id: 'prop', ...over });
const issue = (s, over = {}, fingerprint = FP) => requireIssuableProposal({
  service: s.service, identity, row: row(over), fingerprint, readDocument: s.readDocument,
});
const code = async promise => { try { await promise; return null; } catch (e) { return e.code; } };

test('supported shared types include the proposal documents, and nothing broader', () => {
  assert.deepEqual([...PROPOSAL_ISSUED_TYPES].sort(), ['comparison', 'proposal', 'system_design_summary']);
  for (const type of ['project', 'speaker_design', ...PROPOSAL_ISSUED_TYPES]) assert.ok(SHARED_ISSUED_TYPES.includes(type));
  for (const type of ['technical', 'visual', 'other']) assert.ok(!SHARED_ISSUED_TYPES.includes(type));
});

test('a proposal with unapproved sections is refused, an approved one is issuable', async () => {
  const s = setup();
  const before = await code(issue(s));
  assert.ok(['PROPOSAL_NOT_VALID', 'PROPOSAL_SECTIONS_NOT_APPROVED'].includes(before), `unapproved refused (${before})`);
  await s.approveAll();
  assert.equal(await code(issue(s)), null, 'approved proposal is issuable');
});

test('identity, type and evidence mismatches are refused', async () => {
  const s = setup();
  await s.approveAll();
  assert.equal(await code(issue(s, { source_record_id: 'missing' })), 'PROPOSAL_NOT_FOUND');
  assert.equal(await code(issue(s, { document_type: 'proposal' })), 'REPORT_SOURCE_MISMATCH', 'type must match the proposal');
  assert.equal(await code(issue(s, { document_type: 'speaker_design' })), 'REPORT_SOURCE_MISMATCH');
  assert.equal(await code(issue(s, {}, 'eng:v1:stale')), 'PROPOSAL_EVIDENCE_NOT_CURRENT');
  assert.equal(await code(requireIssuableProposal({ service: s.service, row: row(), fingerprint: FP,
    identity: { ...identity, account_id: 'other-dealer' } })), 'PROPOSAL_NOT_FOUND', 'other account cannot reach the proposal');
  assert.equal(await code(requireIssuableProposal({ service: s.service, row: row(), fingerprint: FP,
    identity: { ...identity, version_id: 'vB' } })), 'PROPOSAL_NOT_FOUND', 'other version cannot reach the proposal');
  s.proposal.selected_version_ids = ['vA', 'vB'];
  assert.equal(await code(issue(s)), 'REPORT_SOURCE_MISMATCH', 'multi-version comparison is not issued through a share');
});

test('wording changed after approval is refused again', async () => {
  const s = setup();
  await s.approveAll();
  const edited = s.sections.find(x => x.metadata?.approval);
  edited.body = `${edited.body}<p>Late change nobody approved.</p>`;
  assert.ok(['PROPOSAL_NOT_VALID', 'PROPOSAL_SECTIONS_NOT_APPROVED'].includes(await code(issue(s))), 'changed wording is refused');
  const s2 = setup();
  await s2.approveAll();
  s2.sections.find(x => x.metadata?.approval).metadata.approval.fingerprint = 'stale';
  assert.equal(await code(issue(s2)), 'PROPOSAL_SECTIONS_NOT_APPROVED', 'an approval of other wording does not count');
});

test('system_summary proposals issue as system_design_summary; others as proposal', async () => {
  const s = setup({ type: 'system_summary' });
  await s.approveAll();
  assert.equal(await code(issue(s, { document_type: 'system_design_summary' })), null);
  assert.equal(await code(issue(s, { document_type: 'comparison' })), 'REPORT_SOURCE_MISMATCH');
});

test('the dealer reads every issued proposal type, pinned to project, version and account', async () => {
  const queries = [];
  const scope = { project: { id: 'project', account_id: 'dealer' }, version: { id: 'vA' },
    entities: { ProjectAssetExport: { filter: async query => { queries.push(query); return []; } } } };
  await readIssuedDocumentRecords(scope);
  assert.deepEqual(queries[0].document_type.$in.sort(), [...SHARED_ISSUED_TYPES].sort());
  assert.equal(queries[0].account_id, 'dealer');
  assert.equal(queries[0].version_id, 'vA');
});