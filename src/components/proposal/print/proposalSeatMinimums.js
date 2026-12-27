import {buildPillarOverview, PILLAR_ORDER, PILLAR_RANGES, OVERVIEW_EXCLUDED_PARAM_IDS} from '@/components/rp22/performanceOverviewPillarLimits';
import {PARAM_CATEGORIES} from '@/components/report/technical/technicalParameterMeta';
import {RP22_PRESENTATION_PARAMETERS} from '@/components/utils/rp22ParameterPresentation';

const groupNames=['primary','secondary'];
const scored=level=>/^(L[1-4]|FAIL)$/.test(level);
const na=value=>['na','not_applicable','N/A'].includes(value);
const confirmed=value=>!value||['scored','assessed','valid','ok','current','complete','pass','fail'].includes(String(value).toLowerCase());

// Prove that the report has evidence for the complete group BEFORE asking
// the same minimum-result authority that supplies the Technical Report.
export function proposalSeatMinimums(snapshot,comparison=false) {
  const data=snapshot?.pillar_evidence, seats=data?.seats, rows=snapshot?.report_parameters;
  if(comparison||!Array.isArray(rows)||!Array.isArray(seats)||!seats.length||!Array.isArray(data.states))return {};
  const ids=new Set(seats.map(s=>s?.id));
  if(ids.size!==seats.length||seats.some(s=>!s?.id||!groupNames.includes(s.priority))||
    snapshot.seats?.length!==seats.length||snapshot.seats.some(s=>!ids.has(s.id)))return {};
  const seatResultsByParameter={},roomResultsByParameter={},eligible={};
  for (const pillar of PILLAR_ORDER) {
    const [lo,hi]=PILLAR_RANGES[pillar];
    const groups=eligible[pillar]={}, seen=new Set();
    for(const group of groupNames){
      const count=seats.filter(s=>s.priority===group).length;
      const scope=snapshot.seat_scopes?.[group];
      if(count>0 && scope?.available===true && scope.seat_count===count)groups[group]=true;
    }
    for(const {id,scope} of RP22_PRESENTATION_PARAMETERS) {
      if(id<lo||id>hi||OVERVIEW_EXCLUDED_PARAM_IDS.has(id))continue;
      const key='p'+id, rowsForId=rows.filter(p=>Number(p?.parameter_id)===id);
      const row=rowsForId[0], state=data.states.find(p=>Number(p.id)===id)?.state;
      const relevant=scope==='RSP'?['primary']:groupNames;
      if(rowsForId.length!==1){for(const group of relevant)delete groups[group];continue;}
      if(na(state)||na(row.level)){
        if(scored(row.level)||state==='scored'||seats.some(s=>scored(s.results?.[key]?.level)))
          for(const group of relevant)delete groups[group];
        continue;
      }
      if(state!=='scored'){for(const group of relevant)delete groups[group];continue;}
      if(scope!=='Seat'){
        if(scored(row.level))roomResultsByParameter[id]={level:row.level};
        else for(const group of relevant)delete groups[group];
        continue;
      }
      const results=seatResultsByParameter[key]=[];
      for(const seat of seats){
        const group=seat.priority, r=seat.results?.[key];
        const isPrimary=group==='primary';
        if(!scored(r?.level)||!confirmed(r?.status)||!confirmed(r?.state)||
           (r.priority&&r.priority!==group)||(typeof r.isPrimary==='boolean'&&r.isPrimary!==isPrimary)){
          delete groups[group];continue;
        }
        seen.add(group);
        results.push({isPrimary,level:r.level});
      }
    }
    if(RP22_PRESENTATION_PARAMETERS.some(p=>p.id>=lo&&p.id<=hi&&p.scope==='Seat'))
      for(const group of groupNames)if(!seen.has(group))delete groups[group];
  }
  // Proposal highlights use the RP22 ranges. The legacy report card map
  // names P16 as Dynamic, which would silently drop it from BOTH ranges.
  const overview=buildPillarOverview({reportCounts:{seatResultsByParameter},roomResultsByParameter},
    {...PARAM_CATEGORIES,16:'Timbre Matching'});
  const result={};
  for(const pillar of PILLAR_ORDER){
    const key=pillar.toLowerCase().replaceAll(' ','_');
    const matches=groupNames.flatMap(group=>{
      const level=overview[pillar]?.[group]?.level;
      const qualifies=group==='primary'?['L3','L4']:['L2','L3','L4'];
      return eligible[pillar][group]&&qualifies.includes(level)?[{group,level}]:[];
    });
    // Secondary seats can only supplement a qualifying Primary result.
    if(matches[0]?.group==='primary')result[key]=matches;
  }
  return result;
}
