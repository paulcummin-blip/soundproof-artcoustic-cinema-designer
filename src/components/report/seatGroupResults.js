// Read published results only. An unclassified seat cannot be assigned by position.
export function seatGroupResults(rows) {
  if (!Array.isArray(rows)) return [];
  const groups = {primary: [], secondary: []};
  for (const row of rows) {
    if (row?.status === 'na' || row?.level === 'N/A') continue;
    const key = row?.priority || (typeof row?.isPrimary === 'boolean' ? (row.isPrimary ? 'primary' : 'secondary') : '');
    if (!Object.hasOwn(groups,key)) return [];
    groups[key].push(row.level);
  }
  return Object.entries(groups).filter(([,levels]) => levels.length).map(([key,levels]) => {
    const label = key === 'primary' ? 'Primary Seats' : 'Secondary Seats';
    const result = levels.includes('FAIL') ? 'below Level 1'
      : levels.every(l => /^L[1-4]$/.test(l)) ? 'no lower than Level ' + Math.min(...levels.map(l => Number(l[1])))
      : 'assessment incomplete';
    return {label,result};
  });
}
