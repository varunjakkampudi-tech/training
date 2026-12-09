/** Exact sparse 0/1 search with deterministic witness and an explicit resource cap. */
const MAX_JOBS=64;
const MAX_SCORE=1_000_000;

function better(a,b) {
  if(a.score!==b.score) return a.score>b.score;
  if(a.indices.length!==b.indices.length) return a.indices.length<b.indices.length;
  for(let i=0;i<a.indices.length;i++) {
    if(a.indices[i]!==b.indices[i]) return a.indices[i]<b.indices[i];
  }
  return false;
}

export function bestSparsePlan(options,budget,{frontierLimit=4096}={}) {
  if(!Array.isArray(options)||options.length>MAX_JOBS||
    !Number.isSafeInteger(budget)||budget<0||
    !Number.isSafeInteger(frontierLimit)||frontierLimit<1||frontierLimit>4096) {
    throw new RangeError('invalid option count, budget or frontier cap');
  }
  for(const option of options) {
    if(!option||!Number.isSafeInteger(option.units)||option.units<1||
      !Number.isSafeInteger(option.score)||option.score<0||option.score>MAX_SCORE) {
      throw new RangeError('expected positive safe units and bounded nonnegative score');
    }
  }

  let live=[{used:0,score:0,indices:[]}];
  let peakFrontier=1,peakCandidates=1;
  for(const [index,{units,score}] of options.entries()) {
    // Generate only from the prior layer so this position is never used twice.
    const candidates=new Map(live.map(state=>[state.used,state]));
    for(const state of live) {
      if(units>budget-state.used) continue; // Check before adding potentially large units.
      const next={used:state.used+units,score:state.score+score,indices:[...state.indices,index]};
      const old=candidates.get(next.used);
      if(!old||better(next,old)) candidates.set(next.used,next);
    }
    peakCandidates=Math.max(peakCandidates,candidates.size);

    // A cheaper plan at least as good by the full tie rule can take any future suffix.
    live=[];
    let best;
    for(const state of [...candidates.values()].sort((a,b)=>a.used-b.used)) {
      if(!best||better(state,best)) {
        live.push(state);
        best=state;
      }
    }
    if(live.length>frontierLimit) throw new RangeError('frontier limit exceeded; no exact result');
    peakFrontier=Math.max(peakFrontier,live.length);
  }
  return {...live.at(-1),peakFrontier,peakCandidates};
}
