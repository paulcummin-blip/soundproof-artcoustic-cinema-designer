import React from 'react';
import { act, create } from 'react-test-renderer';
import { beforeEach, afterEach, vi, expect, test } from 'vitest';
import SpeakerPlacement from '@/components/room/SpeakerPlacement';
import { useAnalysisSpeakers } from '@/components/hooks/useAnalysisSpeakers';
import { serializeProject } from '@/components/utils/serializeProject';

let app, assessment;
vi.mock('@/components/ui/input',()=>({Input:'input'}));
vi.mock('@/components/ui/button',()=>({Button:'button'}));
vi.mock('@/components/ui/label',()=>({Label:'label'}));
vi.mock('@/components/ui/RP22LabelledLevelPill',()=>({default:()=>null}));
vi.mock('@/components/AppStateProvider', () => ({useAppState: () => app}));
vi.mock('@/components/systemHealth/speakerRoleDiagnostics', () => ({recordMissingSpeakerRoles: vi.fn()}));
vi.mock('@/components/room/LCRPanel', () => ({default: () => null}));
vi.mock('@/components/room/UnifiedSurroundsConfig', () => ({default: () => null}));
vi.mock('@/components/room/OverheadChannelsPanel', () => ({default: () => null}));
vi.mock('@/components/speakers/SurroundSplStrip', () => ({default: () => null}));
vi.mock('@/components/ui/CollapsiblePanel', () => ({CollapsiblePanel: 'section'}));
vi.mock('@/components/ui/switch', () => ({Switch: 'toggle'}));
vi.mock('@/components/ui/select', () => ({Select: 'choice',SelectContent:'options',SelectTrigger:'div',SelectItem:'item',SelectValue:'text'}));
vi.mock('@/components/state/speakerSelectionStore', () => ({useSpeakerSelection:()=>({})}));
const dimensions = {width:3.41,length:7.07,height:2.95};
const seatingPositions = [2.55,4.35].flatMap((y,row)=>[1.105,1.705,2.305].map((x,col)=>({
  id:'seat-r'+(row+1)+'-c'+(col+1),x,y,z:row?1.4:1.2,rowNumber:row+1,priority:'primary'
})));
const pairModel='sl-evolve-1-1';
const initial=[
  ['FL',.443,.051,1.374],['FC',1.705,.051,1.374],['FR',2.967,.051,1.374],
  ['SL',.046,4.63619,1.36],['SR',3.364,4.63619,1.36],
  ['SBL',.275,7.024,1.36],['SBR',3.135,7.024,1.36],
  ['TML',.8525,3.535,2.8],['TMR',2.5575,3.535,2.8]
].map(([role,x,y,z])=>({role,id:role+'-1',position:{x,y,z},model:role.startsWith('F')?'evolve-2-1':role.startsWith('T')?'architect-2-1':pairModel}));
function Fixture({mode='rears',speakers=initial,disabled=false}){
  const [speakerSystem,setSpeakerSystem]=React.useState({placedSpeakers:speakers});
  const [sevenBedLayoutType,setSevenBedLayoutType]=React.useState(mode);
  const [dolbyLayout,setDolbyConfig]=React.useState('7.1.2');
  app={isHydrated:true,speakerSystem,setSpeakerSystem,seatingPositions,globalSurroundModel:pairModel,
    sevenBedLayoutType,setSevenBedLayoutType,dolbyLayout,setDolbyConfig,overheadGlobalModel:'architect-2-1'};
  assessment=useAnalysisSpeakers({...app,placedSpeakers:speakerSystem.placedSpeakers,dolbyPreset:dolbyLayout});
  return React.createElement(SpeakerPlacement,{dimensions,disabled,sevenBedLayoutType,onSevenBedLayoutTypeChange:setSevenBedLayoutType,dolbyPreset:dolbyLayout,onDolbyPresetChange:setDolbyConfig});
}
let tree;
function mount(props={}) { act(()=>{tree=create(React.createElement(Fixture,props))}) }
const toggle=(primary,value)=>act(()=>tree.root.findAllByType('toggle').find(n=>primary?n.props.id==='seven-bed-switch':!n.props.id).props.onCheckedChange(value));
const layout=v=>act(()=>tree.root.findAllByType('choice')[0].props.onValueChange(v));
const roles=list=>list.filter(x=>x.model).map(x=>x.role).sort();
const save=()=>JSON.parse(JSON.stringify(serializeProject({placedSpeakers:app.speakerSystem.placedSpeakers,sevenBedLayoutType:app.sevenBedLayoutType,dolbyLayout:app.dolbyLayout})));
function check(pair){
  const expected=['FL','FC','FR','SL','SR','TML','TMR',...pair].sort();
  const saved=save();
  expect(saved.dolby_config).toBe(app.dolbyLayout);
  expect(roles(saved.selected_speakers)).toEqual(expected);
  expect(roles(assessment)).toEqual(expected);
  for(const s of assessment.filter(s=>pair.includes(s.role))){
    expect(s.model).toBe(pairModel);
    expect(s.position.x).toBeGreaterThan(0);
    expect(s.position.x).toBeLessThan(dimensions.width);
    expect(s.position.y).toBeGreaterThan(s.role.startsWith('SB')?4.63619:.051);
    expect(s.position.y).toBeLessThan(s.role.startsWith('SB')?7.07:4.63619);
  }
}
beforeEach(()=>{vi.useFakeTimers();vi.stubGlobal('window',new EventTarget())});
afterEach(()=>{act(()=>tree?.unmount());vi.useRealTimers();vi.unstubAllGlobals()});
for (const primary of [true,false]) test((primary?'main':'surround')+' switch, saved channels and RP22',()=>{
  mount();check(['SBL','SBR']);toggle(primary,true);
  expect(save().seven_bed_layout_type).toBe('wides');check(['LW','RW']);
  toggle(primary,false);check(['SBL','SBR']);
});
test('5 to 7 to 9, return to 5 with overheads preserved',()=>{
  mount();layout('5.1.2');check([]);layout('7.1.2');check(['SBL','SBR']);
  layout('9.1.2');check(['SBL','SBR','LW','RW']);layout('5.1.2');check([]);
});

