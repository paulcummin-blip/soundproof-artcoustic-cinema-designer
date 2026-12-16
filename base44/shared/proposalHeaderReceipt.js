import { DOCUMENT_WRITE, digestOf, pickFields } from './engineeringWriteOutcome.mjs';

// Base44 materialises nested schema defaults. Admit exactly what will be stored,
// including the traceable report citation and any supplied clarifications.
export function storedProposalHeader(record) {
  if (!record?.metadata) return record;
  return { ...record, metadata: {
    word_count: 'standard', language: 'en-GB', tone: 'professional',
    selected_versions: [], clarification_answers: [], report_evidence: [],
    ...record.metadata,
  } };
}

const legacyFields = ['project_id','account_id','creation_request_id','proposal_type','selected_version_ids',
  'version_id','title','status','narrative_goal','client_brief','engineering_snapshot','metadata','document_operation_id'];

// Recognise ONLY the old, unedited, empty header. It was not a successful
// proposal. Never treat incomplete metadata as an issuable generation.
function legacyHeader(row, project, version) {
  const m = row?.metadata;
  const snap = row?.engineering_snapshot;
  if (!row?.id || !row.creation_request_id || !row.document_operation_id ||
      !row.created_date || row.updated_date !== row.created_date || row.status !== 'generating' ||
      !['single','system_summary'].includes(row.proposal_type) || row.parent_proposal_id ||
      !project?.id || !project.account_id || !version?.id || version.project_id !== project.id ||
      project.active_version_id !== version.id || version.account_id !== project.account_id ||
      row.project_id !== project.id || row.account_id !== project.account_id || row.version_id !== version.id ||
      row.selected_version_ids?.length !== 1 || row.selected_version_ids[0] !== version.id ||
      !version.published_fingerprint || !version.published_at ||
      snap?.identity?.engineeringFingerprint !== version.published_fingerprint ||
      snap.identity.projectId !== project.id || snap.identity.versionId !== version.id ||
      !snap.report_evidence?.project_report_snapshot_id || snap.report_evidence.version_id !== version.id ||
      m?.word_count !== 'standard' || m.language !== 'en-GB' || m.tone !== 'professional' ||
      m.selected_versions?.length !== 0 || m.source_identity != null ||
      m.report_evidence?.length || m.clarification_answers?.length) return null;
  const {word_count,language,tone,selected_versions,clarification_answers,...metadata} = m;
  metadata.report_evidence = [snap.report_evidence];
  metadata.source_identity = {
    project_id: project.id, version_id: version.id,
    version_label: 'Version ' + (version.version_number ?? 1) + ' - ' + (version.version_name || 'Untitled'),
    engineering_fingerprint: version.published_fingerprint, published_at: version.published_at,
  };
  return { ...pickFields(row,legacyFields), metadata };
}

async function failedEmptyHeader(entities, row) {
  const scope = {project_id:row.project_id,version_id:row.version_id,account_id:row.account_id};
  const ops = await entities.MonitoredOperation.filter({ ...scope, operation_id:row.creation_request_id,
    operation_type:'proposal_generation' }, '-created_date', 2);
  if (!Array.isArray(ops) || ops.length !== 1 || ops[0].state !== 'failed' ||
      ops[0].current_stage !== 'preparing_evidence' || ops[0].proposal_id) return false;
  for (const entity of ['ProposalSection','ProposalGeneration']) {
    const rows = await entities[entity].filter({ ...scope, proposal_id:row.id }, '-created_date', 1);
    if (!Array.isArray(rows) || rows.length) return false;
  }
  return true;
}

// Only called on authenticated reacquisition after the original lease has
// expired. No client-supplied evidence. No document is changed in recovery.
export async function verifiedLegacyHeader(entities, pending, records, stage = () => {}) {
  stage('header_scope');
  const w = pending?.plan?.writes?.[0];
  if (!pending?.id || pending.plan?.writes?.length !== 1 || w?.entity !== DOCUMENT_WRITE ||
      w.cacheEntity !== 'Proposal' || w.op !== 'create' || w.projectId !== records?.project?.id ||
      w.versionId !== records?.version?.id || w.accountId !== records?.project?.account_id ||
      !Array.isArray(w.fields) || w.fields.length !== legacyFields.length ||
      !legacyFields.every(k => w.fields.includes(k))) return false;
  stage('header_read');
  const rows = await entities.Proposal.filter({project_id:w.projectId,version_id:w.versionId,
    account_id:w.accountId,document_operation_id:pending.id}, '-updated_date', 2);
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].document_operation_id !== pending.id) return false;
  stage('header_shape');
  const original = legacyHeader(rows[0], records.project, records.version);
  if (!original) return false;
  stage('header_identity');
  if (await digestOf(original) !== w.digest) return false;
  stage('header_history');
  return failedEmptyHeader(entities,rows[0]);
}

// A fresh explicit creation may resume the empty header only if every
// substantive input is identical and the original operation definitively failed.
export async function findInterruptedHeader(scope, record, { requireMatch = false } = {}) {
  if (!record?.metadata?.source_identity || record.parent_proposal_id ||
      !['single','system_summary'].includes(record.proposal_type)) return null;
  const {project,version,entities} = scope;
  const rows = await entities.Proposal.filter({project_id:project.id,version_id:version.id,
    account_id:project.account_id,status:'generating',proposal_type:record.proposal_type}, '-created_date', 2);
  const mismatch = () => {
    if (requireMatch) throw Object.assign(new Error('Check the existing unfinished proposal before starting another.'), {status:409});
    return null;
  };
  if (!Array.isArray(rows)) return mismatch();
  if (!rows.length) return null;
  // Never fall through to a second create when a pending single-design
  // proposal exists but the evidence or the inputs cannot be matched.
  if (rows.length !== 1) return mismatch();
  const row = rows[0];
  const original = legacyHeader(row,project,version);
  if (!original) return mismatch();
  const compare = async data => {
    const {creation_request_id,document_operation_id,...value} = storedProposalHeader(data);
    const interpretation = value.metadata.project_interpretation;
    if (interpretation) value.metadata.project_interpretation = {...interpretation,generated_at:null};
    return digestOf(value);
  };
  if (await compare(original) !== await compare(record) || !await failedEmptyHeader(entities,row)) return mismatch();
  return row;
}
