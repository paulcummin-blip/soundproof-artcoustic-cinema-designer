import {test, expect} from 'vitest';
import {cinemaOverview, conciseSchedule, diagramIdentity, matchesDiagram, heightLayer} from '../components/proposal/print/cinemaOverview.js';

const pkg=(role,model,qty=2)=>({role,model,qty});
const rows=[pkg('LCR','Q',3),pkg('Front wides','A'),pkg('Side surrounds','A'),pkg('Rear surrounds','A'),pkg('Overheads','B',6),pkg('Rear subwoofers','C')];
test('summarises six surrounds without altering engineering quantities',()=>{
  const out=conciseSchedule(rows);
  expect(out).toEqual([rows[0],pkg('Front wides, side and rear surrounds','A',6),rows[4],rows[5]]);
  expect(rows[1].qty).toBe(2);
});
test('separate models and unresolved quantities stay separate',()=>{
  const r=[pkg('Front wides','A'),pkg('Side surrounds','B'),pkg('Rear surrounds','A',null)];
  expect(conciseSchedule(r)).toEqual(r);
});
test('a television project does not acquire projection, bass or height claims',()=>{
  const r=cinemaOverview({roomCards:[{label:'Display',value:'100" TV'}],systemCards:[],packageRows:[pkg('Centre','C',1)]},{});
  expect(r.facts).toEqual(['100" TV']);
  expect(r.notes.map(n=>n[0])).toEqual(['The picture','The sound']);
  expect(JSON.stringify(r.notes).includes('project')).toBe(false);
});
test('an empty brief gains no invented equipment or seating',()=>{
  expect(cinemaOverview({roomCards:[],systemCards:[],packageRows:[]},{})).toEqual({facts:[],notes:[],rows:[]});
});
test('seating and display come from the version being presented',()=>{
  const r=cinemaOverview({roomCards:[{label:'Display', value:'160" projection'}],systemCards:[{label:'System layout', value:'9.2.6'}],packageRows:rows},{room:{seating:{row_count:1},screen:{aspect_ratio:2.35}}});
  expect(r.facts).toEqual(['160" projection','9.2.6 sound','Single row of seating']);
  expect(r.notes.map(n=>n[0])).toEqual(['The picture','The sound','The bass']);
});
test('the frozen height layer uses its own six selected speakers, never the live room',()=>{
  expect(heightLayer(rows)).toEqual({model:'B',count:6});
  expect(heightLayer([rows[0]])).toEqual({model:null,count:0});
  expect(heightLayer([pkg('Overheads','C',null)])).toEqual({model:'C',count:null});
  const page=cinemaOverview({roomCards:[],systemCards:[],packageRows:rows},{room:{seating:{row_count:1}}});
  expect(page.notes[0][1].startsWith('Six overhead speakers')).toBe(true);
  expect(page.notes[1][1].startsWith('Two subwoofers at the rear')).toBe(true);
  expect(page.rows.length).toBe(4);
  expect(page.rows[0].role).toBe('Front left, centre and right');
});
const proposal={project_id:'p',version_id:'v',engineering_snapshot:{identity:{projectId:'p',versionId:'v',engineeringFingerprint:'eng:x'}}};
const identity=diagramIdentity(proposal);
const record={readState:'success',status:'published',version:{id:'v'},acknowledgement:{durably_published:true},publication:{engineering_fingerprint:'eng:x',report_snapshot:{report_project:{project_id:'p',version_id:'v'}}}};
test('uses only the matching frozen room',()=>{
  expect(matchesDiagram(identity,record)).toBe(true);
  expect(matchesDiagram(identity,{...record,version:{id:'other'}})).toBe(false);
  expect(matchesDiagram(identity,{...record,acknowledgement:{}})).toBe(false);
  expect(matchesDiagram(identity,{...record,publication:{...record.publication,engineering_fingerprint:'eng:old'}})).toBe(false);
  expect(matchesDiagram(identity,{...record,publication:{...record.publication,report_snapshot:{report_project:{project_id:'other',version_id:'v'}}}})).toBe(false);
});
test('never guesses a room for a comparison or when identity is missing or inconsistent',()=>{
  expect(diagramIdentity({...proposal,proposal_type:'comparison'})).toBe(null);
  expect(diagramIdentity({...proposal,version_id:'other'})).toBe(null);
  expect(diagramIdentity({...proposal,engineering_snapshot:{}})).toBe(null);
});
