import {once} from 'node:events';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';

const project='training-observe-demo';
const service='synthetic-checkout';
const location='us-central1';
const start='2026-01-02T04:00:00.000Z';
const end='2026-01-02T04:10:00.000Z';
const fixtures={
  stable:[[200,90],[200,110],[200,105],[200,130]],
  candidate:[[504,1800],[504,2150],[200,125],[400,50]],
  recovered:[[200,95],[200,110],[200,120],[200,100]],
};
const eventKinds=new Set(['dependency_timeout','handler_completed']);
const dependencyNames=new Set(['inventory','none']);
const range={project,service,location,start,end};
const tracePattern=/^projects\/([^/]+)\/traces\/[0-9a-f]{32}$/u;
const eventName='run.googleapis.com%2Fstdout';
const requestName='run.googleapis.com%2Frequests';

function fail(message) { throw new TypeError(message); }

function durationToMs(value) {
  if (typeof value !== 'string' || !/^\d{1,4}(?:\.\d{1,3})?s$/u.test(value)) {
    fail('Expected the fixture milliseconds-based duration format');
  }
  const [seconds,millis='']=value.slice(0,-1).split('.');
  return Number(seconds)*1000+Number(millis.padEnd(3,'0'));
}

export function summarizeIncident(entries, window=range) {
  const low=Date.parse(window.start), high=Date.parse(window.end);
  if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low) fail('Invalid analysis window');
  const owners=new Map();
  const spans=new Map();
  const requests=[];
  const seen=new Map();
  for (const raw of entries) {
    const labels=raw.resource?.labels;
    if(raw.resource?.type!=='cloud_run_revision' || labels?.project_id!==window.project ||
       labels.service_name!==window.service || labels.location!==window.location) continue;
    const logName=raw.logName;
    if (![requestName,eventName].some(value=>logName==='projects/'+window.project+'/logs/'+value)) continue;
    const timestamp=Date.parse(raw.timestamp);
    if (!Number.isFinite(timestamp)) fail('Scoped observation is missing a valid timestamp');
    if (timestamp<low || timestamp>=high) continue;
    const revision=labels.revision_name;
    if (typeof revision!=='string' || !/^[a-z][a-z0-9-]{1,40}$/u.test(revision) ||
        typeof raw.insertId!=='string' || !/^[a-z0-9-]{1,50}$/u.test(raw.insertId) ||
        typeof raw.trace!=='string' || tracePattern.exec(raw.trace)?.[1]!==window.project) fail('Invalid scoped observation identity');
    const request=logName.endsWith(requestName);
    const normalized={revision,timestamp,trace:raw.trace};
    if (request) {
      const status=raw.httpRequest?.status;
      if(!Number.isInteger(status) || status<100 || status>599)fail('Invalid request status');
      normalized.status=status;
      normalized.latencyMs=durationToMs(raw.httpRequest.latency);
    } else {
      const {event,dependency}=raw.jsonPayload ?? {};
      if (!eventKinds.has(event) || !dependencyNames.has(dependency)) continue;
      normalized.event=event;
      normalized.dependency=dependency;
    }
    // This is the fixture's duplicate contract, not a Cloud Logging deduplication specification.
    const key=JSON.stringify([logName,revision,timestamp,raw.insertId]);
    const value=JSON.stringify(normalized);
    if (seen.has(key)) {
      if (seen.get(key)!==value) fail('Conflicting observation identity');
      continue;
    }
    seen.set(key,value);
    if(request) {
      requests.push(normalized);
      if (!owners.has(revision)) owners.set(revision,{requests:0,errors5xx:0,client4xx:0,latencies:[]});
      const numbers=owners.get(revision);
      numbers.requests++;
      if (normalized.status>=500) numbers.errors5xx++;
      else if (normalized.status>=400) numbers.client4xx++;
      numbers.latencies.push(normalized.latencyMs);
    } else {
      const traceScope=JSON.stringify([revision,raw.trace]);
      if (!spans.has(traceScope)) spans.set(traceScope,[]);
      spans.get(traceScope).push(normalized);
    }
  }
  const byRevision=[...owners.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([revision,counts])=>{
    counts.latencies.sort((a,b)=>a-b);
    return {revision,requests:counts.requests,errors5xx:counts.errors5xx,client4xx:counts.client4xx,
      errorFraction:counts.errors5xx/counts.requests,p95Ms:counts.latencies[Math.ceil(.95*counts.requests)-1]};
  });
  const incidentTraces=requests.filter(row=>row.status>=500)
    .sort((a,b)=>a.timestamp-b.timestamp || a.trace.localeCompare(b.trace)).map(row=>({
      revision:row.revision,trace:row.trace,status:row.status,
      related:(spans.get(JSON.stringify([row.revision,row.trace])) ?? [])
        .filter(event=>event.timestamp<=row.timestamp && event.timestamp>=row.timestamp-5000)
        .sort((a,b)=>a.timestamp-b.timestamp)
        .map(event=>({event:event.event,dependency:event.dependency})),
    }));
  return {byRevision,incidentTraces};
}

export async function collectSyntheticIncident() {
  const entries=[];
  const counts={stable:0,candidate:0,recovered:0};
  let sequence=0;
  const base=Date.parse(start);
  const loopback=createServer((request,response)=>{
    if (request.method!=='GET') { response.writeHead(405).end();return; }
    const revision=request.url?.slice(1);
    if(!Object.hasOwn(fixtures,revision)){response.writeHead(404).end();return;}
    const trial=fixtures[revision][counts[revision]++];
    if(!trial){response.writeHead(409).end();return;}
    const [status,millis]=trial;
    const id=++sequence;
    const trace='projects/'+project+'/traces/'+id.toString(16).padStart(32,'0');
    const resource={type:'cloud_run_revision',labels:{project_id:project,service_name:service,
      location,revision_name:revision,configuration_name:service}};
    const entry={trace,resource,insertId:'event-'+id};
    entries.push({...entry,timestamp:new Date(base+id*2000).toISOString(),severity:status>=500?'ERROR':'INFO',
      logName:'projects/'+project+'/logs/'+eventName,
      jsonPayload: status>=500?{event:'dependency_timeout',dependency:'inventory'}:
        {event:'handler_completed',dependency:'none'}});
    entries.push({...entry,timestamp:new Date(base+id*2000+500).toISOString(),severity:status>=500?'ERROR':'INFO',
      logName:'projects/'+project+'/logs/'+requestName,
      httpRequest:{requestMethod:'GET',status,latency:(millis/1000).toFixed(3)+'s'}});
    response.writeHead(status,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify({trace}));
  });
  loopback.listen(0,'127.0.0.1');
  await once(loopback,'listening');
  const url='http://127.0.0.1:'+loopback.address().port;
  try{
    for(const revision of Object.keys(fixtures)){
      for(const [expected] of fixtures[revision]){
        const response=await fetch(url+'/'+revision,{signal:AbortSignal.timeout(4000)});
        if(response.status!==expected)throw new Error('Unexpected synthetic HTTP outcome');
        await response.json();
      }
    }
    return entries;
  } finally {
    const closed=new Promise(resolve=>loopback.close(resolve));
    loopback.closeAllConnections();
    await closed;
  }
}

export async function runSyntheticIncident(){
  const entries=await collectSyntheticIncident();
  return summarizeIncident(entries);
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const entries=await collectSyntheticIncident();
  if (process.argv[2]==='--logs') console.log(entries.map(entry=>JSON.stringify(entry)).join('\n'));
  else console.log(JSON.stringify(summarizeIncident(entries),null,2));
}
