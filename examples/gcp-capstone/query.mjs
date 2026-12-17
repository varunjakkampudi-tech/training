// GCP capstone: structured log entry + Logs Explorer query builder.
export function structuredLog({ severity = "INFO", message, projectId, traceId, spanId, labels = {} }) {
  if (!message) throw new Error("message required");
  const entry = { severity, message, labels };
  if (traceId && projectId) entry["logging.googleapis.com/trace"] = `projects/${projectId}/traces/${traceId}`;
  if (spanId) entry["logging.googleapis.com/spanId"] = spanId;
  return entry;
}

export function logQuery({ resourceType, service, minSeverity = "ERROR", traceId, contains }) {
  const parts = [];
  if (resourceType) parts.push(`resource.type="${resourceType}"`);
  if (service) parts.push(`resource.labels.service_name="${service}"`);
  if (minSeverity) parts.push(`severity>=${minSeverity}`);
  if (traceId) parts.push(`trace="projects/PROJECT/traces/${traceId}"`);
  if (contains) parts.push(`"${contains.replace(/"/g, '\\"')}"`);
  return parts.join("\n");
}

export function sinkDecision({ severity, isAudit, isHealthCheck }) {
  if (isAudit) return "required-bucket-400d";
  if (isHealthCheck) return "exclude-no-ingest-charge";
  if (severity === "DEBUG") return "sample-or-exclude-prod";
  return "default-bucket";
}
