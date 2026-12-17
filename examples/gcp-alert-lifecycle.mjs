/** A tiny deterministic alert-stage worksheet, not a Cloud Monitoring emulator. */
export function evaluateSyntheticAlert({errorFraction,threshold,channelOutcome}) {
  if(errorFraction!==null&&(!Number.isFinite(errorFraction)||errorFraction<0||errorFraction>1))
    throw new RangeError('errorFraction must be null or within 0..1');
  if(!Number.isFinite(threshold)||threshold<0||threshold>1)
    throw new RangeError('threshold must be within 0..1');
  if(!['delivered','failed'].includes(channelOutcome))
    throw new TypeError('channelOutcome must be delivered or failed');
  const evaluation=errorFraction===null?'unknown':errorFraction>threshold?'breached':'clear';
  if(evaluation==='unknown') return {evaluation,incident:'not_evaluated',notification:'not_attempted'};
  if(evaluation==='clear') return {evaluation,incident:'not_created',notification:'not_attempted'};
  return {evaluation,incident:'created',notification:channelOutcome};
}
