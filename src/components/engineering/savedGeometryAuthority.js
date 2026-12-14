// Compare physical coordinates without display rounding. Never infer an occupied
// position from the screen, the RSP, or a seat's legacy nearest-seat flag.
function array(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') { try { const v = JSON.parse(value); if (Array.isArray(v)) return v; } catch {} }
  return null;
}
const finite = v => v !== '' && v != null && Number.isFinite(Number(v));
const equal = (a,b) => finite(a) && finite(b) && Math.abs(Number(a) - Number(b)) < 1e-7;
export function sameOccupiedGeometry(left, right) {
  const a = array(left), b = array(right);
  if (!a?.length || a.length !== b?.length) return false;
  const map = new Map(a.map(s => [s?.id, s]));
  if (map.size !== a.length) return false;
  for (const s of b) {
    const ref = map.get(s?.id);
    if (!ref || !s?.id || !map.delete(s.id)) return false;
    if (!['x','y','z'].every(k => equal(s[k],ref[k]))) return false;
    if (!equal(s.rowNumber ?? 1,ref.rowNumber ?? 1)) return false;
    if ((s.priority || 'secondary') !== (ref.priority || 'secondary')) return false;
  }
  return true;
}
export function matchesSavedGeometry(projectId, versionId, version, snapshot, project = null) {
  if (!projectId || !versionId || version?.id !== versionId || version.project_id !== projectId) return false;
  const ds = version.design_state, report = snapshot?.report_project;
  if ((report?.project_id != null && report.project_id !== projectId)
      || (report?.version_id != null && report.version_id !== versionId)) return false;
  if (!ds || !sameOccupiedGeometry(ds.seating_positions,snapshot?.seatingPositions)) return false;
  if (!report || !sameOccupiedGeometry(ds.seating_positions,report.seating_positions)) return false;
  if (project) {
    if (project.id !== projectId) return false;
    for (const k of ['room_width','room_length','room_height']) {
      if (project[k] != null && !equal(project[k],report[k])) return false;
    }
  }
  for (const k of ['screen_front_plane_m','screen_size']) {
    if (ds[k] != null && !equal(ds[k],report[k])) return false;
  }
  if ((ds.rsp_mode || 'auto_from_screen') !== (report.rsp_mode || 'auto_from_screen')) return false;
  if (ds.rsp_mode === 'seat_bound' && ds.designated_rsp_seat_id !== report.designated_rsp_seat_id) return false;
  if (ds.rsp_mode === 'manual_position') {
    for(const k of ['manual_rsp_x_m','manual_rsp_y_m']) if(ds[k]!=null && !equal(ds[k],report[k])) return false;
  }
  return true;
}
