import { base44 } from '@/api/base44Client';
import { documentEditingFields } from '@/components/state/documentEditingAuthority';

/** The longest a report waits for optional wording before it is produced without it. */
const WAIT_MS = 150000;

/**
 * ADI-WRITER-03B. Asks for the report's product explanations once, after its narrative
 * is accepted and before the report is announced as complete, so the screen and the PDF
 * read the same wording. Optional by design: no outcome of this stops the report, and
 * the server records any failure.
 */
export async function requestProductCommentary({ projectId, versionId }) {
  let timer;
  try {
    await Promise.race([
      base44.functions.invoke('generateReportProductCommentary', {
        ...documentEditingFields(projectId), project_id: projectId, version_id: versionId,
      }),
      new Promise((resolve) => { timer = setTimeout(resolve, WAIT_MS); }),
    ]);
  } catch (error) {
    console.warn('[report] product explanations were not written:', error?.message || error);
  } finally { clearTimeout(timer); }
}

export default requestProductCommentary;