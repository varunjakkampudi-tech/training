import assert from 'node:assert/strict';
import test from 'node:test';
import { cheapestRoute } from './cheapest-route.mjs';

const edge = (from, to, cost) => ({ from, to, cost });

test('revises a higher tentative cost and does not stop on discovery', () => {
  const nodes = ['depot', 'hub', 'transfer', 'pickup'];
  const edges = [
    edge('depot', 'hub', 9), edge('depot', 'transfer', 2),
    edge('transfer', 'hub', 0), edge('hub', 'pickup', 2),
    edge('depot', 'pickup', 8),
  ];
  assert.deepEqual(cheapestRoute(nodes, edges, 'depot', 'pickup'), {
    cost: 4, path: ['depot', 'transfer', 'hub', 'pickup'],
  });
});

test('ignores an obsolete queue entry before reaching the destination', () => {
  const nodes = ['S', 'A', 'B', 'T'];
  const edges = [
    edge('S', 'A', 6), edge('S', 'B', 1), edge('B', 'A', 1), edge('A', 'T', 9),
  ];
  assert.deepEqual(cheapestRoute(nodes, edges, 'S', 'T'), {
    cost: 11, path: ['S', 'B', 'A', 'T'],
  });
});

test('handles zero cycles, a parallel edge, directed reachability and trivial paths', () => {
  const nodes = ['A', 'B', 'C'];
  const edges = [edge('A', 'B', 10), edge('A', 'B', 0), edge('B', 'A', 0), edge('B', 'C', 2)];
  assert.deepEqual(cheapestRoute(nodes, edges, 'A', 'C'), { cost: 2, path: ['A', 'B', 'C'] });
  assert.equal(cheapestRoute(nodes, edges, 'C', 'A'), null);
  assert.deepEqual(cheapestRoute(nodes, edges, 'C', 'C'), { cost: 0, path: ['C'] });
});

test('rejects malformed graphs, negative costs and unsafe sums even when start equals target', () => {
  assert.throws(() => cheapestRoute(['A', 'A'], [], 'A', 'A'), TypeError);
  assert.throws(() => cheapestRoute(['A'], [], 'A', 'B'), TypeError);
  assert.throws(() => cheapestRoute(['A'], [edge('A', 'B', 1)], 'A', 'A'), TypeError);
  for (const value of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => cheapestRoute(['A', 'B'], [edge('A', 'B', value)], 'A', 'A'), RangeError);
  }
  const limit = Math.floor(Number.MAX_SAFE_INTEGER / 3);
  const edges = [edge('A', 'B', limit), edge('B', 'C', limit)];
  assert.equal(cheapestRoute(['A', 'B', 'C'], edges, 'A', 'C').cost, limit * 2);
});

function enumerateRouteCosts(edges, at, destination, visited = new Set([at])) {
  if (at === destination) return [0];
  return edges.filter(({ from, to }) => from === at && !visited.has(to))
    .flatMap(({ to, cost }) =>
      enumerateRouteCosts(edges, to, destination, new Set([...visited, to]))
        .map((rest) => rest + cost));
}

test('matches a simple-path oracle for 729 graphs and every endpoint pair', () => {
  const nodes = ['A', 'B', 'C'];
  const pairs = nodes.flatMap((from) => nodes.filter((to) => from !== to).map((to) => [from, to]));
  for (let scenario = 0; scenario < 3 ** pairs.length; scenario++) {
    let data = scenario;
    const edges = [];
    for (const [from, to] of pairs) {
      const option = data % 3; // absent, zero cost, or cost 4
      data = Math.floor(data / 3);
      if (option !== 0) edges.push(edge(from, to, option === 1 ? 0 : 4));
    }
    for (const start of nodes) for (const destination of nodes) {
      const costs = enumerateRouteCosts(edges, start, destination);
      const actual = cheapestRoute(nodes, edges, start, destination);
      if (costs.length === 0) {
        assert.equal(actual, null);
        continue;
      }
      assert.equal(actual.cost, Math.min(...costs));
      assert.equal(actual.path[0], start);
      assert.equal(actual.path.at(-1), destination);
      assert.equal(new Set(actual.path).size, actual.path.length);
      const verifiedCost = actual.path.slice(1).reduce((total, to, i) => {
        const step = edges.find(({ from, to: end }) => from === actual.path[i] && end === to);
        assert.ok(step);
        return total + step.cost;
      }, 0);
      assert.equal(verifiedCost, actual.cost);
    }
  }
});
