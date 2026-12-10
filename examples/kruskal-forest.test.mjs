import assert from 'node:assert/strict';
import { test } from 'node:test';
import { minimumSpanningForest } from './kruskal-forest.mjs';

function countComponents(n, edges) {
  const adjacency = Array.from({ length: n }, () => []);
  for (const [u, v] of edges) {
    adjacency[u].push(v);
    adjacency[v].push(u);
  }
  const seen = new Set();
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (seen.has(i)) continue;
    count++;
    seen.add(i);
    const queue = [i];
    for (let head = 0; head < queue.length; head++) {
      for (const next of adjacency[queue[head]]) {
        if (seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return count;
}

function exhaustiveOracle(n, edges) {
  const components = countComponents(n, edges);
  let best = Infinity;
  for (let mask = 0; mask < 2 ** edges.length; mask++) {
    const subset = edges.filter((_, i) => (mask & (1 << i)) !== 0);
    if (subset.length !== n - components) continue;
    if (countComponents(n, subset) !== components) continue;
    best = Math.min(best, subset.reduce((sum, edge) => sum + edge[2], 0));
  }
  return { components, totalWeight: best };
}

test('supports disconnected graphs, isolated vertices, loops, ties and parallels', () => {
  const edges = [[0, 0, -7], [0, 1, 2], [0, 1, -1], [1, 2, 0], [0, 2, 0], [3, 4, 5]];
  const before = structuredClone(edges);
  assert.deepEqual(minimumSpanningForest(6, edges), {
    edgeIds: [2, 3, 5], components: 3, totalWeight: 4,
  });
  assert.deepEqual(edges, before);
  assert.deepEqual(minimumSpanningForest(0, []), { edgeIds: [], components: 0, totalWeight: 0 });
});

test('rejects malformed, sparse, out-of-range and fractional input', () => {
  for (const [n, edges] of [[-1, []], [10001, []], [2, null], [2, Array(1)],
    [2, [[0, 2, 1]]], [2, [[0, 1, 0.5]]], [2, [[0, 1, Infinity]]], [2, [[0, 1]]]]) {
    assert.throws(() => minimumSpanningForest(n, edges));
  }
});

test('matches independently enumerated forests on 250 seeded multigraphs', () => {
  let state = 0x2fc12;
  const draw = (cap) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 12) % cap;
  };
  for (let sample = 0; sample < 250; sample++) {
    const n = 1 + draw(7);
    const edges = Array.from({ length: draw(10) }, () => [draw(n), draw(n), draw(11) - 5]);
    const result = minimumSpanningForest(n, edges);
    const label = JSON.stringify({ sample, n, edges });
    assert.deepEqual(
      { components: result.components, totalWeight: result.totalWeight },
      exhaustiveOracle(n, edges), label,
    );
    assert.equal(result.edgeIds.length, n - result.components, label);
    assert.equal(new Set(result.edgeIds).size, result.edgeIds.length, label);
    const selected = result.edgeIds.map(id => edges[id]);
    assert.equal(countComponents(n, selected), result.components, label);
    assert.equal(selected.reduce((sum, edge) => sum + edge[2], 0), result.totalWeight, label);
  }
});
