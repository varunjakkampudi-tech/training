/**
 * Offline pivot over fabricated LogEntry objects, not a Logging query engine.
 * The caller supplies records already visible in an authorized project/view.
 */
export function traceTimeline(entries, { trace, start, end }) {
  const from = Date.parse(start);
  const until = Date.parse(end);
  if (typeof trace !== 'string' || !trace || !Number.isFinite(from) ||
      !Number.isFinite(until) || from >= until) {
    throw new TypeError('Use a stored trace value and an increasing time window');
  }
  return entries
    .filter(entry => {
      const time = Date.parse(entry.timestamp);
      return entry.resource?.type === 'cloud_run_revision' &&
        entry.trace === trace && time >= from && time < until;
    })
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
}
