/** Enumerate exact plans, using each positive duration at most once. */
export function exactDurationPlans(durations,target,{maxStates=65_537,maxResults=1024}={}) {
  if (!Array.isArray(durations) || durations.length > 16 ||
      !Number.isSafeInteger(target) || target < 0 ||
      !Number.isSafeInteger(maxStates) || maxStates < 1 ||
      !Number.isSafeInteger(maxResults) || maxResults < 1) {
    throw new RangeError('Invalid bounded planning request');
  }
  const sorted = [...durations];
  if (sorted.some(n=>!Number.isSafeInteger(n) || n <= 0)) {
    throw new RangeError('Durations must be positive safe integers');
  }
  sorted.sort((a,b)=>a-b);
  const plans = [];
  const path = [];
  let visited = 0;

  function explore(start,remaining) {
    if (++visited > maxStates) throw new RangeError('Search state budget exceeded');
    if (remaining === 0) {
      if (plans.length >= maxResults) throw new RangeError('Result budget exceeded');
      plans.push(path.slice());
      return;
    }
    for (let i=start;i<sorted.length;i++) {
      const duration=sorted[i];
      if (duration > remaining) break; // Values are positive and sorted.
      if (i>start && sorted[i-1]===duration) continue; // Same first value at this depth.
      path.push(duration);
      explore(i+1,remaining-duration);
      path.pop();
    }
  }

  explore(0,target);
  return {plans,visited};
}
