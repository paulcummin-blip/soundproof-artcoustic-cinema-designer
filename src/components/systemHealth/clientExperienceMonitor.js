/* global __SOUND_PROOF_BUILD_ID__ */
import { isPilotMonitoringDeferred } from "../state/pilotRequestCoordination.js";
import { isAccountMonitoringDeferred } from "../../lib/authRecovery.js";
import { hasRateLimit } from "../../lib/rateLimitCoordination.js";

export const shouldDeferMonitoring = () => isPilotMonitoringDeferred() || isAccountMonitoringDeferred();
import {safeDiagnostic,safeRoute,requestFailureWarrantsAlert} from './clientIncidentPolicy.js';
export const frontendBuildId = typeof __SOUND_PROOF_BUILD_ID__ === 'string' ? __SOUND_PROOF_BUILD_ID__ : null;
let transport=null, context={}, queue=[], sending=false, timer=null;
const recent=new Map();
const handledErrors=new WeakSet();
const handledMessages=new Map();
const storageKey='soundproof-pending-ux-incidents-v1';
const browser=()=>typeof window!=='undefined';
function persist(){try{if(browser())sessionStorage.setItem(storageKey,JSON.stringify(queue.slice(-20)));}catch{}}
export function setExperienceContext(value){context={...value};}
export function getExperienceContext(){
 if(!browser())return {...context};
 const pagePath=location.pathname;
 const scoped=/^\/(RoomDesigner|RP22Report|RP22ClientReport|DesignReview|ProjectProposalAssets|ProposalCentre|ProposalEditor|proposal)(\/|$)/.test(pagePath);
 const params=new URLSearchParams(location.search);
 const projectId=scoped?(params.get('project')||params.get('projectId')||(context.pagePath===pagePath?context.projectId:null)):null;
 const versionId=scoped?(params.get('version')||params.get('versionId')||(projectId===context.projectId?context.versionId:null)):null;
 return {...context,pagePath,projectId,versionId};
}
export function configureExperienceTransport(invoke){
 transport=invoke;
 try{if(browser())queue=JSON.parse(sessionStorage.getItem(storageKey)||'[]').filter(x=>Date.now()-x.at<86400000).slice(-20);}catch{queue=[];}
 if(browser() && !timer){window.addEventListener('online',flushExperienceIncidents);timer=setInterval(flushExperienceIncidents,30000);}
 void flushExperienceIncidents();
}
export async function flushExperienceIncidents(){
 if(sending||!transport||!queue.length||shouldDeferMonitoring()||(browser()&&navigator.onLine===false))return;
 sending=true;
 try{
  const item=queue[0];
  if(item.userId&&context.userId&&item.userId!==context.userId){queue.shift();persist();return;}
  const response=await transport(item.payload.report_type ? 'recordReportReadinessIncident' : 'recordClientExperienceIncident',item.payload);
  if(response?.data?.recorded || response?.recorded || response?.data?.reason==='no_saved_assessment' || response?.reason==='no_saved_assessment'){queue.shift();persist();}
 }catch(e){if([400,403].includes(e?.response?.status)){queue.shift();persist();}}
 finally{sending=false;}
}
function extractHttpStatus(error,detail,explicit){
  if(explicit)return explicit;
  if(error){const s=Number(error?.response?.status||error?.status||0);if(s)return s;}
  if(detail){const m=String(detail).match(/HTTP status: (\d+)/);if(m)return Number(m[1]);}
  return null;
}
export function reportClientFailure({code,operation='application',error,detail,stack,http_status,...scope}={}){
  try{
   if(error && typeof error === "object") {handledErrors.add(error);if(error.message)handledMessages.set(error.message,Date.now());}
   if(handledMessages.size>100)handledMessages.delete(handledMessages.keys().next().value);
   if (hasRateLimit(error)) return;
   const current={...getExperienceContext(),...scope};
   const status=extractHttpStatus(error,detail,http_status);
   const payload={runtime_environment:browser() && /preview|sandbox|localhost/.test(location.hostname)?"preview":"deployed",error_code:code,operation,report_type:scope.reportType || null,test_run_id:scope.testRunId || null,project_id:current.projectId||null,version_id:current.versionId||null,
    document_kind:scope.documentKind || null,operation_id:scope.documentOperationId || null,asset_record_created:scope.assetRecordCreated === true,classification:scope.failureClassification || null,
    correlation_id: /^[a-zA-Z0-9-]{8,100}$/.test(String(scope.correlationId || '')) ? scope.correlationId : null,
    page_path:safeRoute(current.pagePath || (browser()?location.pathname:'/')),
    error_detail:safeDiagnostic(detail || error?.message || error?.name || ''),
    component_stack:safeDiagnostic(stack || error?.stack || '',1800),
    http_status:status,frontend_build_id:frontendBuildId};
  const key=[payload.error_code,payload.operation,payload.report_type,payload.project_id,payload.version_id,payload.page_path].join('::');
  if(Date.now()-(recent.get(key)||0)<300000)return;
  recent.set(key,Date.now());if(recent.size>200)recent.delete(recent.keys().next().value);
  queue.push({payload,at:Date.now(),userId:context.userId||null});queue=queue.slice(-20);persist();void flushExperienceIncidents();
 }catch{/* Monitoring must never break the user's action. */}
}
export const MONITOR_START_DELAY_MS=15000;
// Upper bound on how long an optional lookup may be awaited before it is abandoned.
export const OPTIONAL_REQUEST_TIMEOUT_MS=30000;
const newOperationId=()=>typeof crypto!=='undefined' && crypto.randomUUID ? crypto.randomUUID() : `ux-${Date.now()}-${Math.random().toString(36).slice(2)}`;
// Optional background lookups (e.g. the Dealer Page link). Bounded lifetime, one terminal
// outcome (completed / cancelled / timed out / failed), and a late response is ignored.
// The SDK cannot abort a function call in flight, so cancellation stops waiting and discards
// any late result; it never alters server state. Never rejects.
function invokeOptional(target,name,data,{timeoutMs=OPTIONAL_REQUEST_TIMEOUT_MS,signal,monitorAfterMs=MONITOR_START_DELAY_MS}={}){
 return new Promise(resolve=>{
  if(signal?.aborted){resolve({status:'cancelled'});return;}
  const operation=`function:${name}`,scope=getExperienceContext(),operationId=newOperationId();
  let monitorStart=null,settled=false,slow=null,deadline=null;
  const onAbort=()=>settle({status:'cancelled'},'cancel');
  const send=(action,extra)=>transport('manageMonitoredOperation',{action,operation_id:operationId,...extra});
  // The incident is created once: by the monitored record when one exists, otherwise by the ordinary failure report.
  const record=(action,extra,failure)=>{
   if(monitorStart)void monitorStart.then(r=>r?.data?.recorded?send(action,extra):(failure&&reportClientFailure(failure))).catch(()=>{if(failure)reportClientFailure(failure);});
   else if(failure)reportClientFailure(failure);
  };
  function settle(result,action,extra,failure){
   if(settled)return;settled=true;clearTimeout(slow);clearTimeout(deadline);signal?.removeEventListener('abort',onAbort);
   record(action,extra,failure);resolve(result);
  }
  signal?.addEventListener('abort',onAbort,{once:true});
  slow=setTimeout(()=>{if(!settled&&transport&&!shouldDeferMonitoring())monitorStart=transport('manageMonitoredOperation',{action:'start',operation_id:operationId,operation_type:'client_request',project_id:scope.projectId||null,version_id:scope.versionId||null,initial_stage:operation}).catch(()=>null);},monitorAfterMs);
  deadline=setTimeout(()=>{
   const seconds=Math.round(timeoutMs/1000),detail=`Optional request abandoned after ${seconds} seconds.`;
   settle({status:'timed_out'},'fail',{error_code:'OPTIONAL_REQUEST_TIMED_OUT',diagnostic_summary:detail},{code:'DATA_REQUEST_STALLED',operation,...scope,detail});
  },timeoutMs);
  let call;try{call=Promise.resolve(target.invoke(name,data));}catch(error){call=Promise.reject(error);}
  call.then(response=>settle({status:'completed',response},'complete'),error=>{
   if(settled)return;
   if(!requestFailureWarrantsAlert(error))return settle({status:'failed',error},'complete');
   const status=Number(error?.response?.status||error?.status||0)||null;
   const detail=`Request failed. HTTP status: ${status||'unavailable'}. ${safeDiagnostic(error?.message,300)}`;
   settle({status:'failed',error},'fail',{error_code:'DATA_REQUEST_FAILED',diagnostic_summary:detail},{code:'DATA_REQUEST_FAILED',operation,...scope,error,http_status:status,detail});
  });
 });
}
const excluded=/^(getAccountAccessContext|recordAccountAccess|recordAccessJourney|recordClientExperienceIncident|recordReportReadinessIncident|manageMonitoredOperation|manageSystemHealthConfig|manageSystemHealthIncident|generateProposal)$/;
// Only the two read-only display refreshes may use this channel. No request
// data is accepted. Initial, retry and post-action reads use ordinary invoke.
async function invokeDisplayPoll(target, name, retry) {
  if (!['getProfessionalProjectCapacity', 'getEffectivePromotion'].includes(name))
    throw new Error('Unsupported display poll');
  const scope = getExperienceContext();
  const ordinary = 'function:' + name;
  const scheduled = 'poll:' + name;
  let timer;
  try {
    return await Promise.race([
      target.invoke(name, {}),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('Display refresh timed out'), { pollTimeout: true })), 120000);
      })
    ]);
  } catch (error) {
    const status = Number(error?.response?.status || error?.status || 0);
    const timeout = error?.pollTimeout === true;
    const transportFailure = !status && (error?.code === 'ERR_NETWORK' || error?.message === 'Network Error');
    const quiet = !retry && scope.pagePath === '/Projects' && !scope.projectId && !scope.versionId &&
      (transportFailure || (timeout && browser() && document.visibilityState === 'hidden'));
    reportClientFailure({
      ...scope, operation: quiet ? scheduled : ordinary,
      code: timeout ? 'DATA_REQUEST_STALLED' : 'DATA_REQUEST_FAILED',
      http_status: status || null,
      detail: quiet ? (timeout ? 'Scheduled display refresh stalled while hidden.' : 'Scheduled display refresh lost its network response.')
        : 'Display refresh failed. HTTP status: ' + (status || 'unavailable') + '. ' + safeDiagnostic(error?.message, 200)
    });
    if (quiet) throw Object.assign(new Error('Scheduled read interrupted'), { quietPoll: true });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// A recent operation is context only. Never collect arguments, response data or URLs.
let recentActivity = null;
function observeActivity(operation, scope, state) {
 if (!/^(?:function:[a-zA-Z][a-zA-Z0-9_]{0,62}|data:[a-zA-Z][a-zA-Z0-9_]{0,48}\.[a-zA-Z]{2,16})$/.test(operation)) return;
 recentActivity = { operation, scope, state, at: Date.now() };
}
export function browserErrorContext(event, scope, now = Date.now()) {
 const info = [];
 if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') info.push(navigator.onLine ? 'online' : 'offline');
 if (typeof document !== 'undefined') info.push(document.visibilityState === 'visible' ? 'visible' : 'hidden');
 if (event?.filename) {
  try {
   const source = new URL(event.filename, location.origin);
   const asset = source.pathname.split('/').pop();
   info.push(source.origin !== location.origin ? 'external script' :
    /^\/assets\//.test(source.pathname) && /^[\w.-]{1,86}\.m?js$/.test(asset) ? 'bundle '+asset : 'local script');
  } catch { info.push('source unknown'); }
 }
 for(const name of ['lineno','colno']) if(Number.isSafeInteger(event?.[name]) && event[name]>0) info.push(name+' '+event[name]);
 const r=recentActivity;
 if(r && now>=r.at && now-r.at<=30000 &&
    ['userId','projectId','versionId','pagePath','accountId'].every(k=>r.scope[k]===scope[k])) {
  info.push('Recent activity only '+r.operation+' '+r.state+' '+Math.floor((now-r.at)/1000)+'s earlier');
 }
 return info.length ? ' [Browser context · '+info.join(' · ')+']' : '';
}
export function instrumentClientExperience(client){
 const wrap=(fn,owner,operation)=>function(...args){
  const scope=getExperienceContext();
  // Capture only operation names; never request arguments, form values or files.
  const operationId=typeof crypto!=='undefined' && crypto.randomUUID ? crypto.randomUUID() : `ux-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let monitorStart=null;
  const slow=setTimeout(()=>{if(transport&&!shouldDeferMonitoring())monitorStart=transport('manageMonitoredOperation',{action:'start',operation_id:operationId,operation_type:'client_request',project_id:scope.projectId||null,version_id:scope.versionId||null,initial_stage:operation}).catch(()=>null);},MONITOR_START_DELAY_MS);
  const finish=()=>{clearTimeout(slow);clearTimeout(timeout);if(monitorStart)void monitorStart.then(r=>{if(r?.data?.recorded)return transport('manageMonitoredOperation',{action:'complete',operation_id:operationId});}).catch(()=>{});};
  const timeout=setTimeout(()=>reportClientFailure({code:'DATA_REQUEST_STALLED',operation,...scope,detail:'Request has not settled after 120 seconds.'}),120000);
  observeActivity(operation,scope,'started');
  let result;try{result=fn.apply(owner,args);}catch(error){observeActivity(operation,scope,'failed');finish();throw error;}
  return Promise.resolve(result).then(value=>{observeActivity(operation,scope,'returned');finish();return value;},error=>{
   observeActivity(operation,scope,'failed');finish();
   // The durable reader reports only the settled failure of a whole recovery attempt.
   if(operation!=='function:readPublishedEngineering' && requestFailureWarrantsAlert(error))reportClientFailure({code:'DATA_REQUEST_FAILED',operation,...scope,error,
    http_status:Number(error?.response?.status||error?.status||0)||null,
    detail:`Request failed. HTTP status: ${error?.response?.status||error?.status||'unavailable'}. ${safeDiagnostic(error?.message,300)}`});
   throw error;
  });
 };
 const functionClient=new Proxy(client.functions,{get(target,key){
  if(key==='invokeDisplayPoll')return (name,retry)=>invokeDisplayPoll(target,name,retry);
  if(key==='invokeOptional')return (name,data,options)=>invokeOptional(target,name,data,options);
  if(key!=='invoke')return Reflect.get(target,key);
  return (name,...args)=>excluded.test(name)?target.invoke(name,...args):wrap(target.invoke,target,`function:${name}`)(name,...args);
 }});
 const entities=new Proxy(client.entities,{get(target,entity){
  const api=Reflect.get(target,entity);if(!api||typeof api!=='object')return api;
  return new Proxy(api,{get(owner,method){const fn=Reflect.get(owner,method);return typeof fn==='function' && /^(get|list|filter|create|update|delete|bulkCreate|deleteMany|updateMany|importEntities|bulkDelete)$/.test(String(method))?wrap(fn,owner,`data:${String(entity)}.${String(method)}`):typeof fn==='function'?fn.bind(owner):fn;}});
 }});
 return new Proxy(client,{get(target,key){if(key==='functions')return functionClient;if(key==='entities')return entities;return Reflect.get(target,key);}});
}
// HEALTH-21: a rejection that carries no Error was recorded with no evidence at all.
// State what kind of value it was. Its contents are never copied, except plain text,
// which passes through the same sanitiser as every other detail.
export function describeRejection(reason){
 if(reason?.message||reason?.name)return undefined;
 if(typeof reason==='string'&&reason.trim())return `Rejected with text: ${reason.slice(0,300)}`;
 const kind=reason===null?'null':typeof reason==='object'?(Object.prototype.toString.call(reason).slice(8,-1)||'object'):typeof reason;
 return `Rejected without an error object. Value type: ${kind}.`;
}
export function installGlobalExperienceMonitoring(){
 if(!browser())return()=>{};
 const onError=e=>{
  if(e.filename&&/^(chrome|moz)-extension:/.test(e.filename))return;
  if(!e.error&&!e.message)return;
  const scope=getExperienceContext();
  const detail=safeDiagnostic(e.message||e.error?.message||'Browser error',360)+browserErrorContext(e,scope);
  setTimeout(()=>{if(context.userId===scope.userId && (!e.error||!handledErrors.has(e.error)) && Date.now()-(handledMessages.get(e.error?.message || e.message)||0)>2000)reportClientFailure({...scope,code:'UNHANDLED_ERROR',operation:'browser',error:e.error,detail});},1000);
 };
 const onReject=e=>{if((e.reason && typeof e.reason==='object' && handledErrors.has(e.reason)) || !requestFailureWarrantsAlert(e.reason))return;
  const scope=getExperienceContext();
  const detail=safeDiagnostic(describeRejection(e.reason)||e.reason?.message||e.reason?.name||'Unknown rejection',360)+browserErrorContext(null,scope);
  reportClientFailure({...scope,code:'UNHANDLED_REJECTION',operation:'async-action',error:e.reason,detail});};
 let last=performance.now(),visible=document.visibilityState==='visible';
 const visibility=()=>{last=performance.now();visible=document.visibilityState==='visible';};
 const heartbeat=setInterval(()=>{const now=performance.now(),delay=now-last;last=now;
  if(visible&&document.visibilityState==='visible'&&delay>15000&&delay<120000)
   reportClientFailure({code:'UI_UNRESPONSIVE',operation:'foreground-ui',detail:`Foreground event loop delayed by ${Math.round((delay-5000)/1000)} seconds. Cause not yet established.`});
 },5000);
 window.addEventListener('error',onError);window.addEventListener('unhandledrejection',onReject);document.addEventListener('visibilitychange',visibility);
 return()=>{clearInterval(heartbeat);window.removeEventListener('error',onError);window.removeEventListener('unhandledrejection',onReject);document.removeEventListener('visibilitychange',visibility);};
}

if(import.meta.hot)import.meta.hot.dispose(()=>{if(timer)clearInterval(timer);if(browser())window.removeEventListener('online',flushExperienceIncidents);});