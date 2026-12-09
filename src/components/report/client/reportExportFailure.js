const failures = {
  readiness: ['EXPORT_FAILED', 'Report preparation failed.'],
  capture: ['REPORT_CAPTURE_FAILED', 'PDF capture failed before upload.'],
  assemble: ['REPORT_ASSEMBLY_FAILED', 'PDF assembly failed before upload.'],
  reconcile_upload: ['REPORT_UPLOAD_FAILED', 'The report upload receipt could not be confirmed.'],
  upload: ['REPORT_UPLOAD_FAILED', 'The report PDF upload could not be confirmed.'],
  verify_file: ['REPORT_VERIFICATION_FAILED', 'The stored PDF could not be verified.'],
  reconcile: ['REPORT_RECORD_FAILED', 'The Project Library record could not be verified.'],
  record: ['REPORT_RECORD_FAILED', 'The Project Library record could not be confirmed.'],
  speaker_design: ['STORAGE_FAILED', 'The companion Speaker Design PDF could not be stored.'],
};

export function reportExportFailure(stage, error) {
  if (!Object.hasOwn(failures, stage)) stage = 'readiness';
  const timeout = error?.reasonCode === 'capture_timeout';
  const beforeUpload = error?.stage === 'capture';
  const [error_code, diagnostic_summary] = timeout
    ? ['REPORT_CAPTURE_TIMEOUT', 'PDF capture timed out before upload.']
    : beforeUpload && stage === 'readiness'
      ? failures.capture
      : failures[stage];
  return { stage, error_code, diagnostic_summary, before_upload: beforeUpload };
}
