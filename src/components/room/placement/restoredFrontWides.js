// A saved automatic position is an installed position. Keep its provenance
// out of design_state so a reload never turns an automatic speaker into a drag.
export function restoredFrontWides(project, speakers) {
  if (!project?._version_id) return null;
  const width = Number(project.room_width), length = Number(project.room_length);
  const wides = speakers.filter(s => {
    const { x, y, z } = s?.position || {};
    return (s?.role === 'LW' || s?.role === 'RW') && s.id && s.model &&
      !/^(off|none)$/i.test(s.model) && [x,y,z].every(Number.isFinite) &&
      x > 0 && x < width && y > 0 && y < length && z >= 0 && z <= Number(project.room_height);
  }).map(({id,role,model,position}) => ({id,role,model,x:position.x,y:position.y}));
  if (!wides.length) return null;
  return { version:project._version_id, width, length, layout:project.dolby_config,
    aimed:!!project.aim_front_wides_at_mlp, wides };
}

export function currentRestoredWides(state) {
  const saved = state?.restoredWides;
  if (!saved || saved.version !== state.activeVersionId || saved.layout !== state.dolbyLayout ||
      saved.width !== state.roomDims?.widthM || saved.length !== state.roomDims?.lengthM ||
      saved.aimed !== !!state.aimFrontWidesAtMLP) return null;
  return saved.wides;
}

export function isRestoredWide(wides, speaker) {
  return wides?.some(w => w.id === speaker.id && w.role === speaker.role &&
    w.model === speaker.model && w.x === speaker.position?.x && w.y === speaker.position?.y) === true;
}
