/** Return an input-stable topological order, or residual nodes blocked by cycles. */
export function planWork(items) {
  if (!Array.isArray(items)) throw new TypeError('Expected a list of work items');
  const counts = new Map();
  const dependents = new Map();
  const isId = value => typeof value === 'string' && value.length > 0 && value.trim() === value;
  for (const item of items) {
    if (!item || !isId(item.id) || !Array.isArray(item.after)) throw new TypeError('Invalid work item');
    if (counts.has(item.id)) throw new TypeError('Duplicate work item: ' + item.id);
    counts.set(item.id, 0);
    dependents.set(item.id, []);
  }
  for (const {id, after} of items) {
    for (const prerequisite of new Set(after)) {
      if (!isId(prerequisite) || !counts.has(prerequisite)) throw new TypeError('Unknown dependency for ' + id);
      counts.set(id, counts.get(id) + 1);
      dependents.get(prerequisite).push(id);
    }
  }
  const ready = [...counts].filter(([, count]) => count === 0).map(([id]) => id);
  for (let cursor = 0; cursor < ready.length; cursor++) {
    for (const next of dependents.get(ready[cursor])) {
      const remaining = counts.get(next) - 1;
      counts.set(next, remaining);
      if (remaining === 0) ready.push(next);
    }
  }
  return ready.length === counts.size
    ? {ok: true, order: ready}
    : {ok: false, blocked: [...counts].filter(([, count]) => count > 0).map(([id]) => id)};
}
