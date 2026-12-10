export function minimumSpanningForest(vertexCount, edges) {
  if (!Number.isInteger(vertexCount) || vertexCount < 0 || vertexCount > 10000) {
    throw new RangeError('Expected 0 to 10000 vertices');
  }
  if (!Array.isArray(edges) || edges.length > 20000) {
    throw new RangeError('Expected an array of at most 20000 edges');
  }

  const ordered = Array.from(edges, (edge, id) => {
    if (!Array.isArray(edge) || edge.length !== 3) {
      throw new TypeError('Each edge must be [u, v, weight]');
    }
    const [u, v, weight] = edge;
    if (![u, v].every(x => Number.isInteger(x) && x >= 0 && x < vertexCount)) {
      throw new RangeError('Invalid vertex index');
    }
    if (!Number.isInteger(weight) || Math.abs(weight) > 1_000_000_000) {
      throw new RangeError('Invalid edge weight');
    }
    return { u, v, weight, id };
  });
  ordered.sort((a, b) => a.weight - b.weight || a.id - b.id);

  const parent = Int32Array.from({ length: vertexCount }, (_, i) => i);
  const size = new Int32Array(vertexCount).fill(1);
  function find(vertex) {
    while (parent[vertex] !== vertex) {
      parent[vertex] = parent[parent[vertex]];
      vertex = parent[vertex];
    }
    return vertex;
  }

  const edgeIds = [];
  let components = vertexCount;
  let totalWeight = 0;
  for (const { u, v, weight, id } of ordered) {
    let a = find(u);
    let b = find(v);
    if (a === b) continue;
    if (size[a] < size[b]) [a, b] = [b, a];
    parent[b] = a;
    size[a] += size[b];
    edgeIds.push(id);
    totalWeight += weight;
    components--;
  }
  return { edgeIds, components, totalWeight };
}
