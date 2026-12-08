// Offline connectivity for an undirected simple graph with deletions only.
function unionFind(size) {
  const parent = Array.from({length: size}, (_, i) => i);
  const rank = new Uint8Array(size);
  function find(node) {
    while (parent[node] !== node) {
      parent[node] = parent[parent[node]];
      node = parent[node];
    }
    return node;
  }
  return {
    connected(a,b) { return find(a) === find(b); },
    join(a,b) {
      a = find(a);
      b = find(b);
      if (a === b) return;
      if (rank[a] < rank[b]) [a,b] = [b,a];
      parent[b] = a;
      if (rank[a] === rank[b]) rank[a]++;
    },
  };
}

export function connectivityAfterDeletions(size, edges, events) {
  if (!Number.isSafeInteger(size) || size < 1 || size > 100_000 ||
      !Array.isArray(edges) || !Array.isArray(events)) throw new TypeError('Invalid graph');
  const node = value => Number.isInteger(value) && value >= 0 && value < size;
  const key = (a,b) => a < b ? a * size + b : b * size + a;
  const initial = new Map();
  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length !== 2 || !node(edge[0]) ||
        !node(edge[1]) || edge[0] === edge[1]) throw new TypeError('Invalid edge');
    const [a,b] = edge;
    if (initial.has(key(a,b))) throw new TypeError('Duplicate edge');
    initial.set(key(a,b), [a,b]);
  }
  const removed = new Set();
  for (const event of events) {
    if (!event || !['delete', 'connected'].includes(event.kind) ||
        !node(event.a) || !node(event.b)) throw new TypeError('Invalid event');
    if (event.kind === 'delete') {
      const k = key(event.a,event.b);
      if (!initial.has(k) || removed.has(k)) throw new TypeError('Deleted edge must exist once');
      removed.add(k);
    }
  }
  const forest = unionFind(size);
  for (const [k,[a,b]] of initial) {
    if (!removed.has(k)) forest.join(a,b);
  }
  const output = [];
  for (let i = events.length - 1; i >= 0; i--) {
    const {kind,a,b} = events[i];
    if (kind === 'delete') forest.join(a,b);
    else output.push(forest.connected(a,b));
  }
  return output.reverse();
}
