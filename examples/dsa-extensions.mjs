// Small teaching models. Inputs are dense arrays, finite numbers and ASCII strings.
export function mergeSort(items, compare = (a, b) => a - b) {
  if (items.length < 2) return items.slice();
  const mid = Math.floor(items.length / 2);
  const left = mergeSort(items.slice(0, mid), compare);
  const right = mergeSort(items.slice(mid), compare);
  const result = [];
  let i = 0, j = 0;
  while (i < left.length && j < right.length)
    result.push(compare(left[i], right[j]) <= 0 ? left[i++] : right[j++]);
  return result.concat(left.slice(i), right.slice(j));
}

const height = node => node?.height ?? 0;
function update(node) {
  node.height = 1 + Math.max(height(node.left), height(node.right));
  return node;
}
function rotate(root, side) {
  const other = side === 'left' ? 'right' : 'left';
  const pivot = root[side];
  root[side] = pivot[other];
  pivot[other] = update(root);
  return update(pivot);
}
// Mutable set. Retain the returned root after each insertion.
export function insert(root, key) {
  if (!root) return {key, height: 1, left: null, right: null};
  if (root.key === key) return root;
  const side = key < root.key ? 'left' : 'right';
  root[side] = insert(root[side], key);
  if (Math.abs(height(root.left) - height(root.right)) <= 1) return update(root);
  const inner = side === 'left' ? 'right' : 'left';
  if (height(root[side][inner]) > height(root[side][side]))
    root[side] = rotate(root[side], inner);
  return rotate(root, side);
}

export function dictionary(words) {
  const node = () => ({edges: new Map(), terminal: false});
  const root = node();
  for (const word of words) {
    let cur = root;
    for (const ch of word) {
      if (!cur.edges.has(ch)) cur.edges.set(ch, node());
      cur = cur.edges.get(ch);
    }
    cur.terminal = true;
  }
  return query => {
    let cur = root;
    for (const ch of query) {
      cur = cur.edges.get(ch);
      if (!cur) return 'absent';
    }
    return cur.terminal ? 'word' : 'prefix';
  };
}

export function matches(text, pattern) {
  if (!pattern.length) throw new RangeError('nonempty pattern required');
  const border = Array(pattern.length).fill(0);
  const result = [];
  function advance(j, ch) {
    while (j && ch !== pattern[j]) j = border[j - 1];
    return j + Number(ch === pattern[j]);
  }
  for (let i = 1; i < pattern.length; i++)
    border[i] = advance(border[i - 1], pattern[i]);
  for (let i = 0, j = 0; i < text.length; i++) {
    j = advance(j, text[i]);
    if (j === pattern.length) {
      result.push(i + 1 - j);
      j = border[j - 1];
    }
  }
  return result;
}

// Explicit suffixes make construction easy to inspect, but quadratic in characters.
export function suffixIndex(text) {
  if (/[^a-z]/.test(text)) throw new RangeError('use lowercase ASCII');
  const s = text + '$';
  const rows = Array.from(s, (_, i) => ({i, suffix: s.slice(i)}));
  rows.sort((a, b) => a.suffix < b.suffix ? -1 : a.suffix > b.suffix ? 1 : 0);
  return {order: rows.map(r => r.i), bwt: rows.map(r => s[(r.i + s.length - 1) % s.length]).join('')};
}

// Square matrix of small nonnegative integer capacities. First vertex to last.
export function maxFlow(matrix) {
  const n = matrix.length;
  if (n < 2 || matrix.some(row => row.length !== n ||
      row.some(c => !Number.isSafeInteger(c) || c < 0))) throw new RangeError('invalid network');
  const residual = matrix.map(row => row.slice());
  let flow = 0;
  while (true) {
    const parent = Array(n).fill(-1);
    parent[0] = 0;
    const queue = [0];
    for (const u of queue) {
      for (let v = 0; v < n; v++) {
        if (parent[v] === -1 && residual[u][v] > 0) {
          parent[v] = u;
          queue.push(v);
        }
      }
    }
    if (parent[n - 1] === -1) return flow;
    let add = Infinity;
    for (let v = n - 1; v; v = parent[v]) add = Math.min(add, residual[parent[v]][v]);
    for (let v = n - 1; v; v = parent[v]) {
      residual[parent[v]][v] -= add;
      residual[v][parent[v]] += add;
    }
    flow += add;
  }
}

// Repeated sorting favors readability over heap performance.
export function huffman(text) {
  const counts = new Map(), codes = new Map();
  for (const ch of text) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  const nodes = Array.from(counts, ([ch, weight]) => ({ch, weight}));
  while (nodes.length > 1) {
    nodes.sort((a, b) => a.weight - b.weight);
    const [left, right] = nodes.splice(0, 2);
    nodes.push({left, right, weight: left.weight + right.weight});
  }
  function walk(node, bits) {
    if (!node.left) codes.set(node.ch, bits || '0');
    else {
      walk(node.left, bits + '0');
      walk(node.right, bits + '1');
    }
  }
  if (nodes.length) walk(nodes[0], '');
  return codes;
}
