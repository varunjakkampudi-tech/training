const MAX_JOBS = 20;

// Cost determines eligibility only. Score, count and positional order determine quality.
function better(a, b) {
  if (a.score !== b.score) return a.score > b.score;
  if (a.indices.length !== b.indices.length) return a.indices.length < b.indices.length;
  for (let i = 0; i < a.indices.length; i++) {
    if (a.indices[i] !== b.indices[i]) return a.indices[i] < b.indices[i];
  }
  return false;
}

export function meetMaintenancePlan(options, budget) {
  const natural = n => Number.isSafeInteger(n) && n >= 0;
  if (!Array.isArray(options) || options.length > MAX_JOBS || !natural(budget))
    throw new RangeError('expected at most 20 jobs and a nonnegative safe budget');
  let units = 0, score = 0;
  for (const job of options) {
    if (!natural(job?.units) || !natural(job?.score)
        || !natural(units += job.units) || !natural(score += job.score))
      throw new RangeError('job fields and their totals must be nonnegative safe integers');
  }
  const split = Math.floor(options.length / 2);
  const empty = {units: 0, score: 0, indices: []};
  function halves(start, end) {
    const states = [empty];
    for (let i = start; i < end; i++) {
      const count = states.length;
      for (let j = 0; j < count; j++) {
        const previous = states[j];
        const cost = previous.units + options[i].units;
        if (cost <= budget) states.push({
          units: cost, score: previous.score + options[i].score, indices: [...previous.indices, i]
        });
      }
    }
    return states;
  }
  const left = halves(0, split);
  const right = halves(split, options.length).sort((a, b) => a.units - b.units);
  const prefix = [];
  for (const candidate of right) {
    const previous = prefix.at(-1);
    prefix.push(!previous || better(candidate, previous) ? candidate : previous);
  }

  let best = empty;
  for (const a of left) {
    const remaining = budget - a.units;
    let low = 0, high = right.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (right[mid].units <= remaining) low = mid + 1;
      else high = mid;
    }
    // The empty right choice always fits any feasible left subset.
    const b = prefix[low - 1];
    const combined = {
      units: a.units + b.units, score: a.score + b.score, indices: [...a.indices, ...b.indices]
    };
    if (better(combined, best)) best = combined;
  }
  return {...best, leftStates: left.length, rightStates: right.length};
}
