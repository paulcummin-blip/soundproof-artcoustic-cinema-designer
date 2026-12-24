// Only ordinary photographs may be moved into a crop frame.
export function projectPhoto(asset,p){
 if(!asset?.id||!asset.file_url||!p?.project_id||asset.project_id!==p.project_id||!p.account_id||asset.account_id!==p.account_id)return false;
 if(asset.scope==='version'){
  const ids=p.selected_version_ids?.length?p.selected_version_ids:[p.version_id];
  if(!asset.version_id||ids.length!==1||ids[0]!==asset.version_id)return false;
 }
 return !asset.archived && asset.usage!=='do_not_use' && asset.proposal_importance!=='Do Not Use'
  && !asset.comparison_enabled && !asset.seating_style && !['layout_drawing','seating_option'].includes(asset.image_purpose)
  && !['Plan','Elevation'].includes(asset.category) && !['plan','elevation','technical_drawings','documents','client_logo'].includes(asset.asset_type)
  && !/\.(pdf|svg)([?#]|$)/i.test(asset.file_url);
}
