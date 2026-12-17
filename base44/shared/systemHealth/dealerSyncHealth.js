const HOUR = 3600000;
const labels = {partner:'Partner',trade:'Trade',richer_sounds:'Richer Sounds'};
const utc = value => value || 'none recorded';
export function assessDealerRun(stream, history, now) {
  const runs=history.filter(r=>r.dealer_stream===stream && !r.dry_run && r.status!=='DRY_RUN')
    .sort((a,b)=>Date.parse(b.started_at)-Date.parse(a.started_at));
  const last=runs[0];
  const ok=runs.find(r=>r.status==='SUCCESS' && r.finished_at && r.dealers_received>0 &&
    r.dealers_received===r.dealers_matched && !r.error_count && !r.dealers_unmatched);
  const receipt=runs.find(r=>r.import_finished_at)?.import_finished_at;
  const stale=t=>!Number.isFinite(Date.parse(t)) || now-Date.parse(t)>=48*HOUR;
  const pending=last?.status==='RUNNING' && now-Date.parse(last.started_at)<15*60000;
  const importLate=stale(receipt);
  const syncLate=stale(ok?.finished_at);
  const failed=last && !pending && last!==ok;
  let code=null, reason=null;
  if (failed) {
    code='FAILED';
    reason=last.error_summary || (last.status==='RUNNING'?'Started but did not finish within 15 minutes. Check the workflow logs.':
      'Incomplete coverage: '+last.dealers_matched+' of '+last.dealers_received+' dealers matched. Check dealer links.');
  }
  if ((importLate || syncLate) && !(pending && !ok)) {
    code='OVERDUE';
    const late=[importLate?'Portal workbook import':null,syncLate?'Sound Proof sync':null].filter(Boolean).join(' and ');
    reason=late+' has no verified success in 48 hours. '+(reason || 'Check the 02:00 Portal import and the 03:00 Sound Proof schedule.');
  }
  const summary=labels[stream]+' | Last verified import '+utc(receipt)+' | Last complete sync '+utc(ok?.finished_at);
  return {stream,code,summary,reason,source:receipt,lastSuccess:ok?.finished_at,latest:last?.started_at,matched:ok?.dealers_matched};
}

export async function checkDealerSyncs(client,now,record) {
  const svc=client.asServiceRole;
  const history=await svc.entities.TurnoverRewardSyncRun.filter({dry_run:false},'-started_at',90);
  const reports=[];
  for(const stream of Object.keys(labels)) {
    const result=assessDealerRun(stream,history,now);
    reports.push(result);
    if(!result.code) continue;
    const error_code='TURNOVER_'+stream.toUpperCase()+'_'+result.code;
    const [prior]=await svc.entities.IncidentOccurrence.filter({error_code},'-timestamp',1);
    const since=Math.max(Date.parse(result.lastSuccess)||0,
      result.code==='FAILED' ? Date.parse(result.latest)||0 : now-24*HOUR);
    if(prior && Date.parse(prior.timestamp)>=since) continue;
    await record(client,{component:'dealer_turnover',operation:'turnover_'+stream,error_code,
      severity:'high',grouping_scope:stream,stage_failed:'import_and_sync',
      diagnostic_summary:result.summary+'. '+result.reason, cause_summary:result.reason,
      operation_started_at:result.latest||null});
  }
  return reports;
}
