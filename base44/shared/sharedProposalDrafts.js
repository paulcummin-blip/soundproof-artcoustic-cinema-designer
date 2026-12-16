// Single-version drafts created through the controlled writer. Expose only
// navigation metadata. Editing and file download have separate live checks.
export function draftSummaries(rows,scope) {
  if (!scope?.viaShared || !scope.shared?.grant?.active || !scope.shared?.pair?.editable ||
      !Array.isArray(rows)) throw Object.assign(new Error('Could not verify the project.'),{status:403});
  const {project,version}=scope;
  return rows.filter(p=>p?.id && p.project_id===project.id && p.account_id===project.account_id &&
    p.version_id===version.id && p.selected_version_ids?.length===1 && p.selected_version_ids[0]===version.id &&
    p.document_operation_id && p.metadata?.brief_coverage_required!==undefined &&
    ['system_summary','single'].includes(p.proposal_type) && ['generated','edited','reviewed','approved'].includes(p.status))
    .map(p=>({id:p.id,version_id:version.id,project_id:project.id,title:p.title,status:p.status}));
}
