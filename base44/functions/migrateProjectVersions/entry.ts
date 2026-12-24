// base44/functions/migrateProjectVersions/entry.ts
//
// Ensures every project has a V1 ProjectVersion. Called lazily from the
// frontend when a project is loaded (single-project mode), or in batch by
// an admin (all unmigrated projects).
//
// Migration is LOSSLESS:
//   - All per-version design fields are copied byte-for-byte into design_state.
//   - No recalculation, optimisation, or regeneration occurs.
//   - The Project keeps shared fields and gains active_version_id.
//   - V1 looks as though it has always existed.
//
// Architecture:
//   Project = shared room and administrative metadata.
//   ProjectVersion = complete independent design state.
//   Project.active_version_id is the single source of truth.

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.71';

// Shared fields that stay on the Project entity (NOT moved to design_state).
const SHARED_PROJECT_FIELDS = new Set([
  // Administrative
  'name', 'client_name', 'project_status', 'notes',
  // Physical room
  'roomDims', 'room_length', 'room_width', 'room_height',
  'room_orientation', 'screen_wall', 'room_dimensions_edited',
  // Commercial / lifecycle
  'account_id', 'commercial_tier', 'lifecycle_status',
  'last_age_reviewed_at', 'professional_activated_date',
  'activation_ledger_entry_id', 'commercial_source', 'promotion_id',
  'metrics_last_opened', 'metrics_last_modified', 'metrics_session_count',
  'metrics_total_minutes_used', 'metrics_reports_generated',
  'metrics_bass_simulations_run', 'metrics_exports',
  // Versioning
  'active_version_id', 'initial_version_claim',
  // Built-in
  'id', 'created_date', 'updated_date', 'created_by_id',
]);

function buildDesignState(project) {
  const designState = {};
  for (const [key, value] of Object.entries(project)) {
    if (!SHARED_PROJECT_FIELDS.has(key)) {
      designState[key] = value;
    }
  }
  return designState;
}

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { project_id, batch } = body;

    // Single-project migration (lazy, called from frontend)
    if (project_id) {
      const result = await migrateSingleProject(base44, project_id, user);
      return Response.json(result);
    }

    // Batch migration (admin only)
    if (batch) {
      if (user.role !== 'admin') {
        return Response.json({ error: 'Forbidden: admin only' }, { status: 403 });
      }
      const result = await migrateBatch(base44);
      return Response.json(result);
    }

    return Response.json({ error: 'Missing project_id or batch flag' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}

async function migrateSingleProject(base44, projectId, user) {
  // Load the project
  const projects = await base44.entities.Project.filter({ id: projectId });
  if (!projects || projects.length === 0) {
    return { migrated: false, reason: 'project_not_found' };
  }
  const project = projects[0];

  // Already migrated
  if (project.active_version_id) {
    // Verify the version exists
    const versions = await base44.entities.ProjectVersion.filter({
      id: project.active_version_id,
    });
    if (versions?.[0]?.project_id === projectId) {
      return { migrated: false, reason: 'already_migrated', version_id: project.active_version_id };
    }
    throw new Error('Active version unavailable. Reopen the project.');
  }

  // Only the caller that atomically claims the empty project may insert.
  // Never steal a claim on timeout. An interrupted commit can be linked
  // by a later reader once its single saved V1 is visible.
  const { Project, ProjectVersion } = base44.entities;
  const token = crypto.randomUUID();
  const empty = { id: projectId, active_version_id: null };
  const claim = await Project.updateMany({ ...empty, initial_version_claim: null },
    { $set: { initial_version_claim: token } });
  const owner = claim?.updated === 1;
  const read = async () => (await Project.filter({ id: projectId }))[0];
  const slots = () => ProjectVersion.filter({ project_id: projectId, version_number: 1 });
  let createdId;
  let inserted = false;
  let held = owner;
  try {
    for (let i = 0; i < 16; i++) {
      const current = await read();
      if (!current) throw new Error('Project unavailable');
      if (current.active_version_id) {
        const [winner] = await ProjectVersion.filter({ id: current.active_version_id });
        if (winner?.project_id !== projectId) throw new Error('Version unavailable');
        return { migrated: inserted && winner.id === createdId, version_id: winner.id,
          version_number: winner.version_number, reason: inserted ? undefined : 'already_migrated' };
      }
      const rows = await slots();
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('Original Design needs verification');
      let v = rows[0];
      if (!v && owner && current.initial_version_claim === token && !inserted) {
        held = false; // An uncertain insert must never release the admission claim.
        v = await ProjectVersion.create({ project_id: projectId,
          account_id: current.account_id || user.data?.account_id || '',
          version_number: 1, version_name: 'Original Design', design_state: buildDesignState(current) });
        createdId = v.id;
        inserted = true;
      }
      if (v && (v.project_id !== projectId || (current.account_id && v.account_id !== current.account_id))) {
        throw new Error('Original Design ownership mismatch');
      }
      if (v?.id && current.initial_version_claim) {
        await Project.updateMany({ ...empty, initial_version_claim: current.initial_version_claim },
          { $set: { active_version_id: v.id, initial_version_claim: null } });
      } else await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('Original Design pending verification. Reopen the project.');
  } finally {
    if (held) await Project.updateMany({ ...empty, initial_version_claim: token },
      { $set: { initial_version_claim: null } });
  }
}

async function migrateBatch(base44) {
  // Load all projects without active_version_id
  // Use service role for admin batch operation
  const allProjects = await base44.asServiceRole.entities.Project.list('-created_date', 500);
  const unmigrated = allProjects.filter((p) => !p.active_version_id);

  let migrated = 0;
  let skipped = 0;
  const errors = [];

  for (const project of unmigrated) {
    try {
      const result = await migrateSingleProject(base44.asServiceRole, project.id, {});
      if (result.migrated) migrated++;
      else skipped++;
    } catch (err) {
      errors.push({ project_id: project.id, error: err.message });
    }
  }

  return {
    migrated,
    skipped,
    total_unmigrated: unmigrated.length,
    errors: errors.slice(0, 20),
  };
}