import { test } from 'vitest';
import assert from 'node:assert/strict';
import React from 'react';
import {bassInputAdapter} from '../src/components/utils/subwooferInstanceMigration.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { TechnicalDesignSettings } from '../src/components/report/technical/TechnicalInstalledCalibration.jsx';
import { formatP19Deviation, formatP20Deviation, levelP19_lfResponse } from '../src/components/utils/rp22/levels.jsx';
import { formatBassParameterValue } from '../src/components/room/bass/bassParameterValueFormatter.js';
import { readReportParameter } from '../src/components/report/reportParameterEvidence.js';

const project = { project_id:'p', version_id:'v', room_width:4.5, room_length:6,
  spl_config:{crossover:{"frequencyHz":200,"speakerHpSlopeDbPerOct":24,"subwooferLpSlopeDbPerOct":24,"linkFrequencies":true,"subwooferFrequencyHz":200}},
  subwooferInstances:[{"enabled":true,"model":"sub3-12","position":{"x":0.9,"y":0.1375},"delayMs":0,"gainDb":0,"polarity":1,"phaseControlDeg":20},{"enabled":true,"model":"sub3-12","position":{"x":2.587,"y":5.8625},"delayMs":2.25,"gainDb":-1.5,"polarity":1,"phaseControlDeg":45},{"enabled":false,"model":"sub3-12","position":{"x":0.9,"y":0.1275},"delayMs":0,"gainDb":0,"polarity":1},{"enabled":false,"model":"sub3-12","position":{"x":2.25,"y":5.8725},"delayMs":0,"gainDb":0,"polarity":1}]
};
const page = (data, projectId='p',versionId='v', evidenceOnly=false) => renderToStaticMarkup(React.createElement(TechnicalDesignSettings, {
  projectId,versionId,evidenceOnly,publication:{report_snapshot:{report_project:data}},subwooferInstances:[{gainDb:40}],
}));
test('Family uses the frozen two active subwoofers, design crossover and independent phase values in report and print',()=>{
  const marker=page(project,'p','v',true);
  assert.match(marker,/data-active-cabinets="2"/);
  assert.doesNotMatch(marker,/report-page-block|<table|Saved subwoofer/);
  const html=page(project);
  for(const text of ['saved-dsp','Saved subwoofer DSP settings','Modelled design','Commissioning measurements','2.25 ms','-1.5 dB','20°','45°','Speaker high-pass 200 Hz, 24 dB/oct','Subwoofer low-pass 200 Hz, 24 dB/oct','2587 / 5863']) assert.ok(html.includes(text),text);
  assert.equal((html.match(/<tr /g)||[]).length,3);
  assert.doesNotMatch(html,/40 dB|Installed Subwoofer Calibration/);
  assert.equal(readFileSync('src/pages/RP22Report.jsx','utf8').split('<TechnicalDesignSettings publication={reportAuthority.publication} evidenceOnly').length,3);
});
test('Reference precision, polarity and missing settings do not become defaults or measurements',()=>{
 const clone=structuredClone(project);
 Object.assign(clone.subwooferInstances[1],{delayMs:3.75,phaseControlDeg:135,polarity:-1});
 delete clone.subwooferInstances[0].phaseControlDeg;
 clone.spl_config.crossover={frequencyHz:80,linkFrequencies:false,subwooferFrequencyHz:90};
 const html=page(clone);
 for(const text of ['3.75 ms','135°','Inverted','80 Hz','90 Hz','>—<']) assert.ok(html.includes(text),text);
 assert.doesNotMatch(html,/3.8 ms|24 dB\/oct|>0°</);
});
test('no live fallback for missing or wrong report identity',()=>{
 for(const html of [page(null),page(project,'other'),page(project,'p','other'),page({...project,subwooferInstances:null})]) assert.equal(html,'');
});
test('P19 sub-decibel results are bounded even on older saved ±0 dB labels. No regrade or P20 change',()=>{
 for(const value of [0,.1,.9904,.9999]){
  const saved={roomResultsByParameter:{19:{formatted:'±0 dB',value,level:'L4'}}};
  assert.equal(readReportParameter(saved,19).value,'<1 dB');
  assert.equal(saved.roomResultsByParameter[19].formatted,'±0 dB');
  assert.equal(formatP19Deviation(value),'<1 dB');
  assert.equal(formatBassParameterValue('p19',value),'<1 dB');
  assert.equal(levelP19_lfResponse(value).level,'L4');
  assert.equal(formatP20Deviation(value),'±0 dB');
 }
 assert.equal(formatP19Deviation(null),'—');
 assert.equal(formatP19Deviation(1.99),'±1 dB');
});

test('Family fractional settings are rounded only at print time',()=>{
 const copy=structuredClone(project);
 Object.assign(copy.subwooferInstances[1],{delayMs:2.2877770966546684,gainDb:1.50000001,phaseControlDeg:10.000001});
 Object.assign(copy.spl_config.crossover,{frequencyHz:80.00000001,speakerHpSlopeDbPerOct:12.00000001});
 const raw=JSON.stringify(copy);
 const html=page(copy);
 for(const s of ['2.29 ms','+1.5 dB','10°','80 Hz, 12 dB/oct','0 ms']) assert.ok(html.includes(s),s);
 assert.doesNotMatch(html,/2\.28777|1\.500000|10\.000001|80\.00000|12\.00000/);
 assert.equal(JSON.stringify(copy),raw);
});

test('SEAT-16C report includes only individual effective delay evidence matching the frozen publication',()=>{
  const data=structuredClone(project);
  data.subwooferInstances=data.subwooferInstances.filter(i=>i.enabled).map((i,n)=>({...i,id:'qa-'+n,bottomHeightM:.1,orientation:'vertical'}));
  const fp='verified-bass';
  const inputs=bassInputAdapter(data.subwooferInstances);
  const sourceLayout={count:2,positions:inputs.map((i,n)=>({id:i.id,x:i.x,y:i.y,z:i.z,modelKey:i.model,delayMs:n?2.25:1.25}))};
  const bassAuthority={authoritative:true,currentFingerprint:fp,contract:{job:{resultFingerprint:fp},roomResponse:{sourceLayout}}};
  const render=(fingerprint)=>renderToStaticMarkup(React.createElement(TechnicalDesignSettings,{projectId:'p',versionId:'v',evidenceOnly:true,bassAuthority,
    publication:{provenance:{bass_fingerprint:fingerprint},report_snapshot:{report_project:data}}}));
  const html=render(fp);
  for(const text of ['Subwoofer delay alignment','1.25','42.9','2.25','77.2','independent delay for every subwoofer','verified-subwoofer-delays']) assert.ok(html.includes(text),text);
  assert.doesNotMatch(render('stale'),/Subwoofer delay alignment/);
});
