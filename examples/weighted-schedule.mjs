// Choose a maximum-value non-overlapping schedule on one resource.
export function weightedSchedule(input) {
  if (!Array.isArray(input)) throw new TypeError('expected an array of jobs');
  const ids = new Set();
  const jobs = [];
  for (const job of input) {
    if (!job || typeof job.id !== 'string' || job.id.length === 0 || ids.has(job.id) ||
        !Number.isSafeInteger(job.start) || !Number.isSafeInteger(job.end) || job.start >= job.end ||
        !Number.isSafeInteger(job.weight) || job.weight < 0) {
      throw new TypeError('expected unique IDs, nonempty integer intervals, and nonnegative safe weights');
    }
    const {id, start, end, weight} = job;
    ids.add(id);
    jobs.push({id, start, end, weight});
  }
  jobs.sort((a, b) => (a.end - b.end) || (a.start - b.start) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const predecessor = new Array(jobs.length);
  const take = new Array(jobs.length);
  const best = new Array(jobs.length + 1).fill(0);
  for (let i = 0; i < jobs.length; i++) {
    // In [0, i), find the first finish strictly after this start.
    // Its index also equals the number of compatible earlier jobs.
    let low = 0;
    let high = i;
    while (low < high) {
      const mid = low + Math.floor((high - low) / 2);
      if (jobs[mid].end <= jobs[i].start) low = mid + 1;
      else high = mid;
    }
    predecessor[i] = low;
    const include = jobs[i].weight + best[low];
    if (!Number.isSafeInteger(include)) throw new RangeError('schedule value exceeds safe integer range');
    take[i] = include > best[i]; // On equal value, skip the later sorted job.
    best[i + 1] = take[i] ? include : best[i];
  }

  const jobIds = [];
  for (let prefix = jobs.length; prefix > 0;) {
    const i = prefix - 1;
    if (take[i]) {
      jobIds.push(jobs[i].id);
      prefix = predecessor[i];
    } else prefix--;
  }
  return {value: best[jobs.length], jobIds: jobIds.reverse()};
}
