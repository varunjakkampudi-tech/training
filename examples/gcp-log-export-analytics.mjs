/** Compare synthetic exported request rows with a timestamp/insertId distinct view. */
export function analyzeSyntheticLogExport(rows, {project, service, start, end}) {
  const from = Date.parse(start);
  const until = Date.parse(end);
  if (![project, service].every(value => typeof value === 'string' && value.trim()) ||
      !Number.isFinite(from) || !Number.isFinite(until) || from >= until) {
    throw new TypeError('Provide project, service and an increasing UTC window');
  }
  if (!Array.isArray(rows) || rows.length > 20_000) throw new RangeError('invalid synthetic export rows');
  const matching = [];
  rows.forEach((row,index) => {
    if (row.project !== project || row.service !== service || row.kind !== 'request') return;
    const timestamp = Date.parse(row.timestamp);
    if (!Number.isFinite(timestamp) || !Number.isInteger(row.status) || row.status < 100 || row.status > 599 ||
        typeof row.revision !== 'string' || !row.revision.trim() ||
        (row.insertId !== null && row.insertId !== undefined && typeof row.insertId !== 'string')) {
      throw new TypeError('Invalid scoped synthetic request row');
    }
    if (timestamp < from || timestamp >= until) return;
    const hasId = typeof row.insertId === 'string' && row.insertId.length > 0;
    const key = hasId ? JSON.stringify([project,row.timestamp,row.insertId]) : `row-without-insert-id:${index}`;
    matching.push({...row,key});
  });
  const identities = new Map();
  for (const row of matching) {
    const group = identities.get(row.key) ?? [];
    group.push(row);
    identities.set(row.key,group);
  }
  const revisions = [...new Set(matching.map(row => row.revision))].sort();
  return {
    rawRows:matching.length,
    distinctEntryKeys:identities.size,
    duplicateRows:matching.length-identities.size,
    conflictingIdentities:[...identities.values()].filter(group =>
      new Set(group.map(row => `${row.revision}\u0000${row.status}`)).size > 1).length,
    byRevision:revisions.map(revision => {
      const cohort=matching.filter(row => row.revision===revision);
      const distinct=new Map();
      for (const row of cohort) distinct.set(row.key,row);
      return {
        revision,
        rawRows:cohort.length,
        distinctEntryKeys:distinct.size,
        raw5xx:cohort.filter(row => row.status>=500).length,
        distinct5xx:[...distinct.values()].filter(row => row.status>=500).length,
      };
    }),
  };
}
