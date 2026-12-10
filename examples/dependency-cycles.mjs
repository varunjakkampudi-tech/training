/**
 * Analyze prerequisite -> dependent edges in a finite directed release graph.
 * Components and vertices use traversal order; callers must not infer a sort order.
 */
export function analyzeDependencyCycles(vertices, edges) {
  if (!Array.isArray(vertices) || !Array.isArray(edges)) {
    throw new TypeError("Expected vertex and edge arrays");
  }
  const next = new Map();
  const previous = new Map();
  for (const id of vertices) {
    if (typeof id !== "string" || id.length === 0 || next.has(id)) {
      throw new TypeError("Expected distinct non-empty vertex names");
    }
    next.set(id, new Set());
    previous.set(id, new Set());
  }
  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length !== 2 ||
        !next.has(edge[0]) || !next.has(edge[1])) {
      throw new TypeError("Each directed edge must connect two declared vertices");
    }
    const [from, to] = edge;
    next.get(from).add(to);
    previous.get(to).add(from);
  }

  // Directed DFS postorder: record a vertex only after all its edges are considered.
  const seen = new Set();
  const finished = [];
  for (const root of vertices) {
    if (seen.has(root)) continue;
    seen.add(root);
    const stack = [[root, next.get(root).values()]];
    while (stack.length) {
      const [id, children] = stack.at(-1);
      const step = children.next();
      if (step.done) {
        finished.push(id);
        stack.pop();
      } else if (!seen.has(step.value)) {
        seen.add(step.value);
        stack.push([step.value, next.get(step.value).values()]);
      }
    }
  }

  // In reverse finish order, reversed edges expose exactly one component per root.
  const components = [];
  const componentOf = new Map();
  for (let index = finished.length - 1; index >= 0; index--) {
    const root = finished[index];
    if (componentOf.has(root)) continue;
    const component = [];
    const componentId = components.length;
    components.push(component);
    const stack = [root];
    componentOf.set(root, componentId);
    while (stack.length) {
      const id = stack.pop();
      component.push(id);
      for (const parent of previous.get(id)) {
        if (!componentOf.has(parent)) {
          componentOf.set(parent, componentId);
          stack.push(parent);
        }
      }
    }
  }

  const condensation = components.map(() => new Set());
  for (const [id, children] of next) {
    const from = componentOf.get(id);
    for (const child of children) {
      const to = componentOf.get(child);
      if (from !== to) condensation[from].add(to);
    }
  }
  const cyclic = components.map((group) =>
    group.length > 1 || next.get(group[0]).has(group[0]));
  const affected = new Set();
  const queue = [];
  for (let i = 0; i < components.length; i++) {
    if (cyclic[i]) {
      affected.add(i);
      queue.push(i);
    }
  }
  for (let index = 0; index < queue.length; index++) {
    for (const to of condensation[queue[index]]) {
      if (!affected.has(to)) {
        affected.add(to);
        queue.push(to);
      }
    }
  }
  return {
    components,
    condensationEdges: condensation.flatMap((children, from) =>
      Array.from(children, (to) => [from, to])),
    cyclicGroups: components.filter((_, index) => cyclic[index]),
    blockedDependents: vertices.filter((id) => {
      const group = componentOf.get(id);
      return affected.has(group) && !cyclic[group];
    }),
  };
}
