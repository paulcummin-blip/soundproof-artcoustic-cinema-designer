// Minimal mock for @/components/state/project-session used by node-based
// hydration-store tests. Only the symbols the store imports at module load
// are provided; the real React hooks are never needed for pure store tests.
export function useActiveProjectId() {
  return null;
}
export function setActiveProjectId() {}