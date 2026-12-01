const number = value => typeof value === 'number' && Number.isFinite(value);
const positive = value => number(value) && value > 0;
const points = rows => Array.isArray(rows) ? rows.slice(0,256)
  .filter(row => number(row?.x) && number(row?.y)).map(({x,y})=>({x,y})) : [];
export function projectDesign(project, version) {
  const state = version.design_state;
  if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
  const width = state.room_width ?? project.room_width;
  const length = state.room_length ?? project.room_length;
  const height = state.room_height ?? project.room_height;
  if (![width,length,height].every(positive)) return null;
  const manual = state.screen_manual_config;
  const ratio = typeof state.aspect_ratio === 'string' ? state.aspect_ratio.split(':').map(Number) : [];
  const aspect = ratio.length === 2 ? ratio[0]/ratio[1] : ratio[0];
  const screenWidth = manual?.enabled === true && positive(manual.widthM) ? manual.widthM :
    state.manual_dimensions === true && positive(state.manual_width_m) ? state.manual_width_m :
    positive(state.screen_size) && positive(aspect) ? state.screen_size * 0.0254 * aspect / Math.hypot(aspect,1) : null;
  const depth = state.screen_front_plane_m ?? project.screen_front_plane_m;
  const speakers = points(state.spl_speaker_nodes);
  const subs = points(state.subwooferInstances);
  return {room:{width,length,height},seats:points(state.seating_positions),
    speakers:[...(speakers.length ? speakers : points(state.placed_speakers)),...(subs.length ? subs : points(state.subwoofers))],
    screen:positive(screenWidth) && screenWidth <= width ? {width:screenWidth,depth:number(depth) && depth >= 0 && depth <= length ? depth : null} : null};
}
