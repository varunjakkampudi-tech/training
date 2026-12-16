/** Classify supplied alert-stage observations; this is not a Cloud Monitoring emulator. */
export function diagnoseSyntheticAlertEvidence({signal,policy,incident,notification}) {
  const allowed=(value,choices)=>choices.includes(value);
  if (!allowed(signal?.status,['present','missing','unknown']) ||
      !allowed(policy?.status,['enabled','disabled','unknown']) ||
      !allowed(policy?.evaluation,['breached','clear','no_data','unknown']) ||
      !allowed(incident?.status,['open','closed','not_found','unknown']) ||
      !allowed(notification?.channel,['configured','unconfigured','unknown']) ||
      !allowed(notification?.delivery,['delivered','failed','not_attempted','unknown'])) {
    throw new TypeError('Use the documented alert evidence states');
  }
  const stages={
    signal:signal.status,
    policy:policy.status,
    evaluation:policy.evaluation,
    incident:incident.status,
    channel:notification.channel,
    delivery:notification.delivery,
  };
  if (signal.status==='missing') return {stages,diagnosis:'signal_missing',next:'Check project/metric scope, filter, resource labels, ingestion and permissions.'};
  if (signal.status==='unknown') return {stages,diagnosis:'signal_unverified',next:'Confirm the signal query and its scope before evaluating the alert policy.'};
  if (policy.status==='disabled') return {stages,diagnosis:'policy_disabled',next:'Verify the intended policy identity and change history with an authorized reader.'};
  if (policy.status==='unknown') return {stages,diagnosis:'policy_unverified',next:'Inspect the policy, condition and scope before interpreting incidents.'};
  if (policy.evaluation==='no_data') return {stages,diagnosis:'evaluation_has_no_data',next:'Inspect missing-data behavior, alignment window and eligible series.'};
  if (policy.evaluation==='unknown') return {stages,diagnosis:'evaluation_unverified',next:'Inspect condition output, retest duration and evaluation timestamps.'};
  if (policy.evaluation==='clear') return {stages,diagnosis:incident.status==='open'?'incident_evidence_disagrees':'no_breach_observed',next:'Align evaluation and incident time ranges; a clear current condition does not explain historical incident state.'};
  if (incident.status!=='open') return {stages,diagnosis:'breach_without_open_incident',next:'Check policy condition, retest/alignment timing, incident history and evaluation delay.'};
  if (notification.channel==='unconfigured') return {stages,diagnosis:'channel_unconfigured',next:'Verify the intended notification channel and policy attachment.'};
  if (notification.channel==='unknown') return {stages,diagnosis:'channel_unverified',next:'Inspect channel configuration and policy routing.'};
  if (notification.delivery==='failed') return {stages,diagnosis:'delivery_failed',next:'Inspect delivery error, destination verification and channel health.'};
  if (notification.delivery==='not_attempted') return {stages,diagnosis:'delivery_not_attempted',next:'Inspect notification suppression, renotification settings and incident transition.'};
  if (notification.delivery==='unknown') return {stages,diagnosis:'delivery_unverified',next:'Inspect notification records for the incident and intended destination.'};
  return {stages,diagnosis:'delivery_observed',next:'Confirm the delivered notification reached the intended responder and the runbook is actionable.'};
}
