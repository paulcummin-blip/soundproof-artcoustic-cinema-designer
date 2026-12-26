// Use the proposal's resolved position counts. Unknown counts stay unknown.
// Only identical individual surround models can share a line.
const positions = ['Front wides','Side surrounds','Rear surrounds'];
export function conciseSchedule(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!positions.includes(row.role) || !row.model || /[·,+/]/.test(row.model)
        || !Number.isSafeInteger(row.qty) || row.qty < 1) continue;
    if (!groups.has(row.model)) groups.set(row.model, []);
    groups.get(row.model).push(row);
  }
  return rows.flatMap(row => {
    const peers = groups.get(row.model);
    if (!peers?.includes(row) || peers.length < 2) return [row];
    if (peers[0] !== row) return [];
    const ordered = positions.filter(role => peers.some(peer => peer.role === role));
    const role = ordered.length === 3 ? 'Front wides, side and rear surrounds'
      : ordered[0] === 'Side surrounds' ? 'Side and rear surrounds'
      : 'Front wides and ' + ordered[1].toLowerCase();
    return [{role, model:row.model, qty:peers.reduce((n, peer) => n + peer.qty, 0)}];
  });
}

export function cinemaOverview(base, snapshot) {
  const rows = base.packageRows;
  const has = role => rows.some(r => r.role === role);
  const display = base.roomCards.find(c => c.label === 'Display')?.value;
  const sound = base.systemCards.find(c => c.label === 'System layout')?.value;
  const tv = /\bTV\b/i.test(display || '');
  const sub = rows.filter(r => /subwoofer/i.test(r.role));
  const screen = snapshot?.room?.screen;
  const aspect = parseFloat(screen?.aspect_ratio);
  const rowCount = Number(snapshot?.room?.seating?.row_count);
  const row = rowCount === 1 ? 'Single row of seating' : rowCount > 1 ? rowCount + ' rows of seating' : '';
  const picture = tv ? 'The television keeps the room easy to use for everyday viewing as well as films.'
    : aspect > 2 ? 'The wide format gives panoramic scenes a particularly cinematic sense of scale.'
    : 'A projected picture gives films a sense of scale from the seating area.';
  const audio = has('Overheads') && has('Side surrounds')
    ? 'You can follow the action from the screen, past your seat and overhead.'
    : has('Overheads') ? 'Sounds above you add a sense of height to the picture.'
    : has('Side surrounds') || has('Rear surrounds') ? 'The surrounds carry the sound of the scene beyond the edges of the picture.'
    : has('LCR') || has('Centre') ? 'The centre channel anchors dialogue to the picture.' : '';
  const bass = sub.some(r => /rear/i.test(r.role)) && sub.some(r => /front/i.test(r.role))
    ? 'Subwoofers at the front and rear help even out the bass across the seating.'
    : sub.length && sub.every(r => r.qty > 0) && sub.reduce((a,r)=>a+r.qty,0)>1
    ? 'The subwoofers work together to give low notes a more even balance.'
    : 'A dedicated subwoofer gives low percussion and sudden impacts their weight.';
  return {
    facts: [display, sound && sound + ' sound', row].filter(Boolean),
    notes: [display && ['The picture',picture],audio && ['The sound',audio],sub.length > 0 && ['The bass',bass]].filter(Boolean),
    rows: conciseSchedule(rows),
  };
}

// A proposal must never borrow a diagram from the live design or a different
// revision. The saved report identity pins both the version and publication.
export function diagramIdentity(p) {
  const id = p?.engineering_snapshot?.identity, source = p?.metadata?.source_identity;
  if (!p?.project_id || !p.version_id || p.proposal_type === 'comparison'
    || (id?.projectId && id.projectId !== p.project_id) || (id?.versionId && id.versionId !== p.version_id)
    || (source?.project_id && source.project_id !== p.project_id) || (source?.version_id && source.version_id !== p.version_id)) return null;
  const fingerprint = /^eng:/.test(id?.engineeringFingerprint || '') ? id.engineeringFingerprint : source?.engineering_fingerprint;
  return /^eng:/.test(fingerprint || '') ? {project:p.project_id, version:p.version_id, fingerprint} : null;
}
export function matchesDiagram(id, read) {
  const pub=read?.publication, room=pub?.report_snapshot?.report_project;
  return !!id && read?.readState==='success' && read.status==='published'
    && read.acknowledgement?.durably_published===true && read.version?.id===id.version
    && pub?.engineering_fingerprint===id.fingerprint
    && room?.project_id===id.project && room.version_id===id.version;
}
