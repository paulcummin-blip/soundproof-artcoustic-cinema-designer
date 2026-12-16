#!/usr/bin/env bash
# Isolated HEALTH-18 regression. No hosted sessions or entity traffic.
# Reuse the project's in-memory handler, mock SDK and React hook fixtures.
set -euo pipefail
cd "$(dirname "$0")/.."
{
  sed '/^\/\/ ── Switch off/,$d;s|\.\./base44|./base44|' test/share-step2-stored-editing.test.mjs
  sed '/^\/\/ ─── Test harness/,$d;s|\./_mount-loader.mjs|./test/_mount-loader.mjs|' test/seat-loader-mount.test.mjs
  cat <<'END'
const { SaveStatusIndicator } = await import('@/components/versions/ActiveVersionCard');
const LengthField = (await import('@/components/units/LengthField')).default;
const control = await import('@/components/state/editingControlStore');
const sharing = await import('@/components/state/sharedProjectStore');
const projectId = P.project_id, versionId = 'vD2';
const room = row('Project', projectId), design = row('ProjectVersion', versionId);
const seats = makeSeats(7).map((s,i) => ({ ...s, rowNumber: i<3 ? 1 : 2, priority: 'primary' }));
Object.assign(room, { commercial_tier:'PROFESSIONAL', room_width:4.5, room_length:6, room_height:2.4 });
Object.assign(design, { version_name:'Original Design', version_number:1 });
Object.assign(design.design_state, { border_thickness_m:.070, seating_positions:seats, seats_per_row_by_row:[3,4] });
const listeners = new Map(), log = [], writes = [];
window.addEventListener = (k,f) => listeners.set(k,f);
window.removeEventListener = (k,f) => { if (listeners.get(k)===f) listeners.delete(k); };
const sleep = n => new Promise(resolve=>setTimeout(resolve,n));
let actor, app, renderer, loader, reply, fault, start, last;
const note = label => log.push([label,Math.round(performance.now()-start)]);
base44.entities.Project.filter = async () => { assert.equal(actor,D2_S); return [structuredClone(room)]; };
base44.entities.ProjectVersion.filter = async () => { assert.equal(actor,D2_S); return [structuredClone(design)]; };
base44.functions.invoke = async (name,body) => {
  if (name!=='projectSharePilot') return invokeFixture(name,body);
  const save = body.action==='save';
  if (save) {
    writes.push(Math.round(body.changes.design_state.border_thickness_m*1000));
    note('dispatch');
    if (reply) await reply.promise;
    if (fault==='reject') throw { response:{ status:409,data:{error:'STALE_REVISION'} } };
  }
  const res = await call(actor,body);
  if (res.status!==200) throw { response:res };
  if (save && fault==='unverified') {
    // The readback is a different commit, so the failed response is inconclusive.
    design.design_state._sharedSaveId='another-write';
    throw new Error('connection dropped');
  }
  if (save && fault==='lost') throw new Error('transport lost after commit');
  if (save) note('ack');
  return res;
};
sharing.setGrantActiveProject(projectId,true);
function Designer() {
  const raw = useTestAppState([],false);
  // Keep unrelated props stable. A gratuitous render must not repair a lost edit.
  app = React.useMemo(()=>raw,[raw.props.screen,raw.appState.activeVersionId,raw.appState.seatingPositions,
    raw.appState.roomDims,raw.appState.seatsPerRowByRow,raw.appState.isProjectHydrationReady]);
  loader = useProjectLoader(app.appState,{...app.props,projectIdFromUrl:projectId});
  React.useLayoutEffect(()=>{
    if (last!==loader.autosaveStatus) { last=loader.autosaveStatus; note(last); }
  });
  return React.createElement(React.Fragment,null,
    React.createElement(LengthField,{id:'screen-border-thickness',valueM:app.props.screen.borderThicknessM,
      unit:'mm',allowNonPositive:true,allowEmpty:false,
      onCommitM:m=>app.props.setScreen(old=>({...old,borderThicknessM:m}))}),
    React.createElement(SaveStatusIndicator,{status:loader.autosaveStatus}));
}
const input = () => renderer.root.findByType('input').props;
const badge = () => renderer.root.findByType(SaveStatusIndicator).findAllByType('span')[0]?.children.at(-1);
async function open(user,expected) {
  actor=user;
  start=performance.now();
  window.location.search='?project='+projectId+(actor===PAUL_S?'&shared=1':'');
  hydrationStore.resetProjectHydration();
  readCacheMock.resetSharedProjectReadsForTest();
  assert.equal((await control.acquireEditingControl(projectId,{controlledEntry:true})).acquired,true);
  const data=actor===PAUL_S ? (await call(actor,{...P,action:'read_shared'})).data : {project:room,version:design};
  await act(async()=>{ renderer=TestRenderer.create(React.createElement(Designer)); });
  await act(async()=>readCacheMock.resolveFirstPendingProjectRecord(structuredClone(data.project)));
  await act(async()=>readCacheMock.resolveFirstPendingVersionRecord(structuredClone(data.version)));
  assert.equal(loader.loadState.phase,'loaded');
  assert.equal(control.getEditingControlState().status,'editing');
  assert.equal(input().value,String(expected));
  assert.equal(badge(),'Saved');
  assert.equal(app.getSeating().length,7);
  assert.deepEqual(app.getSeating().map(s=>s.priority),seats.map(s=>s.priority));
}
async function close() {
  const count=writes.length;
  await act(async()=>renderer.unmount());
  renderer=null;
  await control.releaseEditingControl(projectId);
  assert.equal(grant().holder,null);
  assert.equal(grant().pending,null);
  assert.equal(writes.length,count,'must not replay a failed save when leaving');
  delete globalThis['__rdAutosaveRefs_'+projectId];
}
async function edit(mm) {
  await act(async()=>input().onFocus());
  await act(async()=>{ listeners.get('input')({target:{}}); input().onChange({target:{value:String(mm)}}); });
  start=performance.now();log.length=0;
  await act(async()=>input().onBlur());
  assert.equal(app.props.screen.borderThicknessM,mm/1000);
}
async function waitFor(predicate) {
  const until=performance.now()+4000;
  while(!predicate() && performance.now()<until) await sleep(10);
  assert.ok(predicate(),JSON.stringify({log,writes,badge:badge()}));
}
async function save(mm) {
  const count=writes.length;
  await edit(mm);
  assert.equal(badge(),'Unsaved');
  await waitFor(()=>writes.length>count && badge()==='Saved');
  assert.equal(design.design_state.border_thickness_m,mm/1000);
  assert.equal(writes.length,count+1);
  const events=log.map(e=>e[0]);
  assert.ok(events.includes('ack') && events.indexOf('ack')<events.indexOf('saved'), JSON.stringify(log));
  console.log('controlled',mm,JSON.stringify(log));
}
try {
  for (const [before,first,second] of [[70,71,72],[72,73,74],[74,75,70]]) {
    await open(D2_S,before); await save(first); await close();
    await open(PAUL_S,first); await save(second); await close();
    await open(D2_S,second); await close();
  }
  assert.deepEqual(writes,[71,72,73,74,75,70]);
  console.log('PASS six saves, nine mounted reads, three handbacks');
  await open(D2_S,70);
  await edit(71); await edit(70); await save(71);
  reply=Promise.withResolvers();
  await edit(72);
  await waitFor(()=>badge()==='Saving…' && writes.at(-1)===72);
  await edit(71);
  assert.equal(badge(),'Unsaved');
  reply.resolve(); reply=null;
  await waitFor(()=>design.design_state.border_thickness_m===.072);
  assert.notEqual(badge(),'Saved');
  await waitFor(()=>badge()==='Saved');
  assert.equal(design.design_state.border_thickness_m,.071);
  await close();
  console.log('PASS repeat after cancellation and undo during pending write');
  for(const [user,from,to] of [[D2_S,71,72],[PAUL_S,72,70]]) {
    await open(user,from); fault='lost';
    const count=writes.length;
    await edit(to);
    await waitFor(()=>writes.length>count && badge()==='Saved');
    assert.equal(design.design_state.border_thickness_m,to/1000);
    assert.equal(writes.length,count+1);
    fault=null; await close();
  }
  console.log('PASS both roles recover a lost response from a matching receipt');
  await open(D2_S,70); fault='reject';
  await edit(71); await waitFor(()=>loader.autosaveStatus==='error');
  assert.notEqual(badge(),'Saved');
  assert.equal(design.design_state.border_thickness_m,.07);
  await close();
  console.log('PASS stale revision refused without automatic replay on close');
  await open(D2_S,70); fault='unverified';
  const before=writes.length;
  await edit(71); await waitFor(()=>loader.autosaveStatus==='error');
  await edit(70); await sleep(1050);
  assert.notEqual(badge(),'Saved');
  await close();
  assert.equal(writes.length,before+1);
  console.log('PASS unverified write cannot confirm the old value or repeat on exit');
} finally {
  if(renderer) await act(async()=>renderer.unmount());
  control.clearEditingControl();
}
END
} | node --input-type=module
