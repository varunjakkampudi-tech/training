/** Summarize a tiny weighted-stack fixture; this is not a Cloud Profiler parser. */
export function summarizeSyntheticProfile(records, {service, revision, profileType}) {
  if (![service, revision, profileType].every(value => typeof value === 'string' && value.trim()))
    throw new TypeError('Select a service, revision and profile type');
  const selected = records.filter(record => record.service === service &&
    record.revision === revision && record.profileType === profileType);
  const frames = new Map();
  let totalSampleMs = 0;
  for (const record of selected) {
    if (!Number.isFinite(record.sampleMs) || record.sampleMs <= 0 ||
        !Array.isArray(record.stack) || record.stack.length === 0 ||
        record.stack.some(frame => typeof frame !== 'string' || !frame.trim())) {
      throw new TypeError('Each selected sample needs a positive weight and a non-empty stack');
    }
    totalSampleMs += record.sampleMs;
    record.stack.forEach((name, index) => {
      const frame = frames.get(name) ?? {name, selfMs:0, totalMs:0};
      frame.totalMs += record.sampleMs;
      if (index === record.stack.length - 1) frame.selfMs += record.sampleMs;
      frames.set(name, frame);
    });
  }
  return {
    totalSampleMs,
    frames: [...frames.values()].map(frame => ({
      ...frame,
      selfPercent: totalSampleMs ? frame.selfMs / totalSampleMs * 100 : null,
      totalPercent: totalSampleMs ? frame.totalMs / totalSampleMs * 100 : null,
    })).sort((a, b) => b.totalMs - a.totalMs || a.name.localeCompare(b.name)),
  };
}
