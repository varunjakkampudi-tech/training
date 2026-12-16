/** Offline worksheet over fabricated VPC Flow Log-shaped records, not a query engine. */
export function summarizeFlows(records, {start, end, source, destination, action} = {}) {
  const from = Date.parse(start);
  const until = Date.parse(end);
  if (!Number.isFinite(from) || !Number.isFinite(until) || from >= until)
    throw new TypeError('Use an increasing UTC time window');
  for (const [label, value] of Object.entries({source, destination, action})) {
    if (typeof value !== 'string' || !value) throw new TypeError(`${label} is required`);
  }
  return records
    .filter(record => {
      const time = Date.parse(record.startTime);
      return Number.isFinite(time) && time >= from && time < until &&
        record.connection?.srcIp === source &&
        record.connection?.destIp === destination &&
        record.disposition === action;
    })
    .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime))
    .map(({startTime, endTime, connection, disposition, bytesSent, packetsSent, reportingInstance, aggregationInterval}) => ({
      startTime, endTime, source: connection.srcIp, destination: connection.destIp,
      protocol: connection.protocol, sourcePort: connection.srcPort, destinationPort: connection.destPort,
      disposition, bytesSent, packetsSent, reportingInstance, aggregationInterval,
    }));
}
