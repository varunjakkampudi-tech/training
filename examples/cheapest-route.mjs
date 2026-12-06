class MinimumQueue {
  #items = [];

  push(entry) {
    const items = this.#items;
    let hole = items.length;
    items.push(entry);
    while (hole > 0) {
      const parent = Math.floor((hole - 1) / 2);
      if (items[parent].cost <= entry.cost) break;
      items[hole] = items[parent];
      hole = parent;
    }
    items[hole] = entry;
  }

  pop() {
    const items = this.#items;
    if (items.length === 0) return undefined;
    const minimum = items[0];
    const last = items.pop();
    if (items.length === 0) return minimum;
    let hole = 0;
    while (hole * 2 + 1 < items.length) {
      const left = hole * 2 + 1;
      const right = left + 1;
      const child = right < items.length && items[right].cost < items[left].cost ? right : left;
      if (last.cost <= items[child].cost) break;
      items[hole] = items[child];
      hole = child;
    }
    items[hole] = last;
    return minimum;
  }
}

const validId = (id) => typeof id === 'string' && id.length > 0 && id.trim() === id;

/**
 * Return a least-cost route in a directed graph with nonnegative integer weights,
 * or null when the destination cannot be reached. Ties do not promise a route order.
 */
export function cheapestRoute(nodes, edges, start, destination) {
  if (!Array.isArray(nodes) || !Array.isArray(edges)) {
    throw new TypeError('Expected node and edge lists.');
  }
  const adjacent = new Map();
  for (const id of nodes) {
    if (!validId(id) || adjacent.has(id)) throw new TypeError('Invalid or duplicate node.');
    adjacent.set(id, []);
  }
  if (!adjacent.has(start) || !adjacent.has(destination)) {
    throw new TypeError('Unknown start or destination.');
  }
  // A shortest path can be simple with at most V-1 edges. Reserve one more
  // edge for the relaxation expression so relevant arithmetic stays exact.
  const largestWeight = Math.floor(Number.MAX_SAFE_INTEGER / nodes.length);
  for (const edge of edges) {
    if (!edge || !adjacent.has(edge.from) || !adjacent.has(edge.to)) {
      throw new TypeError('Unknown edge endpoint.');
    }
    if (!Number.isSafeInteger(edge.cost) || edge.cost < 0 || edge.cost > largestWeight) {
      throw new RangeError('Expected nonnegative integer cost within the graph bound.');
    }
    adjacent.get(edge.from).push({ to: edge.to, cost: edge.cost });
  }

  const best = new Map([[start, 0]]);
  const predecessor = new Map();
  const queue = new MinimumQueue();
  queue.push({ id: start, cost: 0 });
  for (let entry; (entry = queue.pop()) !== undefined;) {
    if (entry.cost !== best.get(entry.id)) continue;
    if (entry.id === destination) {
      const path = [destination];
      while (path.at(-1) !== start) path.push(predecessor.get(path.at(-1)));
      return { cost: entry.cost, path: path.reverse() };
    }
    for (const edge of adjacent.get(entry.id)) {
      const candidate = entry.cost + edge.cost;
      if (candidate >= (best.get(edge.to) ?? Infinity)) continue;
      best.set(edge.to, candidate);
      predecessor.set(edge.to, entry.id);
      queue.push({ id: edge.to, cost: candidate });
    }
  }
  return null;
}
