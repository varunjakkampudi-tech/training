/** Deterministic local histogram arithmetic, not a Cloud Monitoring API emulator. */
const MAX_COUNT=20_000;
const scopeFields=['metric','unit','project','service','region','start','end','population'];

function boundsOK(bounds) {
  return Array.isArray(bounds) && bounds.length>=1 && bounds.length<=32 &&
    [...bounds].every((x,i)=>Number.isSafeInteger(x)&&x>0&&x<=1_000_000&&(!i||x>bounds[i-1]));
}

function scopeKey(scope) {
  if(!scope || scopeFields.some(k=>typeof scope[k]!=='string'||!scope[k].trim()||scope[k].length>200) ||
     scope.unit!=='ms' || !Number.isFinite(Date.parse(scope.start)) ||
     !Number.isFinite(Date.parse(scope.end)) || Date.parse(scope.end)<=Date.parse(scope.start)) {
    throw new RangeError('invalid scoped alignment window or unit');
  }
  return JSON.stringify(scopeFields.map(field=>scope[field]));
}

function validate(distribution) {
  if(!distribution || !boundsOK(distribution.bounds) || !Array.isArray(distribution.counts) ||
     distribution.counts.length!==distribution.bounds.length+1 ||
     ![...distribution.counts].every(c=>Number.isSafeInteger(c)&&c>=0&&c<=MAX_COUNT) ||
     distribution.counts.reduce((a,b)=>a+b,0)!==distribution.count ||
     distribution.count>MAX_COUNT) throw new RangeError('invalid histogram');
}

export function histogram(samples,bounds) {
  if(!Array.isArray(samples)||samples.length>MAX_COUNT||!boundsOK(bounds)) {
    throw new RangeError('invalid samples or bounds');
  }
  const counts=Array(bounds.length+1).fill(0);
  for(const sample of samples) {
    if(!Number.isSafeInteger(sample)||sample<0||sample>1_000_000)
      throw new RangeError('expected integer latency in ms');
    const bucket=bounds.findIndex(upper=>sample<upper);
    counts[bucket===-1?bounds.length:bucket]++;
  }
  return {bounds:[...bounds],counts,count:samples.length};
}

export function mergeAligned(cohorts) {
  if(!Array.isArray(cohorts)||!cohorts.length||cohorts.length>32) throw new RangeError('expected cohorts');
  const revisions=new Set();
  let alignment,cutoffs;
  const merged=[];
  let total=0;
  for(const cohort of cohorts) {
    const {scope,revision,distribution}=cohort ?? {};
    const key=scopeKey(scope);
    validate(distribution);
    if(typeof revision!=='string'||!revision.trim()||revision.length>80||revisions.has(revision))
      throw new RangeError('expected one series per distinct revision');
    revisions.add(revision);
    if(!alignment) {
      alignment=key;
      cutoffs=[...distribution.bounds];
      merged.push(...distribution.counts.map(()=>0));
    }
    if(key!==alignment||JSON.stringify(distribution.bounds)!==JSON.stringify(cutoffs))
      throw new RangeError('incompatible scope or bucket bounds');
    total+=distribution.count;
    if(total>MAX_COUNT) throw new RangeError('merged count exceeds fixture cap');
    for(const [index,count] of distribution.counts.entries()) merged[index]+=count;
  }
  return {bounds:cutoffs,counts:merged,count:total};
}

export function nearestRankBucket(distribution,permille=950) {
  validate(distribution);
  if(!Number.isSafeInteger(permille)||permille<1||permille>1000)
    throw new RangeError('expected percentile in integer permille 1..1000');
  if(!distribution.count) return null;
  const rank=Math.ceil(distribution.count*permille/1000);
  let cumulative=0;
  for(const [index,count] of distribution.counts.entries()) {
    cumulative+=count;
    if(cumulative>=rank) return {rank,lowerMs:distribution.bounds[index-1]??0,
      upperExclusiveMs:distribution.bounds[index]??null};
  }
  throw new Error('validated histogram unexpectedly exhausted');
}

export function goodBelow(distribution,thresholdMs) {
  validate(distribution);
  const index=distribution.bounds.indexOf(thresholdMs);
  if(index===-1) throw new RangeError('threshold must coincide with a bucket boundary');
  const good=distribution.counts.slice(0,index+1).reduce((a,b)=>a+b,0);
  return {good,total:distribution.count,fraction:distribution.count?good/distribution.count:null};
}
