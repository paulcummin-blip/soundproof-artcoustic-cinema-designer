// ADI-INT-01. Preferences describe future output. They never change the writer input.
import {measurementPolicy} from './territoryMeasurement.js';
export const MASTER='en-GB';
export const DOCUMENTS=['technical','proposal','speaker'];
export const PERSONAL=['workspace',...DOCUMENTS,'region','units'];
export function locale(value){
  if(typeof value!=='string'||value.length>45||!/^[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|[0-9]{3}))?$/i.test(value)) throw Error('Invalid locale');
  const l=new Intl.Locale(value);
  if(['und','mul','zxx','mis'].includes(l.language)||!new Intl.DisplayNames(['en'],{type:'language',fallback:'none'}).of(l.language)) throw Error('Unknown language');
  return l.baseName;
}
export function clean(settings,scope){
  if(!settings||Array.isArray(settings)||typeof settings!=='object')throw Error('Invalid settings');
  const out={};
  for(const [k,v] of Object.entries(settings)){
    if(!(scope==='project'?DOCUMENTS:PERSONAL).includes(k))throw Error('Unknown field');
    if(v==='')continue;
    if(k==='units'){
      if(!['metric','imperial'].includes(v))throw Error('Invalid units');
      out[k]=v;
    }else out[k]=locale(v);
  }
  return out;
}
export function resolve(layers){
  const effective={},sources={};
  for(const field of PERSONAL){
    const source=['project','user','account','distributor'].find(k=>
      (k!=='project'||DOCUMENTS.includes(field)) && layers[k]?.[field]);
    sources[field]=source||'default';
    effective[field]=source?layers[source][field]:field==='units'?'metric':MASTER;
  }
  return {effective,sources,master:MASTER};
}
export async function preferences({entities,userId,access,projectId,action,scope,settings}){
  const denied=()=>{throw Error('Forbidden');};
  if(!userId||!access?.allowed||!access.capabilities?.soundProof)denied();
  const admin=access.isMasterAdmin===true;
  const accountId=access.account?.id;
  const one=async(name,query)=>{
    const rows=await entities[name].filter(query,'-created_date',1);
    if(!Array.isArray(rows))throw Error('Read failed');
    return rows[0];
  };
  const account=accountId?await one('Account',{id:accountId}):null;
  if(!admin && !account)denied();
  const keys={user:'user:'+userId};
  const editable=['user'];
  if(account){
    keys.account='account:'+account.id;
    if(access.isAccountAdmin)editable.push('account');
    if(account.parent_account_id){
      const parent=await one('Account',{id:account.parent_account_id});
      if(parent?.account_type==='distributor') keys.distributor='account:'+parent.id;
    }
  }
  let project;
  if(typeof projectId==='string'&&/^[\w-]{1,100}$/.test(projectId)){
    project=await one('Project',{id:projectId,...(admin?{}:{account_id:accountId})});
    if(project && (admin||project.account_id===accountId)){
      keys.project='project:'+project.id;
      editable.push('project');
    }
  }
  const layers={};
  await Promise.all(Object.entries(keys).map(async([k,scope_key])=>{
    const row=await one('AdiLocalePreference',{scope_key});
    layers[k]=clean(row?.settings||{},k);
  }));
  // Measurement systems follow the account's own commercial territory, read from the
  // verified account record. A stored or inherited system it does not permit is ignored.
  const measurement=measurementPolicy(account?.territory);
  for(const layer of Object.values(layers))if(layer.units&&!measurement.systems.includes(layer.units))delete layer.units;
  // Shared options are discoverable without a new application build. This
  // catalogue is independent of approval for issuing translated documents.
  const catalogueKey='catalogue:languages';
  const latest=await one('AdiLocalePreference',{scope_key:catalogueKey});
  const catalogue=new Set(latest?.settings?.locales||[]);
  if(action==='register'){
    if(!admin)denied();
    const tag=locale(settings?.tag);
    if(!catalogue.has(tag)){
      catalogue.add(tag);
      await entities.AdiLocalePreference.create({scope_key:catalogueKey,settings:{locales:[...catalogue]},actor_id:userId});
    }
  }else if(action==='save'){
    if(!editable.includes(scope))denied();
    const next=clean(settings,scope);
    if(next.units&&!measurement.systems.includes(next.units))throw Error('Invalid units');
    // Append a whole preference revision. Empty settings restore inheritance.
    await entities.AdiLocalePreference.create({scope_key:keys[scope],settings:next,actor_id:userId});
    layers[scope]=next;
  }else if(action!=='read')denied();
  const resolved=resolve(layers);
  if(resolved.sources.units==='default')resolved.effective.units=measurement.default;
  return {...resolved,measurement,layers,editable,catalogue:[...catalogue],canRegister:admin,accountType:account?.account_type,
    projectName:project?.name,
    // The identity the interface shows for the project whose settings are open.
    // It is read from the server-verified Project record, never from the browser.
    project:project?{id:project.id,name:project.name||null,client_name:project.client_name||null,project_reference:project.project_reference||null}:null};
}