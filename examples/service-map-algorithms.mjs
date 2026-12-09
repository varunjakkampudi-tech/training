/** Tree traversal, route traversal, and the priority queue for a synthetic service map. */
export function treeOrders(root) {
  const preorder = [], inorder = [], postorder = [];
  const seen = new Set();
  const stack = [[root,0]];
  while (stack.length) {
    const [node,phase] = stack.pop();
    if (node === null) continue;
    if (phase === 0) {
      if (!node || typeof node !== 'object' || !Object.hasOwn(node,'value') ||
          !Object.hasOwn(node,'left') || !Object.hasOwn(node,'right') || seen.has(node)) {
        throw new TypeError('Expected a binary tree without cycles or shared nodes');
      }
      seen.add(node);
      preorder.push(node.value);
      stack.push([node,1],[node.left,0]);
    } else if (phase === 1) {
      inorder.push(node.value);
      stack.push([node,2],[node.right,0]);
    } else postorder.push(node.value);
  }
  return {preorder,inorder,postorder};
}

function validate(graph,source,target=source) {
  if (!(graph instanceof Map) || !graph.has(source) || !graph.has(target)) {
    throw new RangeError('Source and target must be vertices in the map');
  }
  for (const [vertex,neighbors] of graph) {
    if (typeof vertex !== 'string' || !Array.isArray(neighbors)) {
      throw new TypeError('Expected a string vertex and an adjacency array');
    }
    for (const neighbor of neighbors) {
      if (!graph.has(neighbor)) throw new TypeError('Every edge must point to a declared string vertex');
    }
  }
}

export function shortestHopPath(graph,source,target) {
  validate(graph,source,target);
  const queue = [source];
  const parent = new Map([[source,null]]);
  for (let head=0;head<queue.length;head++) {
    const vertex = queue[head];
    if (vertex === target) {
      const route = [];
      for (let cursor=target;cursor!==null;cursor=parent.get(cursor)) route.push(cursor);
      return route.reverse();
    }
    for (const next of graph.get(vertex)) {
      if (parent.has(next)) continue;
      parent.set(next,vertex); // Discovery happens once, before the vertex joins the queue.
      queue.push(next);
    }
  }
  return null;
}

export function depthFirstReach(graph,source) {
  validate(graph,source);
  const reached = new Set([source]);
  const stack = [source];
  while (stack.length) {
    for (const next of graph.get(stack.pop())) {
      if (reached.has(next)) continue;
      reached.add(next);
      stack.push(next);
    }
  }
  // A reachability set; do not write callers that rely on a recursive DFS visit order.
  return reached;
}

function before(left,right) {
  return left.priority < right.priority ||
    (left.priority === right.priority && left.order < right.order);
}

export class StableMinHeap {
  #items = [];
  #order = 0;
  get size() { return this.#items.length; }

  push(priority,value) {
    if (!Number.isFinite(priority) || !Number.isSafeInteger(this.#order) || value === undefined) {
      throw new TypeError('Expected finite priority and a defined value');
    }
    this.#items.push({priority,value,order:this.#order++});
    let child = this.size-1;
    while(child > 0) {
      const parent = Math.floor((child-1)/2);
      if (!before(this.#items[child],this.#items[parent])) break;
      this.#swap(child,parent);
      child = parent;
    }
  }

  pop() {
    if (!this.size) return undefined;
    const first = this.#items[0];
    const last = this.#items.pop();
    if (this.size) {
      this.#items[0] = last;
      let parent = 0;
      for (;;) {
        const left = parent*2+1;
        const right = left+1;
        if (left >= this.size) break;
        const best = right < this.size && before(this.#items[right],this.#items[left]) ? right : left;
        if (!before(this.#items[best],this.#items[parent])) break;
        this.#swap(parent,best);
        parent = best;
      }
    }
    return first.value;
  }

  #swap(a,b) { [this.#items[a],this.#items[b]] = [this.#items[b],this.#items[a]]; }
}
