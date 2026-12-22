import {test} from 'node:test';
import assert from 'node:assert/strict';
import {option, EVIDENCE_AT} from './fixtures/proposalEvidenceFixtures.mjs';
import {buildProposalEvidence} from '../base44/shared/proposalEvidence/proposalEvidenceBuilder.js';
import {runReportDesignIntent} from '../base44/shared/reportDesignIntent/reportDesignIntentRunner.js';
import {validateReportExportIntegrity} from '../src/components/report/reportExportIntegrity.js';
import {buildReportBassGraphs} from '../src/components/report/technical/bassResponseGraphAuthority.js';

const versions=[option('a',{values:{14:'124.33 dBC against 115 dBC, 9.33 dB'}})];
const pack=buildProposalEvidence({versions,generatedAt:EVIDENCE_AT});
const clean='The loudspeakers behind the screen keep dialogue centred on the action. The subwoofers work together to give action scenes impact across the seating area.';
const rejected=' Bass adds physical weight, with predicted capability of 124.33 dBC against the selected 115 dBC target, a margin of 9.33 dB.';
function draft(text){
  return JSON.stringify({contract_version:2,pack_fingerprint:pack.pack_fingerprint,sections:[
    {section:'decision_summary',text,claim_ids:['claim_p14_supporting_result_01']},
    ...['spatial_resolution','dynamic_range','timbre_matching','system_products','subwoofer_system']
      .map(section=>({section,text:'',claim_ids:[]}))]});
}
for (const [label,second,ok] of [['removal',clean,true],['repeat',clean+rejected,false],['invented output',clean+' This achieves 199 dBC.',false]]) {
  test('One bounded P14 correction – '+label,async()=>{
    const prompts=[];
    const result=await runReportDesignIntent({flag:{enabled:true},versionIds:['a'],now:EVIDENCE_AT,
      readEvidence:async()=>versions,sourceFingerprints:{engineeringFingerprint:'eng-1',calculationFingerprint:'calc-1',seatPriorityFingerprint:'seat-1'},
      invokeLLM:async req=>{prompts.push(req.prompt);return draft(prompts.length===1?clean+rejected:second)}});
    assert.equal(prompts.length,2);
    assert.match(prompts[0],/In all six sections leave P14/);
    assert.match(prompts[1],/Remove the P14/);
    assert.equal(result.ok,ok);
    if(ok) assert.equal(result.record.text,clean);
  });
}
test('Five post-EQ seats, including coincident traces, without raw graphs',()=>{
  const seats=[1,2,3,4,5].map(i=>({id:'seat-r1-c'+i,isPrimary:i===2||i===4}));
  const curve=spl=>Array.from({length:360},(_,i)=>({frequency:15+i*185/359,spl}));
  const gp={correctionCurve:[],postEqRspCurve:curve(100),productionHouseCurveTarget:curve(101),
    postEqPerSeatCurves:seats.map((s,i)=>({seatId:s.id,responseData:curve(100+Math.abs(i-2))}))};
  const contract={graphPayload:gp};
  const graphs=buildReportBassGraphs({contract,authoritative:true,seats,roomDims:{widthM:8,heightM:3,lengthM:10}});
  const gate=()=>validateReportExportIntegrity({publication:{report_snapshot:{report_project:{seating_positions:seats}}},
    completedBassAuthority:{contract,authoritative:true,authorityStatus:'AUTHORITATIVE'},p19Graph:graphs.p19}).categories;
  assert.equal(graphs.primary.plottedSeatCount,5);
  assert.deepEqual(graphs.primary.series.flatMap(s=>s.ids||[]).sort(),seats.map(s=>s.id));
  assert.ok(graphs.primary.series.every(s=>['post-eq','house-curve'].includes(s.kind)));
  assert.ok(gate().bassGraphs && gate().p19Graph);
  const last=gp.postEqPerSeatCurves.pop();
  assert.equal(gate().bassGraphs,false);
  gp.postEqPerSeatCurves.push(last);
  last.responseData[10].spl=NaN;
  assert.equal(gate().bassGraphs,false);
  last.responseData[10].spl=102;
  gp.productionHouseCurveTarget=[];
  assert.equal(gate().bassGraphs,false);
  graphs.p19.series=graphs.p19.series.filter(s=>s.kind==='house-curve');
  assert.equal(gate().p19Graph,false);
});

