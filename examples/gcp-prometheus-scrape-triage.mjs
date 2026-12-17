/** Offline checks over fabricated Prometheus up samples, not PromQL or GMP. */
export function assessSyntheticScrapeHealth(samples, {expectedTargets, now, maxAgeMs}) {
  if (!Array.isArray(expectedTargets) || expectedTargets.length === 0 || expectedTargets.length > 500 ||
      new Set(expectedTargets).size !== expectedTargets.length ||
      expectedTargets.some(target => typeof target !== 'string' || !target.trim()) ||
      !Number.isSafeInteger(now) || now < 0 || !Number.isFinite(new Date(now).getTime()) ||
      !Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0) {
    throw new TypeError('Provide unique expected targets and valid now/maxAgeMs values');
  }
  if (!Array.isArray(samples) || samples.length > 20_000) throw new RangeError('invalid synthetic scrape samples');
  const expected = new Set(expectedTargets);
  const latest = new Map();
  for (const sample of samples) {
    if (!expected.has(sample.target)) continue;
    if (!Number.isSafeInteger(sample.at) || sample.at < 0 || !Number.isFinite(new Date(sample.at).getTime()) || ![0,1].includes(sample.up))
      throw new TypeError('Each selected up sample needs a valid timestamp and 0/1 value');
    if (sample.at > now) continue;
    const current = latest.get(sample.target);
    if (!current || sample.at > current.at) latest.set(sample.target, sample);
  }
  return expectedTargets.map(target => {
    const sample = latest.get(target);
    if (!sample) return {target,state:'missing',latestAt:null};
    const ageMs = now - sample.at;
    const state = ageMs > maxAgeMs ? 'stale' : sample.up === 0 ? 'scrape_failed' : 'healthy';
    return {target,state,latestAt:new Date(sample.at).toISOString(),ageMs};
  });
}

export function countSyntheticLabelValues(samples, labelName) {
  if (typeof labelName !== 'string' || !labelName.trim()) throw new TypeError('labelName is required');
  if (!Array.isArray(samples) || samples.length > 20_000) throw new RangeError('invalid synthetic series');
  const values = new Set();
  let missing = 0;
  for (const sample of samples) {
    const value = sample.labels?.[labelName];
    if (typeof value !== 'string' || !value) missing++;
    else values.add(value);
  }
  return {labelName,series:samples.length,distinctValues:values.size,missingValues:missing};
}
