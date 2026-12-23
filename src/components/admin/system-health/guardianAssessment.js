// Guardian 01. Never pass raw text, identifiers or the admin's session to the agent.
export function assessOccurrence(row = {}) {
  const code = row.error_code;
  const detail = String(row.error_detail || '').slice(0, 1200);
  const report = code === 'REPORT_NARRATIVE_FAILED';
  const correction = report && String(row.diagnostic_summary || '').match(/\bCorrection attempted: (yes|no)\./i);
  const result = (rule, finding, evidence, unknown, next) => ({
    rule, finding, evidence, unknown, next,
    ...(correction ? { correction: correction[1].toLowerCase() === 'yes' ? 'Attempt recorded' : 'No attempt recorded' } : {})
  });
  if (report) {
    if (/^(?:writer_flag_off: )?The Astra writer is not enabled for this login/.test(detail))
      return result('writer_disabled','The writer was disabled for this login.', 'The eligibility check stopped the request before generation.',
        'The record does not establish whether this was intentional.', 'Compare the login with the approved writer rollout list.');
    if (/^(?:validation_failed: )?verification_disclaimer:/.test(detail))
      return result('verification_wording','A conditional verification statement failed validation.', 'The report wording rule rejected the disclaimer.',
        'This gives no evidence of an engineering fault.', 'Compare the flagged sentence with the prediction and verification wording policy.');
    const role = detail.match(/^(?:validation_failed:\s*)?extra_product:\s*product_role_not_the_one_the_option_uses:([A-Z]{1,5}\d{1,3}-\d{1,3})\b/i);
    if (role) return result('product_role','The validator disputed the role assigned to '+role[1]+'.',
      'The product role check stopped the narrative.', 'The error alone cannot distinguish incorrect wording from a validator reading across two models.',
      'Compare the exact sentence with the saved channel assignments. Check each model separately and then together.');
    if (/^(?:validation_failed:\s*)?scope_mismatch:\s*the_seating_area_needs_evidence_that_is_not_scoped_to_one_group/.test(detail))
      return result('seat_scope','A claim about the whole seating area failed the evidence check.',
        'The cited evidence was restricted to a seating group.', 'The grade for all seats cannot be inferred from that citation.',
        'Compare the primary, secondary and whole-area evidence with the scope of the claim.');
    if (/^(?:validation_failed:\s*)?p14_surplus_promotion:/.test(detail))
      return result('p14_surplus','The writer presented an output difference as a commercial benefit.',
        'The P14 surplus rule rejected the wording.', 'This rejection does not establish an error in bass performance.',
        'Compare the two published quantities and check whether the wording implies usable headroom.');
    if (/^(?:validation_failed:\s*)?invented_benefit:\s*change_claim_not_supported_by_the_cited_claims/.test(detail))
      return result('claim_support','The writer described a change without supporting citations.',
        'The change claim failed validation.', 'The record does not establish whether the change occurred.',
        'Compare the sentence with the cited evidence for each design.');
    if (/stale Project Report\. The design changed after it was generated/i.test(detail))
      return result('stale_report','The report predates a design change.', 'The report freshness check rejected its use.',
        'Which design change caused the mismatch is unknown.', 'Compare the saved design revision with the report snapshot.');
    const missing = detail.match(/missing Project Report parameter (P\d{1,2}) in its evidence/i);
    if (missing) return result('missing_parameter','The report evidence lacks '+missing[1]+'.',
      'The required parameter was absent from the report.', 'This does not establish that the engineering calculation is missing.',
      'Compare the report snapshot with the published parameter record for the same design.');
  }
  const fit = row.export_diagnostics?.fit;
  const overflow = Array.isArray(fit) && fit.find(x => Number.isInteger(x?.pg) && x.pg > 0 && x.dir === 'vertical' && Number.isInteger(x.v10) && x.v10 > 0);
  if (code === 'DOCUMENT_GENERATION_FAILED' && overflow)
    return result('page_fit','Page '+overflow.pg+' exceeded its printable height by '+overflow.v10/10+' mm.',
      'The export recorded vertical overflow.', 'The record alone cannot explain why the content grew.',
      'Inspect that page at print size and compare text wrapping, fonts and available height.');
  if (code === 'DOCUMENT_UPLOAD_FAILED' && row.export_diagnostics?.last_done?.n === 'assemble')
    return result('upload','Upload failed after document assembly.', 'Assembly completed before the storage error.',
      'Storage outcome and failure cause remain unverified.', 'Check the upload response and existing registration before considering a retry.');
  if (/ERR_NETWORK/.test(detail) && Number(row.http_status ?? -1) === 0)
    return result('transport','No usable HTTP response was recorded.', 'The client reported a network error with status zero.',
      'Neither an access denial nor a server outage is established.', 'Compare the request time with server logs and nearby connectivity events.');
  return result('unknown','Cause not established.', 'No specific diagnostic rule matched this occurrence.',
    'The error label alone cannot identify a cause.', 'Compare the failed operation with the last completed stage and its response.');
}
