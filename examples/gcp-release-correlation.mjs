/** Deterministic in-memory fixture. This is not an Error Reporting emulator. */
const scope=Object.freeze({project:'training-observe-demo',service:'synthetic-checkout',region:'us-central1'});
const base=Date.parse('2026-02-03T10:00:00.000Z');
// Request `at` is a synthetic observation timestamp, not a claimed request start or completion.
// These explicit half-open attempt bounds are fixture assumptions, not Cloud Run chronology rules.
export const fixture=Object.freeze([
  {...scope,kind:'request',at:60_000,attemptStartAt:55_000,attemptEndAt:65_000,attempt:'s-1',revision:'stable',status:200,traceId:'b'.repeat(32),sampled:true},
  {...scope,kind:'deploy',at:120_000,revision:'candidate',release:'sha-candidate'},
  {...scope,kind:'request',at:180_000,attemptStartAt:175_000,attemptEndAt:185_000,attempt:'c-1',revision:'candidate',status:500,traceId:'b'.repeat(32),sampled:true},
  {...scope,kind:'exception',at:181_000,eventId:'e-c1',attempt:'c-1',revision:'candidate',traceId:'b'.repeat(32),fingerprint:'TypeError: inventory unavailable'},
  {...scope,kind:'request',at:240_000,attemptStartAt:235_000,attemptEndAt:245_000,attempt:'c-2',revision:'candidate',status:500,traceId:'c'.repeat(32),sampled:false},
  {...scope,kind:'exception',at:241_000,eventId:'e-c2',attempt:'c-2',revision:'candidate',traceId:'c'.repeat(32),fingerprint:'TypeError: inventory unavailable'},
  {...scope,kind:'request',at:300_000,attemptStartAt:295_000,attemptEndAt:305_000,attempt:'c-3',revision:'candidate',status:200,traceId:'d'.repeat(32),sampled:true},
  // Deliberate same-trace lookalike: this event belongs to c-3, never c-1.
  {...scope,kind:'exception',at:301_000,eventId:'e-lookalike',attempt:'c-3',revision:'candidate',traceId:'b'.repeat(32),fingerprint:'Handled retry observation'},
  {...scope,kind:'exception',at:302_000,eventId:'e-revision-mismatch',attempt:'c-1',revision:'stable',traceId:'b'.repeat(32),fingerprint:'Synthetic revision mismatch'},
  {...scope,kind:'exception',at:303_000,eventId:'e-trace-mismatch',attempt:'c-1',revision:'candidate',traceId:'f'.repeat(32),fingerprint:'Synthetic trace mismatch'},
  {...scope,kind:'exception',at:304_000,eventId:'e-unknown-attempt',attempt:'missing-1',revision:'candidate',traceId:'b'.repeat(32),fingerprint:'Synthetic unknown attempt'},
  {...scope,kind:'deploy',at:420_000,revision:'recovered',release:'sha-recovered'},
  {...scope,kind:'request',at:480_000,attemptStartAt:475_000,attemptEndAt:485_000,attempt:'r-1',revision:'recovered',status:200,traceId:'e'.repeat(32),sampled:true},
]);
const id=/^[a-z][a-z0-9-]{0,39}$/u;
const revision=/^[a-z][a-z0-9-]{1,39}$/u;
const trace=/^[0-9a-f]{32}$/u;
const matches=(pattern,value)=>typeof value==='string'&&pattern.test(value);

