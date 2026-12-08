import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectivityAfterDeletions } from './offline-connectivity.mjs';

const query = (a,b) => ({kind:'connected',a,b});
const remove = (a,b) => ({kind:'delete',a,b});

function byForwardSearch(size, edges, events) {
  const neighbors = Array.from({length:size}, () => new Set());
  for (const [a,b] of edges) { neighbors[a].add(b); neighbors[b].add(a); }
  const answers = [];
  for (const {kind,a,b} of events) {
    if (kind === 'delete') {
      neighbors[a].delete(b);
      neighbors[b].delete(a);
    } else {
      const pending = [a];
      const seen = new Set(pending);
      for (const u of pending) {
        for (const v of neighbors[u]) if (!seen.has(v)) {
          seen.add(v);
          pending.push(v);
        }
      }
      answers.push(seen.has(b));
    }
  }
  return answers;
}

test('deleting a cycle edge is different from deleting its last alternate path', () => {
  const edges = [[0,1],[1,2],[0,2],[2,3]];
  const events = [query(0,3), remove(2,0), query(0,3), remove(1,2), query(0,3), query(0,0)];
  assert.deepEqual(connectivityAfterDeletions(4,edges,events), [true,true,false,true]);
});

test('all simple four-node graphs and every valid ordered pair of distinct deletions', () => {
  const universe = [[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]];
  const queries = Array.from({length:16}, (_, i) => query(Math.floor(i/4),i%4));
  let inspected = 0;
  for (let bits = 0; bits < 64; bits++) {
    const edges = universe.filter((_,i) => (bits & (1 << i)) !== 0);
    const check = events => {
      assert.deepEqual(connectivityAfterDeletions(4,edges,events), byForwardSearch(4,edges,events));
      inspected++;
    };
    check(queries);
    for (const [i,first] of edges.entries()) {
      check([...queries,remove(...first),...queries]);
      for (const [j,second] of edges.entries()) if (i !== j) {
        check([...queries,remove(...first),...queries,remove(...second),...queries]);
      }
    }
  }
  assert.equal(inspected, 736);
});

test('rejects unsupported input instead of silently changing graph semantics', () => {
  for (const [size,edges,events] of [
    [2, [[0,1],[1,0]], []],
    [2, [[0,0]], []],
    [2, [[0,2]], []],
    [2, [[0,1]], [remove(1,0),remove(0,1)]],
    [2, [], [remove(0,1)]],
    [2, [], [{kind:'insert',a:0,b:1}]],
  ]) assert.throws(() => connectivityAfterDeletions(size,edges,events),TypeError);
  assert.deepEqual(connectivityAfterDeletions(1,[],[]),[]);
});
