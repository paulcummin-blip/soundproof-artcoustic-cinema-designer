import { base44 } from '@/api/base44Client';
import { readWithRecovery } from './contextReadRecovery';
import { contextRevision } from './designContextPersistence';

/**
 * Technical Report creation never asks design questions. It reads the Design
 * Context already saved against this exact version (read-only: no question
 * discovery, no write, no change to any saved answer or note) and returns its
 * current revision, so generation uses precisely what is stored. A version with
 * nothing saved resolves to the 'none' revision and the report proceeds on the
 * engineering evidence alone.
 */
export async function resolveSavedDesignContext({ projectId, versionId }) {
  if (!projectId || !versionId) throw new Error('Open a design version before creating the report.');
  const response = await readWithRecovery(() => base44.functions.invoke('discoverDesignContextQuestions', {
    project_id: projectId, version_id: versionId, read_only: true,
  }), () => true);
  if (response?.data?.ok !== true) throw new Error('The saved project context could not be read. Please try again.');
  return { contextRevision: contextRevision(response.data.record), skippedQuestionIds: [] };
}

export default resolveSavedDesignContext;