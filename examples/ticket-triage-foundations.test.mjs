import assert from 'node:assert/strict';
import {test} from 'node:test';
import {tallyLanes,LinkedQueue,hasBalancedBrackets,stableMergeSort} from './ticket-triage-foundations.mjs';

test('Map records one outcome per distinct ID and rejects contradictory duplicates',() => {
  const first = {id:'T1',lane:'access'};
  const records = [first,{id:'T2',lane:'billing'},first,{id:'T3',lane:'access'}];
  assert.deepEqual([...tallyLanes(records)],[['access',2],['billing',1]]);
  assert.throws(()=>tallyLanes([...records,{id:'T1',lane:'billing'}]),/Conflicting lane/u);
  assert.equal(tallyLanes([]).size,0);
});

test('linked bounded queue matches an array oracle after every operation',() => {
  const capacity = 3;
  // Every binary enqueue/dequeue trace of length 11, including fill, empty and refill.
  for (let trace=0;trace<2**11;trace++) {
    const queue = new LinkedQueue(capacity);
    const oracle = [];
    for(let step=0;step<11;step++) {
      if ((trace >>> step) & 1) {
        const allowed = oracle.length < capacity;
        assert.equal(queue.enqueue(step),allowed);
        if (allowed) oracle.push(step);
      } else assert.equal(queue.dequeue(),oracle.shift());
      assert.equal(queue.size,oracle.length);
    }
    while (oracle.length) assert.equal(queue.dequeue(),oracle.shift());
    assert.equal(queue.dequeue(),undefined);
    assert.equal(queue.size,0);
  }
  assert.throws(()=>new LinkedQueue(0),RangeError);
  assert.throws(()=>new LinkedQueue(1).enqueue(undefined),TypeError);
});

test('stack closes the most recent opener, not the earliest one',() => {
  assert.equal(hasBalancedBrackets('filters[{(lane)}]'),true);
  assert.equal(hasBalancedBrackets('([)]'),false);
  assert.equal(hasBalancedBrackets(')'),false);
  assert.equal(hasBalancedBrackets('x['),false);
  assert.equal(hasBalancedBrackets('plain text'),true);
});

test('bottom-up merge preserves ties, keeps input unchanged, and matches a stable oracle',() => {
  for(let code=0;code<3**6;code++) {
    let remainder=code;
    const items=Array.from({length:6},(_,i)=>{
      const urgency=remainder%3;
      remainder=Math.floor(remainder/3);
      return {id:i,urgency};
    });
    Object.freeze(items);
    const compare=(a,b)=>b.urgency-a.urgency;
    assert.deepEqual(stableMergeSort(items,compare),items.toSorted(compare));
  }
  assert.deepEqual(stableMergeSort([],()=>0),[]);
});
