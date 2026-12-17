/** Classifies supplied offline observations; it is not an Ops Agent emulator. */
const states = Object.freeze({
  agent: ['running', 'stopped', 'missing', 'unknown'],
  config: ['valid', 'invalid', 'unknown'],
  pipeline: ['connected', 'receiver_missing', 'unknown'],
  source: ['readable', 'missing', 'unreadable', 'unknown'],
  writeAccess: ['allowed', 'denied', 'unknown'],
  ingestion: ['visible', 'not_visible', 'unknown'],
});

export function diagnoseSyntheticOpsAgentFlow(observation) {
  if (!observation || typeof observation !== 'object' || Array.isArray(observation))
    throw new TypeError('Provide synthetic stage observations');
  for (const [stage, allowed] of Object.entries(states)) {
    if (!allowed.includes(observation[stage])) throw new TypeError(`Invalid ${stage} state`);
  }
  if (observation.agent === 'missing')
    return {code: 'agent_missing', next: 'Confirm the agent is installed for the intended OS and VM image.'};
  if (observation.agent === 'stopped')
    return {code: 'agent_stopped', next: 'Inspect service status and the agent startup logs before changing the config.'};
  if (observation.agent === 'unknown')
    return {code: 'agent_unknown', next: 'Establish agent installation and service status.'};
  if (observation.config === 'invalid')
    return {code: 'config_invalid', next: 'Inspect YAML parse and receiver/pipeline errors; validate before restart.'};
  if (observation.config === 'unknown')
    return {code: 'config_unknown', next: 'Inspect the effective user config and built-in defaults.'};
  if (observation.pipeline === 'receiver_missing')
    return {code: 'receiver_not_wired', next: 'Connect the receiver to a service pipeline; custom config is merged with defaults.'};
  if (observation.pipeline === 'unknown')
    return {code: 'pipeline_unknown', next: 'Trace the configured receiver through processors into service.pipelines.'};
  if (observation.source === 'missing')
    return {code: 'source_missing', next: 'Compare include_paths with the actual file path and rotation behavior.'};
  if (observation.source === 'unreadable')
    return {code: 'source_unreadable', next: 'Check file ownership, permissions and agent access to the source.'};
  if (observation.source === 'unknown')
    return {code: 'source_unknown', next: 'Verify the file exists and the agent can read it.'};
  if (observation.writeAccess === 'denied')
    return {code: 'write_access_denied', next: 'Check the VM service account logging role and the VM logging.write access scope.'};
  if (observation.writeAccess === 'unknown')
    return {code: 'write_access_unknown', next: 'Check IAM role and VM access scope as separate gates.'};
  if (observation.ingestion === 'not_visible')
    return {code: 'not_visible_downstream', next: 'Check project, monitored resource, timestamp, exclusions, log view access and routing.'};
  if (observation.ingestion === 'unknown')
    return {code: 'ingestion_unknown', next: 'Search a narrow time/resource window and retain a known matching control.'};
  return {code: 'observed', next: 'The supplied fixture reports visibility; it does not prove production coverage or completeness.'};
}