test('opening is passive, explicit repair saves the chosen pair, readback agrees',()=>{
  mount({mode:'wides'});
  expect(roles(save().selected_speakers)).toEqual(roles(initial));
  const repair=tree.root.findByProps({role:'alert'}).findByType('button');
  act(()=>repair.props.onClick());
  check(['LW','RW']);
  const stored=save();
  console.log('7-bed fixture',JSON.stringify(stored.selected_speakers.filter(s=>['LW','RW'].includes(s.role)).map(s=>s.position)));
  expect(tree.root.findAllByProps({role:'alert'})).toHaveLength(0);
  act(()=>tree.unmount());mount({mode:stored.seven_bed_layout_type,speakers:stored.selected_speakers});
  check(['LW','RW']);
  const existing=save().selected_speakers;
  for (const s of initial.filter(s=>!s.role.startsWith('SB'))) expect(existing.find(x=>x.role===s.role).position).toEqual(s.position);
});
test('disabled layout cannot repair or switch',()=>{
  mount({mode:'wides', disabled:true});
  expect(tree.root.findByProps({role:'alert'}).findAllByType('button')).toHaveLength(0);
  expect(tree.root.findByProps({id:'seven-bed-switch'}).props.disabled).toBe(true);
  toggle(true,false); expect(app.sevenBedLayoutType).toBe('wides');
});
test('with wides selected, nine adds the rear pair and seven removes only the rears',()=>{
  mount();toggle(true,true);layout('9.1.2');check(['LW','RW','SBL','SBR']);
  layout('7.1.2');check(['LW','RW']);layout('5.1.2');check([]);
});
test('an explicit height change adds only required overheads while switching beds',()=>{
  mount(); toggle(true,true);
  for (const [preset,expected] of [['5.1.4',['TFL','TFR','TRL','TRR']], ['7.1.6',['TFL','TFR','TML','TMR','TRL','TRR']], ['7.1',[]], ['7.1.2',['TML','TMR']]]) {
    layout(preset);
    const stored=save().selected_speakers;
    const heights=stored.filter(s=>s.role.startsWith('T'));
    expect(roles(heights)).toEqual(expected);
    expect(heights.every(s=>s.model==='architect-2-1' && s.position.z>2 && s.position.z<dimensions.height)).toBe(true);
    expect(roles(assessment)).toEqual(roles(stored));
    expect(roles(stored.filter(s=>['SBL','SBR','LW','RW'].includes(s.role)))).toEqual(preset.startsWith('7')?['LW','RW']:[]);
  }
});
test('an inconsistent saved 7-bed can also change directly to 5 or 9',()=>{
  mount({mode:'wides'});
  layout('5.1.2');check([]);
  act(()=>tree.unmount());mount({mode:'wides'});
  layout('9.1.2');check(['LW','RW','SBL','SBR']);
});
test('an explicit change keeps a retained manually placed overhead',()=>{
  const speakers=structuredClone(initial);
  const user=speakers.find(s=>s.role==='TML');
  user.positionSource='user';user.position.z=2.62;user.position.x+=.15;
  mount({speakers});layout('7.1.6');
  expect(save().selected_speakers.find(s=>s.role==='TML').position).toEqual(user.position);
});
