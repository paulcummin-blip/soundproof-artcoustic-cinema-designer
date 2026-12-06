import { getEditingControlState } from '@/components/state/editingControlStore';

export function documentEditingFields(projectId) {
  const control = getEditingControlState();
  return control.projectId === String(projectId) && control.status === 'editing' && control.expiresAt > Date.now()
    ? { editing_session: control.session, editing_fence: control.fence }
    : {};
}
