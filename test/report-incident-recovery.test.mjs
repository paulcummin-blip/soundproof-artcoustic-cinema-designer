import test from 'node:test';
import assert from 'node:assert/strict';
import {browserErrorContext, instrumentClientExperience, setExperienceContext} from '../src/components/systemHealth/clientExperienceMonitor.js';
import {normalizeFailureMechanism as classify, computeNotificationGroupKey as key} from '../base44/shared/systemHealth/notificationGroupKey.js';
import {buildEmailDescription} from '../base44/shared/systemHealth/incidentEmailBuilder.js';
import {recoveryOf, failureSignature, attentionOf} from '../base44/shared/guardian/patterns.js';
import * as THREE from 'three';
import {buildRoomShell, buildSpeakerMesh} from '../src/components/room/isometric/buildSceneMeshes.js';
import {drawReportScene} from '../src/components/report/isometric/softwareReportRenderer.js';
import {computeReportIsometricCamera} from '../src/components/report/isometric/reportIsometricFraming.js';

test('software report fallback draws the real room and responds to a speaker',()=>{
const scene=new THREE.Scene();scene.background=new THREE.Color(0xf8f8f7);scene.add(new THREE.AmbientLight(0xffffff,0.7));const light=new THREE.DirectionalLight(0xffffff,0.55);light.position.set(6,10,8);scene.add(light);
const group=buildRoomShell({widthM:5,lengthM:8,heightM:3});scene.add(group);
const p=computeReportIsometricCamera(new THREE.Box3().setFromObject(group),.75);
const cam=new THREE.OrthographicCamera(p.left,p.right,p.top,p.bottom,p.near,p.far);cam.position.copy(p.position);cam.lookAt(p.target);
const image=()=>{const a=new Uint8ClampedArray(1200*1600*4);drawReportScene(scene,cam,1200,1600,a);return a};
const a=image();group.add(buildSpeakerMesh({widthM:.4,heightM:.8,depthM:.2,x:2,y:1,z:2,yawDeg:0}));
const b=image();
assert.ok(new Set(new Uint32Array(a.buffer)).size>5);
assert.ok(a.reduce((n,v,i)=>n+(v!==b[i]),0)>500);
});
test('recent activity is bounded to the page and user and omits arguments and URLs',async()=>{
 const scope={userId:'u',pagePath:'/Projects'};
 setExperienceContext(scope);
 const client=instrumentClientExperience({functions:{},entities:{Project:{filter:async()=>[]}}});
 await client.entities.Project.filter({text:'private words'});
 const original=globalThis.location;
 try {
  globalThis.location={origin:'https://private.invalid'};
  const event={filename:'https://private.invalid/assets/index-2.js?token=secret',lineno:19,colno:7};
  const detail=browserErrorContext(event,scope);
  assert.match(detail,/index-2.js.*lineno 19.*colno 7.*Project.filter returned/);
  assert.doesNotMatch(detail,/private|secret|token|https/);
  assert.doesNotMatch(browserErrorContext(null,{...scope,userId:'another'}),/filter/);
  assert.doesNotMatch(browserErrorContext(null,{...scope,pagePath:'Other'}),/filter/);
  assert.doesNotMatch(browserErrorContext(null,scope,Date.now()+31000),/filter/);
  assert.doesNotMatch(browserErrorContext({filename:'https://other.invalid/private.js'},scope),/private/);
 } finally { if(original===undefined)delete globalThis.location;else globalThis.location=original;setExperienceContext({}); }
});
const missing={operation:'data:ReportSnapshot.update',error_code:'DATA_REQUEST_FAILED',detail:'Network Error'};
test('an ambiguous save stays distinct from reads, server errors, and other accounts',()=>{
 const m=classify(missing);
 assert.notEqual(m,classify({...missing,operation:'data:Project.filter'}));
 assert.notEqual(m,classify({...missing,http_status:503}));
 assert.equal(classify({...missing,http_status:429}),'DATA_RATE_LIMIT_429');
 assert.match(buildEmailDescription({failure_mechanism:m}),/unconfirmed/);
 const k=(runtime_environment,account_id)=>key({failure_mechanism:m,runtime_environment,account_id});
 assert.notEqual(k('preview','a'),k('production','a'));
 assert.notEqual(k('production','a'),k('production','b'));
});
test('separate validation reasons and browser routes, ignore query and volatile activity',()=>{
 const reject=validation_codes=>classify({error_code:'DRAFT_REJECTED',validation_codes});
 assert.notEqual(reject(['invented_benefit']),reject(['missing_claim_id']));
 assert.match(buildEmailDescription({failure_mechanism:reject(['invented_benefit'])}),/unsupported benefit/);
 const browser=page_path=>classify({error_code:'UNHANDLED_REJECTION',page_path});
 assert.equal(browser('/Projects?secret=1'),browser('/Projects'));
 assert.notEqual(browser('/Projects'),browser('/ProposalCentre'));
 const signature=s=>failureSignature({operation:'browser',error_detail:'Script error. [Browser context · '+s+']'},'unknown');
 assert.equal(signature('online'),signature('offline'));
});
test('only a subsequent completed export for this account, environment and design is recovery evidence',()=>{
 const occ={...missing,account_id:'a',version_id:'v',project_id:'p',runtime_environment:'production',timestamp:'2026-12-27T10:00:00Z',page_path:'/RP22ClientReport'};
 const op={...occ,operation_type:'report_export',started_at:'2026-12-27T10:01:00Z',state:'completed'};
 const check=patch=>recoveryOf(occ,{operations:[{...op,...patch}]});
 assert.equal(check({}),'recovered');
 for(const patch of [{version_id:null},{version_id:'other'},{account_id:'b'},{project_id:'q'},{runtime_environment:'preview'},{runtime_environment:null},{state:'failed'},{operation_type:'proposal_generation'},{started_at:occ.timestamp}])
  assert.equal(check(patch),'not_established');
 assert.equal(attentionOf({impact:'interrupted',recovery:check({state:'failed'})}),'action');
 assert.equal(attentionOf({impact:'interrupted',recovery:check({})}),'none');
 assert.equal(attentionOf({impact:'preview_only',recovery:'still_failing'}),'none');
});