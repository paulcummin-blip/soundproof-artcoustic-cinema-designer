// Use only on a revision-guarded row. No arbitrary key may become a path.
// Existing entries returned by retention retain their object identity.
export function publicationMutation(previous, patch) {
  const next=patch.engineering_publications;
  if (!previous || !next || !Object.keys(previous).length ||
      ![...Object.keys(previous),...Object.keys(next)].every(key=>/^eng:v[0-9]+:[a-f0-9]+$/i.test(key)))
    return {$set:patch};
  const {engineering_publications,...set}=patch;
  const unset={};
  for(const [key,value] of Object.entries(next)) {
    if(previous[key]!==value) set['engineering_publications.'+key]=value;
  }
  for(const key of Object.keys(previous)) {
    if(!Object.hasOwn(next,key)) unset['engineering_publications.'+key]='';
  }
  if(!Object.keys(set).length && !Object.keys(unset).length) return {$set:patch};
  return {...(Object.keys(set).length?{$set:set}:{}),...(Object.keys(unset).length?{$unset:unset}:{})};
}
