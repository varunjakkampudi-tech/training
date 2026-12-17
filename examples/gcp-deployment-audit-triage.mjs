/** Offline triage for fabricated Cloud Audit Log-shaped entries, not a Logging query engine. */
export function triageDeploymentAudit(entries, {projectId, resourceName, start, end}) {
  const from = Date.parse(start);
  const until = Date.parse(end);
  if (![projectId, resourceName].every(value => typeof value === 'string' && value.trim()) ||
      !Number.isFinite(from) || !Number.isFinite(until) || from >= until) {
    throw new TypeError('Provide project, resource, and an increasing UTC time window');
  }
  const scoped = entries.filter(entry => {
    const timestamp = Date.parse(entry.timestamp);
    return entry.resource?.labels?.project_id === projectId &&
      entry.protoPayload?.serviceName === 'run.googleapis.com' &&
      entry.protoPayload?.resourceName === resourceName &&
      Number.isFinite(timestamp) && timestamp >= from && timestamp < until;
  }).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  const logTypeIs = (entry, type) => {
    const name = entry.logName?.toLowerCase() ?? '';
    return name.endsWith(`/${type}`) || name.endsWith(`%2f${type}`);
  };
  const deploymentUpdates = scoped.filter(entry =>
    entry.protoPayload.methodName === 'google.cloud.run.v2.Services.UpdateService' &&
    logTypeIs(entry, 'activity'));
  const dataAccessReads = scoped.filter(entry =>
    logTypeIs(entry, 'data_access') &&
    /\.(Get|List)[A-Z]/.test(entry.protoPayload.methodName ?? ''));
  return {
    deploymentUpdates: deploymentUpdates.map(entry => ({
      timestamp: entry.timestamp,
      principal: entry.protoPayload.authenticationInfo?.principalEmail ?? 'unknown',
      method: entry.protoPayload.methodName,
      resourceName: entry.protoPayload.resourceName,
    })),
    dataAccessReads: dataAccessReads.map(entry => ({
      timestamp: entry.timestamp,
      principal: entry.protoPayload.authenticationInfo?.principalEmail ?? 'unknown',
      method: entry.protoPayload.methodName,
    })),
    dataAccessVisibility: dataAccessReads.length ? 'record_observed' : 'no_visible_record',
  };
}
