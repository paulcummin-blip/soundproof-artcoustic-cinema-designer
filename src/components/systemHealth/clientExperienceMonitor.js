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
const excluded=/^(getAccountAccessContext|recordAccountAccess|recordClientExperienceIncident|recordReportReadinessIncident|manageMonitoredOperation|manageSystemHealthConfig|manageSystemHealthIncident|generateProposal)$/;
export function instrumentClientExperience(client){
 const wrap=(fn,owner,operation)=>function(...args){
  const scope=getExperienceContext();
  // Capture only operation names; never request arguments, form values or files.
  const operationId=typeof crypto!=='undefined' && crypto.randomUUID ? crypto.randomUUID() : `ux-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const dealerNavigation = operation === 'function:resolveDealerAccountNavigation';
  let monitorStart = null;
  let monitorRecorded = false;
  let browserStallReported = false;
  const terminal = action => transport('manageMonitoredOperation', { action, operation_id: operationId });
  const slow = setTimeout(() => {
    if (!transport || shouldDeferMonitoring()) return;
    monitorStart = transport('manageMonitoredOperation', {
      action: 'start', operation_id: operationId, operation_type: 'client_request',
      project_id: scope.projectId || null, version_id: scope.versionId || null, initial_stage: operation,
    }).then(response => {
      monitorRecorded = response?.data?.recorded === true;
      if (dealerNavigation && browserStallReported && monitorRecorded) {
        return terminal('cancel').then(() => null);
      }
      return response;
    }).catch(() => null);
  }, 15000);
  const finish = () => {
    clearTimeout(slow);
    clearTimeout(timeout);
    if (monitorStart) void monitorStart.then(response => {
      if (response?.data?.recorded) return terminal('complete');
    }).catch(() => {});
  };
  const timeout = setTimeout(() => {
    // The same slow dealer-link request already has a watchdog when its
    // registration was acknowledged. Keep the browser as a fallback.
    if (dealerNavigation && monitorRecorded) return;
    browserStallReported = true;
    reportClientFailure({ code: 'DATA_REQUEST_STALLED', operation, ...scope,
      correlationId: dealerNavigation ? operationId : undefined, detail: 'Request has not settled after 120 seconds.' });
  }, 120000);
  let result;try{result=fn.apply(owner,args);}catch(error){finish();throw error;}
  return Promise.resolve(result).then(value=>{finish();return value;},error=>{
   finish();
   if(requestFailureWarrantsAlert(error))reportClientFailure({code:'DATA_REQUEST_FAILED',operation,...scope,error,
    http_status:Number(error?.response?.status||error?.status||0)||null,
    detail:`Request failed. HTTP status: ${error?.response?.status||error?.status||'unavailable'}. ${safeDiagnostic(error?.message,300)}`});
   throw error;
  });
 };
 const functionClient=new Proxy(client.functions,{get(target,key){
  if(key!=='invoke')return Reflect.get(target,key);
  return (name,...args)=>excluded.test(name)?target.invoke(name,...args):wrap(target.invoke,target,`function:${name}`)(name,...args);
 }});
 const entities=new Proxy(client.entities,{get(target,entity){
  const api=Reflect.get(target,entity);if(!api||typeof api!=='object')return api;
  return new Proxy(api,{get(owner,method){const fn=Reflect.get(owner,method);return typeof fn==='function' && /^(get|list|filter|create|update|delete|bulkCreate|deleteMany|updateMany|importEntities|bulkDelete)$/.test(String(method))?wrap(fn,owner,`data:${String(entity)}.${String(method)}`):typeof fn==='function'?fn.bind(owner):fn;}});
 }});
 return new Proxy(client,{get(target,key){if(key==='functions')return functionClient;if(key==='entities')return entities;return Reflect.get(target,key);}});
}
export function installGlobalExperienceMonitoring(){
 if(!browser())return()=>{};
 const onError=e=>{
  if(e.filename&&/^(chrome|moz)-extension:/.test(e.filename))return;
  if(!e.error&&!e.message)return;
  setTimeout(()=>{if((!e.error||!handledErrors.has(e.error)) && Date.now()-(handledMessages.get(e.error?.message || e.message)||0)>2000)reportClientFailure({code:'UNHANDLED_ERROR',operation:'browser',error:e.error,detail:e.message});},1000);
 };
 const onReject=e=>{if((e.reason && typeof e.reason==='object' && handledErrors.has(e.reason)) || !requestFailureWarrantsAlert(e.reason))return;reportClientFailure({code:'UNHANDLED_REJECTION',operation:'async-action',error:e.reason});};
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