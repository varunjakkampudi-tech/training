// Offline comparison of three diagnostic views over synthetic routing observations.
// Times are integer seconds on a fixture timeline, not real timestamps.
const isCheckoutError = entry =>
  entry.resourceType === 'cloud_run_revision' &&
  entry.service === 'checkout' &&
  entry.event === 'inventory_timeout';

export function compareLogMetricViews(entries, {
  project, bucket, monitoredProjects, metricCreatedAt, start, end,
}) {
  if (![start, end, metricCreatedAt].every(Number.isSafeInteger) || start >= end) {
    throw new RangeError('Expected integer seconds and a nonempty half-open window');
  }

  const matching = entries.filter(entry =>
    isCheckoutError(entry) && entry.eventAt >= start && entry.eventAt < end);
  const eligible = matching.filter(entry => entry.receivedAt > metricCreatedAt);
  const stored = entry => entry.storedIn.includes(bucket.name);
  const bucketVisible = monitoredProjects.includes(bucket.project);

  return {
    storedLogIds: matching.filter(stored).map(entry => entry.id),
    projectMetricIds: monitoredProjects.includes(project)
      ? eligible.filter(entry => entry.routerProjects.includes(project)).map(entry => entry.id)
      : null,
    bucketMetricIds: bucketVisible ? eligible.filter(stored).map(entry => entry.id) : null,
  };
}