export function analyzeReleaseCorrelation(rows=fixture,{start=0,end=600_000}={}) {
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<=start) throw new RangeError('invalid half-open window');
  if(!Array.isArray(rows)||rows.length>10_000) throw new RangeError('invalid synthetic observations');
  const requests=new Map(),events=[],deployments=[],seen=new Set();
  for(const row of rows) {
    if(row.project!==scope.project||row.service!==scope.service||row.region!==scope.region) continue;
    if(!Number.isSafeInteger(row.at)||row.at<0) throw new TypeError('invalid event offset');
    if(row.at<start||row.at>=end) continue;
    if(!matches(revision,row.revision)) throw new TypeError('invalid revision');
    if(row.kind==='request') {
      if(!matches(id,row.attempt)||!Number.isInteger(row.status)||row.status<100||row.status>599||
         (row.traceId!==null&&!matches(trace,row.traceId))||typeof row.sampled!=='boolean') throw new TypeError('invalid request');
      const hasBounds=row.attemptStartAt!==undefined||row.attemptEndAt!==undefined;
      if(hasBounds&&(!Number.isSafeInteger(row.attemptStartAt)||!Number.isSafeInteger(row.attemptEndAt)||
         row.attemptStartAt>row.at||row.at>=row.attemptEndAt)) throw new TypeError('invalid synthetic attempt bounds');
      if(requests.has(row.attempt)) throw new TypeError('duplicate request attempt');
      requests.set(row.attempt,{attempt:row.attempt,revision:row.revision,status:row.status,
        traceId:row.traceId,sampled:row.sampled,at:row.at,
        attemptStartAt:row.attemptStartAt,attemptEndAt:row.attemptEndAt});
    } else if(row.kind==='exception') {
      if(!matches(id,row.eventId)||!matches(id,row.attempt)||
         (row.traceId!==null&&!matches(trace,row.traceId))||typeof row.fingerprint!=='string'||row.fingerprint.length<1||row.fingerprint.length>160)
        throw new TypeError('invalid exception event');
      const unique='event:'+row.eventId;
      if(seen.has(unique)) throw new TypeError('duplicate exception event');
      seen.add(unique);
      events.push(row);
    } else if(row.kind==='deploy') {
      if(!matches(id,row.release)) throw new TypeError('invalid release marker');
      deployments.push(row);
    } else throw new TypeError('unknown observation kind');
  }
  const requestRows=[...requests.values()].sort((a,b)=>a.at-b.at||a.attempt.localeCompare(b.attempt));
  const associations=events.sort((a,b)=>a.at-b.at||a.eventId.localeCompare(b.eventId)).map(event=>{
    const request=requests.get(event.attempt);
    let association;
    if(!request) association='unknown_attempt';
    else if(request.revision!==event.revision) association='revision_mismatch';
    else if(!request.traceId||!event.traceId) association='trace_unknown';
    else if(request.traceId!==event.traceId) association='trace_mismatch';
    else if(request.attemptStartAt!==undefined&&
      (event.at<request.attemptStartAt||event.at>=request.attemptEndAt)) association='outside_attempt_bounds';
    else association='matched';
    const timeRelation=!request?'no_attempt':request.attemptStartAt===undefined?'unknown_bounds':
      event.at>=request.attemptStartAt&&event.at<request.attemptEndAt?'within_synthetic_bounds':'outside_synthetic_bounds';
    const verified=association==='matched'&&timeRelation==='within_synthetic_bounds';
    const candidate=request&&!verified?{
      classification:association==='matched'?'time_unverified_candidate':'rejected_candidate',
      reason:association==='matched'?timeRelation:association,
      attempt:request.attempt,revision:request.revision,traceId:request.traceId,
      observedRequestStatus:request.status,
      observedTraceSampling:request.sampled?'sampled':'no_sample',
      requestObservationAt:request.at,
    }:null;
    const deployment=deployments.filter(item=>item.revision===event.revision&&item.at<=event.at)
      .sort((a,b)=>a.at-b.at).at(-1);
    return {eventId:event.eventId,attempt:event.attempt,revision:event.revision,traceId:event.traceId,
      association,timeRelation,
      verifiedRequestEvidence:verified?{status:request.status,traceSampling:request.sampled?'sampled':'no_sample',requestObservationAt:request.at}:null,
      candidateRequestEvidence:candidate,
      deployment:deployment?{release:deployment.release,at:new Date(base+deployment.at).toISOString()}:null};
  });
  const byRevision=[...new Set(requestRows.map(row=>row.revision))].sort().map(name=>{
    const cohort=requestRows.filter(row=>row.revision===name),errors5xx=cohort.filter(row=>row.status>=500).length;
    return {revision:name,attempts:cohort.length,errors5xx,errorFraction:cohort.length?errors5xx/cohort.length:null};
  });
  const groups=new Map();
  for(const event of events) {
    const key=JSON.stringify([event.revision,event.fingerprint]);
    const current=groups.get(key)??{revision:event.revision,fingerprint:event.fingerprint,occurrences:0};
    current.occurrences++; groups.set(key,current);
  }
  return {window:{start:new Date(base+start).toISOString(),end:new Date(base+end).toISOString()},byRevision,
    exceptionGroups:[...groups.values()].sort((a,b)=>a.revision.localeCompare(b.revision)||a.fingerprint.localeCompare(b.fingerprint)),associations};
}
