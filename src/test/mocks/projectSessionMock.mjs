// Minimal mock for @/components/state/project-session used by node-based
// hydration-store tests. Only the symbols the store imports at module load
// are provided; the real React hooks are never needed for pure store tests.
// The active project id is remembered so non-React presentation helpers
// (which read getActiveProjectId at call time) can be exercised.
let activeProjectId = null;
export function useActiveProjectId() {
  return null;
}
export function getActiveProjectId() {
  return activeProjectId;
}
export function setActiveProjectId(id) {
  activeProjectId = id || null;
}