import {seatScopes} from './fixtures/proposalEvidenceFixtures.mjs';
const broad = ' Excellent bass consistency across the seating area.';
const narrow = ' Excellent bass consistency across the primary seats.';
for (const [label,second,ok] of [['narrow',narrow,true],['repeat',broad,false],['new unsupported figure',' This achieves 199 dBC.',false]]) {
  test('Five Level 4 seats, primary citation only – '+label,async()=>{
    const group={p20:'L4'};
    const evidence=[option('a',{levels:{20:'L4'},seatScopes:seatScopes({primary:group,secondary:group,all:group,primarySeats:3,secondarySeats:2})})];
    const frozen=JSON.stringify(evidence);
    const pack=buildProposalEvidence({versions:evidence,generatedAt:EVIDENCE_AT});
    const prompts=[];
    const result=await runReportDesignIntent({flag:{enabled:true},versionIds:['a'],now:EVIDENCE_AT,
      readEvidence:async()=>evidence,sourceFingerprints:{engineeringFingerprint:'eng-1',calculationFingerprint:'calc-1',seatPriorityFingerprint:'seat-1'},
      invokeLLM:async req=>{
        prompts.push(req.prompt);
        const output=JSON.parse(draft(clean+(prompts.length===1?broad:second)));
        output.pack_fingerprint=pack.pack_fingerprint;
        output.sections[0].claim_ids=['claim_p20_primary_consistency_01'];
        return JSON.stringify(output);
      }});
    assert.equal(prompts.length,2,JSON.stringify(result.validation_errors));
    assert.match(prompts[1],/unsupported whole-area/);
    assert.equal(result.ok,ok,JSON.stringify(result.validation_errors));
    assert.equal(result.text,ok?clean+second:null);
    assert.equal(JSON.stringify(evidence),frozen);
  });
}

import {writingReceipt,verifiedWritingFallback,canIssueDeterministicSummary} from '../src/components/report/projectReport/reportWritingRecovery.js';
test('A refused draft can only release the current deterministic summary',()=>{
  const data={ok:false,reason:'validation_failed',fallback:'deterministic',snapshot_id:'s',engineering_fingerprint:'eng'};
  const snapshot={id:'s',generated_at:'g',source_fingerprints:{engineeringFingerprint:'eng'}};
  const receipt=writingReceipt(data);
  const fp=verifiedWritingFallback(receipt,snapshot,'g');
  const page={intentSource:'deterministic',printData:{type:'design-summary',summaryOpening:clean}};
  assert.equal(canIssueDeterministicSummary(page,fp,'eng'),true);
  for(const reason of ['provider_failed','report_evidence_unavailable','writer_flag_off','context_changed',null])
    assert.equal(writingReceipt({...data,reason}),null);
  for(const bad of [null,{...snapshot,id:'other'},{...snapshot,generated_at:'old'},{...snapshot,source_fingerprints:{}},
    {...snapshot,source_fingerprints:{engineeringFingerprint:'other'}},{...snapshot,payload:{design_intent:{status:'accepted'}}}])
    assert.equal(verifiedWritingFallback(receipt,bad,'g'),null);
  assert.equal(canIssueDeterministicSummary(page,fp,'new'),false);
  assert.equal(canIssueDeterministicSummary(page,null,null),false);
  assert.equal(canIssueDeterministicSummary({...page,intentSource:'astra'},fp,'eng'),false);
  assert.equal(canIssueDeterministicSummary({...page,printData:{type:'design-summary',summaryOpening:' '}},fp,'eng'),false);
});
