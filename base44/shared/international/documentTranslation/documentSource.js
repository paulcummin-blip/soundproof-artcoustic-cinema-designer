// ADI-INT-02. Reads the accepted English document a translation belongs to, through the
// authorities that already decide access, acceptance and approval. It writes nothing.
import { selectCanonicalReportSnapshot } from '../../reportSnapshotCanonical.js';
import { readAcceptedDesignIntent } from '../../reportDesignIntent/reportDesignIntentRecord.js';

export class TranslationError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const refuse = (status, message) => { throw new TranslationError(status, message); };
const rows = (page) => (Array.isArray(page) ? page : page?.items || []);

export async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const entities = { '&nbsp;': ' ', '&amp;': '&', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>' };
const blocks = (html) => String(html || '').replace(/<\/(?:p|h\d|li|div|td|th|blockquote)>|<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
  .replace(/&(?:nbsp|amp|quot|#39|apos|lt|gt);/g, (entity) => entities[entity]).split('\n');

/** A record this person cannot read is absent. Any other failure is a failure. */
const get = (entity, id) => (id ? entity.get(id).catch((error) => {
  if ([403, 404].includes(error?.response?.status || error?.status)) return null;
  throw error;
}) : null);

/** The project as this person may read it, or a refusal that reveals nothing. */
async function authorisedProject(caller, access, projectId) {
  const project = await get(caller.Project, projectId);
  if (!project?.id || !(access.isMasterAdmin === true || (access.account?.id && project.account_id === access.account.id))) {
    refuse(404, 'That document was not found.');
  }
  if (project.controlled_save === true) refuse(409, 'Translation is not available while this project is shared for editing.');
  return project;
}

const identitiesOf = (project, names = []) => [...new Set([project.name, project.client_name, project.project_reference, project.dealer_name, ...names]
  .map((value) => String(value || '').replace(/\s+/g, ' ').trim()).filter((value) => value.length > 2))];

async function readReport({ caller, access, projectId, versionId }) {
  const project = await authorisedProject(caller, access, projectId);
  const version = await get(caller.ProjectVersion, versionId);
  if (version?.project_id !== project.id) refuse(404, 'That document was not found.');
  if (version.controlled_save === true) refuse(409, 'Translation is not available while this project is shared for editing.');
  const snapshot = selectCanonicalReportSnapshot(rows(await caller.ReportSnapshot.filter(
    { project_id: project.id, version_id: version.id, report_type: 'project' }, { limit: 50 },
  )), { reportType: 'project', currentFingerprint: version.published_fingerprint });
  if (!snapshot) refuse(409, 'Create the English Technical Report first.');
  if (!version.published_fingerprint || snapshot.source_fingerprints?.engineeringFingerprint !== version.published_fingerprint) {
    refuse(409, 'The design has changed. Update the English Technical Report first.');
  }
  const intent = snapshot.payload?.design_intent || null;
  const accepted = readAcceptedDesignIntent(intent, snapshot.source_fingerprints);
  if (!accepted.displayable && snapshot.payload?.narrative_not_enabled !== true) refuse(409, 'The English Technical Report has no accepted wording yet.');
  return {
    type: 'technical', id: snapshot.id, projectId: project.id, versionId: version.id, accountId: project.account_id || 'internal',
    identities: identitiesOf(project, [version.name]),
    narrative: accepted.displayable ? blocks(intent.text) : [],
    revision: await digest([snapshot.id, snapshot.source_fingerprints, intent, project.name, project.client_name]),
  };
}

async function readProposal({ caller, access, proposalId, readApproval }) {
  const proposal = await get(caller.Proposal, proposalId);
  const project = await authorisedProject(caller, access, proposal?.project_id);
  if (proposal.account_id && proposal.account_id !== project.account_id) refuse(404, 'That document was not found.');
  // The same server check the English export passes: evidence, then a person's approval.
  const layer = await readApproval(proposal.id);
  if (layer?.document_validation?.valid !== true) refuse(409, 'The English proposal has to pass its checks first.');
  if (layer.approval?.all_approved !== true) refuse(409, 'Approve every section of the English proposal first.');
  const sections = (layer.document_validation.document_sections || []).filter((section) => section.is_enabled !== false);
  if (!sections.length) refuse(409, 'The English proposal has no approved wording yet.');
  return {
    type: 'proposal', id: proposal.id, projectId: project.id, versionId: proposal.version_id || null, accountId: project.account_id || 'internal',
    identities: identitiesOf(project),
    // The Highlights section prints its introduction and the calculated table only.
    narrative: sections.flatMap(({ section_type, body }) => blocks(section_type === 'key_performance_highlights'
      ? String(body || '').replace(/<(ul|ol|table)[\s\S]*?<\/\1>/gi, '') : body)),
    revision: await digest([proposal.id, layer.document_revision || null, sections.map(({ section_type, title, body, order_index, metadata }) => [section_type, title, body, order_index, metadata?.highlight_rows, metadata?.comparison_rows]),
      layer.document_validation.image_revision, proposal.engineering_snapshot?.identity?.engineeringFingerprint, project.name, project.client_name]),
  };
}

export async function readDocumentSource(request) {
  if (request.type === 'technical') return readReport(request);
  if (request.type === 'proposal') return readProposal(request);
  return refuse(400, 'Choose a Technical Report or a Client Proposal.');
}

const LIMIT = { passages: 2500, passage: 6000, total: 240000 };
const letters = (value) => value.toLocaleLowerCase('en-GB').replace(/\[\[[^\]]*\]\]/g, '').replace(/[^a-z]+/g, '');

/**
 * The frozen English master: the document's own page text, accepted only when it carries
 * the accepted wording this server read for itself. A few sentences may be absent, because
 * the document's presentation rules can withhold one; a different document never passes.
 */
export async function buildMaster(source, passages) {
  const entries = passages && typeof passages === 'object' && !Array.isArray(passages) ? Object.entries(passages) : [];
  if (!entries.length || entries.length > LIMIT.passages) refuse(400, 'The English document could not be read.');
  let total = 0;
  entries.forEach(([id, text], index) => {
    if (id !== `s${String(index + 1).padStart(4, '0')}` || typeof text !== 'string' || !text.trim() || text.length > LIMIT.passage) refuse(400, 'The English document could not be read.');
    total += text.length;
  });
  if (total > LIMIT.total) refuse(413, 'This document is too long to translate.');
  const page = letters(entries.map(([, text]) => text).join(' '));
  const sentences = source.narrative.flatMap((block) => block.split(/(?<=[.!?])\s+/)).map(letters).filter((text) => text.length >= 20);
  const present = sentences.filter((sentence) => page.includes(sentence)).length;
  if (present < sentences.length * 0.9) refuse(409, 'The document on screen does not match the accepted English. Reopen it and try again.');
  return { locale: 'en-GB', accepted: true, type: source.type, id: source.id, accountId: source.accountId, projectId: source.projectId,
    revision: await digest([source.revision, entries]), sections: Object.fromEntries(entries) };
}