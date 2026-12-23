import React from 'react';
import { matchesProjectSearch, projectOptionLabel } from '@/components/i18n/languagePreferenceModel';

const field = 'w-full min-h-11 rounded-lg border border-[#C7C5BE] bg-white px-3 py-2 text-base text-[#213428]';

/**
 * Project switching inside Language & Region. It is a local settings context:
 * choosing a project here never changes the project open in System Designer.
 */
export default function ProjectSwitcher({
  projects, status, selectedId, activeProjectId, onSelect, onRetry, disabled, defaultOpen,
}) {
  const [open, setOpen] = React.useState(Boolean(defaultOpen));
  const [term, setTerm] = React.useState('');
  // The current selection always stays visible, so a search never makes the
  // control look as though nothing is selected.
  const filtered = projects.filter(p => p.id === selectedId || matchesProjectSearch(p, term));

  return (
    <div className="rounded-lg border border-[#DCDBD6] bg-[#FAF9F6] p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-[0.1em] text-[#625143]">Project</span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen(value => !value)}
          className="rounded-md border border-[#213428] px-4 py-2 text-sm font-bold text-[#213428] hover:bg-[#EFF5EF] disabled:opacity-50"
        >
          {open ? 'Close' : 'Switch project'}
        </button>
      </div>

      {open && (
        <div className="mt-3 space-y-2">
          {(status === 'idle' || status === 'loading') && <p className="text-sm text-[#625143]">Loading projects…</p>}
          {status === 'error' && (
            <div className="flex flex-wrap items-center gap-3">
              <p role="alert" className="text-sm text-red-800">Unable to load projects.</p>
              <button type="button" onClick={onRetry} className="text-sm font-bold underline">Retry</button>
            </div>
          )}
          {status === 'ready' && projects.length === 0 && (
            <p className="text-sm text-[#625143]">No projects are available to you yet.</p>
          )}
          {status === 'ready' && projects.length > 0 && (
            <>
              {projects.length > 6 && (
                <input
                  className={field}
                  aria-label="Search projects"
                  placeholder="Search projects by name, client or reference"
                  value={term}
                  onChange={event => setTerm(event.target.value)}
                />
              )}
              <select
                id="language-project"
                aria-label="Project"
                className={field}
                value={selectedId || ''}
                disabled={disabled}
                onChange={event => onSelect(event.target.value || null)}
              >
                <option value="">Choose a project</option>
                {filtered.map(project => (
                  <option key={project.id} value={project.id}>{projectOptionLabel(project, activeProjectId)}</option>
                ))}
              </select>
              {filtered.length === 0 && <p className="text-sm text-[#625143]">No project matches that search.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}